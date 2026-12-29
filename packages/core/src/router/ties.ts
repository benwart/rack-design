import { cableStrokeWidthMm, PANEL_WIDTH_MM, U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type {
  BundleTie,
  CableCategory,
  CableManagementItem,
  CableTieCategoryGroup,
  SideFace,
  ViewFace,
} from "../types.js";
import type { StraightSegment } from "./fillets.js";
import type { HorizontalCorridor, RackLayout, VerticalCorridor } from "./geometry.js";

/** Vertical bundle-tie station spacing: 4U = 177.8 mm (within BICSI/TIA-569 150-220 mm). */
export const VERTICAL_STATION_STEP_U = 4;

/** Horizontal bundle-tie station spacing: 140 mm (within 120-160 mm). */
export const HORIZONTAL_STATION_STEP_MM = 140;

/** Minimum straight-segment clearance (mm) from corner fillets / breakouts. */
export const TIE_END_CLEARANCE_MM = 4;

/** Maximum edge-to-edge gap (mm) between adjacent same-category cables in one bundle. */
export const BUNDLE_CLUSTER_MAX_GAP_MM = 8;

/** Strap overhang (mm) beyond the outermost cable edges on each side. */
export const TIE_WRAP_OVERHANG_MM = 1.5;

/** Maximum edge-to-anchor gap (mm) from a rack rail / vertical duct wall for a grounded single-wire anchor. */
export const RAIL_ANCHOR_REACH_MM = 6;

const ORTHO_EPS = 1e-3;
const CORRIDOR_X_TOL = 0.5;

export interface TieEligibleLeg {
  readonly legKey: string;
  readonly cableId: string;
  readonly category: CableCategory;
  readonly face: ViewFace;
  readonly odMm: number;
  readonly straightSegments: readonly StraightSegment[];
  readonly svgPathD?: string;
  readonly verticalCorridor?: VerticalCorridor;
  readonly startCorridor?: HorizontalCorridor;
  readonly endCorridor?: HorizontalCorridor;
}

export interface BundleTiesResult {
  readonly bundleTies: readonly BundleTie[];
  readonly tiePointsByLegKey: ReadonlyMap<string, readonly BundleTie[]>;
}

export interface SideTieEligibleLeg {
  readonly cableId: string;
  readonly category: CableCategory;
  readonly odMm: number;
  readonly straightSegments: readonly StraightSegment[];
  readonly corridorX?: number;
}

export interface SideLacingBarBand {
  readonly yTop: number;
  readonly yBottom: number;
  readonly anchorX: number;
}

export interface SideTrunkZone {
  readonly trunkFace: ViewFace;
  readonly pinchKind: "velcro" | "zip-tie";
  readonly minX: number;
  readonly maxX: number;
  readonly anchorXs: readonly number[];
  readonly lacingBarBands: readonly SideLacingBarBand[];
}

interface StationCrossing {
  readonly legKey: string;
  readonly cableId: string;
  readonly categoryGroup: CableTieCategoryGroup;
  readonly pos: number;
  readonly halfStroke: number;
  readonly segLo?: number;
  readonly segHi?: number;
}

interface ParsedPathSegment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

interface IndexedLegPath {
  readonly cableId: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly segments: readonly ParsedPathSegment[];
}

function parseSvgPathToSegments(d: string): readonly ParsedPathSegment[] {
  const tokens = d.match(/[MmLlHhVvQqCcAaZz]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return [];

  const segments: ParsedPathSegment[] = [];
  let cmd = "";
  let x = 0;
  let y = 0;
  let i = 0;

  const nextNum = (): number => {
    const val = Number(tokens[i]);
    i += 1;
    return Number.isFinite(val) ? val : 0;
  };

  const pushSeg = (x1: number, y1: number, x2: number, y2: number): void => {
    segments.push({
      x1,
      y1,
      x2,
      y2,
      minX: Math.min(x1, x2),
      maxX: Math.max(x1, x2),
      minY: Math.min(y1, y2),
      maxY: Math.max(y1, y2),
    });
  };

  const pushArc = (
    x1: number,
    y1: number,
    rx: number,
    ry: number,
    largeArc: number,
    sweep: number,
    x2: number,
    y2: number,
  ): void => {
    if (rx <= 0 || ry <= 0) {
      pushSeg(x1, y1, x2, y2);
      return;
    }
    const x1p = (x1 - x2) / 2;
    const y1p = (y1 - y2) / 2;
    const d2 = x1p * x1p + y1p * y1p;
    if (d2 < 1e-9) return;
    const r = Math.max(rx, Math.sqrt(d2));
    const sign = largeArc === sweep ? -1 : 1;
    const c = sign * Math.sqrt(Math.max(0, (r * r - d2) / d2));
    const cx = (x1 + x2) / 2 + c * y1p;
    const cy = (y1 + y2) / 2 - c * x1p;
    const a1 = Math.atan2(y1 - cy, x1 - cx);
    const a2 = Math.atan2(y2 - cy, x2 - cx);
    let da = a2 - a1;
    if (sweep && da < 0) da += 2 * Math.PI;
    if (!sweep && da > 0) da -= 2 * Math.PI;
    const steps = 32;
    let px = x1;
    let py = y1;
    for (let s = 1; s <= steps; s++) {
      const a = a1 + (da * s) / steps;
      const nx = cx + r * Math.cos(a);
      const ny = cy + r * Math.sin(a);
      pushSeg(px, py, nx, ny);
      px = nx;
      py = ny;
    }
  };

  while (i < tokens.length) {
    const tok = tokens[i] ?? "";
    if (/^[MmLlHhVvQqCcAaZz]$/.test(tok)) {
      cmd = tok;
      i += 1;
      continue;
    }
    if (cmd === "M" || cmd === "m") {
      x = cmd === "m" ? x + nextNum() : nextNum();
      y = cmd === "m" ? y + nextNum() : nextNum();
      cmd = cmd === "m" ? "l" : "L";
    } else if (cmd === "L" || cmd === "l") {
      const nx = cmd === "l" ? x + nextNum() : nextNum();
      const ny = cmd === "l" ? y + nextNum() : nextNum();
      pushSeg(x, y, nx, ny);
      x = nx;
      y = ny;
    } else if (cmd === "H" || cmd === "h") {
      const nx = cmd === "h" ? x + nextNum() : nextNum();
      pushSeg(x, y, nx, y);
      x = nx;
    } else if (cmd === "V" || cmd === "v") {
      const ny = cmd === "v" ? y + nextNum() : nextNum();
      pushSeg(x, y, x, ny);
      y = ny;
    } else if (cmd === "A" || cmd === "a") {
      const rx = nextNum();
      const ry = nextNum();
      nextNum();
      const la = nextNum();
      const sw = nextNum();
      const nx = cmd === "a" ? x + nextNum() : nextNum();
      const ny = cmd === "a" ? y + nextNum() : nextNum();
      pushArc(x, y, rx, ry, la, sw, nx, ny);
      x = nx;
      y = ny;
    } else if (cmd === "Q" || cmd === "q") {
      nextNum();
      nextNum();
      const nx = cmd === "q" ? x + nextNum() : nextNum();
      const ny = cmd === "q" ? y + nextNum() : nextNum();
      pushSeg(x, y, nx, ny);
      x = nx;
      y = ny;
    } else if (cmd === "C" || cmd === "c") {
      nextNum();
      nextNum();
      nextNum();
      nextNum();
      const nx = cmd === "c" ? x + nextNum() : nextNum();
      const ny = cmd === "c" ? y + nextNum() : nextNum();
      pushSeg(x, y, nx, ny);
      x = nx;
      y = ny;
    } else {
      i += 1;
    }
  }
  return segments;
}

/**
 * Sample all X coordinates where an SVG path (straight segments and circular/elliptical arcs)
 * crosses horizontal line `y = targetY`. Used to avoid placing bundle straps across
 * non-member cables' curved bends or hairpin turnarounds.
 */
export function sampleSvgPathCrossingsAtY(d: string, targetY: number): readonly number[] {
  if (!Number.isFinite(targetY)) return [];
  const segments = parseSvgPathToSegments(d);
  const xs: number[] = [];
  for (const seg of segments) {
    if (targetY < seg.minY - 0.05 || targetY > seg.maxY + 0.05) continue;
    if (Math.abs(seg.y2 - seg.y1) < 1e-6) {
      xs.push(seg.x1, seg.x2);
    } else {
      const t = Math.max(0, Math.min(1, (targetY - seg.y1) / (seg.y2 - seg.y1)));
      xs.push(seg.x1 + t * (seg.x2 - seg.x1));
    }
  }
  return xs;
}

function buildIndexedFacePaths(faceLegs: readonly TieEligibleLeg[]): readonly IndexedLegPath[] {
  const indexed: IndexedLegPath[] = [];
  for (const leg of faceLegs) {
    if (!leg.svgPathD) continue;
    const segments = parseSvgPathToSegments(leg.svgPathD);
    if (segments.length === 0) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const seg of segments) {
      if (seg.minX < minX) minX = seg.minX;
      if (seg.maxX > maxX) maxX = seg.maxX;
      if (seg.minY < minY) minY = seg.minY;
      if (seg.maxY > maxY) maxY = seg.maxY;
    }
    indexed.push({ cableId: leg.cableId, minX, maxX, minY, maxY, segments });
  }
  return indexed;
}

function filterIndexedPathsForCorridor(
  indexedFacePaths: readonly IndexedLegPath[],
  corridorMinX: number,
  corridorMaxX: number,
): readonly IndexedLegPath[] {
  const xLo = corridorMinX - TIE_WRAP_OVERHANG_MM - 1;
  const xHi = corridorMaxX + TIE_WRAP_OVERHANG_MM + 1;
  const filtered: IndexedLegPath[] = [];
  for (const leg of indexedFacePaths) {
    if (leg.maxX < xLo || leg.minX > xHi) continue;
    const segs: ParsedPathSegment[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const seg of leg.segments) {
      if (seg.maxX < xLo || seg.minX > xHi) continue;
      segs.push(seg);
      if (seg.minX < minX) minX = seg.minX;
      if (seg.maxX > maxX) maxX = seg.maxX;
      if (seg.minY < minY) minY = seg.minY;
      if (seg.maxY > maxY) maxY = seg.maxY;
    }
    if (segs.length > 0) {
      filtered.push({ cableId: leg.cableId, minX, maxX, minY, maxY, segments: segs });
    }
  }
  return filtered;
}

function hasNonMemberCrossingAtY(
  corridorPaths: readonly IndexedLegPath[],
  memberIds: ReadonlySet<string>,
  xMin: number,
  xMax: number,
  y: number,
): boolean {
  const xLo = xMin - 0.25;
  const xHi = xMax + 0.25;
  for (const leg of corridorPaths) {
    if (memberIds.has(leg.cableId)) continue;
    if (xHi < leg.minX || xLo > leg.maxX || y < leg.minY - 0.05 || y > leg.maxY + 0.05) {
      continue;
    }
    for (const seg of leg.segments) {
      if (xHi < seg.minX || xLo > seg.maxX || y < seg.minY - 0.05 || y > seg.maxY + 0.05) {
        continue;
      }
      if (Math.abs(seg.y2 - seg.y1) < 1e-6) {
        if ((seg.x1 >= xLo && seg.x1 <= xHi) || (seg.x2 >= xLo && seg.x2 <= xHi)) {
          return true;
        }
      } else {
        const t = Math.max(0, Math.min(1, (y - seg.y1) / (seg.y2 - seg.y1)));
        const cx = seg.x1 + t * (seg.x2 - seg.x1);
        if (cx >= xLo && cx <= xHi) {
          return true;
        }
      }
    }
  }
  return false;
}

function resolveClearVerticalStationY(
  stationY: number,
  cluster: readonly StationCrossing[],
  xMin: number,
  xMax: number,
  corridorPaths: readonly IndexedLegPath[],
): number {
  const memberIds = new Set(cluster.map((c) => c.cableId));
  if (!hasNonMemberCrossingAtY(corridorPaths, memberIds, xMin, xMax, stationY)) {
    return stationY;
  }
  let commonLo = -Infinity;
  let commonHi = Infinity;
  for (const c of cluster) {
    if (c.segLo !== undefined) commonLo = Math.max(commonLo, c.segLo + 1.5);
    if (c.segHi !== undefined) commonHi = Math.min(commonHi, c.segHi - 1.5);
  }
  if (!(commonLo <= commonHi)) {
    return stationY;
  }
  for (let delta = 2; delta <= 44; delta += 2) {
    for (const candidate of [round2(stationY + delta), round2(stationY - delta)]) {
      if (candidate < commonLo || candidate > commonHi) continue;
      if (!hasNonMemberCrossingAtY(corridorPaths, memberIds, xMin, xMax, candidate)) {
        return candidate;
      }
    }
  }
  return stationY;
}

interface HorizontalTieBand {
  readonly id: string;
  readonly face: ViewFace;
  readonly yTop: number;
  readonly yBottom: number;
  readonly pinchKind: "velcro" | "zip-tie";
  readonly isLacingBar: boolean;
}

function toCategoryGroup(category: CableCategory): CableTieCategoryGroup {
  return category === "power" ? "power" : "data";
}

function round2(n: number): number {
  const val = Math.round(n * 100) / 100;
  return Object.is(val, -0) ? 0 : val;
}

function computeVerticalStations(uTotal: number, totalHeightMm: number): readonly number[] {
  if (uTotal <= 2) {
    return [round2(totalHeightMm / 2)];
  }
  const stations: number[] = [];
  for (let u = 2; u <= uTotal - 1; u += VERTICAL_STATION_STEP_U) {
    const yMid = uToTopYMm(uTotal, u, 1) + U_HEIGHT_MM / 2;
    stations.push(round2(yMid));
  }
  return stations.sort((a, b) => a - b);
}

function computeHorizontalStations(layout: RackLayout): readonly number[] {
  const midX = layout.panelLeftX + PANEL_WIDTH_MM / 2;
  const minX = layout.panelLeftX + 24;
  const maxX = layout.panelRightX - 24;
  if (!Number.isFinite(midX) || !Number.isFinite(minX) || !Number.isFinite(maxX)) {
    return [];
  }
  const stations: number[] = [round2(midX)];
  for (let offset = HORIZONTAL_STATION_STEP_MM; ; offset += HORIZONTAL_STATION_STEP_MM) {
    const left = midX - offset;
    const right = midX + offset;
    if (left < minX && right > maxX) {
      break;
    }
    if (left >= minX) {
      stations.push(round2(left));
    }
    if (right <= maxX) {
      stations.push(round2(right));
    }
  }
  return stations.sort((a, b) => a - b);
}

function clusterCrossings(crossings: readonly StationCrossing[]): readonly StationCrossing[][] {
  if (crossings.length === 0) {
    return [];
  }
  const sorted = crossings
    .slice()
    .sort((a, b) => a.pos - b.pos || (a.cableId < b.cableId ? -1 : a.cableId > b.cableId ? 1 : 0));

  const clusters: StationCrossing[][] = [];
  let current: StationCrossing[] = [sorted[0] as StationCrossing];

  for (let i = 1; i < sorted.length; i++) {
    const prev = current[current.length - 1] as StationCrossing;
    const curr = sorted[i] as StationCrossing;
    const edgeGap = curr.pos - curr.halfStroke - (prev.pos + prev.halfStroke);
    if (curr.categoryGroup !== prev.categoryGroup || edgeGap > BUNDLE_CLUSTER_MAX_GAP_MM) {
      clusters.push(current);
      current = [curr];
    } else {
      current.push(curr);
    }
  }
  clusters.push(current);
  return clusters;
}

function matchesFace(itemFace: ViewFace | "both" | undefined, target: ViewFace): boolean {
  return itemFace === undefined || itemFace === "both" || itemFace === target;
}

function lacingBarPinchKind(
  pinchItems: readonly CableManagementItem[],
  face: ViewFace,
  uStart: number,
  uHeight: number,
): "velcro" | "zip-tie" {
  const uEnd = uStart + uHeight - 1;
  for (const item of pinchItems) {
    if (!matchesFace(item.face, face)) continue;
    if (item.kind !== "zip-tie") continue;
    if (item.uStart !== undefined) {
      const h = item.uHeight ?? 1;
      const itemEnd = item.uStart + h - 1;
      if (item.uStart <= uEnd && uStart <= itemEnd) {
        return "zip-tie";
      }
    } else if (item.side === undefined) {
      return "zip-tie";
    }
  }
  return "velcro";
}

function collectHorizontalBands(
  layout: RackLayout,
  legs: readonly TieEligibleLeg[],
): readonly HorizontalTieBand[] {
  const bands: HorizontalTieBand[] = [];
  const faces: readonly ViewFace[] = ["front", "rear"];

  // 1. Lacing bars act as tie-down bands on their mounted face and U range.
  //    Merge overlapping/adjacent lacing-bar intervals per face to prevent duplicate tie amplification.
  const rawLacingByFace = new Map<ViewFace, HorizontalTieBand[]>();
  for (const item of layout.rack.hardware) {
    if (item.kind !== "lacing-bar") continue;
    const uStart = item.uStart;
    const uHeight = item.uHeight ?? 1;
    if (
      uStart === undefined ||
      !Number.isInteger(uStart) ||
      !Number.isInteger(uHeight) ||
      uStart < 1 ||
      uHeight < 1 ||
      uStart + uHeight - 1 > layout.rack.uTotal
    ) {
      continue;
    }
    const yTop = uToTopYMm(layout.rack.uTotal, uStart, uHeight);
    const yBottom = yTop + uHeight * U_HEIGHT_MM;
    for (const face of faces) {
      if (!matchesFace(item.face, face)) continue;
      const list = rawLacingByFace.get(face) ?? [];
      list.push({
        id: `lacing:${item.id}:${face}`,
        face,
        yTop,
        yBottom,
        pinchKind: lacingBarPinchKind(layout.pinchItems, face, uStart, uHeight),
        isLacingBar: true,
      });
      rawLacingByFace.set(face, list);
    }
  }

  for (const faceBands of rawLacingByFace.values()) {
    faceBands.sort((a, b) => a.yTop - b.yTop || a.yBottom - b.yBottom);
    for (const band of faceBands) {
      const prev = bands[bands.length - 1];
      if (prev?.isLacingBar && prev.face === band.face && band.yTop <= prev.yBottom + 0.5) {
        bands[bands.length - 1] = {
          ...prev,
          yBottom: Math.max(prev.yBottom, band.yBottom),
          pinchKind:
            prev.pinchKind === "zip-tie" || band.pinchKind === "zip-tie" ? "zip-tie" : "velcro",
        };
      } else {
        bands.push(band);
      }
    }
  }

  // 2. Pinched horizontal corridors (finger-duct, d-ring, seam) not already inside a lacing bar.
  const seenCorridors = new Set<string>();
  const maybeAddCorridor = (corridor: HorizontalCorridor | undefined): void => {
    if (!corridor?.pinchKind) return;
    const key = `${corridor.face}:${corridor.id}`;
    if (seenCorridors.has(key)) return;
    seenCorridors.add(key);

    const overlapsLacingBar = bands.some(
      (b) =>
        b.isLacingBar &&
        b.face === corridor.face &&
        corridor.centerY >= b.yTop - 0.5 &&
        corridor.centerY <= b.yBottom + 0.5,
    );
    if (overlapsLacingBar) return;

    bands.push({
      id: `hcorr:${key}`,
      face: corridor.face,
      yTop: corridor.centerY - U_HEIGHT_MM / 2,
      yBottom: corridor.centerY + U_HEIGHT_MM / 2,
      pinchKind: corridor.pinchKind,
      isLacingBar: false,
    });
  };

  for (const leg of legs) {
    maybeAddCorridor(leg.startCorridor);
    maybeAddCorridor(leg.endCorridor);
  }

  return bands;
}

function findVerticalAnchorX(
  xMm: number,
  halfStroke: number,
  corridor: VerticalCorridor,
  layout: RackLayout,
): number | undefined {
  const railEdgeX = corridor.side === "left" ? layout.panelLeftX : layout.panelRightX;
  const railEdgeGap = Math.max(0, Math.abs(xMm - railEdgeX) - halfStroke);
  if (railEdgeGap <= RAIL_ANCHOR_REACH_MM) {
    return railEdgeX;
  }
  const hasVerticalDuct = layout.rack.hardware.some(
    (item) =>
      item.kind === "vertical-duct" &&
      matchesFace(item.face, corridor.face) &&
      (item.side === undefined || item.side === "both" || item.side === corridor.side),
  );
  if (hasVerticalDuct) {
    const ductInnerEdgeX =
      corridor.side === "left" ? layout.panelLeftX - 8 : layout.panelRightX + 8;
    const ductEdgeGap = Math.max(0, Math.abs(xMm - ductInnerEdgeX) - halfStroke);
    if (ductEdgeGap <= RAIL_ANCHOR_REACH_MM) {
      return ductInnerEdgeX;
    }
  }
  return undefined;
}

export function computeBundleTies(
  layout: RackLayout,
  legs: readonly TieEligibleLeg[],
  extraSlackTies: readonly BundleTie[] = [],
): BundleTiesResult {
  const bundleTies: BundleTie[] = [];
  const tiePointsByLegKey = new Map<string, BundleTie[]>();
  const seenTieKeys = new Set<string>();

  const recordTie = (tie: BundleTie, legKeys: readonly string[]): void => {
    const dedupeKey = `${tie.face}:${tie.orientation}:${tie.xMm}:${tie.yMm}:${tie.categoryGroup}`;
    if (seenTieKeys.has(dedupeKey)) {
      return;
    }
    seenTieKeys.add(dedupeKey);
    bundleTies.push(tie);
    for (const legKey of legKeys) {
      const list = tiePointsByLegKey.get(legKey) ?? [];
      list.push(tie);
      tiePointsByLegKey.set(legKey, list);
    }
  };

  // --- 1. Vertical corridors (horizontal straps wrapping vertical bundles) ---
  const verticalStations = computeVerticalStations(layout.rack.uTotal, layout.totalHeightMm);
  const indexedPathsByFace = new Map<ViewFace, readonly IndexedLegPath[]>();
  const seenPreNudgeKeys = new Set<string>();

  for (const corridor of layout.verticalCorridors.values()) {
    if (!corridor.pinchKind) {
      continue;
    }
    const faceLegs = legs.filter((leg) => leg.face === corridor.face);
    if (faceLegs.length === 0) {
      continue;
    }
    let indexedFacePaths = indexedPathsByFace.get(corridor.face);
    if (!indexedFacePaths) {
      indexedFacePaths = buildIndexedFacePaths(faceLegs);
      indexedPathsByFace.set(corridor.face, indexedFacePaths);
    }
    const corridorPaths = filterIndexedPathsForCorridor(
      indexedFacePaths,
      corridor.minX,
      corridor.maxX,
    );

    for (const stationY of verticalStations) {
      const crossingsByCable = new Map<string, StationCrossing>();

      for (const leg of faceLegs) {
        if (crossingsByCable.has(leg.cableId)) continue;
        const halfStroke = cableStrokeWidthMm(leg.odMm) / 2;

        for (const seg of leg.straightSegments) {
          if (
            !Number.isFinite(seg.x1) ||
            !Number.isFinite(seg.y1) ||
            !Number.isFinite(seg.x2) ||
            !Number.isFinite(seg.y2)
          ) {
            continue;
          }
          if (Math.abs(seg.x1 - seg.x2) > ORTHO_EPS) continue;
          const x = (seg.x1 + seg.x2) / 2;
          if (x < corridor.minX - CORRIDOR_X_TOL || x > corridor.maxX + CORRIDOR_X_TOL) {
            continue;
          }
          const yLo = Math.min(seg.y1, seg.y2);
          const yHi = Math.max(seg.y1, seg.y2);
          if (stationY >= yLo + TIE_END_CLEARANCE_MM && stationY <= yHi - TIE_END_CLEARANCE_MM) {
            crossingsByCable.set(leg.cableId, {
              legKey: leg.legKey,
              cableId: leg.cableId,
              categoryGroup: toCategoryGroup(leg.category),
              pos: x,
              halfStroke,
              segLo: yLo,
              segHi: yHi,
            });
            break;
          }
        }
      }

      if (crossingsByCable.size === 0) continue;

      for (const cluster of clusterCrossings([...crossingsByCable.values()])) {
        const categoryGroup = (cluster[0] as StationCrossing).categoryGroup;
        if (cluster.length >= 2) {
          const minEdge = Math.min(...cluster.map((c) => c.pos - c.halfStroke));
          const maxEdge = Math.max(...cluster.map((c) => c.pos + c.halfStroke));
          const spanMm = round2(maxEdge - minEdge + 2 * TIE_WRAP_OVERHANG_MM);
          const xMm = round2((minEdge + maxEdge) / 2);
          const preNudgeKey = `${corridor.face}:horizontal:${xMm}:${stationY}:${categoryGroup}`;
          if (seenTieKeys.has(preNudgeKey) || seenPreNudgeKeys.has(preNudgeKey)) {
            continue;
          }
          seenPreNudgeKeys.add(preNudgeKey);
          const clearY = resolveClearVerticalStationY(
            stationY,
            cluster,
            xMm - spanMm / 2,
            xMm + spanMm / 2,
            corridorPaths,
          );
          recordTie(
            {
              kind: corridor.pinchKind,
              orientation: "horizontal",
              xMm,
              yMm: clearY,
              spanMm,
              face: corridor.face,
              side: corridor.side,
              categoryGroup,
              cableIds: cluster.map((c) => c.cableId),
              anchored: false,
            },
            cluster.map((c) => c.legKey),
          );
        } else {
          const solo = cluster[0] as StationCrossing;
          const anchorX = findVerticalAnchorX(solo.pos, solo.halfStroke, corridor, layout);
          if (anchorX !== undefined) {
            const minX = Math.min(solo.pos - solo.halfStroke - TIE_WRAP_OVERHANG_MM, anchorX - 1.5);
            const maxX = Math.max(solo.pos + solo.halfStroke + TIE_WRAP_OVERHANG_MM, anchorX + 1.5);
            const spanMm = round2(Math.max(8, maxX - minX));
            const xMm = round2((minX + maxX) / 2);
            recordTie(
              {
                kind: corridor.pinchKind,
                orientation: "horizontal",
                xMm,
                yMm: stationY,
                spanMm,
                face: corridor.face,
                side: corridor.side,
                categoryGroup,
                cableIds: [solo.cableId],
                anchored: true,
                anchorKind: "rail",
              },
              [solo.legKey],
            );
          }
        }
      }
    }
  }

  // --- 2. Horizontal corridors & lacing bars (vertical straps wrapping horizontal bundles) ---
  const horizontalStations = computeHorizontalStations(layout);
  const horizontalBands = collectHorizontalBands(layout, legs);

  for (const band of horizontalBands) {
    const faceLegs = legs.filter((leg) => leg.face === band.face);
    if (faceLegs.length === 0) {
      continue;
    }

    for (const stationX of horizontalStations) {
      const crossingsByCable = new Map<string, StationCrossing>();

      for (const leg of faceLegs) {
        if (crossingsByCable.has(leg.cableId)) continue;
        const halfStroke = cableStrokeWidthMm(leg.odMm) / 2;

        for (const seg of leg.straightSegments) {
          if (
            !Number.isFinite(seg.x1) ||
            !Number.isFinite(seg.y1) ||
            !Number.isFinite(seg.x2) ||
            !Number.isFinite(seg.y2)
          ) {
            continue;
          }
          if (Math.abs(seg.y1 - seg.y2) > ORTHO_EPS) continue;
          const y = (seg.y1 + seg.y2) / 2;
          if (y < band.yTop - 0.5 || y > band.yBottom + 0.5) {
            continue;
          }
          const xLo = Math.min(seg.x1, seg.x2);
          const xHi = Math.max(seg.x1, seg.x2);
          if (stationX >= xLo + TIE_END_CLEARANCE_MM && stationX <= xHi - TIE_END_CLEARANCE_MM) {
            crossingsByCable.set(leg.cableId, {
              legKey: leg.legKey,
              cableId: leg.cableId,
              categoryGroup: toCategoryGroup(leg.category),
              pos: y,
              halfStroke,
            });
            break;
          }
        }
      }

      if (crossingsByCable.size === 0) continue;

      for (const cluster of clusterCrossings([...crossingsByCable.values()])) {
        const categoryGroup = (cluster[0] as StationCrossing).categoryGroup;
        if (cluster.length >= 2) {
          const minEdge = Math.min(...cluster.map((c) => c.pos - c.halfStroke));
          const maxEdge = Math.max(...cluster.map((c) => c.pos + c.halfStroke));
          const spanMm = round2(maxEdge - minEdge + 2 * TIE_WRAP_OVERHANG_MM);
          const yMm = round2((minEdge + maxEdge) / 2);
          recordTie(
            {
              kind: band.pinchKind,
              orientation: "vertical",
              xMm: stationX,
              yMm,
              spanMm,
              face: band.face,
              categoryGroup,
              cableIds: cluster.map((c) => c.cableId),
              anchored: false,
            },
            cluster.map((c) => c.legKey),
          );
        } else if (band.isLacingBar) {
          const solo = cluster[0] as StationCrossing;
          const spanMm = round2(Math.max(8, solo.halfStroke * 2 + 2 * TIE_WRAP_OVERHANG_MM));
          recordTie(
            {
              kind: band.pinchKind,
              orientation: "vertical",
              xMm: stationX,
              yMm: round2(solo.pos),
              spanMm,
              face: band.face,
              categoryGroup,
              cableIds: [solo.cableId],
              anchored: true,
              anchorKind: "lacing-bar",
            },
            [solo.legKey],
          );
        }
      }
    }
  }

  if (extraSlackTies.length > 0) {
    const legKeysByCableFace = new Map<string, string[]>();
    for (const leg of legs) {
      const k = `${leg.cableId}\0${leg.face}`;
      const list = legKeysByCableFace.get(k) ?? [];
      list.push(leg.legKey);
      legKeysByCableFace.set(k, list);
    }

    for (const rawTie of extraSlackTies) {
      if (
        !Number.isFinite(rawTie.xMm) ||
        !Number.isFinite(rawTie.yMm) ||
        !Number.isFinite(rawTie.spanMm) ||
        rawTie.spanMm <= 0
      ) {
        continue;
      }
      const normalizedTie: BundleTie = {
        ...rawTie,
        xMm: round2(rawTie.xMm),
        yMm: round2(rawTie.yMm),
        spanMm: round2(rawTie.spanMm),
      };
      const matchingLegKeys: string[] = [];
      for (const cableId of normalizedTie.cableIds) {
        const keys = legKeysByCableFace.get(`${cableId}\0${normalizedTie.face}`);
        if (keys) {
          matchingLegKeys.push(...keys);
        }
      }
      recordTie(normalizedTie, matchingLegKeys);
    }
  }

  return { bundleTies, tiePointsByLegKey };
}

function findSidePhysicalAnchor(
  cluster: readonly StationCrossing[],
  stationY: number,
  zone: SideTrunkZone,
): { readonly anchorX: number; readonly anchorKind: "rail" | "lacing-bar" } | undefined {
  let bestAnchorX: number | undefined;
  let bestGap = Infinity;
  let bestKind: "rail" | "lacing-bar" = "rail";

  for (const crossing of cluster) {
    for (const anchorX of zone.anchorXs) {
      const gap = Math.max(0, Math.abs(crossing.pos - anchorX) - crossing.halfStroke);
      if (gap <= RAIL_ANCHOR_REACH_MM && gap < bestGap) {
        bestGap = gap;
        bestAnchorX = anchorX;
        bestKind = "rail";
      }
    }
    for (const band of zone.lacingBarBands) {
      if (stationY < band.yTop - 0.5 || stationY > band.yBottom + 0.5) continue;
      const gap = Math.max(0, Math.abs(crossing.pos - band.anchorX) - crossing.halfStroke);
      if (gap <= RAIL_ANCHOR_REACH_MM && gap < bestGap) {
        bestGap = gap;
        bestAnchorX = band.anchorX;
        bestKind = "lacing-bar";
      }
    }
  }

  return bestAnchorX !== undefined ? { anchorX: bestAnchorX, anchorKind: bestKind } : undefined;
}

interface SideLegCrossing extends StationCrossing {
  readonly corridorX?: number;
}

function collectZoneCrossingsAtY(
  legs: readonly SideTieEligibleLeg[],
  zone: SideTrunkZone,
  stationY: number,
  clearanceMm: number,
): readonly SideLegCrossing[] {
  const crossings: SideLegCrossing[] = [];
  const seenCrossingPos = new Set<string>();

  for (const leg of legs) {
    const halfStroke = cableStrokeWidthMm(leg.odMm) / 2;
    const categoryGroup = toCategoryGroup(leg.category);

    for (const seg of leg.straightSegments) {
      if (
        !Number.isFinite(seg.x1) ||
        !Number.isFinite(seg.y1) ||
        !Number.isFinite(seg.x2) ||
        !Number.isFinite(seg.y2)
      ) {
        continue;
      }
      if (Math.abs(seg.x1 - seg.x2) > ORTHO_EPS) continue;
      const x = (seg.x1 + seg.x2) / 2;
      if (x < zone.minX - CORRIDOR_X_TOL || x > zone.maxX + CORRIDOR_X_TOL) {
        continue;
      }
      const yLo = Math.min(seg.y1, seg.y2);
      const yHi = Math.max(seg.y1, seg.y2);
      if (stationY < yLo + clearanceMm || stationY > yHi - clearanceMm) {
        continue;
      }
      const posKey = `${leg.cableId}:${round2(x)}`;
      if (seenCrossingPos.has(posKey)) continue;
      seenCrossingPos.add(posKey);
      crossings.push({
        legKey: leg.cableId,
        cableId: leg.cableId,
        categoryGroup,
        pos: x,
        halfStroke,
        ...(leg.corridorX !== undefined ? { corridorX: leg.corridorX } : {}),
      });
    }
  }

  return crossings;
}

function selectBestLegCrossing(
  candidates: readonly SideLegCrossing[],
  canonicalTie: BundleTie,
): SideLegCrossing | undefined {
  if (candidates.length === 0) return undefined;
  if (candidates.length === 1) return candidates[0];

  let best = candidates[0] as SideLegCrossing;
  let bestDist =
    best.corridorX !== undefined ? Math.abs(best.corridorX - canonicalTie.xMm) : Infinity;

  for (let i = 1; i < candidates.length; i++) {
    const cand = candidates[i] as SideLegCrossing;
    const dist =
      cand.corridorX !== undefined ? Math.abs(cand.corridorX - canonicalTie.xMm) : Infinity;
    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
    }
  }
  return best;
}

