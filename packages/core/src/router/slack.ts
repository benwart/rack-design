import {
  MAX_SPOOL_LANES,
  MAX_VISIBLE_LACING_FOLDS,
  MAX_VISIBLE_SLACK_TURNS,
  SLACK_ROUTE_MIN_MM,
  U_HEIGHT_MM,
} from "../standards.js";
import type {
  BundleTie,
  CableCategory,
  CableLengthMode,
  CableSpec,
  CableTieCategoryGroup,
  SlackRoutingMethod,
  ViewFace,
} from "../types.js";
import { selectVerticalCorridor } from "./corridors.js";
import { formatCoord, type Point2D } from "./fillets.js";
import type { RackLayout, SlackManagerInfo, VerticalSide } from "./geometry.js";

const EXPLICIT_SLACK_HARDWARE_MIN_MM = 100;
const HAIRPIN_MIN_HEADROOM_MM = 1.5 * U_HEIGHT_MM;
const HAIRPIN_EDGE_MARGIN_MM = 12;
const MAX_LACING_SLOTS_PER_HALF = 3;
const LACING_SIDE_MARGIN_MM = 16;
const LACING_VERTICAL_PAD_MM = 4;

export type HairpinDirection = "down" | "up";

export interface SlackPlan {
  readonly method: SlackRoutingMethod;
  readonly face: ViewFace;
  readonly hardwareId?: string;
  readonly manager?: SlackManagerInfo;
  readonly hairpinDirection?: HairpinDirection;
  readonly hairpinHeadroomMm?: number;
  readonly verticalSide?: VerticalSide;
}

export interface SpoolRacetrackResult {
  readonly svgPathD: string;
  readonly slotIndex: number;
  readonly visibleTurns: number;
  readonly radiusMm: number;
  readonly tieAnchors: readonly BundleTie[];
}

export interface LacingFoldResult {
  readonly svgPathD: string;
  readonly slotIndex: number;
  readonly visibleTurns: number;
  readonly xMm: number;
  readonly yMm: number;
  readonly radiusMm: number;
  readonly tieAnchors: readonly BundleTie[];
}

function round2(n: number): number {
  const val = Math.round(n * 100) / 100;
  return Object.is(val, -0) ? 0 : val;
}

function toCategoryGroup(category: CableCategory): CableTieCategoryGroup {
  return category === "power" ? "power" : "data";
}

function matchesFace(itemFace: ViewFace | "both" | undefined, target: ViewFace): boolean {
  return itemFace === undefined || itemFace === "both" || itemFace === target;
}

/**
 * Computes the in-rack slack basis (`managedSlackMm`) per Section 2.1:
 * - In-rack `lengthMode: "custom"` -> `0` (cut to length).
 * - In-rack `lengthMode: "standard"` -> `excessSlackMm`.
 * - External cable (`isExternal: true`) -> never off-rack building length!
 *   Uses explicit `inRackSlackMm`, or explicit `serviceLoopMm` when `>= SLACK_ROUTE_MIN_MM`, else `0`.
 */
export function computeManagedSlackMm(params: {
  readonly isExternal: boolean;
  readonly lengthMode: CableLengthMode;
  readonly excessSlackMm: number;
  readonly inRackSlackMm?: number;
  readonly explicitServiceLoopMm?: number;
}): number {
  const { isExternal, lengthMode, excessSlackMm, inRackSlackMm, explicitServiceLoopMm } = params;
  if (isExternal) {
    if (inRackSlackMm !== undefined && Number.isFinite(inRackSlackMm) && inRackSlackMm > 0) {
      return round2(inRackSlackMm);
    }
    if (
      explicitServiceLoopMm !== undefined &&
      Number.isFinite(explicitServiceLoopMm) &&
      explicitServiceLoopMm >= SLACK_ROUTE_MIN_MM
    ) {
      return round2(explicitServiceLoopMm);
    }
    return 0;
  }

  if (lengthMode === "custom") {
    return 0;
  }
  return Number.isFinite(excessSlackMm) && excessSlackMm > 0 ? round2(excessSlackMm) : 0;
}

/**
 * Determines whether a cable's in-rack slack should be routed visually.
 */
