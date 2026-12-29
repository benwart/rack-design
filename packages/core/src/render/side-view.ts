import { isValidColor } from "../dsl/validators.js";
import { type ResolvedCableSpec, resolveCableSpec } from "../registry/cables.js";
import type { ResolvedRackConfiguration } from "../registry/rack-models.js";
import {
  computeShelfGeometry,
  resolveDeviceShelf,
  resolveShelfItems,
} from "../registry/shelf-layout.js";
import { buildPortIndex, lookupPort, preferredVerticalSide } from "../router/corridors.js";
import {
  BOTTOM_BADGE_OFFSET_Y_MM,
  computeExternalExitBadgeDimensions,
  EXTERNAL_BADGE_GAP_MM,
  type ResolvedCabinetEntry,
  resolveCabinetEntries,
  SIDE_BADGE_HALF_HEIGHT_MM,
  SIDE_BADGE_OFFSET_X_MM,
  TOP_BADGE_Y_MM,
} from "../router/entries.js";
import { filletPolyline, type Point2D, type StraightSegment } from "../router/fillets.js";
import { buildRackLayout, type RackLayout, type VerticalCorridor } from "../router/geometry.js";
import {
  BUNDLE_CLUSTER_MAX_GAP_MM,
  computeSideBundleTies,
  type SideLacingBarBand,
  type SideTieEligibleLeg,
  type SideTrunkZone,
} from "../router/ties.js";
import {
  assignCorridorTracks,
  DEFAULT_VISUAL_GAP_MM,
  type TrackAssignment,
  type TrackInterval,
} from "../router/tracks.js";
import {
  CABLE_DEFAULTS,
  cableStrokeWidthMm,
  rackHeightMm,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../standards.js";
import type {
  BundleTie,
  CableCatalogSpec,
  CableCategory,
  CableManagementItem,
  CableSpec,
  CableTieCategoryGroup,
  DeviceMetadata,
  DevicePlacement,
  DevicePowerSpec,
  ExternalEndpointSpec,
  ExternalExitEdge,
  ExternalExitMarker,
  RackSpec,
  ResolvedPort,
  RoutedSegment,
  RouteResult,
  ShelfItemCatalogSpec,
  SideFace,
  SvgLayerName,
  ZeroUPduCatalogSpec,
} from "../types.js";
import { isExternalEndpoint } from "../types.js";
import {
  formatHardwareTooltip,
  renderCableTiePoint,
  renderExternalExitBadge,
  resolveHardwareFill,
} from "./cable-management.js";
import { formatAdapterSummary } from "./port-icons.js";
import { escapeXml, fmtNum, isSafeSvgPathD, sanitizeSvgId, svgEl } from "./svg-escape.js";
import { resolveCableColorCss } from "./theme.js";

const SIDE_RAIL_THICKNESS_MM = 14;
const DEFAULT_FULL_DEPTH_MM = 700;
const DEFAULT_HALF_DEPTH_MM = 300;
const DEFAULT_SHELF_ITEM_DEPTH_MM = 200;

export interface SideViewGeometry {
  readonly face: SideFace;
  readonly depthMm: number;
  readonly usableDepthMm: number;
  readonly frontSetbackMm: number;
  readonly rearSetbackMm: number;
  readonly frontRailX: number;
  readonly rearLimitX: number;
}

export interface SideViewRenderBuckets {
  readonly devices: string;
  readonly labels: string;
  readonly cableManagement: string;
  readonly railsCma: string;
  readonly accessories: string;
  readonly cablesData: string;
  readonly cablesPower: string;
  readonly cablesAv: string;
  readonly cablesVideo: string;
  readonly cablesAudio: string;
  readonly cablesLighting: string;
  readonly cableTies: string;
}

/**
 * Third-angle orthographic projection geometry (Plan Section 3.1):
 * - `left` view: REAR on left (x=0), FRONT on right (x=depthMm).
 * - `right` view: FRONT on left (x=0), REAR on right (x=depthMm).
 */
export function computeSideViewGeometry(
  depthMm: number,
  usableDepthMm: number,
  face: SideFace,
): SideViewGeometry {
  const slackMm = Math.max(0, depthMm - usableDepthMm);
  const frontSetbackMm = Math.round(slackMm * 0.4);
  const rearSetbackMm = slackMm - frontSetbackMm;

  if (face === "left") {
    const frontRailX = depthMm - frontSetbackMm;
    const rearLimitX = frontRailX - usableDepthMm;
    return {
      face,
      depthMm,
      usableDepthMm,
      frontSetbackMm,
      rearSetbackMm,
      frontRailX,
      rearLimitX,
    };
  }

  const frontRailX = frontSetbackMm;
  const rearLimitX = frontRailX + usableDepthMm;
  return {
    face,
    depthMm,
    usableDepthMm,
    frontSetbackMm,
    rearSetbackMm,
    frontRailX,
    rearLimitX,
  };
}

export function computeSideBaseTrunks(geom: SideViewGeometry): {
  readonly frontDir: 1 | -1;
  readonly rearDir: 1 | -1;
  readonly baseFrontTrunkX: number;
  readonly baseRearTrunkX: number;
} {
  const frontDir: 1 | -1 = geom.face === "left" ? 1 : -1;
  const rearDir: 1 | -1 = geom.face === "left" ? -1 : 1;
  const baseFrontOffset = Math.min(28, Math.max(14, geom.frontSetbackMm * 0.45));
  const baseRearOffset = Math.min(36, Math.max(18, geom.rearSetbackMm * 0.45));
  return {
    frontDir,
    rearDir,
    baseFrontTrunkX: geom.frontRailX + frontDir * baseFrontOffset,
    baseRearTrunkX: geom.rearLimitX + rearDir * baseRearOffset,
  };
}

export function resolveDeviceDepthMm(
  device: DevicePlacement,
  metadata: DeviceMetadata | undefined,
  usableDepthMm: number,
): number {
  if (device.depthMm !== undefined) {
    return device.depthMm;
  }
  if (metadata?.depthMm !== undefined) {
    return metadata.depthMm;
  }
  const isFull = device.isFullDepth ?? metadata?.isFullDepth ?? false;
  return isFull ? Math.min(usableDepthMm, DEFAULT_FULL_DEPTH_MM) : DEFAULT_HALF_DEPTH_MM;
}

export function resolveDevicePower(
  device: DevicePlacement,
  metadata: DeviceMetadata | undefined,
): DevicePowerSpec | undefined {
  if (!metadata?.power && !device.power) {
    return undefined;
  }
  return { ...metadata?.power, ...device.power };
}

export function formatDevicePowerSummary(power: DevicePowerSpec): string | undefined {
  const parts: string[] = [];
  if (power.maxPowerWatts !== undefined) {
    parts.push(`${fmtNum(power.maxPowerWatts)}W max`);
  }
  if (power.poeBudgetWatts !== undefined) {
    parts.push(`${fmtNum(power.poeBudgetWatts)}W PoE`);
  }
  const psuFlags: string[] = [];
  if (power.psuRedundant) {
    psuFlags.push("redundant");
  }
  if (power.psuHotSwap) {
    psuFlags.push("hot-swap");
  }
  if (power.psuCount !== undefined) {
    parts.push(
      psuFlags.length > 0
        ? `${power.psuCount}x PSU (${psuFlags.join(", ")})`
        : `${power.psuCount}x PSU`,
    );
  } else if (psuFlags.length > 0) {
    parts.push(`PSU (${psuFlags.join(", ")})`);
  }
  if (power.upsCapacityVa !== undefined) {
    parts.push(`${fmtNum(power.upsCapacityVa)} VA`);
  }
  if (power.upsBatteryWh !== undefined) {
    parts.push(`${fmtNum(power.upsBatteryWh)} Wh`);
  }
  if (power.upsRuntimeFullLoadMin !== undefined) {
    parts.push(`${fmtNum(power.upsRuntimeFullLoadMin)}m @ 100%`);
  }
  if (power.upsRuntimeHalfLoadMin !== undefined) {
    parts.push(`${fmtNum(power.upsRuntimeHalfLoadMin)}m @ 50%`);
  }
  if (power.nominalVoltageV !== undefined) {
    parts.push(`${fmtNum(power.nominalVoltageV)}V`);
  }
  if (power.maxInputAmps !== undefined) {
    parts.push(`${fmtNum(power.maxInputAmps)}A`);
  }
  if (power.heatDissipationBtuHr !== undefined) {
    parts.push(`${fmtNum(power.heatDissipationBtuHr)} BTU/hr`);
  }
  if (power.upsBatteryBackup) {
    parts.push("UPS");
  }
  return parts.length > 0 ? parts.join(" \u00b7 ") : undefined;
}

function computeDeviceSideSpan(
  geom: SideViewGeometry,
  deviceFace: "front" | "rear",
  depthMm: number,
): {
  readonly xStart: number;
  readonly xEnd: number;
  readonly overflowX?: number;
  readonly overflowW?: number;
} {
  let xStart: number;
  let xEnd: number;

  if (geom.face === "left") {
    if (deviceFace === "front") {
      xEnd = geom.frontRailX;
      xStart = xEnd - depthMm;
    } else {
      xStart = geom.rearLimitX;
      xEnd = xStart + depthMm;
    }
  } else {
    if (deviceFace === "front") {
      xStart = geom.frontRailX;
      xEnd = xStart + depthMm;
    } else {
      xEnd = geom.rearLimitX;
      xStart = xEnd - depthMm;
    }
  }

  if (depthMm <= geom.usableDepthMm) {
    return { xStart, xEnd };
  }

  const overflowW = depthMm - geom.usableDepthMm;
  let overflowX: number;
  if (geom.face === "left") {
    overflowX = deviceFace === "front" ? xStart : geom.frontRailX;
  } else {
    overflowX = deviceFace === "front" ? geom.rearLimitX : xStart;
  }
  return { xStart, xEnd, overflowX, overflowW };
}

export function renderSideRackFrame(params: {
  readonly rack: RackSpec;
  readonly config: ResolvedRackConfiguration;
  readonly face: SideFace;
  readonly offsetX: number;
  readonly offsetY: number;
}): string {
  const { rack, config, face, offsetX, offsetY } = params;
  const heightMm = rackHeightMm(rack.uTotal);
  const geom = computeSideViewGeometry(config.depthMm, config.usableDepthMm, face);
  const parts: string[] = [];

  const leftEdgeLabel = face === "left" ? "REAR" : "FRONT";
  const rightEdgeLabel = face === "left" ? "FRONT" : "REAR";

  // Header title (LEFT / RIGHT) + subtle REAR/FRONT orientation labels
  parts.push(
    svgEl(
      "text",
      {
        x: fmtNum(config.depthMm / 2),
        y: fmtNum(-12),
        "text-anchor": "middle",
        "font-size": 16,
        "font-weight": "700",
        fill: "var(--rack-header-text)",
      },
      face.toUpperCase(),
    ),
    svgEl(
      "text",
      {
        x: 4,
        y: fmtNum(-12),
        "text-anchor": "start",
        "font-size": 9.5,
        "font-weight": "600",
        fill: "var(--rack-u-text)",
        "data-side-edge": leftEdgeLabel.toLowerCase(),
      },
      leftEdgeLabel,
    ),
    svgEl(
      "text",
      {
        x: fmtNum(config.depthMm - 4),
        y: fmtNum(-12),
        "text-anchor": "end",
        "font-size": 9.5,
        "font-weight": "600",
        fill: "var(--rack-u-text)",
        "data-side-edge": rightEdgeLabel.toLowerCase(),
      },
      rightEdgeLabel,
    ),
  );

  // Outer cabinet outline
  parts.push(
    svgEl("rect", {
      x: 0,
      y: 0,
      width: fmtNum(config.depthMm),
      height: fmtNum(heightMm),
      rx: 4,
      fill: "var(--rack-frame)",
      stroke: "var(--rack-frame-stroke)",
      "stroke-width": 2,
    }),
  );

  // Inner usable area background
  const usableLeft = Math.min(geom.frontRailX, geom.rearLimitX);
  parts.push(
    svgEl("rect", {
      x: fmtNum(usableLeft),
      y: 2,
      width: fmtNum(config.usableDepthMm),
      height: fmtNum(heightMm - 4),
      fill: "var(--rack-channel-bg)",
      "fill-opacity": 0.45,
    }),
  );

  // Front & rear vertical mounting rails
  const frontRailDrawX = geom.frontRailX - SIDE_RAIL_THICKNESS_MM / 2;
  const rearRailDrawX = geom.rearLimitX - SIDE_RAIL_THICKNESS_MM / 2;
  parts.push(
    svgEl("rect", {
      x: fmtNum(frontRailDrawX),
      y: 0,
      width: fmtNum(SIDE_RAIL_THICKNESS_MM),
      height: fmtNum(heightMm),
      fill: "var(--rack-rail)",
      "data-side-rail": "front",
    }),
    svgEl("rect", {
      x: fmtNum(rearRailDrawX),
      y: 0,
      width: fmtNum(SIDE_RAIL_THICKNESS_MM),
      height: fmtNum(heightMm),
      fill: "var(--rack-rail)",
      "data-side-rail": "rear",
    }),
  );

  // Dashed usable-depth guide line
  parts.push(
    svgEl("line", {
      x1: fmtNum(geom.rearLimitX),
      y1: 0,
      x2: fmtNum(geom.rearLimitX),
      y2: fmtNum(heightMm),
      stroke: "var(--rack-frame-stroke)",
      "stroke-width": 1.2,
      "stroke-dasharray": "5 4",
      "data-role": "usable-depth-guide",
    }),
  );

  // Horizontal U divider lines
  for (let u = 1; u <= rack.uTotal; u++) {
    const yTop = uToTopYMm(rack.uTotal, u, 1);
    parts.push(
      svgEl("line", {
        x1: 2,
        y1: fmtNum(yTop),
        x2: fmtNum(config.depthMm - 2),
        y2: fmtNum(yTop),
        stroke: "var(--rack-frame-stroke)",
        "stroke-width": 0.5,
        "stroke-opacity": 0.4,
      }),
    );
  }

  return svgEl(
    "g",
    {
      transform: `translate(${fmtNum(offsetX)}, ${fmtNum(offsetY)})`,
      "data-rack-frame": face,
    },
    parts.join(""),
  );
}

export function renderSideULabels(params: {
  readonly rack: RackSpec;
  readonly face: SideFace;
  readonly offsetX: number;
  readonly offsetY: number;
}): string {
  const { rack, face, offsetX, offsetY } = params;
  const badgeHeight = 14;
  const badgeWidth = rack.uTotal >= 100 ? 24 : 20;
  const badgeX = -badgeWidth - 2;
  const textX = badgeX + badgeWidth / 2;
  const parts: string[] = [];

  for (let u = 1; u <= rack.uTotal; u++) {
    const yCenter = uToTopYMm(rack.uTotal, u, 1) + U_HEIGHT_MM / 2;
    parts.push(
      svgEl("rect", {
        x: fmtNum(badgeX),
        y: fmtNum(yCenter - badgeHeight / 2),
        width: fmtNum(badgeWidth),
        height: fmtNum(badgeHeight),
        rx: 2,
        fill: "var(--rack-u-badge-bg, #ffffff)",
        stroke: "var(--rack-u-badge-border, #475569)",
        "stroke-width": 0.9,
      }),
      svgEl(
        "text",
        {
          x: fmtNum(textX),
          y: fmtNum(yCenter + 3.2),
          "text-anchor": "middle",
          "font-size": 9,
          "font-weight": "600",
          fill: "var(--rack-u-badge-text, #0f172a)",
        },
        `${u}`,
      ),
    );
  }

  return svgEl(
    "g",
    {
      transform: `translate(${fmtNum(offsetX)}, ${fmtNum(offsetY)})`,
      "data-u-labels-face": face,
    },
    parts.join(""),
  );
}

function renderSideDeviceLabel(params: {
  readonly deviceId: string;
  readonly label: string;
  readonly xStart: number;
  readonly widthMm: number;
  readonly yTop: number;
  readonly face: SideFace;
}): string {
  const { deviceId, label, xStart, widthMm, yTop, face } = params;
  const fontSize = 8.5;
  const padX = 5;
  const pillH = 12;
  const maxPillW = Math.max(24, widthMm - 8);
  const estTextW = Math.max(18, label.length * fontSize * 0.57);
  const pillW = Math.min(maxPillW, Math.round((estTextW + padX * 2) * 10) / 10);
  const pillX = xStart + 4;
  const pillY = yTop + 2.2;
  const maxChars = Math.max(3, Math.floor((pillW - padX * 2) / (fontSize * 0.57)));
  const displayLabel =
    label.length > maxChars ? `${label.slice(0, Math.max(1, maxChars - 1))}\u2026` : label;

  return svgEl(
    "g",
    {
      class: "rack-device-label",
      "data-label-for": sanitizeSvgId(`${deviceId}_${face}`),
      "data-device-id": sanitizeSvgId(deviceId),
      "pointer-events": "none",
    },
    [
      svgEl("rect", {
        x: fmtNum(pillX),
        y: fmtNum(pillY),
        width: fmtNum(pillW),
        height: fmtNum(pillH),
        rx: 2.5,
        fill: "var(--rack-label-bg, #0f172a)",
        stroke: "var(--rack-label-border, #64748b)",
        "stroke-width": 0.75,
      }),
      svgEl(
        "text",
        {
          x: fmtNum(pillX + padX),
          y: fmtNum(pillY + pillH / 2),
          "dominant-baseline": "central",
          "font-size": fmtNum(fontSize),
          "font-weight": "600",
          fill: "var(--rack-label-text, #f8fafc)",
        },
        escapeXml(displayLabel),
      ),
    ].join(""),
  );
}

function hardwareMatchesSide(item: CableManagementItem, face: SideFace): boolean {
  if (item.kind === "vertical-duct") {
    const side = item.side ?? "left";
    return side === face || side === "both";
  }
  if (item.kind === "pdu-0u") {
    const side = item.side ?? "right";
    return side === face || side === "both";
  }
  return false;
}

interface SideHorizontalSpan {
  readonly xStart: number;
  readonly xEnd: number;
}

interface PlannedSideCable {
  readonly cable: CableSpec;
  readonly resolved: ResolvedCableSpec;
  readonly category: CableCategory;
  readonly color: string;
  readonly odMm: number;
  readonly minBendRadiusMm: number;
  readonly fromPort: ResolvedPort;
  readonly toPort: ResolvedPort;
  readonly fromAnchor: Point2D;
  readonly toAnchor: Point2D;
  readonly passthroughY?: number;
  readonly passthroughKey?: string;
  readonly segment?: RoutedSegment;
}

interface PlannedSideExternalCable {
  readonly cable: CableSpec;
  readonly resolved: ResolvedCableSpec;
  readonly category: CableCategory;
  readonly color: string;
  readonly odMm: number;
  readonly minBendRadiusMm: number;
  readonly rackPort: ResolvedPort;
  readonly rackAnchor: Point2D;
  readonly exitEdge: ExternalExitEdge;
  readonly exitLabel: string;
  readonly flow: "ingress" | "egress";
  readonly entryId?: string;
  readonly targetFace: "front" | "rear";
  readonly segment?: RoutedSegment;
}

function resolvePortSideAnchor(
  geom: SideViewGeometry,
  port: ResolvedPort,
  deviceSpans: ReadonlyMap<string, SideHorizontalSpan>,
  shelfItemSpans: ReadonlyMap<string, SideHorizontalSpan>,
): Point2D | undefined {
  let span: SideHorizontalSpan | undefined;
  const slashIdx = port.portId.indexOf("/");
  if (slashIdx > 0) {
    const itemId = port.portId.slice(0, slashIdx);
    span = shelfItemSpans.get(`${port.deviceId}\0${itemId}`);
  }
  span ??= deviceSpans.get(port.deviceId);
  if (!span) {
    return undefined;
  }

  const isFrontPort = port.face === "front";
  const x =
    geom.face === "left"
      ? isFrontPort
        ? span.xEnd
        : span.xStart
      : isFrontPort
        ? span.xStart
        : span.xEnd;
  return { x, y: port.yMm };
}

function resolveCableCabinetSide(params: {
  readonly cable: CableSpec;
  readonly fromPort: ResolvedPort;
  readonly toPort: ResolvedPort;
  readonly category: CableCategory;
  readonly rack: RackSpec;
  readonly layout: RackLayout;
  readonly segments: readonly RoutedSegment[] | undefined;
}): SideFace {
  const { fromPort, toPort, category, rack, layout, segments } = params;

  if (segments && segments.length > 0) {
    for (const seg of segments) {
      if (seg.side !== undefined) {
        return seg.side;
      }
    }
    for (const seg of segments) {
      if (seg.slackLoop?.method === "vertical-hairpin" && Number.isFinite(seg.slackLoop.xMm)) {
        return seg.slackLoop.xMm < rack.widthMm / 2 ? "left" : "right";
      }
    }
    const avgX = (fromPort.xMm + toPort.xMm) / 2;
    return avgX < rack.widthMm / 2 ? "left" : "right";
  }

  // Fallback when composeRackSvg is called without routeResult:
  // mirror the router's vertical-channel vs direct-patch side selection.
  const crossesPlanes = fromPort.face !== toPort.face;
  const dy = Math.abs(toPort.yMm - fromPort.yMm);
  const dx = Math.abs(toPort.xMm - fromPort.xMm);
  if (crossesPlanes || dy > 2.5 * U_HEIGHT_MM || dx > 60) {
    return preferredVerticalSide(category, layout);
  }
  const avgX = (fromPort.xMm + toPort.xMm) / 2;
  return avgX < rack.widthMm / 2 ? "left" : "right";
}

function resolvePassthroughCorridor(params: {
  readonly cable: CableSpec;
  readonly fromPort: ResolvedPort;
  readonly toPort: ResolvedPort;
  readonly rack: RackSpec;
  readonly segments: readonly RoutedSegment[] | undefined;
}): { readonly yMm: number; readonly key: string } {
  const { cable, fromPort, toPort, rack, segments } = params;
  if (segments) {
    for (const seg of segments) {
      const marker = seg.portalMarkers[0];
      if (marker) {
        return { yMm: marker.yMm, key: marker.portalId };
      }
    }
  }

  const midY = (fromPort.yMm + toPort.yMm) / 2;
  const brushes = rack.hardware.filter(
    (hw) => hw.kind === "brush-passthrough" && hw.uStart !== undefined,
  );
  const explicit = cable.viaPassthroughId
    ? brushes.find((hw) => hw.id === cable.viaPassthroughId)
    : undefined;
  const chosen =
    explicit ??
    brushes.reduce<CableManagementItem | undefined>((best, hw) => {
      const y =
        uToTopYMm(rack.uTotal, hw.uStart ?? 1, hw.uHeight ?? 1) +
        ((hw.uHeight ?? 1) * U_HEIGHT_MM) / 2;
      if (!best) return hw;
      const bestY =
        uToTopYMm(rack.uTotal, best.uStart ?? 1, best.uHeight ?? 1) +
        ((best.uHeight ?? 1) * U_HEIGHT_MM) / 2;
      return Math.abs(y - midY) < Math.abs(bestY - midY) ? hw : best;
    }, undefined);

  if (chosen && chosen.uStart !== undefined) {
    const h = chosen.uHeight ?? 1;
    const yMm = uToTopYMm(rack.uTotal, chosen.uStart, h) + (h * U_HEIGHT_MM) / 2;
    return { yMm, key: chosen.id };
  }

  return { yMm: midY, key: `mid-${Math.round(midY)}` };
}

function formatSideLengthMm(mm: number): string {
  return mm >= 1000 ? `${fmtNum(mm / 1000)}m` : `${Math.round(mm)}mm`;
}

function formatSideCableTooltip(
  cable: CableSpec,
  resolved?: ResolvedCableSpec,
  segment?: RoutedSegment,
  entryById?: ReadonlyMap<string, ResolvedCabinetEntry>,
): string {
  const parts: string[] = [cable.label ?? cable.id];
  if (resolved?.catalog) {
    parts.push(`${resolved.catalog.name} \u2022 ${fmtNum(resolved.catalog.lengthM)}m`);
  }
  if (segment?.purchasedLengthMm !== undefined) {
    const modeSuffix = segment.lengthMode ? ` (${segment.lengthMode})` : "";
    parts.push(`Purchased: ${formatSideLengthMm(segment.purchasedLengthMm)}${modeSuffix}`);
  }
  if (segment?.routedLengthMm !== undefined) {
    parts.push(`Routed: ${formatSideLengthMm(segment.routedLengthMm)}`);
  }
  if (segment?.serviceLoopMm !== undefined && segment.serviceLoopMm > 0) {
    parts.push(`Service loop: ${formatSideLengthMm(segment.serviceLoopMm)}`);
  }
  if (segment?.excessSlackMm !== undefined && segment.excessSlackMm > 0) {
    parts.push(`Excess slack: ${formatSideLengthMm(segment.excessSlackMm)}`);
  }
  if (segment?.slackLoop) {
    const methodText =
      segment.slackLoop.method === "vertical-hairpin"
        ? "vertical hairpin"
        : segment.slackLoop.method === "spool-racetrack"
          ? `spool wrap, ${segment.slackLoop.loopCount} ${segment.slackLoop.loopCount === 1 ? "pass" : "passes"}`
          : segment.slackLoop.method === "lacing-fold"
            ? `lacing-bar fold, ${segment.slackLoop.loopCount} ${segment.slackLoop.loopCount === 1 ? "pass" : "passes"}`
            : `${segment.slackLoop.loopCount} ${segment.slackLoop.loopCount === 1 ? "pass" : "passes"}`;
    parts.push(`Slack: ${methodText} (${formatSideLengthMm(segment.slackLoop.slackMm)})`);
  }
  const avSpecs: string[] = [];
  if (resolved?.sdiStandard !== undefined) {
    avSpecs.push(resolved.sdiStandard.toUpperCase());
  }
  if (resolved?.impedanceOhms !== undefined) {
    avSpecs.push(`${resolved.impedanceOhms}\u03a9`);
  }
  const showMaxDist =
    cable.maxDistanceM !== undefined ||
    resolved?.catalog?.maxDistanceM !== undefined ||
    (resolved?.maxDistanceM !== undefined &&
      (resolved.category === "video" ||
        resolved.category === "audio" ||
        resolved.category === "lighting" ||
        segment?.externalExit !== undefined));
  if (showMaxDist && resolved?.maxDistanceM !== undefined) {
    avSpecs.push(`max ${fmtNum(resolved.maxDistanceM)}m`);
  }
  if (avSpecs.length > 0) {
    parts.push(avSpecs.join(", "));
  }
  if (segment?.externalExit) {
    const dir =
      segment.externalExit.flow === "ingress"
        ? "Ingress"
        : segment.externalExit.flow === "egress"
          ? "Egress"
          : "External";
    const entryName = segment.externalExit.entryId
      ? (entryById?.get(segment.externalExit.entryId)?.spec.label ?? segment.externalExit.entryId)
      : undefined;
    parts.push(
      entryName
        ? `${dir} (${segment.externalExit.edge}, ${entryName}): ${segment.externalExit.label}`
        : `${dir} (${segment.externalExit.edge}): ${segment.externalExit.label}`,
    );
  }
  if (resolved?.unidirectional) {
    parts.push("Unidirectional (source \u2192 sink)");
  }
  if (cable.fromAdapter) {
    parts.push(`Adapter: ${formatAdapterSummary(cable.fromAdapter)}`);
  }
  if (cable.toAdapter) {
    parts.push(`Adapter: ${formatAdapterSummary(cable.toAdapter)}`);
  }
  return parts.join(" \u2022 ");
}

const SIDE_CATEGORY_SEPARATION_MM = BUNDLE_CLUSTER_MAX_GAP_MM + 4;
const SIDE_BUNDLE_SEPARATION_MM = 6;

interface SideTrunkInterval extends TrackInterval {
  readonly categoryGroup: CableTieCategoryGroup;
  readonly corridorX?: number;
  readonly corridorDistFromRack?: number;
  readonly inBundle?: boolean;
}

function extractCorridorVerticalXs(
  svgPathD: string,
  corridor: VerticalCorridor | undefined,
): readonly number[] {
  if (!corridor) return [];
  const tokens = svgPathD.match(/[MmLlHhVvQqCcAaZz]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return [];

  let cmd = "";
  let x = 0;
  let y = 0;
  let i = 0;
  const runs: Array<{ x: number; len: number }> = [];

  const nextNum = (): number => {
    const val = Number(tokens[i]);
    i += 1;
    return Number.isFinite(val) ? val : 0;
  };

  const recordVert = (vx: number, y1: number, y2: number): void => {
    const len = Math.abs(y2 - y1);
    if (len < 2) return;
    if (vx < corridor.minX - 1 || vx > corridor.maxX + 1) return;
    const prev = runs[runs.length - 1];
    if (prev && Math.abs(prev.x - vx) <= 0.5) {
      prev.len += len;
    } else {
      runs.push({ x: vx, len });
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
      const nx = cmd === "m" ? x + nextNum() : nextNum();
      const ny = cmd === "m" ? y + nextNum() : nextNum();
      x = nx;
      y = ny;
      cmd = cmd === "m" ? "l" : "L";
    } else if (cmd === "L" || cmd === "l") {
      const nx = cmd === "l" ? x + nextNum() : nextNum();
      const ny = cmd === "l" ? y + nextNum() : nextNum();
      if (Math.abs(nx - x) < 0.1) recordVert((x + nx) / 2, y, ny);
      x = nx;
      y = ny;
    } else if (cmd === "H" || cmd === "h") {
      x = cmd === "h" ? x + nextNum() : nextNum();
    } else if (cmd === "V" || cmd === "v") {
      const ny = cmd === "v" ? y + nextNum() : nextNum();
      recordVert(x, y, ny);
      y = ny;
    } else if (cmd === "Q" || cmd === "q") {
      nextNum();
      nextNum();
      x = cmd === "q" ? x + nextNum() : nextNum();
      y = cmd === "q" ? y + nextNum() : nextNum();
    } else if (cmd === "C" || cmd === "c") {
      nextNum();
      nextNum();
      nextNum();
      nextNum();
      x = cmd === "c" ? x + nextNum() : nextNum();
      y = cmd === "c" ? y + nextNum() : nextNum();
    } else if (cmd === "A" || cmd === "a") {
      nextNum();
      nextNum();
      nextNum();
      nextNum();
      nextNum();
      x = cmd === "a" ? x + nextNum() : nextNum();
      y = cmd === "a" ? y + nextNum() : nextNum();
    } else {
      i += 1;
    }
  }

  return runs.map((r) => r.x);
}

interface PackedSideTrack {
  readonly corridorX: number | undefined;
  readonly inBundle: boolean;
  readonly items: Array<{ lo: number; hi: number; odMm: number }>;
}

function packSideTrackBucket(
  items: ReadonlyArray<{
    readonly id: string;
    readonly lo: number;
    readonly hi: number;
    readonly odMm: number;
    readonly corridorX: number | undefined;
    readonly inBundle: boolean;
  }>,
  strictCorridorLane: boolean,
): {
  readonly tracks: readonly PackedSideTrack[];
  readonly itemTrack: ReadonlyMap<string, number>;
} {
  const tracks: PackedSideTrack[] = [];
  const itemTrack = new Map<string, number>();

  for (const item of items) {
    let assigned = -1;
    for (let t = 0; t < tracks.length; t++) {
      const track = tracks[t];
      if (!track) continue;
      const sameCorridorLane = strictCorridorLane
        ? item.corridorX !== undefined &&
          track.corridorX !== undefined &&
          Math.abs(track.corridorX - item.corridorX) <= 0.5
        : item.corridorX === undefined ||
          (track.corridorX !== undefined && Math.abs(track.corridorX - item.corridorX) <= 0.5) ||
          t === tracks.length - 1;
      if (!sameCorridorLane) continue;
      const hasOverlap = track.items.some((o) => o.lo <= item.hi && item.lo <= o.hi);
      if (!hasOverlap) {
        track.items.push({ lo: item.lo, hi: item.hi, odMm: item.odMm });
        assigned = t;
        break;
      }
    }
    if (assigned === -1) {
      assigned = tracks.length;
      tracks.push({
        corridorX: item.corridorX,
        inBundle: item.inBundle,
        items: [{ lo: item.lo, hi: item.hi, odMm: item.odMm }],
      });
    }
    itemTrack.set(item.id, assigned);
  }

  return { tracks, itemTrack };
}

function assignGroupSideTracks(
  intervals: readonly SideTrunkInterval[],
  pinched: boolean,
): ReadonlyMap<string, TrackAssignment> {
  if (intervals.length === 0) {
    return new Map();
  }
  const hasCorridorOrder = intervals.some((item) => item.corridorX !== undefined);
  if (!hasCorridorOrder) {
    return assignCorridorTracks(intervals, { pinched });
  }

  const normalized = intervals
    .map((item) => ({
      id: item.id,
      lo: Math.min(item.start, item.end),
      hi: Math.max(item.start, item.end),
      odMm: Number.isFinite(item.odMm) && item.odMm > 0 ? item.odMm : 1,
      corridorX: item.corridorX,
      sortDist: item.corridorDistFromRack ?? item.corridorX ?? Infinity,
      inBundle: item.inBundle === true,
    }))
    .sort((a, b) => {
      if (a.sortDist !== b.sortDist) return a.sortDist - b.sortDist;
      if (a.lo !== b.lo) return a.lo - b.lo;
      if (a.hi !== b.hi) return a.hi - b.hi;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

  const hasBundled = normalized.some((item) => item.inBundle);
  const bundledItems = hasBundled ? normalized.filter((item) => item.inBundle) : [];
  const unbundledItems = hasBundled ? normalized.filter((item) => !item.inBundle) : normalized;

  const bundledPacked = packSideTrackBucket(bundledItems, true);
  const unbundledPacked = packSideTrackBucket(unbundledItems, false);

  const tracks: PackedSideTrack[] = [...bundledPacked.tracks, ...unbundledPacked.tracks];
  const itemTrack = new Map<string, number>();
  for (const [id, idx] of bundledPacked.itemTrack.entries()) {
    itemTrack.set(id, idx);
  }
  const unbundledOffset = bundledPacked.tracks.length;
  for (const [id, idx] of unbundledPacked.itemTrack.entries()) {
    itemTrack.set(id, unbundledOffset + idx);
  }

  const trackMaxOd = tracks.map((track) =>
    track.items.reduce((maxOd, item) => Math.max(maxOd, item.odMm), 0),
  );
  const baseVisualGap = pinched ? 0 : DEFAULT_VISUAL_GAP_MM;
  const rawCenters: number[] = [0];
  for (let t = 1; t < trackMaxOd.length; t++) {
    const prevTrack = tracks[t - 1] as PackedSideTrack;
    const currTrack = tracks[t] as PackedSideTrack;
    const prevCenter = rawCenters[t - 1] as number;
    const prevOd = trackMaxOd[t - 1] as number;
    const currOd = trackMaxOd[t] as number;

    let gap = baseVisualGap;
    if (prevTrack.inBundle !== currTrack.inBundle) {
      gap = Math.max(gap, SIDE_BUNDLE_SEPARATION_MM);
    } else if (
      prevTrack.inBundle &&
      prevTrack.corridorX !== undefined &&
      currTrack.corridorX !== undefined
    ) {
      const corridorEdgeGap =
        Math.abs(currTrack.corridorX - prevTrack.corridorX) -
        cableStrokeWidthMm(currOd) / 2 -
        cableStrokeWidthMm(prevOd) / 2;
      if (corridorEdgeGap > BUNDLE_CLUSTER_MAX_GAP_MM) {
        gap = Math.max(gap, SIDE_BUNDLE_SEPARATION_MM);
      }
    }

    rawCenters.push(prevCenter + (prevOd + currOd) / 2 + gap);
  }
  const mid = (rawCenters[rawCenters.length - 1] as number) / 2;
  const centeredOffsets = rawCenters.map((c) => {
    const val = c - mid;
    return Object.is(val, -0) ? 0 : val;
  });

  const result = new Map<string, TrackAssignment>();
  for (const [id, trackIndex] of itemTrack.entries()) {
    result.set(id, {
      trackIndex,
      offsetMm: centeredOffsets[trackIndex] as number,
    });
  }
  return result;
}

function toSideCategoryGroup(category: CableCategory): CableTieCategoryGroup {
  return category === "power" ? "power" : "data";
}

function layerForSideCableCategory(category: CableCategory): SvgLayerName {
  switch (category) {
    case "power":
      return "cables-power";
    case "av":
    case "video":
      return "cables-video";
    case "audio":
      return "cables-audio";
    case "lighting":
      return "cables-lighting";
    default:
      return "cables-data";
  }
}

function computeTrackGroupBounds(
  intervals: readonly SideTrunkInterval[],
  assigned: ReadonlyMap<string, TrackAssignment>,
): { readonly minEdge: number; readonly maxEdge: number } {
  let minEdge = Infinity;
  let maxEdge = -Infinity;
  for (const item of intervals) {
    const track = assigned.get(item.id);
    if (!track) continue;
    const halfOd = (Number.isFinite(item.odMm) && item.odMm > 0 ? item.odMm : 1) / 2;
    minEdge = Math.min(minEdge, track.offsetMm - halfOd);
    maxEdge = Math.max(maxEdge, track.offsetMm + halfOd);
  }
  return { minEdge, maxEdge };
}

/**
 * Assign side-view trunk lanes grouped by categoryGroup (data vs power) using
 * the same pinched track packing as front/rear vertical corridors so bundled
 * cables stay adjacent and never interleave across power/data boundaries.
 */
function assignSideTrunkTracks(
  intervals: readonly SideTrunkInterval[],
  pinched: boolean,
): ReadonlyMap<string, TrackAssignment> {
  if (intervals.length === 0) {
    return new Map();
  }

  const dataIntervals = intervals.filter((item) => item.categoryGroup === "data");
  const powerIntervals = intervals.filter((item) => item.categoryGroup === "power");
  const dataRaw = assignGroupSideTracks(dataIntervals, pinched);
  const powerRaw = assignGroupSideTracks(powerIntervals, pinched);

  if (dataRaw.size === 0) return powerRaw;
  if (powerRaw.size === 0) return dataRaw;

  const dataBounds = computeTrackGroupBounds(dataIntervals, dataRaw);
  const powerBounds = computeTrackGroupBounds(powerIntervals, powerRaw);
  const dataSpan = dataBounds.maxEdge - dataBounds.minEdge;
  const powerSpan = powerBounds.maxEdge - powerBounds.minEdge;
  const totalSpan = dataSpan + SIDE_CATEGORY_SEPARATION_MM + powerSpan;
  const dataShift = -totalSpan / 2 - dataBounds.minEdge;
  const powerShift = dataShift + dataSpan + SIDE_CATEGORY_SEPARATION_MM - powerBounds.minEdge;

  const merged = new Map<string, TrackAssignment>();
  let maxDataTrack = -1;
  for (const [id, track] of dataRaw.entries()) {
    maxDataTrack = Math.max(maxDataTrack, track.trackIndex);
    merged.set(id, {
      trackIndex: track.trackIndex,
      offsetMm: track.offsetMm + dataShift,
    });
  }
  const powerTrackBase = maxDataTrack + 1;
  for (const [id, track] of powerRaw.entries()) {
    merged.set(id, {
      trackIndex: powerTrackBase + track.trackIndex,
      offsetMm: track.offsetMm + powerShift,
    });
  }
  return merged;
}

function fitSideTracksToSetback(
  tracks: ReadonlyMap<string, TrackAssignment>,
  availableMm: number,
): ReadonlyMap<string, TrackAssignment> {
  if (tracks.size <= 1 || availableMm <= 0) return tracks;
  let minOff = Infinity;
  let maxOff = -Infinity;
  for (const t of tracks.values()) {
    if (t.offsetMm < minOff) minOff = t.offsetMm;
    if (t.offsetMm > maxOff) maxOff = t.offsetMm;
  }
  const span = maxOff - minOff;
  if (span <= availableMm || span <= 0) return tracks;
  const scale = Math.max(0.65, availableMm / span);
  const scaled = new Map<string, TrackAssignment>();
  for (const [id, t] of tracks.entries()) {
    scaled.set(id, {
      trackIndex: t.trackIndex,
      offsetMm: Math.round(t.offsetMm * scale * 100) / 100,
    });
  }
  return scaled;
}

function computeSideTrunkShift(
  baseTrunkX: number,
  dir: 1 | -1,
  tracks: ReadonlyMap<string, TrackAssignment>,
  depthMm: number,
): number {
  if (tracks.size === 0) return 0;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const track of tracks.values()) {
    const x = baseTrunkX + dir * track.offsetMm;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const margin = 8;
  if (minX < margin && maxX > depthMm - margin) {
    return 0;
  }
  if (minX < margin) {
    return margin - minX;
  }
  if (maxX > depthMm - margin) {
    return depthMm - margin - maxX;
  }
  return 0;
}

function buildSideTrunkZones(params: {
  readonly rack: RackSpec;
  readonly config: ResolvedRackConfiguration;
  readonly geom: SideViewGeometry;
  readonly layout: RackLayout;
  readonly frontDir: 1 | -1;
  readonly rearDir: 1 | -1;
}): readonly SideTrunkZone[] {
  const { rack, config, geom, layout, frontDir, rearDir } = params;
  const zones: SideTrunkZone[] = [];

  for (const trunkFace of ["front", "rear"] as const) {
    const corridor = layout.verticalCorridors.get(`${trunkFace}:${geom.face}`);
    if (!corridor?.pinchKind) continue;

    const railEdgeX =
      trunkFace === "front"
        ? geom.frontRailX + frontDir * (SIDE_RAIL_THICKNESS_MM / 2)
        : geom.rearLimitX + rearDir * (SIDE_RAIL_THICKNESS_MM / 2);

    const anchorXs: number[] = [railEdgeX];
    if (trunkFace === "rear") {
      for (const item of rack.hardware) {
        if (item.kind !== "vertical-duct" || !hardwareMatchesSide(item, geom.face)) continue;
        const ductW = 34;
        const rearEdgeX =
          geom.face === "left"
            ? Math.max(4, geom.rearLimitX - ductW - 6)
            : Math.min(config.depthMm - ductW - 4, geom.rearLimitX + 6);
        anchorXs.push(rearEdgeX, rearEdgeX + ductW);
      }
    }

    const lacingBarBands: SideLacingBarBand[] = [];
    for (const item of rack.hardware) {
      if (item.kind !== "lacing-bar") continue;
      const anchorFace = item.face === "front" ? "front" : "rear";
      if (anchorFace !== trunkFace && item.face !== "both") continue;
      const uStart = item.uStart ?? 1;
      const uHeight = item.uHeight ?? 1;
      const yTop = uToTopYMm(rack.uTotal, uStart, uHeight);
      const yBottom = yTop + uHeight * U_HEIGHT_MM;
      const barX =
        trunkFace === "front"
          ? geom.frontRailX + (geom.face === "left" ? 6 : -14)
          : geom.rearLimitX + (geom.face === "left" ? -14 : 6);
      lacingBarBands.push({ yTop, yBottom, anchorX: barX + 4 });
    }

    const minX =
      trunkFace === "front"
        ? geom.face === "left"
          ? geom.frontRailX - SIDE_RAIL_THICKNESS_MM / 2 - 2
          : 0
        : geom.face === "left"
          ? 0
          : geom.rearLimitX - SIDE_RAIL_THICKNESS_MM / 2 - 2;
    const maxX =
      trunkFace === "front"
        ? geom.face === "left"
          ? geom.depthMm
          : geom.frontRailX + SIDE_RAIL_THICKNESS_MM / 2 + 2
        : geom.face === "left"
          ? geom.rearLimitX + SIDE_RAIL_THICKNESS_MM / 2 + 2
          : geom.depthMm;

    zones.push({
      trunkFace,
      pinchKind: corridor.pinchKind,
      minX,
      maxX,
      anchorXs,
      lacingBarBands,
    });
  }

  return zones;
}

function resolveSideHairpinReturnX(
  trunkX: number,
  dir: 1 | -1,
  odMm: number,
  depthMm: number,
): number {
  const sep = Math.max(4, Math.min(8, odMm + 2));
  const primary = trunkX + dir * sep;
  if (primary >= 4 && primary <= depthMm - 4) {
    return primary;
  }
  const alt = trunkX - dir * sep;
  return Math.min(Math.max(alt, 4), depthMm - 4);
}

function buildSideCablePolyline(params: {
  readonly planned: PlannedSideCable;
  readonly frontTrunkX: number;
  readonly rearTrunkX: number;
  readonly frontReturnX?: number;
  readonly rearReturnX?: number;
  readonly frontDir: 1 | -1;
  readonly rearDir: 1 | -1;
  readonly depthMm: number;
  readonly passthroughY: number | undefined;
}): readonly Point2D[] {
  const {
    planned,
    frontTrunkX,
    rearTrunkX,
    frontReturnX,
    rearReturnX,
    frontDir,
    rearDir,
    depthMm,
    passthroughY,
  } = params;
  const { fromPort, toPort, fromAnchor, toAnchor } = planned;
  const hairpin =
    planned.segment?.slackLoop?.method === "vertical-hairpin"
      ? planned.segment.slackLoop
      : undefined;

  if (fromPort.face === "front" && toPort.face === "front") {
    if (hairpin) {
      const returnX =
        frontReturnX ?? resolveSideHairpinReturnX(frontTrunkX, frontDir, planned.odMm, depthMm);
      return [
        fromAnchor,
        { x: frontTrunkX, y: fromAnchor.y },
        { x: frontTrunkX, y: hairpin.yMm },
        { x: returnX, y: hairpin.yMm },
        { x: returnX, y: toAnchor.y },
        toAnchor,
      ];
    }
    return [
      fromAnchor,
      { x: frontTrunkX, y: fromAnchor.y },
      { x: frontTrunkX, y: toAnchor.y },
      toAnchor,
    ];
  }

  if (fromPort.face === "rear" && toPort.face === "rear") {
    if (hairpin) {
      const returnX =
        rearReturnX ?? resolveSideHairpinReturnX(rearTrunkX, rearDir, planned.odMm, depthMm);
      return [
        fromAnchor,
        { x: rearTrunkX, y: fromAnchor.y },
        { x: rearTrunkX, y: hairpin.yMm },
        { x: returnX, y: hairpin.yMm },
        { x: returnX, y: toAnchor.y },
        toAnchor,
      ];
    }
    return [
      fromAnchor,
      { x: rearTrunkX, y: fromAnchor.y },
      { x: rearTrunkX, y: toAnchor.y },
      toAnchor,
    ];
  }

  const passY = passthroughY ?? (fromAnchor.y + toAnchor.y) / 2;
  if (fromPort.face === "front") {
    if (hairpin && hairpin.face === "front") {
      const returnX =
        frontReturnX ?? resolveSideHairpinReturnX(frontTrunkX, frontDir, planned.odMm, depthMm);
      return [
        fromAnchor,
        { x: frontTrunkX, y: fromAnchor.y },
        { x: frontTrunkX, y: hairpin.yMm },
        { x: returnX, y: hairpin.yMm },
        { x: returnX, y: passY },
        { x: rearTrunkX, y: passY },
        { x: rearTrunkX, y: toAnchor.y },
        toAnchor,
      ];
    }
    if (hairpin && hairpin.face === "rear") {
      const returnX =
        rearReturnX ?? resolveSideHairpinReturnX(rearTrunkX, rearDir, planned.odMm, depthMm);
      return [
        fromAnchor,
        { x: frontTrunkX, y: fromAnchor.y },
        { x: frontTrunkX, y: passY },
        { x: rearTrunkX, y: passY },
        { x: rearTrunkX, y: hairpin.yMm },
        { x: returnX, y: hairpin.yMm },
        { x: returnX, y: toAnchor.y },
        toAnchor,
      ];
    }
    return [
      fromAnchor,
      { x: frontTrunkX, y: fromAnchor.y },
      { x: frontTrunkX, y: passY },
      { x: rearTrunkX, y: passY },
      { x: rearTrunkX, y: toAnchor.y },
      toAnchor,
    ];
  }

  if (hairpin && hairpin.face === "rear") {
    const returnX =
      rearReturnX ?? resolveSideHairpinReturnX(rearTrunkX, rearDir, planned.odMm, depthMm);
    return [
      fromAnchor,
      { x: rearTrunkX, y: fromAnchor.y },
      { x: rearTrunkX, y: hairpin.yMm },
      { x: returnX, y: hairpin.yMm },
      { x: returnX, y: passY },
      { x: frontTrunkX, y: passY },
      { x: frontTrunkX, y: toAnchor.y },
      toAnchor,
    ];
  }
  if (hairpin && hairpin.face === "front") {
    const returnX =
      frontReturnX ?? resolveSideHairpinReturnX(frontTrunkX, frontDir, planned.odMm, depthMm);
    return [
      fromAnchor,
      { x: rearTrunkX, y: fromAnchor.y },
      { x: rearTrunkX, y: passY },
      { x: frontTrunkX, y: passY },
      { x: frontTrunkX, y: hairpin.yMm },
      { x: returnX, y: hairpin.yMm },
      { x: returnX, y: toAnchor.y },
      toAnchor,
    ];
  }

  return [
    fromAnchor,
    { x: rearTrunkX, y: fromAnchor.y },
    { x: rearTrunkX, y: passY },
    { x: frontTrunkX, y: passY },
    { x: frontTrunkX, y: toAnchor.y },
    toAnchor,
  ];
}

function renderSideCables(params: {
  readonly rack: RackSpec;
  readonly config: ResolvedRackConfiguration;
  readonly geom: SideViewGeometry;
  readonly ports: ReadonlyMap<string, ResolvedPort>;
  readonly routeResult?: RouteResult;
  readonly deviceSpans: ReadonlyMap<string, SideHorizontalSpan>;
  readonly shelfItemSpans: ReadonlyMap<string, SideHorizontalSpan>;
  readonly resolveCable?: (slug: string) => CableCatalogSpec | undefined;
  readonly hiddenLayers?: ReadonlySet<SvgLayerName>;
}): {
  readonly data: string;
  readonly power: string;
  readonly av: string;
  readonly video: string;
  readonly audio: string;
  readonly lighting: string;
  readonly cableTies: string;
} {
  const {
    rack,
    config,
    geom,
    ports,
    routeResult,
    deviceSpans,
    shelfItemSpans,
    resolveCable,
    hiddenLayers,
  } = params;
  const portIndex = buildPortIndex(ports);
  const layout = buildRackLayout(rack, rack.hardware);
  const resolvedEntries = resolveCabinetEntries(layout, config.enclosure);
  const entryById = new Map<string, ResolvedCabinetEntry>(resolvedEntries.map((e) => [e.id, e]));
  const segmentsByCableId = new Map<string, RoutedSegment[]>();
  if (routeResult) {
    for (const seg of routeResult.segments) {
      const list = segmentsByCableId.get(seg.cableId) ?? [];
      list.push(seg);
      segmentsByCableId.set(seg.cableId, list);
    }
  }

  const { frontDir, rearDir, baseFrontTrunkX, baseRearTrunkX } = computeSideBaseTrunks(geom);
  const frontCorridor = layout.verticalCorridors.get(`front:${geom.face}`);
  const rearCorridor = layout.verticalCorridors.get(`rear:${geom.face}`);

  const canonicalMultiBundlesByFace = new Map<"front" | "rear", BundleTie[]>([
    ["front", []],
    ["rear", []],
  ]);
  if (routeResult?.bundleTies) {
    for (const tie of routeResult.bundleTies) {
      if (tie.orientation !== "horizontal" || tie.cableIds.length < 2) continue;
      const tieSide = tie.side ?? (tie.xMm < rack.widthMm / 2 ? "left" : "right");
      if (tieSide !== geom.face) continue;
      canonicalMultiBundlesByFace.get(tie.face)?.push(tie);
    }
  }

  const isLegInCanonicalBundle = (
    cableId: string,
    trunkFace: "front" | "rear",
    corridorX: number | undefined,
  ): boolean => {
    const bundles = canonicalMultiBundlesByFace.get(trunkFace);
    if (!bundles || bundles.length === 0) return false;
    return bundles.some((tie) => {
      if (!tie.cableIds.includes(cableId)) return false;
      if (corridorX === undefined) return true;
      const halfSpan = tie.spanMm / 2 + 4;
      return corridorX >= tie.xMm - halfSpan && corridorX <= tie.xMm + halfSpan;
    });
  };

  const findSegmentCorridorXs = (
    segs: readonly RoutedSegment[] | undefined,
    trunkFace: "front" | "rear",
    reverseOrder = false,
  ): readonly number[] => {
    if (!segs) return [];
    const corridor = trunkFace === "front" ? frontCorridor : rearCorridor;
    if (!corridor) return [];
    for (const seg of segs) {
      if (seg.face !== trunkFace) continue;
      const xs = extractCorridorVerticalXs(seg.svgPathD, corridor);
      if (xs.length > 0) {
        return reverseOrder && xs.length >= 2 ? [xs[xs.length - 1] as number, xs[0] as number] : xs;
      }
    }
    return [];
  };

  const toCorridorDistFromRack = (corridorX: number | undefined): number | undefined => {
    if (corridorX === undefined) return undefined;
    return geom.face === "left" ? layout.panelLeftX - corridorX : corridorX - layout.panelRightX;
  };

  const legCorridorXByKey = new Map<string, number>();

  const visibleCables: PlannedSideCable[] = [];
  const visibleExternalCables: PlannedSideExternalCable[] = [];
  const frontIntervals: SideTrunkInterval[] = [];
  const rearIntervals: SideTrunkInterval[] = [];
  const passIntervalsByKey = new Map<string, TrackInterval[]>();
  const rackH = rackHeightMm(rack.uTotal);

  for (const cable of rack.cables) {
    const fromExt = isExternalEndpoint(cable.from);
    const toExt = isExternalEndpoint(cable.to);
    if (fromExt && toExt) {
      continue;
    }

    const resolvedCable = resolveCableSpec(cable, resolveCable);
    if (!resolvedCable) {
      continue;
    }
    const defaults = CABLE_DEFAULTS[resolvedCable.type];
    const category = resolvedCable.category;
    const categoryGroup = toSideCategoryGroup(category);
    const segments = segmentsByCableId.get(cable.id);

    if (fromExt || toExt) {
      const extSpec = (fromExt ? cable.from : cable.to) as ExternalEndpointSpec;
      const rackRef = fromExt ? cable.to : cable.from;
      if (isExternalEndpoint(rackRef)) {
        continue;
      }
      const rackPort = lookupPort(ports, portIndex, rackRef);
      if (!rackPort) {
        continue;
      }
      const segSide = segments?.find((s) => s.side !== undefined)?.side;
      const cabinetSide = segSide ?? preferredVerticalSide(category, layout);
      if (cabinetSide !== geom.face) {
        continue;
      }
      const rackAnchor = resolvePortSideAnchor(geom, rackPort, deviceSpans, shelfItemSpans);
      if (!rackAnchor) {
        continue;
      }
      const rawColor = isValidColor(resolvedCable.color)
        ? resolvedCable.color
        : defaults.defaultColor;
      const color = resolveCableColorCss(rawColor);
      const extSeg = segments?.find((s) => s.externalExit !== undefined) ?? segments?.[0];
      const exitEdge: ExternalExitEdge = extSeg?.externalExit?.edge ?? extSpec.exit ?? "bottom";
      const exitLabel = extSeg?.externalExit?.label ?? extSpec.label;
      const flow: "ingress" | "egress" =
        extSeg?.externalExit?.flow ?? extSpec.directionHint ?? (fromExt ? "ingress" : "egress");
      const entryId = extSeg?.externalExit?.entryId ?? extSpec.entryId;
      const matchedEntry = entryId ? entryById.get(entryId) : undefined;
      const targetFace: "front" | "rear" =
        matchedEntry && matchedEntry.face !== "both" ? matchedEntry.face : rackPort.face;
      const exitY = exitEdge === "top" ? 0 : exitEdge === "bottom" ? rackH : rackAnchor.y;
      const extHairpin =
        extSeg?.slackLoop?.method === "vertical-hairpin" ? extSeg.slackLoop : undefined;
      const targetIntervals = targetFace === "front" ? frontIntervals : rearIntervals;

      const extCorridorXs = findSegmentCorridorXs(segments, targetFace, fromExt);
      const extLeg1X = extCorridorXs[0];
      const extLeg2X =
        extCorridorXs.length >= 2 ? extCorridorXs[extCorridorXs.length - 1] : extLeg1X;
      if (extLeg1X !== undefined) legCorridorXByKey.set(`${targetFace}:ext:${cable.id}`, extLeg1X);
      if (extLeg2X !== undefined) {
        legCorridorXByKey.set(`${targetFace}:ext:${cable.id}:slack`, extLeg2X);
      }

      const extLeg1Dist = toCorridorDistFromRack(extLeg1X);
      const extLeg2Dist = toCorridorDistFromRack(extLeg2X);

      if (extHairpin) {
        targetIntervals.push({
          id: `ext:${cable.id}`,
          start: rackAnchor.y,
          end: extHairpin.yMm,
          odMm: resolvedCable.odMm,
          destSortKey: extHairpin.yMm,
          categoryGroup,
          inBundle: isLegInCanonicalBundle(cable.id, targetFace, extLeg1X),
          ...(extLeg1X !== undefined ? { corridorX: extLeg1X } : {}),
          ...(extLeg1Dist !== undefined ? { corridorDistFromRack: extLeg1Dist } : {}),
        });
        targetIntervals.push({
          id: `ext:${cable.id}:slack`,
          start: extHairpin.yMm,
          end: exitY,
          odMm: resolvedCable.odMm,
          destSortKey: exitY,
          categoryGroup,
          inBundle: isLegInCanonicalBundle(cable.id, targetFace, extLeg2X),
          ...(extLeg2X !== undefined ? { corridorX: extLeg2X } : {}),
          ...(extLeg2Dist !== undefined ? { corridorDistFromRack: extLeg2Dist } : {}),
        });
      } else {
        targetIntervals.push({
          id: `ext:${cable.id}`,
          start: rackAnchor.y,
          end: exitY,
          odMm: resolvedCable.odMm,
          destSortKey: exitY,
          categoryGroup,
          inBundle: isLegInCanonicalBundle(cable.id, targetFace, extLeg1X),
          ...(extLeg1X !== undefined ? { corridorX: extLeg1X } : {}),
          ...(extLeg1Dist !== undefined ? { corridorDistFromRack: extLeg1Dist } : {}),
        });
      }
      visibleExternalCables.push({
        cable,
        resolved: resolvedCable,
        category,
        color,
        odMm: resolvedCable.odMm,
        minBendRadiusMm: resolvedCable.minBendRadiusMm,
        rackPort,
        rackAnchor,
        exitEdge,
        exitLabel,
        flow,
        ...(entryId !== undefined ? { entryId } : {}),
        targetFace,
        ...(extSeg !== undefined ? { segment: extSeg } : {}),
      });
      continue;
    }

    const fromPort = lookupPort(ports, portIndex, cable.from);
    const toPort = lookupPort(ports, portIndex, cable.to);
    if (!fromPort || !toPort) {
      continue;
    }

    const cabinetSide = resolveCableCabinetSide({
      cable,
      fromPort,
      toPort,
      category,
      rack,
      layout,
      segments,
    });
    if (cabinetSide !== geom.face) {
      continue;
    }

    const fromAnchor = resolvePortSideAnchor(geom, fromPort, deviceSpans, shelfItemSpans);
    const toAnchor = resolvePortSideAnchor(geom, toPort, deviceSpans, shelfItemSpans);
    if (!fromAnchor || !toAnchor) {
      continue;
    }

    const odMm = resolvedCable.odMm;
    const minBendRadiusMm = resolvedCable.minBendRadiusMm;
    const rawColor = isValidColor(resolvedCable.color)
      ? resolvedCable.color
      : defaults.defaultColor;
    const color = resolveCableColorCss(rawColor);
    const primarySeg = segments?.[0];
    const hairpin =
      primarySeg?.slackLoop?.method === "vertical-hairpin" ? primarySeg.slackLoop : undefined;

    let passthroughY: number | undefined;
    let passthroughKey: string | undefined;
    if (fromPort.face !== toPort.face) {
      const pass = resolvePassthroughCorridor({
        cable,
        fromPort,
        toPort,
        rack,
        segments,
      });
      passthroughY = pass.yMm;
      passthroughKey = pass.key;
      const list = passIntervalsByKey.get(pass.key) ?? [];
      list.push({
        id: cable.id,
        start: Math.min(baseFrontTrunkX, baseRearTrunkX),
        end: Math.max(baseFrontTrunkX, baseRearTrunkX),
        odMm,
        destSortKey: toAnchor.y,
      });
      passIntervalsByKey.set(pass.key, list);
    }

    const pushTrunkIntervals = (
      target: SideTrunkInterval[],
      trunkFace: "front" | "rear",
      startY: number,
      endY: number,
      destSortKey: number,
      hasHairpin: boolean,
    ): void => {
      const corridorXs = findSegmentCorridorXs(segments, trunkFace);
      const leg1X = corridorXs[0];
      const leg2X = corridorXs.length >= 2 ? corridorXs[corridorXs.length - 1] : leg1X;
      if (leg1X !== undefined) legCorridorXByKey.set(`${trunkFace}:${cable.id}`, leg1X);
      if (leg2X !== undefined) legCorridorXByKey.set(`${trunkFace}:${cable.id}:slack`, leg2X);

      const leg1Dist = toCorridorDistFromRack(leg1X);
      const leg2Dist = toCorridorDistFromRack(leg2X);

      if (hasHairpin && hairpin) {
        target.push({
          id: cable.id,
          start: startY,
          end: hairpin.yMm,
          odMm,
          destSortKey: hairpin.yMm,
          categoryGroup,
          inBundle: isLegInCanonicalBundle(cable.id, trunkFace, leg1X),
          ...(leg1X !== undefined ? { corridorX: leg1X } : {}),
          ...(leg1Dist !== undefined ? { corridorDistFromRack: leg1Dist } : {}),
        });
        target.push({
          id: `${cable.id}:slack`,
          start: hairpin.yMm,
          end: endY,
          odMm,
          destSortKey: endY,
          categoryGroup,
          inBundle: isLegInCanonicalBundle(cable.id, trunkFace, leg2X),
          ...(leg2X !== undefined ? { corridorX: leg2X } : {}),
          ...(leg2Dist !== undefined ? { corridorDistFromRack: leg2Dist } : {}),
        });
      } else {
        target.push({
          id: cable.id,
          start: startY,
          end: endY,
          odMm,
          destSortKey,
          categoryGroup,
          inBundle: isLegInCanonicalBundle(cable.id, trunkFace, leg1X),
          ...(leg1X !== undefined ? { corridorX: leg1X } : {}),
          ...(leg1Dist !== undefined ? { corridorDistFromRack: leg1Dist } : {}),
        });
      }
    };

    if (fromPort.face === "front" && toPort.face === "front") {
      pushTrunkIntervals(
        frontIntervals,
        "front",
        fromAnchor.y,
        toAnchor.y,
        toAnchor.y,
        hairpin !== undefined,
      );
    } else if (fromPort.face === "rear" && toPort.face === "rear") {
      pushTrunkIntervals(
        rearIntervals,
        "rear",
        fromAnchor.y,
        toAnchor.y,
        toAnchor.y,
        hairpin !== undefined,
      );
    } else if (passthroughY !== undefined) {
      const frontY = fromPort.face === "front" ? fromAnchor.y : toAnchor.y;
      const rearY = fromPort.face === "rear" ? fromAnchor.y : toAnchor.y;
      pushTrunkIntervals(
        frontIntervals,
        "front",
        frontY,
        passthroughY,
        passthroughY,
        hairpin?.face === "front",
      );
      pushTrunkIntervals(
        rearIntervals,
        "rear",
        passthroughY,
        rearY,
        rearY,
        hairpin?.face === "rear",
      );
    }

    visibleCables.push({
      cable,
      resolved: resolvedCable,
      category,
      color,
      odMm,
      minBendRadiusMm,
      fromPort,
      toPort,
      fromAnchor,
      toAnchor,
      ...(passthroughY !== undefined ? { passthroughY } : {}),
      ...(passthroughKey !== undefined ? { passthroughKey } : {}),
      ...(primarySeg !== undefined ? { segment: primarySeg } : {}),
    });
  }

  const frontPinched = layout.verticalCorridors.get(`front:${geom.face}`)?.pinched ?? false;
  const rearPinched = layout.verticalCorridors.get(`rear:${geom.face}`)?.pinched ?? false;
  const frontTracks = fitSideTracksToSetback(
    assignSideTrunkTracks(frontIntervals, frontPinched),
    Math.max(24, geom.frontSetbackMm - 10),
  );
  const rearTracks = fitSideTracksToSetback(
    assignSideTrunkTracks(rearIntervals, rearPinched),
    Math.max(24, geom.rearSetbackMm - 10),
  );
  const frontTrunkShift = computeSideTrunkShift(
    baseFrontTrunkX,
    frontDir,
    frontTracks,
    geom.depthMm,
  );
  const rearTrunkShift = computeSideTrunkShift(baseRearTrunkX, rearDir, rearTracks, geom.depthMm);

  const passTracksByKey = new Map<string, ReadonlyMap<string, { readonly offsetMm: number }>>();
  for (const [key, intervals] of passIntervalsByKey.entries()) {
    passTracksByKey.set(key, assignCorridorTracks(intervals));
  }

  const buckets: Record<CableCategory, string[]> = {
    data: [],
    power: [],
    av: [],
    video: [],
    audio: [],
    lighting: [],
  };
  const sideTieLegs: SideTieEligibleLeg[] = [];

  const clampFrontTrunkX = (rawX: number, frontPortXs: readonly number[]): number => {
    let x = rawX;
    if (frontPortXs.length > 0) {
      x =
        frontDir > 0
          ? Math.max(x, Math.max(...frontPortXs) + 12)
          : Math.min(x, Math.min(...frontPortXs) - 12);
    }
    return x;
  };

  const clampRearTrunkX = (rawX: number, rearPortXs: readonly number[]): number => {
    let x = rawX;
    if (rearPortXs.length > 0) {
      x =
        rearDir > 0
          ? Math.max(x, Math.max(...rearPortXs) + 14)
          : Math.min(x, Math.min(...rearPortXs) - 14);
    }
    return x;
  };

  const pushSideTieLegsForPath = (
    cableId: string,
    category: CableCategory,
    odMm: number,
    straightSegments: readonly StraightSegment[],
    legSpecs: ReadonlyArray<{ readonly trunkX: number; readonly corridorX: number | undefined }>,
  ): void => {
    if (legSpecs.length <= 1) {
      const corridorX = legSpecs[0]?.corridorX;
      sideTieLegs.push({
        cableId,
        category,
        odMm,
        straightSegments,
        ...(corridorX !== undefined ? { corridorX } : {}),
      });
      return;
    }
    for (const spec of legSpecs) {
      const legSegs = straightSegments.filter(
        (seg) =>
          Math.abs(seg.x1 - seg.x2) <= 0.1 && Math.abs((seg.x1 + seg.x2) / 2 - spec.trunkX) <= 0.5,
      );
      if (legSegs.length === 0) continue;
      sideTieLegs.push({
        cableId,
        category,
        odMm,
        straightSegments: legSegs,
        ...(spec.corridorX !== undefined ? { corridorX: spec.corridorX } : {}),
      });
    }
  };

  for (const planned of visibleCables) {
    const frontOffset = frontTracks.get(planned.cable.id)?.offsetMm ?? 0;
    const rearOffset = rearTracks.get(planned.cable.id)?.offsetMm ?? 0;
    const frontSlackTrack = frontTracks.get(`${planned.cable.id}:slack`);
    const rearSlackTrack = rearTracks.get(`${planned.cable.id}:slack`);
    const passOffset =
      planned.passthroughKey !== undefined
        ? (passTracksByKey.get(planned.passthroughKey)?.get(planned.cable.id)?.offsetMm ?? 0)
        : 0;

    // Guarantee trunk clears both port faces even for overflowing devices
    const frontPortXs: number[] = [];
    const rearPortXs: number[] = [];
    if (planned.fromPort.face === "front") frontPortXs.push(planned.fromAnchor.x);
    else rearPortXs.push(planned.fromAnchor.x);
    if (planned.toPort.face === "front") frontPortXs.push(planned.toAnchor.x);
    else rearPortXs.push(planned.toAnchor.x);

    const frontTrunkX = clampFrontTrunkX(
      baseFrontTrunkX + frontDir * frontOffset + frontTrunkShift,
      frontPortXs,
    );
    const rearTrunkX = clampRearTrunkX(
      baseRearTrunkX + rearDir * rearOffset + rearTrunkShift,
      rearPortXs,
    );
    const frontReturnX =
      frontSlackTrack !== undefined
        ? clampFrontTrunkX(
            baseFrontTrunkX + frontDir * frontSlackTrack.offsetMm + frontTrunkShift,
            frontPortXs,
          )
        : undefined;
    const rearReturnX =
      rearSlackTrack !== undefined
        ? clampRearTrunkX(
            baseRearTrunkX + rearDir * rearSlackTrack.offsetMm + rearTrunkShift,
            rearPortXs,
          )
        : undefined;

    const passthroughY =
      planned.passthroughY !== undefined ? planned.passthroughY + passOffset : undefined;

    const polyline = buildSideCablePolyline({
      planned,
      frontTrunkX,
      rearTrunkX,
      ...(frontReturnX !== undefined ? { frontReturnX } : {}),
      ...(rearReturnX !== undefined ? { rearReturnX } : {}),
      frontDir,
      rearDir,
      depthMm: geom.depthMm,
      passthroughY,
    });
    const filleted = filletPolyline({
      points: polyline,
      minBendRadiusMm: planned.minBendRadiusMm,
      cableId: planned.cable.id,
      face: planned.fromPort.face,
    });
    if (!isSafeSvgPathD(filleted.svgPathD)) {
      continue;
    }

    if (!hiddenLayers?.has(layerForSideCableCategory(planned.category))) {
      const legSpecs: Array<{ readonly trunkX: number; readonly corridorX: number | undefined }> =
        [];
      if (planned.fromPort.face === "front" || planned.toPort.face === "front") {
        legSpecs.push({
          trunkX: frontTrunkX,
          corridorX: legCorridorXByKey.get(`front:${planned.cable.id}`),
        });
        if (frontReturnX !== undefined) {
          legSpecs.push({
            trunkX: frontReturnX,
            corridorX: legCorridorXByKey.get(`front:${planned.cable.id}:slack`),
          });
        }
      }
      if (planned.fromPort.face === "rear" || planned.toPort.face === "rear") {
        legSpecs.push({
          trunkX: rearTrunkX,
          corridorX: legCorridorXByKey.get(`rear:${planned.cable.id}`),
        });
        if (rearReturnX !== undefined) {
          legSpecs.push({
            trunkX: rearReturnX,
            corridorX: legCorridorXByKey.get(`rear:${planned.cable.id}:slack`),
          });
        }
      }
      pushSideTieLegsForPath(
        planned.cable.id,
        planned.category,
        planned.odMm,
        filleted.straightSegments,
        legSpecs,
      );
    }

    const coreWidth = cableStrokeWidthMm(planned.odMm);
    const haloWidth = coreWidth + 2.6;
    const tooltipText = formatSideCableTooltip(
      planned.cable,
      planned.resolved,
      planned.segment,
      entryById,
    );
    const cableChildren: string[] = [
      svgEl("path", {
        d: filleted.svgPathD,
        fill: "none",
        stroke: "var(--rack-cable-halo)",
        "stroke-width": fmtNum(haloWidth),
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
      svgEl("path", {
        d: filleted.svgPathD,
        fill: "none",
        stroke: planned.color,
        "stroke-width": fmtNum(coreWidth),
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
    ];

    buckets[planned.category].push(
      svgEl(
        "g",
        {
          "data-side-cable": "true",
          "data-side-face": geom.face,
          "data-cable-id": sanitizeSvgId(planned.cable.id),
          "data-cable-category": planned.category,
          ...(planned.cable.slug ? { "data-cable-slug": planned.cable.slug } : {}),
          ...(planned.resolved.unidirectional ? { "data-unidirectional": "true" } : {}),
          "data-tooltip": tooltipText,
        },
        cableChildren.join(""),
      ),
    );
  }

  const preparedExternals: Array<{
    readonly ext: PlannedSideExternalCable;
    readonly trunkX: number;
    readonly returnX?: number;
    readonly exitPoint: Point2D;
    readonly polyline: readonly Point2D[];
  }> = [];

  for (const ext of visibleExternalCables) {
    const trackKey = `ext:${ext.cable.id}`;
    const slackTrackKey = `ext:${ext.cable.id}:slack`;
    const isFront = ext.targetFace === "front";
    const trackOffset = isFront
      ? (frontTracks.get(trackKey)?.offsetMm ?? 0)
      : (rearTracks.get(trackKey)?.offsetMm ?? 0);
    const slackTrack = isFront ? frontTracks.get(slackTrackKey) : rearTracks.get(slackTrackKey);
    const trunkDir: 1 | -1 = isFront ? frontDir : rearDir;
    const trunkShift = isFront ? frontTrunkShift : rearTrunkShift;
    const baseTrunkX = isFront ? baseFrontTrunkX : baseRearTrunkX;
    const rawTrunkX = baseTrunkX + trunkDir * trackOffset + trunkShift;
    const trunkX = Math.min(Math.max(rawTrunkX, 8), geom.depthMm - 8);
    const allocatedReturnX =
      slackTrack !== undefined
        ? Math.min(
            Math.max(baseTrunkX + trunkDir * slackTrack.offsetMm + trunkShift, 8),
            geom.depthMm - 8,
          )
        : undefined;
    const hairpin =
      ext.segment?.slackLoop?.method === "vertical-hairpin" ? ext.segment.slackLoop : undefined;

    let exitPoint: Point2D;
    let polyline: readonly Point2D[];
    let usedReturnX: number | undefined;
    if (ext.exitEdge === "top" || ext.exitEdge === "bottom") {
      const edgeY = ext.exitEdge === "top" ? 0 : rackH;
      if (hairpin) {
        const returnX =
          allocatedReturnX ?? resolveSideHairpinReturnX(trunkX, trunkDir, ext.odMm, geom.depthMm);
        usedReturnX = returnX;
        exitPoint = { x: returnX, y: edgeY };
        polyline = [
          ext.rackAnchor,
          { x: trunkX, y: ext.rackAnchor.y },
          { x: trunkX, y: hairpin.yMm },
          { x: returnX, y: hairpin.yMm },
          exitPoint,
        ];
      } else {
        exitPoint = { x: trunkX, y: edgeY };
        polyline = [ext.rackAnchor, { x: trunkX, y: ext.rackAnchor.y }, exitPoint];
      }
    } else if (ext.exitEdge === "rear") {
      exitPoint = { x: geom.face === "left" ? 0 : geom.depthMm, y: ext.rackAnchor.y };
      if (hairpin) {
        const returnX =
          allocatedReturnX ?? resolveSideHairpinReturnX(trunkX, trunkDir, ext.odMm, geom.depthMm);
        usedReturnX = returnX;
        polyline = [
          ext.rackAnchor,
          { x: trunkX, y: ext.rackAnchor.y },
          { x: trunkX, y: hairpin.yMm },
          { x: returnX, y: hairpin.yMm },
          { x: returnX, y: exitPoint.y },
          exitPoint,
        ];
      } else {
        polyline = [ext.rackAnchor, exitPoint];
      }
    } else {
      exitPoint = { x: trunkX, y: ext.rackAnchor.y };
      polyline = [ext.rackAnchor, exitPoint];
    }

    preparedExternals.push({
      ext,
      trunkX,
      ...(usedReturnX !== undefined ? { returnX: usedReturnX } : {}),
      exitPoint,
      polyline,
    });
  }

  // Spread side-view external badges per edge to prevent overlap
  const sideBadgeCoords = new Map<
    string,
    { readonly badgeXMm: number; readonly badgeYMm: number }
  >();
  const extByEdge = new Map<ExternalExitEdge, typeof preparedExternals>();
  for (const item of preparedExternals) {
    const list = extByEdge.get(item.ext.exitEdge) ?? [];
    list.push(item);
    extByEdge.set(item.ext.exitEdge, list);
  }
  for (const [edge, list] of extByEdge.entries()) {
    if (edge === "top" || edge === "bottom") {
      const sorted = list
        .slice()
        .sort(
          (a, b) => a.exitPoint.x - b.exitPoint.x || a.ext.cable.id.localeCompare(b.ext.cable.id),
        );
      let prevRight = -Infinity;
      const badgeYMm = edge === "top" ? TOP_BADGE_Y_MM : rackH + BOTTOM_BADGE_OFFSET_Y_MM;
      for (const item of sorted) {
        const halfW = computeExternalExitBadgeDimensions(item.ext.exitLabel).widthMm / 2;
        let bx = item.exitPoint.x;
        if (bx - halfW < prevRight + EXTERNAL_BADGE_GAP_MM) {
          bx = prevRight + EXTERNAL_BADGE_GAP_MM + halfW;
        }
        prevRight = bx + halfW;
        sideBadgeCoords.set(item.ext.cable.id, { badgeXMm: bx, badgeYMm });
      }
    } else if (edge === "rear") {
      const sorted = list
        .slice()
        .sort(
          (a, b) => a.exitPoint.y - b.exitPoint.y || a.ext.cable.id.localeCompare(b.ext.cable.id),
        );
      let prevBottom = -Infinity;
      const badgeXMm =
        geom.face === "left" ? -SIDE_BADGE_OFFSET_X_MM : geom.depthMm + SIDE_BADGE_OFFSET_X_MM;
      for (const item of sorted) {
        let by = item.exitPoint.y;
        if (by - SIDE_BADGE_HALF_HEIGHT_MM < prevBottom + EXTERNAL_BADGE_GAP_MM) {
          by = prevBottom + EXTERNAL_BADGE_GAP_MM + SIDE_BADGE_HALF_HEIGHT_MM;
        }
        prevBottom = by + SIDE_BADGE_HALF_HEIGHT_MM;
        sideBadgeCoords.set(item.ext.cable.id, { badgeXMm, badgeYMm: by });
      }
    }
  }

  for (const { ext, trunkX, returnX, exitPoint, polyline } of preparedExternals) {
    const filleted = filletPolyline({
      points: polyline,
      minBendRadiusMm: ext.minBendRadiusMm,
      cableId: ext.cable.id,
      face: ext.rackPort.face,
    });
    if (!isSafeSvgPathD(filleted.svgPathD)) {
      continue;
    }

    if (!hiddenLayers?.has(layerForSideCableCategory(ext.category))) {
      const legSpecs: Array<{ readonly trunkX: number; readonly corridorX: number | undefined }> = [
        {
          trunkX,
          corridorX: legCorridorXByKey.get(`${ext.targetFace}:ext:${ext.cable.id}`),
        },
      ];
      if (returnX !== undefined) {
        legSpecs.push({
          trunkX: returnX,
          corridorX: legCorridorXByKey.get(`${ext.targetFace}:ext:${ext.cable.id}:slack`),
        });
      }
      pushSideTieLegsForPath(
        ext.cable.id,
        ext.category,
        ext.odMm,
        filleted.straightSegments,
        legSpecs,
      );
    }

    const coreWidth = cableStrokeWidthMm(ext.odMm);
    const haloWidth = coreWidth + 2.6;
    const badgePos = sideBadgeCoords.get(ext.cable.id);
    const exitMarker: ExternalExitMarker = {
      edge: ext.exitEdge,
      xMm: exitPoint.x,
      yMm: exitPoint.y,
      label: ext.exitLabel,
      flow: ext.flow,
      ...(ext.entryId !== undefined ? { entryId: ext.entryId } : {}),
      ...(badgePos !== undefined
        ? { badgeXMm: badgePos.badgeXMm, badgeYMm: badgePos.badgeYMm }
        : {}),
    };
    const tooltipText = formatSideCableTooltip(ext.cable, ext.resolved, ext.segment, entryById);
    const extChildren: string[] = [
      svgEl("path", {
        d: filleted.svgPathD,
        fill: "none",
        stroke: "var(--rack-cable-halo)",
        "stroke-width": fmtNum(haloWidth),
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
      svgEl("path", {
        d: filleted.svgPathD,
        fill: "none",
        stroke: ext.color,
        "stroke-width": fmtNum(coreWidth),
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
      renderExternalExitBadge(exitMarker, ext.cable.id, ext.color),
    ];

    buckets[ext.category].push(
      svgEl(
        "g",
        {
          "data-side-cable": "true",
          "data-side-face": geom.face,
          "data-cable-id": sanitizeSvgId(ext.cable.id),
          "data-cable-category": ext.category,
          ...(ext.cable.slug ? { "data-cable-slug": ext.cable.slug } : {}),
          ...(ext.resolved.unidirectional ? { "data-unidirectional": "true" } : {}),
          "data-tooltip": tooltipText,
        },
        extChildren.join(""),
      ),
    );
  }

  const trunkZones = buildSideTrunkZones({
    rack,
    config,
    geom,
    layout,
    frontDir,
    rearDir,
  });
  const sideBundleTies = computeSideBundleTies({
    uTotal: rack.uTotal,
    totalHeightMm: rackH,
    zones: trunkZones,
    legs: sideTieLegs,
    side: geom.face,
    rackWidthMm: rack.widthMm,
    ...(routeResult?.bundleTies !== undefined ? { canonicalTies: routeResult.bundleTies } : {}),
  });
  const cableTies = sideBundleTies.map((tie) => renderCableTiePoint(tie)).join("");

  return {
    data: buckets.data.join(""),
    power: buckets.power.join(""),
    av: buckets.av.join(""),
    video: buckets.video.join(""),
    audio: buckets.audio.join(""),
    lighting: buckets.lighting.join(""),
    cableTies,
  };
}

export function renderSideViewContents(params: {
  readonly rack: RackSpec;
  readonly config: ResolvedRackConfiguration;
  readonly face: SideFace;
  readonly ports: ReadonlyMap<string, ResolvedPort>;
  readonly routeResult?: RouteResult;
  readonly resolveMetadata: (slug: string) => DeviceMetadata | undefined;
  readonly resolveShelfItem: (slug: string) => ShelfItemCatalogSpec | undefined;
  readonly resolveZeroUPdu?: (slug: string) => ZeroUPduCatalogSpec | undefined;
  readonly resolveCable?: (slug: string) => CableCatalogSpec | undefined;
  readonly scopeId?: string;
  readonly hiddenLayers?: ReadonlySet<SvgLayerName>;
}): SideViewRenderBuckets {
  const {
    rack,
    config,
    face,
    ports,
    routeResult,
    resolveMetadata,
    resolveShelfItem,
    resolveZeroUPdu,
    resolveCable,
    scopeId,
    hiddenLayers,
  } = params;
  const scopedId = (raw: string): string =>
    scopeId ? sanitizeSvgId(`${scopeId}_${raw}`) : sanitizeSvgId(raw);
  const geom = computeSideViewGeometry(config.depthMm, config.usableDepthMm, face);
  const rackH = rackHeightMm(rack.uTotal);
  const panelLeft = sideChannelWidthMm(rack.widthMm);

  const devicesParts: string[] = [];
  const labelsParts: string[] = [];
  const cableMgmtParts: string[] = [];
  const railsCmaParts: string[] = [];
  const accessoriesParts: string[] = [];

  const deviceSpans = new Map<string, SideHorizontalSpan>();
  const shelfItemSpans = new Map<string, SideHorizontalSpan>();

  const sortedDevices = rack.devices
    .slice()
    .sort((a, b) => b.uStart - a.uStart || a.id.localeCompare(b.id));

  for (const device of sortedDevices) {
    const meta = device.slug ? resolveMetadata(device.slug) : undefined;
    const depthMm = resolveDeviceDepthMm(device, meta, config.usableDepthMm);
    const resolvedPower = resolveDevicePower(device, meta);
    const powerSummary = resolvedPower ? formatDevicePowerSummary(resolvedPower) : undefined;
    const yTop = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
    const heightMm = device.uHeight * U_HEIGHT_MM;
    const label = device.name ?? device.id;
    const span = computeDeviceSideSpan(geom, device.face, depthMm);

    deviceSpans.set(device.id, {
      xStart: span.xStart,
      xEnd: span.xEnd,
    });

    const shelfSpec = resolveDeviceShelf(device, meta);
    if (shelfSpec) {
      const shelfGeom = computeShelfGeometry({
        rack,
        device,
        shelf: shelfSpec,
        panelLeftMm: panelLeft,
      });
      const shelfItems = resolveShelfItems({
        device,
        shelfGeom,
        resolveShelfItem,
      });
      const deckParts: string[] = [
        // Support bracket at mounting rail
        svgEl("rect", {
          x: fmtNum(device.face === "front" ? geom.frontRailX - 4 : geom.rearLimitX - 4),
          y: fmtNum(yTop + 2),
          width: 8,
          height: fmtNum(Math.max(8, heightMm - 4)),
          rx: 1.5,
          fill: "var(--rack-shelf-bracket-bg)",
          stroke: "var(--rack-shelf-bracket-stroke)",
          "stroke-width": 1,
        }),
        // Horizontal metal deck
        svgEl("rect", {
          x: fmtNum(span.xStart),
          y: fmtNum(shelfGeom.deckTopYMm),
          width: fmtNum(depthMm),
          height: fmtNum(shelfGeom.deckThicknessMm),
          rx: 1,
          fill: "var(--rack-shelf-deck-bg)",
          stroke: "var(--rack-shelf-deck-stroke)",
          "stroke-width": 0.9,
        }),
      ];

      for (const item of shelfItems) {
        const itemDepth = item.depthMm ?? DEFAULT_SHELF_ITEM_DEPTH_MM;
        const itemSpan = computeDeviceSideSpan(geom, item.face, itemDepth);
        shelfItemSpans.set(`${device.id}\0${item.item.id}`, {
          xStart: itemSpan.xStart,
          xEnd: itemSpan.xEnd,
        });
        const itemParts: string[] = [
          svgEl("rect", {
            x: fmtNum(itemSpan.xStart),
            y: fmtNum(item.yMm),
            width: fmtNum(itemDepth),
            height: fmtNum(item.heightMm),
            rx: 2,
            fill: "var(--rack-shelf-item-bg)",
            stroke: "var(--rack-shelf-item-stroke)",
            "stroke-width": 1.1,
          }),
        ];
        if (itemSpan.overflowX !== undefined && itemSpan.overflowW !== undefined) {
          itemParts.push(
            svgEl("rect", {
              x: fmtNum(itemSpan.overflowX),
              y: fmtNum(item.yMm),
              width: fmtNum(itemSpan.overflowW),
              height: fmtNum(item.heightMm),
              fill: "var(--rack-diag-error)",
              "fill-opacity": 0.2,
              stroke: "var(--rack-diag-error)",
              "stroke-width": 1.4,
              "stroke-dasharray": "4 2",
              "data-depth-overflow": "true",
            }),
          );
        }
        const itemTooltip = `${item.name} \u2014 ${fmtNum(itemDepth)} mm depth`;
        deckParts.push(
          svgEl(
            "g",
            {
              "data-shelf-item-id": sanitizeSvgId(item.item.id),
              "data-depth-mm": fmtNum(itemDepth),
              "data-tooltip": itemTooltip,
            },
            itemParts.join(""),
          ),
        );
      }

      const shelfBaseTooltip = `${label} \u2014 ${fmtNum(depthMm)} mm depth`;
      const shelfTooltip = powerSummary
        ? `${shelfBaseTooltip} \u2022 ${powerSummary}`
        : shelfBaseTooltip;
      devicesParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${device.id}_${face}`),
            "data-device-id": sanitizeSvgId(device.id),
            "data-shelf-side": "true",
            "data-side-face": face,
            "data-depth-mm": fmtNum(depthMm),
            "data-tooltip": shelfTooltip,
          },
          deckParts.join(""),
        ),
      );
      labelsParts.push(
        renderSideDeviceLabel({
          deviceId: device.id,
          label,
          xStart: span.xStart,
          widthMm: depthMm,
          yTop: shelfGeom.headroomTopYMm,
          face,
        }),
      );
      continue;
    }

    const fill =
      device.color && isValidColor(device.color)
        ? device.color
        : device.face === "rear"
          ? "var(--rack-device-rear-bg)"
          : "var(--rack-device-bg)";
    const devParts: string[] = [
      svgEl("rect", {
        x: fmtNum(span.xStart),
        y: fmtNum(yTop + 1),
        width: fmtNum(depthMm),
        height: fmtNum(heightMm - 2),
        rx: 2,
        fill,
        stroke: "var(--rack-device-stroke)",
        "stroke-width": 1.2,
      }),
    ];

    if (span.overflowX !== undefined && span.overflowW !== undefined) {
      devParts.push(
        svgEl("rect", {
          x: fmtNum(span.overflowX),
          y: fmtNum(yTop + 1),
          width: fmtNum(span.overflowW),
          height: fmtNum(heightMm - 2),
          rx: 1,
          fill: "var(--rack-diag-error)",
          "fill-opacity": 0.2,
          stroke: "var(--rack-diag-error)",
          "stroke-width": 1.5,
          "stroke-dasharray": "4 2",
          "data-depth-overflow": "true",
        }),
      );
    }

    const baseTooltip = `${label} \u2014 ${fmtNum(depthMm)} mm depth (${device.face}-mounted)`;
    const tooltip = powerSummary ? `${baseTooltip} \u2022 ${powerSummary}` : baseTooltip;
    devicesParts.push(
      svgEl(
        "g",
        {
          id: scopedId(`${device.id}_${face}`),
          "data-device-id": sanitizeSvgId(device.id),
          "data-side-face": face,
          "data-depth-mm": fmtNum(depthMm),
          "data-tooltip": tooltip,
        },
        devParts.join(""),
      ),
    );
    labelsParts.push(
      renderSideDeviceLabel({
        deviceId: device.id,
        label,
        xStart: span.xStart,
        widthMm: depthMm,
        yTop,
        face,
      }),
    );
  }

  // Side-view hardware: vertical ducts, 0U PDUs, CMA rails, lighting
  for (const item of rack.hardware) {
    const fill = resolveHardwareFill(item);
    if (hardwareMatchesSide(item, face)) {
      const pduCatalog =
        item.kind === "pdu-0u" && item.slug && resolveZeroUPdu
          ? resolveZeroUPdu(item.slug)
          : undefined;
      const ductW = item.kind === "pdu-0u" ? 28 : 34;
      const rearEdgeX =
        face === "left"
          ? Math.max(4, geom.rearLimitX - ductW - 6)
          : Math.min(config.depthMm - ductW - 4, geom.rearLimitX + 6);
      const uStart = item.uStart ?? 1;
      const uHeight = item.uHeight ?? rack.uTotal - uStart + 1;
      const topY = item.uStart !== undefined ? uToTopYMm(rack.uTotal, uStart, uHeight) : 4;
      const h = item.uStart !== undefined ? uHeight * U_HEIGHT_MM : rackH - 8;

      if (item.kind === "pdu-0u") {
        deviceSpans.set(item.id, {
          xStart: rearEdgeX,
          xEnd: rearEdgeX + ductW,
        });
      }

      const hwLabel = item.label ?? pduCatalog?.name ?? item.id;
      const pduPower =
        item.kind === "pdu-0u" && (pduCatalog?.power || item.power)
          ? { ...pduCatalog?.power, ...item.power }
          : undefined;
      const pduPowerSummary = pduPower ? formatDevicePowerSummary(pduPower) : undefined;
      const hwTooltip = pduPowerSummary ? `${hwLabel} \u2014 ${pduPowerSummary}` : hwLabel;

      cableMgmtParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${item.id}_${face}`),
            "data-hw-kind": item.kind,
            "data-tooltip": hwTooltip,
          },
          svgEl("rect", {
            x: fmtNum(rearEdgeX),
            y: fmtNum(topY),
            width: fmtNum(ductW),
            height: fmtNum(Math.max(12, h)),
            rx: 2.5,
            fill,
            stroke: "var(--rack-hw-stroke)",
            "stroke-width": 1.1,
          }),
        ),
      );
      continue;
    }

    if (item.kind === "lacing-bar") {
      const uStart = item.uStart ?? 1;
      const uHeight = item.uHeight ?? 1;
      const yTop = uToTopYMm(rack.uTotal, uStart, uHeight);
      const h = uHeight * U_HEIGHT_MM;
      const midY = yTop + h / 2;
      const anchorFace = item.face === "front" ? "front" : "rear";
      const barX =
        anchorFace === "front"
          ? geom.frontRailX + (face === "left" ? 6 : -14)
          : geom.rearLimitX + (face === "left" ? -14 : 6);
      const tooltip = formatHardwareTooltip(item, anchorFace);
      cableMgmtParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${item.id}_${face}`),
            class: "rack-hw rack-hw-lacing-bar",
            "data-hw-kind": item.kind,
            "data-tooltip": tooltip,
          },
          svgEl("rect", {
            x: fmtNum(barX),
            y: fmtNum(midY - 3.5),
            width: 8,
            height: 7,
            rx: 1.5,
            fill: "var(--rack-lacing-bar-fill)",
            "fill-opacity": 0.65,
            stroke: "var(--rack-lacing-bar-stroke)",
            "stroke-width": 0.85,
          }),
        ),
      );
      continue;
    }

    if (item.kind === "slack-spool") {
      if (item.side && item.side !== "both" && item.side !== face) {
        continue;
      }
      const uStart = item.uStart ?? 1;
      const uHeight = item.uHeight ?? 1;
      const yTop =
        item.uStart !== undefined ? uToTopYMm(rack.uTotal, uStart, uHeight) : rackH / 2 - 16;
      const h = item.uStart !== undefined ? uHeight * U_HEIGHT_MM : 32;
      const midY = yTop + h / 2;
      const anchorFace = item.face === "front" ? "front" : "rear";
      const cx =
        anchorFace === "front"
          ? geom.frontRailX + (face === "left" ? 12 : -12)
          : geom.rearLimitX + (face === "left" ? -12 : 12);
      const tooltip = formatHardwareTooltip(item, anchorFace);
      cableMgmtParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${item.id}_${face}`),
            class: "rack-hw rack-hw-slack-spool",
            "data-hw-kind": item.kind,
            "data-tooltip": tooltip,
          },
          [
            svgEl("circle", {
              cx: fmtNum(cx),
              cy: fmtNum(midY),
              r: 11,
              fill: "var(--rack-slack-fill)",
              stroke: "var(--rack-slack-stroke)",
              "stroke-width": 0.95,
              "stroke-opacity": 0.65,
              "stroke-dasharray": "3 2",
            }),
            svgEl("circle", {
              cx: fmtNum(cx),
              cy: fmtNum(midY),
              r: 4.5,
              fill: "var(--rack-hw-fill)",
              "fill-opacity": 0.75,
              stroke: "var(--rack-hw-stroke)",
              "stroke-width": 0.8,
            }),
          ].join(""),
        ),
      );
      continue;
    }

    if (item.kind === "rails-cma") {
      const uStart = item.uStart ?? 1;
      const uHeight = item.uHeight ?? 1;
      const yTop = uToTopYMm(rack.uTotal, uStart, uHeight);
      const h = uHeight * U_HEIGHT_MM;
      const railLeft = Math.min(geom.frontRailX, geom.rearLimitX);
      const cmaArmX = face === "left" ? geom.rearLimitX - 24 : geom.rearLimitX;
      const midY = yTop + h / 2;

      railsCmaParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${item.id}_${face}`),
            "data-hw-kind": item.kind,
            "data-tooltip": item.label ?? item.id,
          },
          [
            svgEl("rect", {
              x: fmtNum(railLeft),
              y: fmtNum(midY - 4),
              width: fmtNum(config.usableDepthMm),
              height: 8,
              rx: 1.5,
              fill: "var(--rack-cma-fill)",
              "fill-opacity": 0.45,
              stroke: "var(--rack-hw-stroke)",
              "stroke-width": 0.9,
              "stroke-dasharray": "6 3",
            }),
            // Accordion CMA arm behind rear rail
            svgEl("path", {
              d: `M ${fmtNum(geom.rearLimitX)} ${fmtNum(yTop + 6)} L ${fmtNum(cmaArmX + 12)} ${fmtNum(midY)} L ${fmtNum(geom.rearLimitX)} ${fmtNum(yTop + h - 6)}`,
              fill: "none",
              stroke: "var(--rack-cma-fill)",
              "stroke-width": 2.4,
              "stroke-linecap": "round",
              "stroke-linejoin": "round",
            }),
          ].join(""),
        ),
      );
      continue;
    }

    if (item.kind === "lighting") {
      const y = item.side === "bottom" ? rackH - 10 : 4;
      accessoriesParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${item.id}_${face}`),
            "data-hw-kind": item.kind,
            "data-tooltip": item.label ?? item.id,
          },
          svgEl("rect", {
            x: fmtNum(Math.min(geom.frontRailX, geom.rearLimitX)),
            y: fmtNum(y),
            width: fmtNum(config.usableDepthMm),
            height: 6,
            rx: 2,
            fill,
          }),
        ),
      );
    }
  }

  const sideCables = renderSideCables({
    rack,
    config,
    geom,
    ports,
    ...(routeResult ? { routeResult } : {}),
    deviceSpans,
    shelfItemSpans,
    ...(resolveCable ? { resolveCable } : {}),
    ...(hiddenLayers ? { hiddenLayers } : {}),
  });

  return {
    devices: devicesParts.join(""),
    labels: labelsParts.join(""),
    cableManagement: cableMgmtParts.join(""),
    railsCma: railsCmaParts.join(""),
    accessories: accessoriesParts.join(""),
    cablesData: sideCables.data,
    cablesPower: sideCables.power,
    cablesAv: sideCables.av,
    cablesVideo: sideCables.video,
    cablesAudio: sideCables.audio,
    cablesLighting: sideCables.lighting,
    cableTies: sideCables.cableTies,
  };
}
