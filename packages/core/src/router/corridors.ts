import { type ResolvedCableSpec, resolveCableSpec } from "../registry/cables.js";
import { CABLE_DEFAULTS, CMA_DYNAMIC_BEND_MULTIPLIER, U_HEIGHT_MM } from "../standards.js";
import type {
  CableCatalogSpec,
  CableCategory,
  CableSpec,
  ExitDirection,
  PortRef,
  ResolvedPort,
  ViewFace,
} from "../types.js";
import type { Point2D } from "./fillets.js";
import {
  createSeamCorridor,
  type HorizontalCorridor,
  type InterPlanePortal,
  type RackLayout,
  type VerticalCorridor,
  type VerticalSide,
  verticalCorridorKey,
} from "./geometry.js";

export interface ResolvedCablePhysics {
  readonly category: CableCategory;
  readonly odMm: number;
  readonly color: string;
  readonly bootClearanceMm: number;
  readonly minBendRadiusMm: number;
  readonly onCma: boolean;
}

const MAX_HARDWARE_DUCT_DISTANCE_MM = 4 * U_HEIGHT_MM;

export function buildPortIndex(
  ports: ReadonlyMap<string, ResolvedPort>,
): ReadonlyMap<string, ResolvedPort> {
  const index = new Map<string, ResolvedPort>();
  const cardAliases = new Map<string, ResolvedPort | null>();

  for (const port of ports.values()) {
    index.set(`${port.deviceId}\0${port.portId}`, port);
    const slashIdx = port.portId.indexOf("/");
    if (slashIdx > 0 && slashIdx < port.portId.length - 1) {
      const shortPortId = port.portId.slice(slashIdx + 1);
      const aliasKey = `${port.deviceId}\0${shortPortId}`;
      if (cardAliases.has(aliasKey)) {
        // Ambiguous across multiple cards on the same device: disable unqualified alias
        cardAliases.set(aliasKey, null);
      } else {
        cardAliases.set(aliasKey, port);
      }
    }
  }

  for (const [aliasKey, port] of cardAliases.entries()) {
    if (port && !index.has(aliasKey)) {
      index.set(aliasKey, port);
    }
  }

  return index;
}

export function lookupPort(
  ports: ReadonlyMap<string, ResolvedPort>,
  portIndex: ReadonlyMap<string, ResolvedPort>,
  ref: PortRef,
): ResolvedPort | undefined {
  return (
    portIndex.get(`${ref.deviceId}\0${ref.portId}`) ??
    ports.get(`${ref.deviceId}:${ref.portId}`) ??
    ports.get(`${ref.deviceId}.${ref.portId}`) ??
    ports.get(`${ref.deviceId}/${ref.portId}`)
  );
}

export function resolveCablePhysics(
  cable: CableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  layout: RackLayout,
  resolvedOrResolver?: ResolvedCableSpec | ((slug: string) => CableCatalogSpec | undefined),
): ResolvedCablePhysics {
  const resolved =
    typeof resolvedOrResolver === "function" || resolvedOrResolver === undefined
      ? resolveCableSpec(cable, resolvedOrResolver)
      : resolvedOrResolver;
  if (!resolved) {
    throw new Error(`Cannot resolve cable physics for "${cable.id}": missing cable type or slug`);
  }
  const defaults = CABLE_DEFAULTS[resolved.type];
  const { category, odMm, color, bootClearanceMm } = resolved;

  const touchesCmaRange =
    (fromPort.face === "rear" &&
      layout.cmaRanges.some((r) => fromPort.yMm >= r.yTop && fromPort.yMm <= r.yBottom)) ||
    (toPort.face === "rear" &&
      layout.cmaRanges.some((r) => toPort.yMm >= r.yTop && toPort.yMm <= r.yBottom));
  const onCma = cable.onCma === true || touchesCmaRange;

  const baseRadius = resolved.minBendRadiusMm;
  const dynamicRadius =
    odMm * Math.max(defaults.dynamicBendMultiplier, CMA_DYNAMIC_BEND_MULTIPLIER);
  const minBendRadiusMm = onCma ? Math.max(baseRadius, dynamicRadius) : baseRadius;

  return {
    category,
    odMm,
    color,
    bootClearanceMm,
    minBendRadiusMm,
    onCma,
  };
}

