import {
  CABINET_WIDTH_WIDE_MM,
  PANEL_WIDTH_MM,
  rackHeightMm,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../standards.js";
import type { CableManagementItem, RackSpec, ViewFace } from "../types.js";

export type VerticalSide = "left" | "right";

export interface VerticalCorridor {
  readonly id: string;
  readonly face: ViewFace;
  readonly side: VerticalSide;
  readonly centerX: number;
  readonly minX: number;
  readonly maxX: number;
  readonly capacityAreaMm2: number;
  readonly pinched: boolean;
}

export interface HorizontalCorridor {
  readonly id: string;
  readonly face: ViewFace;
  readonly uStart: number;
  readonly centerY: number;
  readonly capacityAreaMm2: number;
  readonly pinched: boolean;
  readonly isHardware: boolean;
}

export interface InterPlanePortal {
  readonly id: string;
  readonly kind: "brush-passthrough" | "side-cutout";
  readonly xMm: number;
  readonly yMm?: number;
  readonly uStart?: number;
  readonly side?: VerticalSide;
  readonly capacityAreaMm2: number;
}

export interface CmaRange {
  readonly yTop: number;
  readonly yBottom: number;
}

export interface RackLayout {
  readonly rack: RackSpec;
  readonly sideWidthMm: number;
  readonly totalHeightMm: number;
  readonly panelLeftX: number;
  readonly panelRightX: number;
  readonly pduSide: VerticalSide;
  readonly dataSide: VerticalSide;
  readonly verticalCorridors: ReadonlyMap<string, VerticalCorridor>;
  readonly horizontalCorridors: Readonly<Record<ViewFace, readonly HorizontalCorridor[]>>;
  readonly portals: readonly InterPlanePortal[];
  readonly cmaRanges: readonly CmaRange[];
  readonly pinchItems: readonly CableManagementItem[];
}

const DEFAULT_VERTICAL_AREA_600_MM2 = 1800;
const DEFAULT_VERTICAL_AREA_800_MM2 = 6000;
const DEFAULT_FINGER_DUCT_AREA_MM2 = 1800;
const DEFAULT_DRING_AREA_MM2 = 1200;
const DEFAULT_BRUSH_AREA_MM2 = 2400;
const DEFAULT_SEAM_AREA_MM2 = 1200;
const CHANNEL_MARGIN_MM = 4;

export function verticalCorridorKey(face: ViewFace, side: VerticalSide): string {
  return `${face}:${side}`;
}

function matchesFace(itemFace: ViewFace | "both" | undefined, target: ViewFace): boolean {
  return itemFace === undefined || itemFace === "both" || itemFace === target;
}

function matchesSide(itemSide: CableManagementItem["side"], target: VerticalSide): boolean {
  return itemSide === target || itemSide === "both";
}

function isValidU(uTotal: number, uStart: number | undefined, uHeight = 1): uStart is number {
  if (uStart === undefined || !Number.isInteger(uStart) || !Number.isInteger(uHeight)) {
    return false;
  }
  return uStart >= 1 && uHeight >= 1 && uStart + uHeight - 1 <= uTotal;
}

function detectPduSide(hardware: readonly CableManagementItem[]): VerticalSide {
  const pdus = hardware.filter((item) => item.kind === "pdu-0u");
  const hasRight = pdus.some((item) => item.side === "right" || item.side === "both");
  const hasLeft = pdus.some((item) => item.side === "left");
  if (hasLeft && !hasRight) {
    return "left";
  }
  return "right";
}

function isVerticalPinched(
  pinchItems: readonly CableManagementItem[],
  face: ViewFace,
  side: VerticalSide,
): boolean {
  return pinchItems.some((item) => {
    if (!matchesFace(item.face, face)) return false;
    if (item.side !== undefined) return matchesSide(item.side, side);
    return item.uStart === undefined;
  });
}

function isHorizontalPinched(
  pinchItems: readonly CableManagementItem[],
  face: ViewFace,
  uStart: number,
): boolean {
  return pinchItems.some((item) => {
    if (!matchesFace(item.face, face)) return false;
    if (item.uStart !== undefined) {
      const h = item.uHeight ?? 1;
      return uStart >= item.uStart && uStart <= item.uStart + h - 1;
    }
    return item.side === undefined;
  });
}

export function buildRackLayout(
  rack: RackSpec,
  hardware: readonly CableManagementItem[],
): RackLayout {
  const sideWidthMm = sideChannelWidthMm(rack.widthMm);
  const totalHeightMm = rackHeightMm(rack.uTotal);
  const panelLeftX = sideWidthMm;
  const panelRightX = sideWidthMm + PANEL_WIDTH_MM;

  const pduSide = detectPduSide(hardware);
  const dataSide: VerticalSide = pduSide === "right" ? "left" : "right";
  const pinchItems = hardware.filter((h) => h.kind === "velcro" || h.kind === "zip-tie");

  const defaultVerticalArea =
    rack.widthMm === CABINET_WIDTH_WIDE_MM
      ? DEFAULT_VERTICAL_AREA_800_MM2
      : DEFAULT_VERTICAL_AREA_600_MM2;

  const verticalCorridors = new Map<string, VerticalCorridor>();
  const faces: readonly ViewFace[] = ["front", "rear"];
  const sides: readonly VerticalSide[] = ["left", "right"];

  for (const face of faces) {
    for (const side of sides) {
      const matchingDuct = hardware.find(
        (item) =>
          item.kind === "vertical-duct" &&
          matchesFace(item.face, face) &&
          (item.side === undefined || matchesSide(item.side, side)),
      );
      const centerX = side === "left" ? sideWidthMm / 2 : rack.widthMm - sideWidthMm / 2;
      const minX = side === "left" ? CHANNEL_MARGIN_MM : panelRightX + CHANNEL_MARGIN_MM;
      const maxX =
        side === "left" ? panelLeftX - CHANNEL_MARGIN_MM : rack.widthMm - CHANNEL_MARGIN_MM;
      const id = matchingDuct ? matchingDuct.id : `vertical-${face}-${side}`;
      const capacityAreaMm2 =
        matchingDuct?.areaMm2 !== undefined && matchingDuct.areaMm2 > 0
          ? matchingDuct.areaMm2
          : defaultVerticalArea;

      verticalCorridors.set(verticalCorridorKey(face, side), {
        id,
        face,
        side,
        centerX,
        minX,
        maxX,
        capacityAreaMm2,
        pinched: isVerticalPinched(pinchItems, face, side),
      });
    }
  }

  const horizontalCorridors: Record<ViewFace, HorizontalCorridor[]> = {
    front: [],
    rear: [],
  };

  for (const item of hardware) {
    if (item.kind !== "finger-duct" && item.kind !== "d-ring") continue;
    const uHeight = item.uHeight ?? 1;
    if (!isValidU(rack.uTotal, item.uStart, uHeight)) continue;
    const yTop = uToTopYMm(rack.uTotal, item.uStart, uHeight);
    const centerY = yTop + (uHeight * U_HEIGHT_MM) / 2;
    const defaultArea =
      item.kind === "finger-duct" ? DEFAULT_FINGER_DUCT_AREA_MM2 : DEFAULT_DRING_AREA_MM2;
    const capacityAreaMm2 =
      item.areaMm2 !== undefined && item.areaMm2 > 0 ? item.areaMm2 : defaultArea;

    for (const face of faces) {
      if (!matchesFace(item.face, face)) continue;
      horizontalCorridors[face].push({
        id: item.face === "both" || item.face === undefined ? `${item.id}-${face}` : item.id,
        face,
        uStart: item.uStart,
        centerY,
        capacityAreaMm2,
        pinched: isHorizontalPinched(pinchItems, face, item.uStart),
        isHardware: true,
      });
    }
  }

  const portals: InterPlanePortal[] = [];
  for (const item of hardware) {
    if (item.kind !== "brush-passthrough") continue;
    const uHeight = item.uHeight ?? 1;
    if (!isValidU(rack.uTotal, item.uStart, uHeight)) continue;
    const yTop = uToTopYMm(rack.uTotal, item.uStart, uHeight);
    const yMm = yTop + (uHeight * U_HEIGHT_MM) / 2;
    portals.push({
      id: item.id,
      kind: "brush-passthrough",
      xMm: panelLeftX + PANEL_WIDTH_MM / 2,
      yMm,
      uStart: item.uStart,
      capacityAreaMm2:
        item.areaMm2 !== undefined && item.areaMm2 > 0 ? item.areaMm2 : DEFAULT_BRUSH_AREA_MM2,
    });
  }

  if (rack.widthMm === CABINET_WIDTH_WIDE_MM) {
    portals.push(
      {
        id: "side-cutout-left",
        kind: "side-cutout",
        xMm: sideWidthMm / 2,
        side: "left",
        capacityAreaMm2: DEFAULT_VERTICAL_AREA_800_MM2,
      },
      {
        id: "side-cutout-right",
        kind: "side-cutout",
        xMm: rack.widthMm - sideWidthMm / 2,
        side: "right",
        capacityAreaMm2: DEFAULT_VERTICAL_AREA_800_MM2,
      },
    );
  }

  const cmaRanges: CmaRange[] = [];
  for (const item of hardware) {
    if (item.kind !== "rails-cma") continue;
    const uHeight = item.uHeight ?? 1;
    if (!isValidU(rack.uTotal, item.uStart, uHeight)) continue;
    const yTop = uToTopYMm(rack.uTotal, item.uStart, uHeight);
    cmaRanges.push({
      yTop,
      yBottom: yTop + uHeight * U_HEIGHT_MM,
    });
  }

  return {
    rack,
    sideWidthMm,
    totalHeightMm,
    panelLeftX,
    panelRightX,
    pduSide,
    dataSide,
    verticalCorridors,
    horizontalCorridors,
    portals,
    cmaRanges,
    pinchItems,
  };
}

export function createSeamCorridor(
  layout: RackLayout,
  face: ViewFace,
  targetY: number,
): HorizontalCorridor {
  const maxSeamIndex = Math.max(1, layout.rack.uTotal - 1);
  const rawIndex = Math.round(targetY / U_HEIGHT_MM);
  const clampedIndex = Math.min(Math.max(rawIndex, 1), maxSeamIndex);
  const centerY = clampedIndex * U_HEIGHT_MM;
  const uBelow = layout.rack.uTotal - clampedIndex;
  return {
    id: `seam-${face}-u${uBelow}`,
    face,
    uStart: Math.max(1, uBelow),
    centerY,
    capacityAreaMm2: DEFAULT_SEAM_AREA_MM2,
    pinched: isHorizontalPinched(layout.pinchItems, face, Math.max(1, uBelow)),
    isHardware: false,
  };
}