export function shouldRouteSlack(params: {
  readonly managedSlackMm: number;
  readonly hasExplicitSlackHardware: boolean;
}): boolean {
  const { managedSlackMm, hasExplicitSlackHardware } = params;
  if (!Number.isFinite(managedSlackMm) || managedSlackMm <= 0) {
    return false;
  }
  if (managedSlackMm >= SLACK_ROUTE_MIN_MM) {
    return true;
  }
  return hasExplicitSlackHardware && managedSlackMm >= EXPLICIT_SLACK_HARDWARE_MIN_MM;
}

function hasVerticalChannelSlackSupport(face: ViewFace, layout: RackLayout): boolean {
  return layout.rack.hardware.some(
    (item) =>
      (item.kind === "velcro" || item.kind === "vertical-duct") && matchesFace(item.face, face),
  );
}

function methodForManagerKind(kind: SlackManagerInfo["kind"]): SlackRoutingMethod {
  switch (kind) {
    case "slack-spool":
      return "spool-racetrack";
    case "vertical-duct":
      return "vertical-hairpin";
    case "lacing-bar":
    case "finger-duct":
    case "d-ring":
      return "lacing-fold";
  }
}

function computeHairpinGeometry(
  minY: number,
  maxY: number,
  totalHeightMm: number,
): { readonly direction: HairpinDirection; readonly headroomMm: number } {
  const downHeadroom = Math.max(0, totalHeightMm - HAIRPIN_EDGE_MARGIN_MM - maxY);
  const upHeadroom = Math.max(0, minY - HAIRPIN_EDGE_MARGIN_MM);
  if (downHeadroom >= upHeadroom) {
    return { direction: "down", headroomMm: downHeadroom };
  }
  return { direction: "up", headroomMm: upHeadroom };
}

/**
 * Selects the professional slack routing method for a cable per Section 4.3 priority:
 * 1. Explicit `cable.slackHardwareId`
 * 2. Dedicated `slack-spool` on an eligible face
 * 3. Vertical side channel on `preferredSide` with headroom >= 1.5U (when velcro / vertical-duct or explicit `inRackSlackMm` is present)
 * 4. Eligible `lacing-bar`
 * 5. Eligible `finger-duct` or `d-ring`
 */