function projectCanonicalSideBundleTies(params: {
  readonly zones: readonly SideTrunkZone[];
  readonly legs: readonly SideTieEligibleLeg[];
  readonly canonicalTies: readonly BundleTie[];
  readonly side?: SideFace;
  readonly rackWidthMm?: number;
}): readonly BundleTie[] {
  const { zones, legs, canonicalTies, side, rackWidthMm } = params;
  const zoneByFace = new Map<ViewFace, SideTrunkZone>(zones.map((z) => [z.trunkFace, z]));
  const ties: BundleTie[] = [];
  const seenTieKeys = new Set<string>();

  for (const canonicalTie of canonicalTies) {
    if (canonicalTie.orientation !== "horizontal") continue;
    if (
      !Number.isFinite(canonicalTie.xMm) ||
      !Number.isFinite(canonicalTie.yMm) ||
      !Number.isFinite(canonicalTie.spanMm) ||
      canonicalTie.spanMm <= 0 ||
      canonicalTie.cableIds.length === 0
    ) {
      continue;
    }

    const tieSide: SideFace | undefined =
      canonicalTie.side ??
      (rackWidthMm !== undefined
        ? canonicalTie.xMm < rackWidthMm / 2
          ? "left"
          : "right"
        : undefined);
    if (side !== undefined && tieSide !== undefined && tieSide !== side) {
      continue;
    }

    const zone = zoneByFace.get(canonicalTie.face);
    if (!zone) continue;

    const stationY = round2(canonicalTie.yMm);
    const clearance = canonicalTie.anchored ? 1 : TIE_END_CLEARANCE_MM;
    const allCrossings = collectZoneCrossingsAtY(legs, zone, stationY, clearance);
    if (allCrossings.length === 0) continue;

    const matched: SideLegCrossing[] = [];
    for (const cableId of canonicalTie.cableIds) {
      const cableCrossings = allCrossings.filter((c) => c.cableId === cableId);
      const best = selectBestLegCrossing(cableCrossings, canonicalTie);
      if (best) {
        matched.push(best);
      }
    }

    if (canonicalTie.cableIds.length >= 2) {
      if (matched.length < 2) continue;
      const minEdge = Math.min(...matched.map((c) => c.pos - c.halfStroke));
      const maxEdge = Math.max(...matched.map((c) => c.pos + c.halfStroke));
      const spanMm = round2(maxEdge - minEdge + 2 * TIE_WRAP_OVERHANG_MM);
      const xMm = round2((minEdge + maxEdge) / 2);
      const dedupeKey = `${zone.trunkFace}:horizontal:${xMm}:${stationY}:${canonicalTie.categoryGroup}`;
      if (seenTieKeys.has(dedupeKey)) continue;
      seenTieKeys.add(dedupeKey);
      ties.push({
        kind: canonicalTie.kind,
        orientation: "horizontal",
        xMm,
        yMm: stationY,
        spanMm,
        face: zone.trunkFace,
        ...(tieSide !== undefined ? { side: tieSide } : {}),
        categoryGroup: canonicalTie.categoryGroup,
        cableIds: matched.map((c) => c.cableId),
        anchored: false,
      });
    } else if (canonicalTie.anchored && matched.length === 1) {
      const solo = matched[0] as SideLegCrossing;
      const otherCrossings = allCrossings.filter((c) => c !== solo);
      const anchor = findSidePhysicalAnchor([solo], stationY, zone);

      let xMm = round2(solo.pos);
      let spanMm = round2(Math.max(8, solo.halfStroke * 2 + 2 * TIE_WRAP_OVERHANG_MM));
      let anchorKind = canonicalTie.anchorKind ?? "rail";

      if (anchor) {
        const minX = Math.min(
          solo.pos - solo.halfStroke - TIE_WRAP_OVERHANG_MM,
          anchor.anchorX - 1.5,
        );
        const maxX = Math.max(
          solo.pos + solo.halfStroke + TIE_WRAP_OVERHANG_MM,
          anchor.anchorX + 1.5,
        );
        const crossesOther = otherCrossings.some(
          (other) => other.pos >= minX - 0.5 && other.pos <= maxX + 0.5,
        );
        if (!crossesOther) {
          spanMm = round2(Math.max(8, maxX - minX));
          xMm = round2((minX + maxX) / 2);
          anchorKind = anchor.anchorKind;
        }
      }

      if (xMm === round2(solo.pos)) {
        const nearestOtherDist = otherCrossings.reduce(
          (minDist, other) => Math.min(minDist, Math.abs(other.pos - solo.pos)),
          Infinity,
        );
        const halfSpan = spanMm / 2;
        if (nearestOtherDist <= halfSpan + 0.5) {
          const safeHalf = Math.max(solo.halfStroke + 0.8, nearestOtherDist - 0.8);
          spanMm = round2(safeHalf * 2);
        }
      }

      const dedupeKey = `${zone.trunkFace}:horizontal:${xMm}:${stationY}:${canonicalTie.categoryGroup}`;
      if (seenTieKeys.has(dedupeKey)) continue;
      seenTieKeys.add(dedupeKey);
      ties.push({
        kind: canonicalTie.kind,
        orientation: "horizontal",
        xMm,
        yMm: stationY,
        spanMm,
        face: zone.trunkFace,
        ...(tieSide !== undefined ? { side: tieSide } : {}),
        categoryGroup: canonicalTie.categoryGroup,
        cableIds: [solo.cableId],
        anchored: true,
        anchorKind,
      });
    }
  }

  return ties;
}

