import type { ResolvedRackEnclosure } from "../registry/rack-models.js";
import { MAX_CABINET_ENTRIES, U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type {
  CabinetCableEntrySpec,
  CabinetEntryEdge,
  CabinetEntryKind,
  CabinetEntryPurpose,
  CableCategory,
  CableSpec,
  Diagnostic,
  ExternalEndpointSpec,
  ExternalExitEdge,
  ExternalExitMarker,
  ResolvedPort,
  ViewFace,
} from "../types.js";
import { preferredVerticalSide, selectVerticalCorridor } from "./corridors.js";
import type { Point2D } from "./fillets.js";
import type { RackLayout, VerticalSide } from "./geometry.js";

const DEFAULT_ENTRY_AREA_MM2 = 2400;
const BADGE_GAP_MM = 6;
const TOP_BADGE_Y_MM = -11;
const BOTTOM_BADGE_OFFSET_Y_MM = 11;
const SIDE_BADGE_OFFSET_X_MM = 12;
const SIDE_BADGE_HALF_HEIGHT_MM = 9;

export interface ResolvedCabinetEntry {
  readonly spec: CabinetCableEntrySpec;
  readonly id: string;
  readonly edge: CabinetEntryEdge;
  readonly kind: CabinetEntryKind;
  readonly side: VerticalSide;
  readonly face: ViewFace | "both";
  readonly purpose: CabinetEntryPurpose;
  readonly widthMm: number;
  readonly areaMm2: number;
  readonly centerX: number;
  readonly minX: number;
  readonly maxX: number;
  readonly centerY: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface CabinetEntrySelection {
  readonly entry?: ResolvedCabinetEntry;
  readonly exitEdge: ExternalExitEdge;
  readonly targetFace: ViewFace;
  readonly side: VerticalSide;
  readonly diagnostics: readonly Diagnostic[];
}

export interface ExternalEntryAllocationRequest {
  readonly cableId: string;
  readonly entry?: ResolvedCabinetEntry;
  readonly exitEdge: ExternalExitEdge;
  readonly face: ViewFace;
  readonly side: VerticalSide;
  readonly odMm: number;
  readonly anchorY: number;
}

export interface ExternalBadgeInput {
  readonly cableId: string;
  readonly face: ViewFace;
  readonly marker: ExternalExitMarker;
}

function round2(n: number): number {
  const val = Math.round(n * 100) / 100;
  return Object.is(val, -0) ? 0 : val;
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return Math.min(Math.max(v, lo), hi);
}

function defaultEntryWidthMm(layout: RackLayout): number {
  const cap = layout.rack.widthMm >= 800 ? 72 : 44;
  return Math.max(16, Math.min(layout.sideWidthMm - 8, cap));
}

function isValidU(uTotal: number, uStart: number | undefined): uStart is number {
  return uStart !== undefined && Number.isInteger(uStart) && uStart >= 1 && uStart <= uTotal;
}

export function resolveCabinetEntries(
  layout: RackLayout,
  enclosure: ResolvedRackEnclosure,
): readonly ResolvedCabinetEntry[] {
  const raw = enclosure.cableEntries.slice(0, MAX_CABINET_ENTRIES);
  const resolved: ResolvedCabinetEntry[] = [];

  for (const spec of raw) {
    const purpose: CabinetEntryPurpose = spec.purpose ?? "any";
    const kind: CabinetEntryKind =
      spec.kind ?? (spec.edge === "top" || spec.edge === "bottom" ? "brush" : "grommet");
    const side: VerticalSide =
      spec.side ??
      (spec.edge === "left"
        ? "left"
        : spec.edge === "right"
          ? "right"
          : purpose === "power"
            ? layout.pduSide
            : layout.dataSide);
    const face: ViewFace | "both" = spec.face ?? (purpose === "power" ? "rear" : "both");
    const widthMm =
      spec.widthMm !== undefined && Number.isFinite(spec.widthMm) && spec.widthMm > 0
        ? clamp(spec.widthMm, 8, layout.rack.widthMm)
        : defaultEntryWidthMm(layout);
    const areaMm2 =
      spec.areaMm2 !== undefined && Number.isFinite(spec.areaMm2) && spec.areaMm2 > 0
        ? spec.areaMm2
        : DEFAULT_ENTRY_AREA_MM2;

    if (spec.edge === "left" || spec.edge === "right") {
      const centerX = spec.edge === "left" ? 0 : layout.rack.widthMm;
      const centerY = isValidU(layout.rack.uTotal, spec.uStart)
        ? uToTopYMm(layout.rack.uTotal, spec.uStart, 1) + U_HEIGHT_MM / 2
        : layout.totalHeightMm / 2;
      const halfH = Math.min(widthMm / 2, Math.max(4, U_HEIGHT_MM / 2 - 4));
      resolved.push({
        spec,
        id: spec.id,
        edge: spec.edge,
        kind,
        side,
        face,
        purpose,
        widthMm,
        areaMm2,
        centerX,
        minX: centerX,
        maxX: centerX,
        centerY: round2(centerY),
        minY: round2(clamp(centerY - halfH, 4, layout.totalHeightMm - 4)),
        maxY: round2(clamp(centerY + halfH, 4, layout.totalHeightMm - 4)),
      });
      continue;
    }

    const refFace: ViewFace = face === "rear" ? "rear" : "front";
    const vCorridor = selectVerticalCorridor(layout, refFace, side);
    const maxHalfW = Math.max(2, (vCorridor.maxX - vCorridor.minX) / 2);
    const halfW = Math.min(widthMm / 2, maxHalfW);
    const centerX = round2(vCorridor.centerX);
    const centerY =
      spec.edge === "top"
        ? 0
        : spec.edge === "rear" && isValidU(layout.rack.uTotal, spec.uStart)
          ? round2(uToTopYMm(layout.rack.uTotal, spec.uStart, 1) + U_HEIGHT_MM / 2)
          : layout.totalHeightMm;

    resolved.push({
      spec,
      id: spec.id,
      edge: spec.edge,
      kind,
      side,
      face,
      purpose,
      widthMm,
      areaMm2,
      centerX,
      minX: round2(centerX - halfW),
      maxX: round2(centerX + halfW),
      centerY,
      minY: centerY,
      maxY: centerY,
    });
  }

  return resolved;
}

function isPanelSolidForEdge(edge: ExternalExitEdge, enclosure: ResolvedRackEnclosure): boolean {
  switch (edge) {
    case "top":
      return enclosure.topPanel.material === "solid";
    case "left":
      return enclosure.leftPanel.material === "solid";
    case "right":
      return enclosure.rightPanel.material === "solid";
    case "bottom":
    case "rear":
      return false;
  }
}

export function selectCabinetEntry(params: {
  readonly cable: CableSpec;
  readonly extSpec: ExternalEndpointSpec;
  readonly category: CableCategory;
  readonly rackPort: ResolvedPort;
  readonly defaultExitEdge: ExternalExitEdge;
  readonly entries: readonly ResolvedCabinetEntry[];
  readonly enclosure: ResolvedRackEnclosure;
  readonly layout: RackLayout;
}): CabinetEntrySelection {
  const { cable, extSpec, category, rackPort, defaultExitEdge, entries, enclosure, layout } =
    params;
  const diagnostics: Diagnostic[] = [];
  const preferredSide = preferredVerticalSide(category, layout);
  const desiredPurpose: Exclude<CabinetEntryPurpose, "any"> =
    category === "power" ? "power" : "data";

  const posFields = {
    ...(cable.line !== undefined ? { line: cable.line } : {}),
    ...(cable.column !== undefined ? { column: cable.column } : {}),
  };

  if (extSpec.entryId !== undefined) {
    const explicit = entries.find((e) => e.id === extSpec.entryId);
    if (explicit) {
      const isMismatch =
        (desiredPurpose === "power" && explicit.purpose === "data") ||
        (desiredPurpose === "data" && explicit.purpose === "power");
      if (isMismatch) {
        diagnostics.push({
          severity: "warning",
          code: "POWER_DATA_ENTRY_MISMATCH",
          message: `Cable "${cable.id}" (${category}) targets cabinet entry "${explicit.id}" reserved for "${explicit.purpose}".`,
          cableId: cable.id,
          location: {
            xMm: explicit.centerX,
            yMm: explicit.centerY,
            face: explicit.face === "both" ? rackPort.face : explicit.face,
          },
          ...posFields,
        });
      }
      return {
        entry: explicit,
        exitEdge: explicit.edge,
        targetFace: explicit.face === "both" ? rackPort.face : explicit.face,
        side: explicit.side,
        diagnostics,
      };
    }

    diagnostics.push({
      severity: "error",
      code: "UNKNOWN_CABLE_ENTRY",
      message: `Cable "${cable.id}" references unknown cabinet entry "${extSpec.entryId}".`,
      cableId: cable.id,
      location: { xMm: rackPort.xMm, yMm: rackPort.yMm, face: rackPort.face },
      ...posFields,
    });
  }

  const exitEdge: ExternalExitEdge = extSpec.exit ?? defaultExitEdge;
  const onEdge = entries.filter((e) => e.edge === exitEdge);

  const pickBest = (
    predicate: (e: ResolvedCabinetEntry) => boolean,
  ): ResolvedCabinetEntry | undefined => {
    const matches = onEdge.filter(predicate);
    if (matches.length === 0) return undefined;
    return (
      matches.find(
        (e) => e.side === preferredSide && (e.face === "both" || e.face === rackPort.face),
      ) ??
      matches.find((e) => e.side === preferredSide) ??
      matches.find((e) => e.face === "both" || e.face === rackPort.face) ??
      matches[0]
    );
  };

  const matched =
    pickBest((e) => e.purpose === desiredPurpose) ?? pickBest((e) => e.purpose === "any");

  if (matched) {
    return {
      entry: matched,
      exitEdge: matched.edge,
      targetFace: matched.face === "both" ? rackPort.face : matched.face,
      side: matched.side,
      diagnostics,
    };
  }

  if (isPanelSolidForEdge(exitEdge, enclosure)) {
    diagnostics.push({
      severity: "warning",
      code: "ENCLOSURE_ENTRY_BLOCKED",
      message: `External cable "${cable.id}" exits through solid "${exitEdge}" enclosure panel with no declared cable entry opening.`,
      cableId: cable.id,
      location: { xMm: rackPort.xMm, yMm: rackPort.yMm, face: rackPort.face },
      ...posFields,
    });
  }

  return {
    exitEdge,
    targetFace: rackPort.face,
    side: preferredSide,
    diagnostics,
  };
}

function spreadValues(
  items: readonly ExternalEntryAllocationRequest[],
  center: number,
  lo: number,
  hi: number,
): readonly number[] {
  if (items.length === 1) {
    return [round2(clamp(center, lo, hi))];
  }
  const widths = items.map((item) => Math.max(4, Math.min(14, item.odMm + 2)));
  const totalSpan =
    widths.reduce((sum, w) => sum + w, 0) -
    ((widths[0] ?? 0) + (widths[widths.length - 1] ?? 0)) / 2;
  const available = Math.max(0, hi - lo);
  const scale = totalSpan > available && totalSpan > 0 ? available / totalSpan : 1;

  const positions: number[] = [];
  let cursor = 0;
  for (let i = 0; i < items.length; i++) {
    if (i > 0) {
      const step = (((widths[i - 1] ?? 6) + (widths[i] ?? 6)) / 2) * scale;
      cursor += step;
    }
    positions.push(cursor);
  }
  const mid = (positions[positions.length - 1] ?? 0) / 2;
  return positions.map((p) => round2(clamp(center + (p - mid), lo, hi)));
}

/**
 * Allocates distinct, deterministic entry contact coordinates for all external cables
 * sharing a cabinet entry opening or virtual edge channel.
 */
export function allocateEntryPoints(
  requests: readonly ExternalEntryAllocationRequest[],
  layout: RackLayout,
): ReadonlyMap<string, Point2D> {
  const buckets = new Map<string, ExternalEntryAllocationRequest[]>();
  for (const req of requests) {
    const key = req.entry
      ? `entry:${req.entry.id}:${req.face}`
      : `virtual:${req.exitEdge}:${req.face}:${req.side}`;
    const list = buckets.get(key) ?? [];
    list.push(req);
    buckets.set(key, list);
  }

  const result = new Map<string, Point2D>();

  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => (a.cableId < b.cableId ? -1 : a.cableId > b.cableId ? 1 : 0));
    const sample = bucket[0] as ExternalEntryAllocationRequest;

    if (sample.exitEdge === "left" || sample.exitEdge === "right") {
      const x = sample.exitEdge === "left" ? 0 : layout.rack.widthMm;
      const centerY = sample.entry ? sample.entry.centerY : sample.anchorY;
      const minY = sample.entry ? sample.entry.minY : Math.max(8, centerY - 18);
      const maxY = sample.entry
        ? sample.entry.maxY
        : Math.min(layout.totalHeightMm - 8, centerY + 18);
      const ys = spreadValues(bucket, centerY, minY, maxY);
      for (let i = 0; i < bucket.length; i++) {
        const req = bucket[i] as ExternalEntryAllocationRequest;
        result.set(req.cableId, { x, y: ys[i] as number });
      }
      continue;
    }

    const vCorridor = selectVerticalCorridor(layout, sample.face, sample.side);
    const centerX = sample.entry ? sample.entry.centerX : vCorridor.centerX;
    const minX = sample.entry ? sample.entry.minX : vCorridor.minX;
    const maxX = sample.entry ? sample.entry.maxX : vCorridor.maxX;
    const y = sample.entry
      ? sample.entry.centerY
      : sample.exitEdge === "top"
        ? 0
        : layout.totalHeightMm;
    const xs = spreadValues(bucket, centerX, minX, maxX);
    for (let i = 0; i < bucket.length; i++) {
      const req = bucket[i] as ExternalEntryAllocationRequest;
      result.set(req.cableId, { x: xs[i] as number, y });
    }
  }

  return result;
}