export function selectSlackPlan(params: {
  readonly cable: CableSpec;
  readonly faces: ReadonlySet<ViewFace>;
  readonly primaryFace: ViewFace;
  readonly preferredSide: VerticalSide;
  readonly legYBoundsByFace: ReadonlyMap<
    ViewFace,
    { readonly minY: number; readonly maxY: number }
  >;
  readonly isExternal: boolean;
  readonly layout: RackLayout;
}): SlackPlan | undefined {
  const { cable, faces, primaryFace, preferredSide, legYBoundsByFace, isExternal, layout } = params;

  const findHairpinFace = (requireSupport: boolean): SlackPlan | undefined => {
    const candidateFaces: ViewFace[] = [primaryFace];
    for (const f of faces) {
      if (f !== primaryFace) candidateFaces.push(f);
    }
    for (const face of candidateFaces) {
      if (requireSupport && !hasVerticalChannelSlackSupport(face, layout)) {
        continue;
      }
      const bounds = legYBoundsByFace.get(face);
      if (!bounds) continue;
      const { direction, headroomMm } = computeHairpinGeometry(
        bounds.minY,
        bounds.maxY,
        layout.totalHeightMm,
      );
      if (headroomMm >= HAIRPIN_MIN_HEADROOM_MM) {
        const vDuct = layout.slackManagers.find(
          (m) => m.kind === "vertical-duct" && matchesFace(m.face, face),
        );
        return {
          method: "vertical-hairpin",
          face,
          ...(vDuct !== undefined ? { hardwareId: vDuct.id, manager: vDuct } : {}),
          hairpinDirection: direction,
          hairpinHeadroomMm: headroomMm,
          verticalSide: preferredSide,
        };
      }
    }
    return undefined;
  };

  // 1. Explicit cable.slackHardwareId
  if (cable.slackHardwareId !== undefined) {
    const explicit = layout.slackManagers.find((m) => m.id === cable.slackHardwareId);
    if (!explicit) {
      return undefined;
    }
    const face: ViewFace = explicit.face === "both" ? primaryFace : explicit.face;
    const method = methodForManagerKind(explicit.kind);
    if (method === "vertical-hairpin") {
      const bounds = legYBoundsByFace.get(face) ?? {
        minY: layout.totalHeightMm / 2,
        maxY: layout.totalHeightMm / 2,
      };
      const { direction, headroomMm } = computeHairpinGeometry(
        bounds.minY,
        bounds.maxY,
        layout.totalHeightMm,
      );
      return {
        method,
        face,
        hardwareId: explicit.id,
        manager: explicit,
        hairpinDirection: direction,
        hairpinHeadroomMm: Math.max(headroomMm, U_HEIGHT_MM),
        verticalSide: preferredSide,
      };
    }
    return {
      method,
      face,
      hardwareId: explicit.id,
      manager: explicit,
    };
  }

  // 2. Dedicated slack-spool on an eligible face
  const spool = layout.slackManagers.find(
    (m) => m.kind === "slack-spool" && (m.face === "both" || faces.has(m.face)),
  );
  if (spool) {
    return {
      method: "spool-racetrack",
      face: spool.face === "both" ? primaryFace : spool.face,
      hardwareId: spool.id,
      manager: spool,
    };
  }

  // 3. Vertical side channel hairpin (when velcro/vertical-duct exists, or external cable with explicit inRackSlackMm)
  const hairpin = findHairpinFace(!(isExternal && cable.inRackSlackMm !== undefined));
  if (hairpin) {
    return hairpin;
  }

  // 4. Eligible lacing-bar
  const lacingBar = layout.slackManagers.find(
    (m) => m.kind === "lacing-bar" && (m.face === "both" || faces.has(m.face)),
  );
  if (lacingBar) {
    return {
      method: "lacing-fold",
      face: lacingBar.face === "both" ? primaryFace : lacingBar.face,
      hardwareId: lacingBar.id,
      manager: lacingBar,
    };
  }

  // 5. Eligible finger-duct or d-ring
  const horizMgr = layout.slackManagers.find(
    (m) =>
      (m.kind === "finger-duct" || m.kind === "d-ring") && (m.face === "both" || faces.has(m.face)),
  );
  if (horizMgr) {
    return {
      method: "lacing-fold",
      face: horizMgr.face === "both" ? primaryFace : horizMgr.face,
      hardwareId: horizMgr.id,
      manager: horizMgr,
    };
  }

  return undefined;
}

/**
 * Computes the turn Y coordinate for a vertical hairpin drop/rise.
 */
export function computeHairpinTurnY(params: {
  readonly startY: number;
  readonly endY: number;
  readonly direction: HairpinDirection;
  readonly managedSlackMm: number;
  readonly totalHeightMm: number;
}): number {
  const { startY, endY, direction, managedSlackMm, totalHeightMm } = params;
  const minY = Math.min(startY, endY);
  const maxY = Math.max(startY, endY);
  const desiredDrop = Math.max(U_HEIGHT_MM, managedSlackMm / 2);

  if (direction === "down") {
    const maxAllowed = totalHeightMm - HAIRPIN_EDGE_MARGIN_MM;
    return round2(Math.min(maxAllowed, maxY + desiredDrop));
  }
  return round2(Math.max(HAIRPIN_EDGE_MARGIN_MM, minY - desiredDrop));
}

/**
 * Splices a vertical side-channel U-loop / hairpin directly into a leg polyline.
 * Adds at most +4 vertices (O(1)). Outbound leg runs along `vertX` to `turnY`,
 * turns 180 degrees onto `returnX`, and returns to the end horizontal corridor / endpoint.
 */
