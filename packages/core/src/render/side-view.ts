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
import { filletPolyline, type Point2D } from "../router/fillets.js";
import { buildRackLayout, type RackLayout } from "../router/geometry.js";
import { assignCorridorTracks, type TrackInterval } from "../router/tracks.js";
import {
  CABLE_DEFAULTS,
  rackHeightMm,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../standards.js";
import type {
  CableCatalogSpec,
  CableCategory,
  CableManagementItem,
  CableSpec,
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
  readonly frontDir: 1 | -1;
  readonly rearDir: 1 | -1;
  readonly depthMm: number;
  readonly passthroughY: number | undefined;
}): readonly Point2D[] {
  const { planned, frontTrunkX, rearTrunkX, frontDir, rearDir, depthMm, passthroughY } = params;
  const { fromPort, toPort, fromAnchor, toAnchor } = planned;
  const hairpin =
    planned.segment?.slackLoop?.method === "vertical-hairpin"
      ? planned.segment.slackLoop
      : undefined;

  if (fromPort.face === "front" && toPort.face === "front") {
    if (hairpin) {
      const returnX = resolveSideHairpinReturnX(frontTrunkX, frontDir, planned.odMm, depthMm);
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
      const returnX = resolveSideHairpinReturnX(rearTrunkX, rearDir, planned.odMm, depthMm);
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
      const returnX = resolveSideHairpinReturnX(frontTrunkX, frontDir, planned.odMm, depthMm);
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
      const returnX = resolveSideHairpinReturnX(rearTrunkX, rearDir, planned.odMm, depthMm);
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
    const returnX = resolveSideHairpinReturnX(rearTrunkX, rearDir, planned.odMm, depthMm);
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
    const returnX = resolveSideHairpinReturnX(frontTrunkX, frontDir, planned.odMm, depthMm);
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
}): {
  readonly data: string;
  readonly power: string;
  readonly av: string;
  readonly video: string;
  readonly audio: string;
  readonly lighting: string;
} {
  const { rack, config, geom, ports, routeResult, deviceSpans, shelfItemSpans, resolveCable } =
    params;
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

  const visibleCables: PlannedSideCable[] = [];
  const visibleExternalCables: PlannedSideExternalCable[] = [];
  const frontIntervals: TrackInterval[] = [];
  const rearIntervals: TrackInterval[] = [];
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
      const interval: TrackInterval = {
        id: `ext:${cable.id}`,
        start: rackAnchor.y,
        end: exitY,
        odMm: resolvedCable.odMm,
        destSortKey: exitY,
      };
      if (targetFace === "front") {
        frontIntervals.push(interval);
      } else {
        rearIntervals.push(interval);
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

    if (fromPort.face === "front" && toPort.face === "front") {
      frontIntervals.push({
        id: cable.id,
        start: fromAnchor.y,
        end: toAnchor.y,
        odMm,
        destSortKey: toAnchor.y,
      });
    } else if (fromPort.face === "rear" && toPort.face === "rear") {
      rearIntervals.push({
        id: cable.id,
        start: fromAnchor.y,
        end: toAnchor.y,
        odMm,
        destSortKey: toAnchor.y,
      });
    } else if (passthroughY !== undefined) {
      const frontY = fromPort.face === "front" ? fromAnchor.y : toAnchor.y;
      const rearY = fromPort.face === "rear" ? fromAnchor.y : toAnchor.y;
      frontIntervals.push({
        id: cable.id,
        start: frontY,
        end: passthroughY,
        odMm,
        destSortKey: passthroughY,
      });
      rearIntervals.push({
        id: cable.id,
        start: passthroughY,
        end: rearY,
        odMm,
        destSortKey: rearY,
      });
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
      ...(segments?.[0] !== undefined ? { segment: segments[0] } : {}),
    });
  }

  const frontTracks = assignCorridorTracks(frontIntervals);
  const rearTracks = assignCorridorTracks(rearIntervals);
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

  for (const planned of visibleCables) {
    const frontOffset = frontTracks.get(planned.cable.id)?.offsetMm ?? 0;
    const rearOffset = rearTracks.get(planned.cable.id)?.offsetMm ?? 0;
    const passOffset =
      planned.passthroughKey !== undefined
        ? (passTracksByKey.get(planned.passthroughKey)?.get(planned.cable.id)?.offsetMm ?? 0)
        : 0;

    let frontTrunkX = baseFrontTrunkX + frontDir * frontOffset;
    let rearTrunkX = baseRearTrunkX + rearDir * rearOffset;

    // Guarantee trunk clears both port faces even for overflowing devices
    const frontPortXs: number[] = [];
    const rearPortXs: number[] = [];
    if (planned.fromPort.face === "front") frontPortXs.push(planned.fromAnchor.x);
    else rearPortXs.push(planned.fromAnchor.x);
    if (planned.toPort.face === "front") frontPortXs.push(planned.toAnchor.x);
    else rearPortXs.push(planned.toAnchor.x);

    if (frontPortXs.length > 0) {
      frontTrunkX =
        frontDir > 0
          ? Math.max(frontTrunkX, Math.max(...frontPortXs) + 12)
          : Math.min(frontTrunkX, Math.min(...frontPortXs) - 12);
    }
    if (rearPortXs.length > 0) {
      rearTrunkX =
        rearDir > 0
          ? Math.max(rearTrunkX, Math.max(...rearPortXs) + 14)
          : Math.min(rearTrunkX, Math.min(...rearPortXs) - 14);
    }

    const passthroughY =
      planned.passthroughY !== undefined ? planned.passthroughY + passOffset : undefined;

    const polyline = buildSideCablePolyline({
      planned,
      frontTrunkX,
      rearTrunkX,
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

    const coreWidth = Math.max(1.5, Math.min(10, planned.odMm * 0.65));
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

    if (planned.segment?.tiePoints) {
      const sideMinY = Math.min(planned.fromAnchor.y, planned.toAnchor.y);
      const sideMaxY = Math.max(planned.fromAnchor.y, planned.toAnchor.y);
      for (const tp of planned.segment.tiePoints) {
        if (tp.orientation === "vertical") continue;
        if (tp.yMm < sideMinY || tp.yMm > sideMaxY) continue;
        const tieX = tp.face === "front" ? frontTrunkX : rearTrunkX;
        cableChildren.push(
          renderCableTiePoint(
            {
              ...tp,
              xMm: tieX,
              orientation: "horizontal",
              spanMm: Math.max(8, coreWidth + 3),
            },
            planned.cable.id,
          ),
        );
      }
    }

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
    readonly exitPoint: Point2D;
    readonly polyline: readonly Point2D[];
  }> = [];

  for (const ext of visibleExternalCables) {
    const trackKey = `ext:${ext.cable.id}`;
    const trackOffset =
      ext.targetFace === "front"
        ? (frontTracks.get(trackKey)?.offsetMm ?? 0)
        : (rearTracks.get(trackKey)?.offsetMm ?? 0);
    const trunkDir: 1 | -1 = ext.targetFace === "front" ? frontDir : rearDir;
    const rawTrunkX =
      ext.targetFace === "front"
        ? baseFrontTrunkX + frontDir * trackOffset
        : baseRearTrunkX + rearDir * trackOffset;
    const trunkX = Math.min(Math.max(rawTrunkX, 8), geom.depthMm - 8);
    const hairpin =
      ext.segment?.slackLoop?.method === "vertical-hairpin" ? ext.segment.slackLoop : undefined;

    let exitPoint: Point2D;
    let polyline: readonly Point2D[];
    if (ext.exitEdge === "top" || ext.exitEdge === "bottom") {
      const edgeY = ext.exitEdge === "top" ? 0 : rackH;
      if (hairpin) {
        const returnX = resolveSideHairpinReturnX(trunkX, trunkDir, ext.odMm, geom.depthMm);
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
        const returnX = resolveSideHairpinReturnX(trunkX, trunkDir, ext.odMm, geom.depthMm);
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

    preparedExternals.push({ ext, trunkX, exitPoint, polyline });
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

  for (const { ext, trunkX, exitPoint, polyline } of preparedExternals) {
    const filleted = filletPolyline({
      points: polyline,
      minBendRadiusMm: ext.minBendRadiusMm,
      cableId: ext.cable.id,
      face: ext.rackPort.face,
    });
    if (!isSafeSvgPathD(filleted.svgPathD)) {
      continue;
    }

    const coreWidth = Math.max(1.5, Math.min(10, ext.odMm * 0.65));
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

    if (ext.segment?.tiePoints) {
      const sideMinY = Math.min(ext.rackAnchor.y, exitPoint.y);
      const sideMaxY = Math.max(ext.rackAnchor.y, exitPoint.y);
      for (const tp of ext.segment.tiePoints) {
        if (tp.orientation === "vertical") continue;
        if (tp.yMm < sideMinY || tp.yMm > sideMaxY) continue;
        extChildren.push(
          renderCableTiePoint(
            {
              ...tp,
              xMm: trunkX,
              orientation: "horizontal",
              spanMm: Math.max(8, coreWidth + 3),
            },
            ext.cable.id,
          ),
        );
      }
    }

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

  return {
    data: buckets.data.join(""),
    power: buckets.power.join(""),
    av: buckets.av.join(""),
    video: buckets.video.join(""),
    audio: buckets.audio.join(""),
    lighting: buckets.lighting.join(""),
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
  };
}