export function preferredVerticalSide(category: CableCategory, layout: RackLayout): VerticalSide {
  return category === "power" ? layout.pduSide : layout.dataSide;
}

export function selectVerticalCorridor(
  layout: RackLayout,
  face: ViewFace,
  side: VerticalSide,
): VerticalCorridor {
  const corridor = layout.verticalCorridors.get(verticalCorridorKey(face, side));
  if (!corridor) {
    throw new Error(`Missing vertical corridor for ${face}:${side}`);
  }
  return corridor;
}

export function selectHorizontalCorridor(
  layout: RackLayout,
  face: ViewFace,
  targetY: number,
): HorizontalCorridor {
  const candidates = layout.horizontalCorridors[face];
  let best: HorizontalCorridor | undefined;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const corridor of candidates) {
    const dist = Math.abs(corridor.centerY - targetY);
    if (dist < bestDist) {
      bestDist = dist;
      best = corridor;
    }
  }

  if (best && bestDist <= MAX_HARDWARE_DUCT_DISTANCE_MM) {
    return best;
  }

  return createSeamCorridor(layout, face, targetY);
}

function brushPortalX(fromPort: ResolvedPort, layout: RackLayout): number {
  return Math.min(Math.max(fromPort.xMm, layout.panelLeftX + 24), layout.panelRightX - 24);
}

export function selectPortal(
  cable: CableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  preferredSide: VerticalSide,
  layout: RackLayout,
): { portal: InterPlanePortal; xMm: number; yMm: number } | undefined {
  const midY = (fromPort.yMm + toPort.yMm) / 2;

  if (cable.viaPassthroughId !== undefined) {
    const explicit = layout.portals.find((p) => p.id === cable.viaPassthroughId);
    if (!explicit) {
      return undefined;
    }
    const yMm = explicit.yMm ?? midY;
    const xMm =
      explicit.kind === "brush-passthrough" ? brushPortalX(fromPort, layout) : explicit.xMm;
    return { portal: explicit, xMm, yMm };
  }

  const brushPortals = layout.portals.filter((p) => p.kind === "brush-passthrough");
  if (brushPortals.length > 0) {
    let best = brushPortals[0] as InterPlanePortal;
    let bestDist = Math.abs((best.yMm ?? midY) - midY);
    for (let i = 1; i < brushPortals.length; i++) {
      const p = brushPortals[i] as InterPlanePortal;
      const d = Math.abs((p.yMm ?? midY) - midY);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return { portal: best, xMm: brushPortalX(fromPort, layout), yMm: best.yMm ?? midY };
  }

  const sideCutout = layout.portals.find(
    (p) => p.kind === "side-cutout" && p.side === preferredSide,
  );
  if (sideCutout) {
    const clampedY = Math.min(
      Math.max(midY, U_HEIGHT_MM / 2),
      layout.totalHeightMm - U_HEIGHT_MM / 2,
    );
    return { portal: sideCutout, xMm: sideCutout.xMm, yMm: clampedY };
  }

  return undefined;
}

export function computePortExitStub(
  port: Point2D,
  exitDir: ExitDirection,
  bootClearanceMm: number,
  corridorY: number,
): Point2D {
  switch (exitDir) {
    case "up":
      return { x: port.x, y: port.y - bootClearanceMm };
    case "down":
      return { x: port.x, y: port.y + bootClearanceMm };
    case "left":
      return { x: port.x - bootClearanceMm, y: port.y };
    case "right":
      return { x: port.x + bootClearanceMm, y: port.y };
    case "out": {
      const dy = corridorY - port.y;
      if (Math.abs(dy) <= 1e-6) {
        return { x: port.x, y: port.y };
      }
      const step = Math.min(bootClearanceMm, Math.abs(dy));
      return { x: port.x, y: port.y + Math.sign(dy) * step };
    }
  }
}

export function isInsideVerticalSideChannel(
  xMm: number,
  side: VerticalSide,
  layout: RackLayout,
): boolean {
  return side === "left" ? xMm <= layout.panelLeftX : xMm >= layout.panelRightX;
}