export function injectVerticalHairpin(params: {
  readonly startPoint: Point2D;
  readonly startStub: Point2D;
  readonly endPoint: Point2D;
  readonly endStub: Point2D;
  readonly startY: number;
  readonly endY: number;
  readonly startInsideSideChannel: boolean;
  readonly endInsideSideChannel: boolean;
  readonly vertX: number;
  readonly returnX: number;
  readonly turnY: number;
  readonly corridorMinX: number;
  readonly corridorMaxX: number;
  readonly odMm: number;
  readonly minBendRadiusMm?: number;
}): { readonly points: Point2D[]; readonly turnCenterX: number; readonly turnY: number } {
  const {
    startPoint,
    startStub,
    endPoint,
    endStub,
    startY,
    endY,
    startInsideSideChannel,
    endInsideSideChannel,
    vertX,
    returnX,
    turnY,
    corridorMinX,
    corridorMaxX,
    odMm,
    minBendRadiusMm,
  } = params;

  const clampedVertX = Math.min(Math.max(vertX, corridorMinX), corridorMaxX);
  let clampedReturnX = Math.min(Math.max(returnX, corridorMinX), corridorMaxX);
  const corridorSpan = Math.max(0, corridorMaxX - corridorMinX);
  const minSep = Math.max(4, Math.min(10, odMm + 2));
  const targetSep =
    minBendRadiusMm !== undefined && Number.isFinite(minBendRadiusMm) && minBendRadiusMm > 0
      ? Math.max(minSep, Math.min(2 * minBendRadiusMm, corridorSpan * 0.7))
      : minSep;

  if (Math.abs(clampedReturnX - clampedVertX) < targetSep) {
    const dir = clampedReturnX >= clampedVertX ? 1 : -1;
    const primaryCandidate = clampedVertX + dir * targetSep;
    const altCandidate = clampedVertX - dir * targetSep;
    if (primaryCandidate >= corridorMinX && primaryCandidate <= corridorMaxX) {
      clampedReturnX = primaryCandidate;
    } else if (altCandidate >= corridorMinX && altCandidate <= corridorMaxX) {
      clampedReturnX = altCandidate;
    } else {
      clampedReturnX =
        Math.abs(corridorMaxX - clampedVertX) >= Math.abs(clampedVertX - corridorMinX)
          ? corridorMaxX
          : corridorMinX;
    }
  }

  const pts: Point2D[] = [startPoint, startStub];
  if (startInsideSideChannel) {
    pts.push({ x: clampedVertX, y: startStub.y });
  } else {
    pts.push({ x: startStub.x, y: startY }, { x: clampedVertX, y: startY });
  }

  // Hairpin U-turn: drop/rise to turnY, step to paired returnX, return to endY.
  pts.push({ x: clampedVertX, y: turnY }, { x: clampedReturnX, y: turnY });

  if (endInsideSideChannel) {
    pts.push({ x: clampedReturnX, y: endStub.y });
  } else {
    pts.push({ x: clampedReturnX, y: endY }, { x: endStub.x, y: endY });
  }

  pts.push(endStub, endPoint);

  return {
    points: pts,
    turnCenterX: round2((clampedVertX + clampedReturnX) / 2),
    turnY: round2(turnY),
  };
}

/**
 * Builds a bounded, continuous stadium / racetrack wrap path around a dedicated `slack-spool`.
 * Multiple cables on the same spool get distinct deterministic radial `slotIndex` bands (`0..MAX_SPOOL_LANES-1`).
 */