/**
 * Compute bundle-wide side-view ties from post-fillet straight vertical
 * segments of rendered side-view cables. When canonical front/rear `bundleTies`
 * are supplied, projects exact bundle and single-anchor memberships 1-to-1 onto
 * the corresponding side-view legs with zero orphan anchors.
 */
export function computeSideBundleTies(params: {
  readonly uTotal: number;
  readonly totalHeightMm: number;
  readonly zones: readonly SideTrunkZone[];
  readonly legs: readonly SideTieEligibleLeg[];
  readonly side?: SideFace;
  readonly rackWidthMm?: number;
  readonly canonicalTies?: readonly BundleTie[];
}): readonly BundleTie[] {
  const { uTotal, totalHeightMm, zones, legs, side, rackWidthMm, canonicalTies } = params;
  if (zones.length === 0 || legs.length === 0) {
    return [];
  }

  if (canonicalTies !== undefined) {
    return projectCanonicalSideBundleTies({
      zones,
      legs,
      canonicalTies,
      ...(side !== undefined ? { side } : {}),
      ...(rackWidthMm !== undefined ? { rackWidthMm } : {}),
    });
  }

  const verticalStations = computeVerticalStations(uTotal, totalHeightMm);
  const ties: BundleTie[] = [];
  const seenTieKeys = new Set<string>();

  for (const zone of zones) {
    for (const stationY of verticalStations) {
      if (!Number.isFinite(stationY)) continue;
      const crossings = collectZoneCrossingsAtY(legs, zone, stationY, TIE_END_CLEARANCE_MM);
      if (crossings.length === 0) continue;

      for (const cluster of clusterCrossings(crossings)) {
        const categoryGroup = (cluster[0] as StationCrossing).categoryGroup;
        const distinctCableIds = [...new Set(cluster.map((c) => c.cableId))];

        if (distinctCableIds.length >= 2) {
          const minEdge = Math.min(...cluster.map((c) => c.pos - c.halfStroke));
          const maxEdge = Math.max(...cluster.map((c) => c.pos + c.halfStroke));
          const spanMm = round2(maxEdge - minEdge + 2 * TIE_WRAP_OVERHANG_MM);
          const xMm = round2((minEdge + maxEdge) / 2);
          const dedupeKey = `${zone.trunkFace}:horizontal:${xMm}:${stationY}:${categoryGroup}`;
          if (seenTieKeys.has(dedupeKey)) continue;
          seenTieKeys.add(dedupeKey);
          ties.push({
            kind: zone.pinchKind,
            orientation: "horizontal",
            xMm,
            yMm: stationY,
            spanMm,
            face: zone.trunkFace,
            categoryGroup,
            cableIds: distinctCableIds,
            anchored: false,
          });
        } else {
          const anchor = findSidePhysicalAnchor(cluster, stationY, zone);
          if (!anchor) continue;
          const minX = Math.min(
            ...cluster.map((c) => c.pos - c.halfStroke - TIE_WRAP_OVERHANG_MM),
            anchor.anchorX - 1.5,
          );
          const maxX = Math.max(
            ...cluster.map((c) => c.pos + c.halfStroke + TIE_WRAP_OVERHANG_MM),
            anchor.anchorX + 1.5,
          );
          const spanMm = round2(Math.max(8, maxX - minX));
          const xMm = round2((minX + maxX) / 2);
          const dedupeKey = `${zone.trunkFace}:horizontal:${xMm}:${stationY}:${categoryGroup}`;
          if (seenTieKeys.has(dedupeKey)) continue;
          seenTieKeys.add(dedupeKey);
          ties.push({
            kind: zone.pinchKind,
            orientation: "horizontal",
            xMm,
            yMm: stationY,
            spanMm,
            face: zone.trunkFace,
            categoryGroup,
            cableIds: distinctCableIds,
            anchored: true,
            anchorKind: anchor.anchorKind,
          });
        }
      }
    }
  }

  return ties;
}