function estimateHorizontalBadgeHalfWidthMm(label: string): number {
  const charCount = Math.min(64, Math.max(4, label.length));
  return round2(Math.min(110, Math.max(32, (charCount * 4.2 + 16) / 2)));
}

/**
 * Computes deterministic, non-overlapping external callout badge coordinates
 * (`badgeXMm`, `badgeYMm`) per `(face, edge)` using a 1D greedy sweep with >= 6 mm gap.
 */
export function resolveExternalBadgePositions(
  inputs: readonly ExternalBadgeInput[],
  layout: RackLayout,
): ReadonlyMap<string, { readonly badgeXMm: number; readonly badgeYMm: number }> {
  const buckets = new Map<string, ExternalBadgeInput[]>();
  for (const item of inputs) {
    const key = `${item.face}:${item.marker.edge}`;
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }

  const result = new Map<string, { readonly badgeXMm: number; readonly badgeYMm: number }>();

  for (const bucket of buckets.values()) {
    const edge = (bucket[0] as ExternalBadgeInput).marker.edge;
    const isVerticalEdge = edge === "left" || edge === "right";

    const items = bucket
      .map((entry) => ({
        entry,
        anchor: isVerticalEdge ? entry.marker.yMm : entry.marker.xMm,
        halfSize: isVerticalEdge
          ? SIDE_BADGE_HALF_HEIGHT_MM
          : estimateHorizontalBadgeHalfWidthMm(entry.marker.label),
      }))
      .sort(
        (a, b) =>
          a.anchor - b.anchor ||
          (a.entry.cableId < b.entry.cableId ? -1 : a.entry.cableId > b.entry.cableId ? 1 : 0),
      );

    const placed: number[] = [];
    for (let i = 0; i < items.length; i++) {
      const curr = items[i] as (typeof items)[number];
      let pos = curr.anchor;
      if (i > 0) {
        const prev = items[i - 1] as (typeof items)[number];
        const prevPos = placed[i - 1] as number;
        const minAllowed = prevPos + prev.halfSize + curr.halfSize + BADGE_GAP_MM;
        if (pos < minAllowed) {
          pos = minAllowed;
        }
      }
      placed.push(round2(pos));
    }

    for (let i = 0; i < items.length; i++) {
      const curr = items[i] as (typeof items)[number];
      const pos = placed[i] as number;
      if (isVerticalEdge) {
        const badgeXMm =
          edge === "left" ? -SIDE_BADGE_OFFSET_X_MM : layout.rack.widthMm + SIDE_BADGE_OFFSET_X_MM;
        result.set(curr.entry.cableId, { badgeXMm, badgeYMm: pos });
      } else {
        const badgeYMm =
          edge === "top" ? TOP_BADGE_Y_MM : layout.totalHeightMm + BOTTOM_BADGE_OFFSET_Y_MM;
        result.set(curr.entry.cableId, { badgeXMm: pos, badgeYMm });
      }
    }
  }

  return result;
}