export function buildSpoolRacetrackPath(params: {
  readonly cableId: string;
  readonly category: CableCategory;
  readonly face: ViewFace;
  readonly manager: SlackManagerInfo;
  readonly slotIndex: number;
  readonly odMm: number;
  readonly minBendRadiusMm: number;
  readonly managedSlackMm: number;
  readonly layout: RackLayout;
}): SpoolRacetrackResult {
  const {
    cableId,
    category,
    face,
    manager,
    slotIndex,
    odMm,
    minBendRadiusMm,
    managedSlackMm,
    layout,
  } = params;

  const clampedSlot = Math.min(Math.max(0, Math.floor(slotIndex)), MAX_SPOOL_LANES - 1);
  const safeOd = Number.isFinite(odMm) && odMm > 0 ? odMm : 6;
  const safeBend = Number.isFinite(minBendRadiusMm) && minBendRadiusMm > 0 ? minBendRadiusMm : 24;

  const maxHalfW = Math.max(12, Math.min(manager.widthMm / 2 - 4, 80));
  const maxHalfH = Math.max(8, Math.min(U_HEIGHT_MM / 2 - 3, 18));

  const baseRadius = Math.min(maxHalfH, Math.max(8, Math.min(safeBend * 0.45, 14)));
  const laneStep = Math.min(safeOd + 1.5, 3.2);
  const slotOffset = Math.min(clampedSlot * laneStep, Math.max(0, maxHalfW - baseRadius - 6));

  const turnPerimeter = Math.max(80, 2 * Math.PI * Math.max(safeBend, 25));
  const rawTurns = Math.max(1, Math.ceil(managedSlackMm / turnPerimeter));
  const visibleTurns = Math.min(MAX_VISIBLE_SLACK_TURNS, rawTurns);

  const cx = Number.isFinite(manager.xMm) ? manager.xMm : layout.rack.widthMm / 2;
  const cy = Number.isFinite(manager.yMm) ? manager.yMm : layout.totalHeightMm / 2;

  const parts: string[] = [];
  let outerRx = baseRadius;
  let outerRy = baseRadius;

  for (let t = 0; t < visibleTurns; t++) {
    const turnInset = t * 1.4;
    const ry = Math.max(4, Math.min(maxHalfH, baseRadius - turnInset));
    const straightHalf = Math.max(6, Math.min(maxHalfW - ry, baseRadius + slotOffset - turnInset));
    const xL = Math.max(2, cx - straightHalf);
    const xR = Math.min(layout.rack.widthMm - 2, cx + straightHalf);
    const yT = Math.max(2, cy - ry);
    const yB = Math.min(layout.totalHeightMm - 2, cy + ry);

    if (t === 0) {
      outerRx = (xR - xL) / 2 + ry;
      outerRy = ry;
    }

    parts.push(
      `M ${formatCoord(xL)} ${formatCoord(yT)}`,
      `L ${formatCoord(xR)} ${formatCoord(yT)}`,
      `A ${formatCoord(ry)} ${formatCoord(ry)} 0 0 1 ${formatCoord(xR)} ${formatCoord(yB)}`,
      `L ${formatCoord(xL)} ${formatCoord(yB)}`,
      `A ${formatCoord(ry)} ${formatCoord(ry)} 0 0 1 ${formatCoord(xL)} ${formatCoord(yT)}`,
    );
  }

  const tieSpan = round2(Math.max(8, safeOd * 0.65 + visibleTurns * 1.8 + 3));
  const tieAnchors: BundleTie[] = [
    {
      kind: "velcro",
      orientation: "vertical",
      xMm: round2(cx),
      yMm: round2(Math.max(2, cy - outerRy)),
      spanMm: tieSpan,
      face,
      categoryGroup: toCategoryGroup(category),
      cableIds: [cableId],
      anchored: true,
      anchorKind: "rail",
    },
    {
      kind: "velcro",
      orientation: "vertical",
      xMm: round2(cx),
      yMm: round2(Math.min(layout.totalHeightMm - 2, cy + outerRy)),
      spanMm: tieSpan,
      face,
      categoryGroup: toCategoryGroup(category),
      cableIds: [cableId],
      anchored: true,
      anchorKind: "rail",
    },
  ];

  return {
    svgPathD: parts.join(" "),
    slotIndex: clampedSlot,
    visibleTurns,
    radiusMm: round2(Math.max(outerRx, outerRy)),
    tieAnchors,
  };
}

/**
 * Builds a compact horizontal dressed fold strictly inside a lacing bar or horizontal manager U-slot.
 * Partitions slots by category: data/AV on the left half, power on the right half (up to 6 slots total).
 */
export function buildLacingFoldPath(params: {
  readonly cableId: string;
  readonly category: CableCategory;
  readonly face: ViewFace;
  readonly manager: SlackManagerInfo;
  readonly slotIndexInGroup: number;
  readonly odMm: number;
  readonly minBendRadiusMm: number;
  readonly managedSlackMm: number;
  readonly layout: RackLayout;
}): LacingFoldResult {
  const {
    cableId,
    category,
    face,
    manager,
    slotIndexInGroup,
    odMm,
    minBendRadiusMm,
    managedSlackMm,
    layout,
  } = params;

  const isPower = category === "power";
  const clampedInGroup = Math.min(
    Math.max(0, Math.floor(slotIndexInGroup)),
    MAX_LACING_SLOTS_PER_HALF - 1,
  );
  const slotIndex = isPower ? MAX_LACING_SLOTS_PER_HALF + clampedInGroup : clampedInGroup;

  const clearLeft = layout.panelLeftX + LACING_SIDE_MARGIN_MM;
  const clearRight = layout.panelRightX - LACING_SIDE_MARGIN_MM;
  const clearMid = (clearLeft + clearRight) / 2;

  const halfMinX = isPower ? clearMid + 6 : clearLeft;
  const halfMaxX = isPower ? clearRight : clearMid - 6;
  const slotWidth = Math.max(24, (halfMaxX - halfMinX) / MAX_LACING_SLOTS_PER_HALF);
  const slotMinX = halfMinX + clampedInGroup * slotWidth + 4;
  const slotMaxX = halfMinX + (clampedInGroup + 1) * slotWidth - 4;
  const slotCx = (slotMinX + slotMaxX) / 2;

  const barCy = Number.isFinite(manager.yMm) ? manager.yMm : layout.totalHeightMm / 2;
  const yTop = barCy - U_HEIGHT_MM / 2 + LACING_VERTICAL_PAD_MM;
  const yBottom = barCy + U_HEIGHT_MM / 2 - LACING_VERTICAL_PAD_MM;
  const maxRy = Math.max(4, (yBottom - yTop) / 2 - 2);

  const safeOd = Number.isFinite(odMm) && odMm > 0 ? odMm : 6;
  const safeBend = Number.isFinite(minBendRadiusMm) && minBendRadiusMm > 0 ? minBendRadiusMm : 24;
  const turnPerimeter = Math.max(100, 2 * (slotMaxX - slotMinX) + 2 * Math.PI * maxRy);
  const rawTurns = Math.max(1, Math.ceil(managedSlackMm / turnPerimeter));
  const visibleTurns = Math.min(MAX_VISIBLE_LACING_FOLDS, rawTurns);

  const parts: string[] = [];
  for (let t = 0; t < visibleTurns; t++) {
    const inset = t * 2.0;
    const ry = Math.max(3, maxRy - inset);
    const xL = Math.min(slotCx - 4, slotMinX + ry + inset);
    const xR = Math.max(slotCx + 4, slotMaxX - ry - inset);
    const yT = barCy - ry;
    const yB = barCy + ry;

    parts.push(
      `M ${formatCoord(xL)} ${formatCoord(yT)}`,
      `L ${formatCoord(xR)} ${formatCoord(yT)}`,
      `A ${formatCoord(ry)} ${formatCoord(ry)} 0 0 1 ${formatCoord(xR)} ${formatCoord(yB)}`,
      `L ${formatCoord(xL)} ${formatCoord(yB)}`,
      `A ${formatCoord(ry)} ${formatCoord(ry)} 0 0 1 ${formatCoord(xL)} ${formatCoord(yT)}`,
    );
  }

  const tieSpan = round2(Math.max(8, maxRy * 2 + safeOd * 0.5));
  const tieAnchors: BundleTie[] = [
    {
      kind: "velcro",
      orientation: "vertical",
      xMm: round2(slotCx),
      yMm: round2(barCy),
      spanMm: tieSpan,
      face,
      categoryGroup: toCategoryGroup(category),
      cableIds: [cableId],
      anchored: true,
      anchorKind: "lacing-bar",
    },
  ];

  return {
    svgPathD: parts.join(" "),
    slotIndex,
    visibleTurns,
    xMm: round2(slotCx),
    yMm: round2(barCy),
    radiusMm: round2(Math.max(safeBend, maxRy)),
    tieAnchors,
  };
}

export function getVerticalCorridorForHairpin(
  layout: RackLayout,
  face: ViewFace,
  side: VerticalSide,
) {
  return selectVerticalCorridor(layout, face, side);
}
