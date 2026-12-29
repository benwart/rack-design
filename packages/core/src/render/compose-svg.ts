import { isValidColor, validateImageHref } from "../dsl/validators.js";
import { type ResolvedCableSpec, resolveCableSpec } from "../registry/cables.js";
import { normalizeDriveBayArrays } from "../registry/drive-bays.js";
import { moduleBayMatchesFace, resolveDeviceModuleBays } from "../registry/module-layout.js";
import { resolveDevicePcieSlots } from "../registry/pcie-layout.js";
import { resolveRackConfiguration } from "../registry/rack-models.js";
import { createDefaultRegistry } from "../registry/registry.js";
import {
  computeShelfGeometry,
  resolveDeviceShelf,
  type ShelfGeometry,
} from "../registry/shelf-layout.js";
import {
  type ResolvedDeviceHorizontalSpan,
  resolveDeviceHorizontalSpan,
} from "../registry/subwidth-layout.js";
import { computeZeroUPduGeometry } from "../registry/zero-u-pdu-layout.js";
import { buildPortIndex, lookupPort } from "../router/corridors.js";
import { type ResolvedCabinetEntry, resolveCabinetEntries } from "../router/entries.js";
import { buildRackLayout } from "../router/geometry.js";
import {
  CLEAR_OPENING_MM,
  cableStrokeWidthMm,
  MOUNTING_PITCH_MM,
  PANEL_WIDTH_MM,
  rackHeightMm,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
  VERTICAL_HOLE_PITCH_MM,
} from "../standards.js";
import type {
  AddInCardSpec,
  CableAdapterSpec,
  CableManagementItem,
  CableSpec,
  DeviceMetadata,
  DeviceMountKitSpec,
  DevicePlacement,
  Diagnostic,
  DriveBayArraySpec,
  ElevationFace,
  LayerVisibility,
  ModuleBaySpec,
  ModuleSpec,
  PcieSlotSpec,
  PortalMarker,
  RackModelSpec,
  RackSpec,
  RenderOptions,
  ResolvedPort,
  RoutedSegment,
  RouteResult,
  ShelfItemCatalogSpec,
  SideFace,
  StorageDriveSpec,
  SvgLayerName,
  ViewFace,
  ViewMode,
  ZeroUPduCatalogSpec,
} from "../types.js";
import { isExternalEndpoint } from "../types.js";
import {
  findCrossedPassthroughLabelKeys,
  renderBrushPassthrough,
  renderCableTiePoint,
  renderDRing,
  renderExternalExitBadge,
  renderFingerDuct,
  renderHardwareLabelOverlay,
  renderLacingBar,
  renderSlackLoop,
  renderSlackSpool,
  renderVerticalDuct,
  resolveHardwareFill,
  verticalDuctFrame,
} from "./cable-management.js";
import { renderDriveBayArray } from "./drive-bays.js";
import {
  buildEnclosureDefs,
  computeEnclosureScopeId,
  createEnclosureDefIds,
  hasVisibleEnclosure,
  renderCabinetCableEntries,
  renderDoorEdgeProfile,
  renderEnclosureSurface,
  renderTopPanelCapStrip,
} from "./enclosure.js";
import { renderClippedFaceplateImage } from "./faceplate-image.js";
import { renderModuleBays } from "./module-bays.js";
import { renderPcieSlots } from "./pcie-slots.js";
import {
  formatAdapterSummary,
  formatPortTooltip,
  type PortConnectionInfo,
  renderPortHitTarget,
  renderPortIcon,
} from "./port-icons.js";
import { renderRackShelf } from "./shelves.js";
import {
  computeSideBaseTrunks,
  computeSideViewGeometry,
  formatDevicePowerSummary,
  renderSideRackFrame,
  renderSideULabels,
  renderSideViewContents,
  resolveDevicePower,
} from "./side-view.js";
import { escapeXml, fmtNum, isSafeSvgPathD, sanitizeSvgId, svgEl } from "./svg-escape.js";
import { buildThemeStyle, resolveCableColorCss } from "./theme.js";

const MARGIN_X_MM = 24;
const HEADER_HEIGHT_MM = 36;
const FOOTER_MARGIN_MM = 20;
const VIEW_GAP_MM = 64;
const ROW_GAP_MM = 32;
const RAIL_WIDTH_MM = (PANEL_WIDTH_MM - CLEAR_OPENING_MM) / 2;

const ALL_LAYERS: readonly SvgLayerName[] = [
  "front",
  "rear",
  "left",
  "right",
  "cable-management",
  "rails-cma",
  "accessories",
  "labels",
  "cables-data",
  "cables-power",
  "cables-video",
  "cables-audio",
  "cables-lighting",
  "enclosure-panels",
  "enclosure-doors",
  "diagnostics",
];

interface FaceOffset {
  readonly face: ViewFace;
  readonly offsetX: number;
  readonly offsetY: number;
}

interface ViewPlacement {
  readonly face: ElevationFace;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly widthMm: number;
}

function isSideFace(face: ElevationFace): face is SideFace {
  return face === "left" || face === "right";
}

function resolveHiddenLayers(options: RenderOptions): Set<SvgLayerName> {
  const hiddenSet = new Set<SvgLayerName>();
  for (const rawLayer of options.hiddenLayers ?? []) {
    hiddenSet.add(rawLayer === "cables-av" ? "cables-video" : rawLayer);
  }
  const layers: LayerVisibility | undefined = options.layers;
  if (!layers) {
    return hiddenSet;
  }
  if (layers.panels === false) {
    hiddenSet.add("enclosure-panels");
  } else if (layers.panels === true) {
    hiddenSet.delete("enclosure-panels");
  }
  if (layers.doors === false) {
    hiddenSet.add("enclosure-doors");
  } else if (layers.doors === true) {
    hiddenSet.delete("enclosure-doors");
  }
  for (const [key, visible] of Object.entries(layers)) {
    if (key === "panels" || key === "doors") {
      continue;
    }
    const layer = (key === "cables-av" ? "cables-video" : key) as SvgLayerName;
    if (visible === false) {
      hiddenSet.add(layer);
    } else if (visible === true) {
      hiddenSet.delete(layer);
    }
  }
  return hiddenSet;
}

function computeViewLayout(
  view: ViewMode,
  widthMm: number,
  depthMm: number,
  rackH: number,
): {
  readonly placements: readonly ViewPlacement[];
  readonly totalWidth: number;
  readonly totalHeight: number;
} {
  const M = MARGIN_X_MM;
  const H = HEADER_HEIGHT_MM;
  const F = FOOTER_MARGIN_MM;
  const G = VIEW_GAP_MM;
  const RG = ROW_GAP_MM;

  if (view === "front" || view === "rear") {
    return {
      placements: [{ face: view, offsetX: M, offsetY: H, widthMm }],
      totalWidth: 2 * M + widthMm,
      totalHeight: H + rackH + F,
    };
  }
  if (view === "left" || view === "right") {
    return {
      placements: [{ face: view, offsetX: M, offsetY: H, widthMm: depthMm }],
      totalWidth: 2 * M + depthMm,
      totalHeight: H + rackH + F,
    };
  }
  if (view === "side-by-side") {
    return {
      placements: [
        { face: "front", offsetX: M, offsetY: H, widthMm },
        { face: "rear", offsetX: M + widthMm + G, offsetY: H, widthMm },
      ],
      totalWidth: 2 * M + 2 * widthMm + G,
      totalHeight: H + rackH + F,
    };
  }
  if (view === "4-wide") {
    return {
      placements: [
        { face: "front", offsetX: M, offsetY: H, widthMm },
        { face: "rear", offsetX: M + widthMm + G, offsetY: H, widthMm },
        { face: "left", offsetX: M + 2 * widthMm + 2 * G, offsetY: H, widthMm: depthMm },
        {
          face: "right",
          offsetX: M + 2 * widthMm + depthMm + 3 * G,
          offsetY: H,
          widthMm: depthMm,
        },
      ],
      totalWidth: 2 * M + 2 * widthMm + 2 * depthMm + 3 * G,
      totalHeight: H + rackH + F,
    };
  }

  if (view === "1x2") {
    const row2Y = H + rackH + RG + H;
    return {
      placements: [
        { face: "front", offsetX: M, offsetY: H, widthMm },
        { face: "rear", offsetX: M, offsetY: row2Y, widthMm },
      ],
      totalWidth: 2 * M + widthMm,
      totalHeight: 2 * H + 2 * rackH + RG + F,
    };
  }
  if (view === "1x4") {
    const colW = Math.max(widthMm, depthMm);
    const stepY = rackH + RG + H;
    return {
      placements: [
        { face: "front", offsetX: M + (colW - widthMm) / 2, offsetY: H, widthMm },
        { face: "rear", offsetX: M + (colW - widthMm) / 2, offsetY: H + stepY, widthMm },
        {
          face: "left",
          offsetX: M + (colW - depthMm) / 2,
          offsetY: H + 2 * stepY,
          widthMm: depthMm,
        },
        {
          face: "right",
          offsetX: M + (colW - depthMm) / 2,
          offsetY: H + 3 * stepY,
          widthMm: depthMm,
        },
      ],
      totalWidth: 2 * M + colW,
      totalHeight: 4 * H + 4 * rackH + 3 * RG + F,
    };
  }

  // 2x2 grid: top row front/right, bottom row rear/left, centered in colW = max(W, D)
  const colW = Math.max(widthMm, depthMm);
  const row2Y = H + rackH + RG + H;
  return {
    placements: [
      { face: "front", offsetX: M + (colW - widthMm) / 2, offsetY: H, widthMm },
      {
        face: "right",
        offsetX: M + colW + G + (colW - depthMm) / 2,
        offsetY: H,
        widthMm: depthMm,
      },
      { face: "rear", offsetX: M + (colW - widthMm) / 2, offsetY: row2Y, widthMm },
      {
        face: "left",
        offsetX: M + colW + G + (colW - depthMm) / 2,
        offsetY: row2Y,
        widthMm: depthMm,
      },
    ],
    totalWidth: 2 * M + 2 * colW + G,
    totalHeight: 2 * H + 2 * rackH + RG + F,
  };
}

function resolveRouteResult(
  rack: RackSpec,
  ports: ReadonlyMap<string, ResolvedPort>,
  options: RenderOptions,
): RouteResult | undefined {
  if (options.routeResult) {
    return options.routeResult;
  }
  if (options.router) {
    return options.router({
      rack,
      ports,
      hardware: rack.hardware,
      cables: rack.cables,
      ...(options.resolveDeviceMetadata
        ? { resolveDeviceMetadata: options.resolveDeviceMetadata }
        : {}),
      ...(options.resolveRackModel ? { resolveRackModel: options.resolveRackModel } : {}),
      ...(options.resolveCable ? { resolveCable: options.resolveCable } : {}),
    });
  }
  return undefined;
}

function renderRackFrame(rack: RackSpec, offset: FaceOffset): string {
  const heightMm = rackHeightMm(rack.uTotal);
  const channelW = sideChannelWidthMm(rack.widthMm);
  const panelLeft = channelW;
  const panelRight = channelW + PANEL_WIDTH_MM;
  const parts: string[] = [];

  // Header label (FRONT / REAR)
  parts.push(
    svgEl(
      "text",
      {
        x: fmtNum(rack.widthMm / 2),
        y: fmtNum(-12),
        "text-anchor": "middle",
        "font-size": 16,
        "font-weight": "700",
        fill: "var(--rack-header-text)",
      },
      offset.face.toUpperCase(),
    ),
  );

  // Outer cabinet body
  parts.push(
    svgEl("rect", {
      x: 0,
      y: 0,
      width: fmtNum(rack.widthMm),
      height: fmtNum(heightMm),
      rx: 4,
      fill: "var(--rack-frame)",
      stroke: "var(--rack-frame-stroke)",
      "stroke-width": 2,
    }),
  );

  // Left & right side channels (600mm or 800mm)
  parts.push(
    svgEl("rect", {
      x: 2,
      y: 2,
      width: fmtNum(Math.max(0, channelW - 4)),
      height: fmtNum(heightMm - 4),
      fill: "var(--rack-channel-bg)",
      "data-channel": "left",
    }),
  );
  parts.push(
    svgEl("rect", {
      x: fmtNum(panelRight + 2),
      y: 2,
      width: fmtNum(Math.max(0, channelW - 4)),
      height: fmtNum(heightMm - 4),
      fill: "var(--rack-channel-bg)",
      "data-channel": "right",
    }),
  );

  // Vertical 19-inch mounting rails
  parts.push(
    svgEl("rect", {
      x: fmtNum(panelLeft),
      y: 0,
      width: fmtNum(RAIL_WIDTH_MM),
      height: fmtNum(heightMm),
      fill: "var(--rack-rail)",
    }),
  );
  parts.push(
    svgEl("rect", {
      x: fmtNum(panelRight - RAIL_WIDTH_MM),
      y: 0,
      width: fmtNum(RAIL_WIDTH_MM),
      height: fmtNum(heightMm),
      fill: "var(--rack-rail)",
    }),
  );

  // EIA-310 U dividers and 3-hole mounting pattern
  const leftHoleX = channelW + (PANEL_WIDTH_MM - MOUNTING_PITCH_MM) / 2;
  const rightHoleX = channelW + PANEL_WIDTH_MM - (PANEL_WIDTH_MM - MOUNTING_PITCH_MM) / 2;

  for (let u = 1; u <= rack.uTotal; u++) {
    const yTop = uToTopYMm(rack.uTotal, u, 1);
    parts.push(
      svgEl("line", {
        x1: fmtNum(panelLeft),
        y1: fmtNum(yTop),
        x2: fmtNum(panelRight),
        y2: fmtNum(yTop),
        stroke: "var(--rack-frame-stroke)",
        "stroke-width": 0.6,
        "stroke-opacity": 0.5,
      }),
    );

    // 3 mounting holes per U on left & right rails
    const holeOffsets = [
      VERTICAL_HOLE_PITCH_MM[2] / 2,
      VERTICAL_HOLE_PITCH_MM[2] / 2 + VERTICAL_HOLE_PITCH_MM[0],
      VERTICAL_HOLE_PITCH_MM[2] / 2 + VERTICAL_HOLE_PITCH_MM[0] + VERTICAL_HOLE_PITCH_MM[1],
    ];
    for (const dy of holeOffsets) {
      parts.push(
        svgEl("circle", {
          cx: fmtNum(leftHoleX),
          cy: fmtNum(yTop + dy),
          r: 1.8,
          fill: "var(--rack-rail-hole)",
        }),
      );
      parts.push(
        svgEl("circle", {
          cx: fmtNum(rightHoleX),
          cy: fmtNum(yTop + dy),
          r: 1.8,
          fill: "var(--rack-rail-hole)",
        }),
      );
    }
  }

  return svgEl(
    "g",
    {
      transform: `translate(${fmtNum(offset.offsetX)}, ${fmtNum(offset.offsetY)})`,
      "data-rack-frame": offset.face,
    },
    parts.join(""),
  );
}

function computeUBadgeGeometry(rack: RackSpec): {
  readonly badgeX: number;
  readonly badgeWidth: number;
  readonly badgeHeight: number;
} {
  const panelLeft = sideChannelWidthMm(rack.widthMm);
  const badgeHeight = 14;
  const badgeWidth = rack.uTotal >= 100 ? 28 : 22;
  const badgeX = panelLeft - 4 - badgeWidth;
  return { badgeX, badgeWidth, badgeHeight };
}

function renderRackULabels(rack: RackSpec, offset: FaceOffset): string {
  const { badgeX, badgeWidth, badgeHeight } = computeUBadgeGeometry(rack);
  const textX = badgeX + badgeWidth / 2;
  const parts: string[] = [];

  for (let u = 1; u <= rack.uTotal; u++) {
    const yCenter = uToTopYMm(rack.uTotal, u, 1) + U_HEIGHT_MM / 2;
    const badgeY = yCenter - badgeHeight / 2;
    parts.push(
      svgEl("rect", {
        x: fmtNum(badgeX),
        y: fmtNum(badgeY),
        width: fmtNum(badgeWidth),
        height: fmtNum(badgeHeight),
        rx: 2,
        fill: "var(--rack-u-badge-bg, #ffffff)",
        stroke: "var(--rack-u-badge-border, #475569)",
        "stroke-width": 0.9,
      }),
    );
    parts.push(
      svgEl(
        "text",
        {
          x: fmtNum(textX),
          y: fmtNum(yCenter + 3.2),
          "text-anchor": "middle",
          "font-size": 9.5,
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
      transform: `translate(${fmtNum(offset.offsetX)}, ${fmtNum(offset.offsetY)})`,
      "data-u-labels-face": offset.face,
    },
    parts.join(""),
  );
}

function formatMountKitTooltip(
  deviceLabel: string,
  kit: DeviceMountKitSpec,
  span: ResolvedDeviceHorizontalSpan,
): string {
  const style = kit.style ?? "rack-ears";
  const kitName = kit.name ?? kit.slug ?? style;
  const parts: string[] = [`${deviceLabel} \u2014 Mount Kit: ${kitName}`];
  parts.push(`${span.widthMm} mm chassis`);
  if (span.spansFullWidth) {
    parts.push('spans full 19" width');
  }
  return parts.join(" \u2022 ");
}

function renderMountKit(params: {
  readonly deviceId: string;
  readonly deviceLabel: string;
  readonly panelLeft: number;
  readonly yTop: number;
  readonly heightMm: number;
  readonly span: ResolvedDeviceHorizontalSpan;
}): string {
  const kit = params.span.mountKit;
  if (!kit || !params.span.isSubWidth) {
    return "";
  }
  const style = kit.style ?? "rack-ears";
  const panelRight = params.panelLeft + PANEL_WIDTH_MM;
  const bodyLeft = params.span.bodyXMm;
  const bodyRight = params.span.bodyXMm + params.span.widthMm;
  const bracketY = params.yTop + 2;
  const bracketH = Math.max(6, params.heightMm - 4);
  const tooltip = formatMountKitTooltip(params.deviceLabel, kit, params.span);
  const parts: string[] = [];

  const drawBracket = (x1: number, x2: number): void => {
    const w = x2 - x1;
    if (w <= 1) {
      return;
    }
    parts.push(
      svgEl("rect", {
        x: fmtNum(x1),
        y: fmtNum(bracketY),
        width: fmtNum(w),
        height: fmtNum(bracketH),
        rx: 1.5,
        fill: "var(--rack-mount-kit-bg)",
        stroke: "var(--rack-mount-kit-stroke)",
        "stroke-width": 1,
      }),
    );
    // Mounting screw indicators near the rail side
    const screwX = x1 <= params.panelLeft + RAIL_WIDTH_MM ? params.panelLeft + 7 : panelRight - 7;
    if (screwX >= x1 + 2 && screwX <= x2 - 2) {
      parts.push(
        svgEl("circle", {
          cx: fmtNum(screwX),
          cy: fmtNum(params.yTop + params.heightMm * 0.28),
          r: 1.6,
          fill: "var(--rack-mount-kit-slot)",
        }),
        svgEl("circle", {
          cx: fmtNum(screwX),
          cy: fmtNum(params.yTop + params.heightMm * 0.72),
          r: 1.6,
          fill: "var(--rack-mount-kit-slot)",
        }),
      );
    }
    // Subtle ventilation/weight-relief cutout on extended filler plates
    if (w >= 40) {
      const slotPad = 12;
      const slotW = Math.min(w - slotPad * 2, w * 0.55);
      const slotX = x1 + (w - slotW) / 2;
      const slotH = Math.min(8, bracketH * 0.24);
      const slotY = bracketY + (bracketH - slotH) / 2;
      parts.push(
        svgEl("rect", {
          x: fmtNum(slotX),
          y: fmtNum(slotY),
          width: fmtNum(slotW),
          height: fmtNum(slotH),
          rx: 2,
          fill: "var(--rack-mount-kit-slot)",
          "fill-opacity": 0.45,
        }),
      );
    }
  };

  if (style === "shelf") {
    const shelfH = Math.min(5, Math.max(3, params.heightMm * 0.12));
    parts.push(
      svgEl("rect", {
        x: fmtNum(params.panelLeft + 1),
        y: fmtNum(params.yTop + params.heightMm - shelfH - 1),
        width: fmtNum(PANEL_WIDTH_MM - 2),
        height: fmtNum(shelfH),
        rx: 1.2,
        fill: "var(--rack-mount-kit-bg)",
        stroke: "var(--rack-mount-kit-stroke)",
        "stroke-width": 0.9,
      }),
    );
    drawBracket(params.panelLeft + 1, params.panelLeft + RAIL_WIDTH_MM);
    drawBracket(panelRight - RAIL_WIDTH_MM, panelRight - 1);
  } else if (style === "extended-ear") {
    drawBracket(params.panelLeft + 1, bodyLeft + 2);
    drawBracket(bodyRight - 2, panelRight - 1);
  } else {
    const earSide =
      kit.earSide ??
      (params.span.xStartMm <= 1 && params.span.xEndMm < CLEAR_OPENING_MM - 1
        ? "left"
        : params.span.xEndMm >= CLEAR_OPENING_MM - 1 && params.span.xStartMm > 1
          ? "right"
          : "both");
    if (earSide === "left" || earSide === "both") {
      drawBracket(params.panelLeft + 1, bodyLeft + 2);
    }
    if (earSide === "right" || earSide === "both") {
      drawBracket(bodyRight - 2, panelRight - 1);
    }
  }

  if (parts.length === 0) {
    return "";
  }

  return svgEl(
    "g",
    {
      "data-mount-kit": sanitizeSvgId(params.deviceId),
      "data-mount-kit-style": style,
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

function renderDeviceOnFace(
  rack: RackSpec,
  device: DevicePlacement,
  face: ViewFace,
  span: ResolvedDeviceHorizontalSpan,
  devicePorts: readonly ResolvedPort[],
  portTooltips: ReadonlyMap<string, string>,
  allowHttpsImages: boolean,
  resolvedDriveBays: readonly DriveBayArraySpec[],
  resolvedPcieSlots: readonly PcieSlotSpec[],
  resolvedModuleBays: readonly ModuleBaySpec[],
  resolvedShelfGeom: ShelfGeometry | undefined,
  resolveAddInCard: (slug: string) => AddInCardSpec | undefined,
  resolveStorageDrive: (slug: string) => StorageDriveSpec | undefined,
  resolveModule: (slug: string) => ModuleSpec | undefined,
  resolveShelfItem: (slug: string) => ShelfItemCatalogSpec | undefined,
  scopeId: string,
  powerSummary?: string,
): string {
  const panelLeft = sideChannelWidthMm(rack.widthMm);
  const yTop = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
  const heightMm = device.uHeight * U_HEIGHT_MM;
  const label = device.name ?? device.id;
  const fill =
    device.color && isValidColor(device.color)
      ? device.color
      : face === "rear"
        ? "var(--rack-device-rear-bg)"
        : "var(--rack-device-bg)";

  const parts: string[] = [];

  if (resolvedShelfGeom) {
    parts.push(
      renderRackShelf({
        device,
        deviceLabel: label,
        face,
        shelfGeom: resolvedShelfGeom,
        resolveShelfItem,
        resolveStorageDrive,
        deviceFacePorts: devicePorts,
        allowHttpsImages,
        scopeId,
      }),
    );

    // Render ports on this face (including cableable shelf item ports)
    for (const port of devicePorts) {
      const tooltip = portTooltips.get(port.key) ?? formatPortTooltip({ deviceLabel: label, port });
      parts.push(renderPortIcon(port, tooltip));
    }

    const deviceKey = sanitizeSvgId(`${device.id}_${face}`);
    return svgEl(
      "g",
      {
        id: sanitizeSvgId(`${scopeId}_${device.id}_${face}`),
        "data-device-id": sanitizeSvgId(device.id),
        "data-device-key": deviceKey,
        "data-shelf-device": "true",
      },
      parts.join(""),
    );
  }

  // Optional mount kit brackets/ears/shelf underneath the sub-width chassis
  if (span.isSubWidth && span.mountKit) {
    const kitSvg = renderMountKit({
      deviceId: device.id,
      deviceLabel: label,
      panelLeft,
      yTop,
      heightMm,
      span,
    });
    if (kitSvg.length > 0) {
      parts.push(kitSvg);
    }
  }

  const chassisX = span.isSubWidth ? span.bodyXMm : panelLeft + 1;
  const chassisW = span.isSubWidth ? span.widthMm : PANEL_WIDTH_MM - 2;

  // Main chassis faceplate
  parts.push(
    svgEl("rect", {
      x: fmtNum(chassisX),
      y: fmtNum(yTop + 1),
      width: fmtNum(chassisW),
      height: fmtNum(heightMm - 2),
      rx: 2,
      fill,
      stroke: "var(--rack-device-stroke)",
      "stroke-width": 1.2,
      ...(span.isSubWidth
        ? { "data-subwidth": "true", "data-width-mm": fmtNum(span.widthMm) }
        : {}),
      ...(powerSummary !== undefined ? { "data-tooltip": `${label} \u2014 ${powerSummary}` } : {}),
    }),
  );

  // Safe BYO raster image overlay if present and valid
  const rawHref = face === "front" ? device.imageHref : device.rearImageHref;
  if (rawHref) {
    const check = validateImageHref(rawHref, allowHttpsImages);
    if (check.ok) {
      parts.push(
        svgEl("image", {
          href: check.value,
          x: fmtNum(span.isSubWidth ? span.bodyXMm : panelLeft + RAIL_WIDTH_MM),
          y: fmtNum(yTop + 2),
          width: fmtNum(span.isSubWidth ? span.widthMm : CLEAR_OPENING_MM),
          height: fmtNum(heightMm - 4),
          preserveAspectRatio: "xMidYMid meet",
        }),
      );
    }
  }

  // Render server drive bays (non-overlapping with device title and rendered ports)
  for (let arrayIndex = 0; arrayIndex < resolvedDriveBays.length; arrayIndex++) {
    const bayArray = resolvedDriveBays[arrayIndex];
    if (!bayArray) {
      continue;
    }
    const baysSvg = renderDriveBayArray({
      deviceId: device.id,
      deviceLabel: label,
      uHeight: device.uHeight,
      face,
      clearLeftX: span.isSubWidth ? span.bodyXMm : panelLeft + RAIL_WIDTH_MM,
      clearRightX: span.isSubWidth
        ? span.bodyXMm + span.widthMm
        : panelLeft + PANEL_WIDTH_MM - RAIL_WIDTH_MM,
      deviceTopY: yTop,
      deviceHeightMm: heightMm,
      driveBays: bayArray,
      facePorts: devicePorts,
      resolveStorageDrive,
      arrayIndex,
    });
    if (baysSvg.length > 0) {
      parts.push(baysSvg);
    }
  }

  // Render PCIe expansion slots and installed add-in cards underneath card ports
  if (resolvedPcieSlots.length > 0) {
    const pcieSvg = renderPcieSlots({
      device,
      deviceLabel: label,
      face,
      panelLeftMm: panelLeft,
      deviceTopYMm: yTop,
      deviceHeightMm: heightMm,
      pcieSlots: resolvedPcieSlots,
      resolveAddInCard,
      allowHttpsImages,
      scopeId,
    });
    if (pcieSvg.length > 0) {
      parts.push(pcieSvg);
    }
  }

  // Render carrier tray module bays and installed modules underneath module ports
  if (resolvedModuleBays.length > 0) {
    const modSvg = renderModuleBays({
      device,
      deviceLabel: label,
      face,
      bodyLeftMm: span.isSubWidth ? span.bodyXMm : panelLeft + RAIL_WIDTH_MM,
      bodyWidthMm: span.isSubWidth ? span.widthMm : CLEAR_OPENING_MM,
      deviceTopYMm: yTop,
      deviceHeightMm: heightMm,
      moduleBays: resolvedModuleBays,
      resolveModule,
      allowHttpsImages,
      scopeId,
    });
    if (modSvg.length > 0) {
      parts.push(modSvg);
    }
  }

  // Render ports on this face
  for (const port of devicePorts) {
    const tooltip = portTooltips.get(port.key) ?? formatPortTooltip({ deviceLabel: label, port });
    parts.push(renderPortIcon(port, tooltip));
  }

  const deviceKey = sanitizeSvgId(`${device.id}_${face}`);
  return svgEl(
    "g",
    {
      id: sanitizeSvgId(`${scopeId}_${device.id}_${face}`),
      "data-device-id": sanitizeSvgId(device.id),
      "data-device-key": deviceKey,
      ...(span.isSubWidth ? { "data-subwidth-device": "true" } : {}),
    },
    parts.join(""),
  );
}

function renderDeviceLabelOverlay(
  rack: RackSpec,
  device: DevicePlacement,
  face: ViewFace,
  span: ResolvedDeviceHorizontalSpan,
  shelfGeom?: ShelfGeometry,
): string {
  const panelLeft = sideChannelWidthMm(rack.widthMm);
  const yTop = shelfGeom
    ? shelfGeom.headroomTopYMm
    : uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
  const label = device.name ?? device.id;
  const fontSize = 8.5;
  const padX = 5;
  const pillH = 12;
  const maxPillW = span.isSubWidth ? Math.max(24, span.widthMm - 8) : CLEAR_OPENING_MM - 8;
  const estTextW = Math.max(18, label.length * fontSize * 0.57);
  const pillW = Math.min(maxPillW, Math.round((estTextW + padX * 2) * 10) / 10);
  const pillX = span.isSubWidth ? span.bodyXMm + 4 : panelLeft + RAIL_WIDTH_MM + 4;
  const pillY = yTop + 2.2;
  const labelKey = sanitizeSvgId(`${device.id}_${face}`);

  const maxChars = Math.max(3, Math.floor((pillW - padX * 2) / (fontSize * 0.57)));
  const displayLabel =
    label.length > maxChars ? `${label.slice(0, Math.max(1, maxChars - 1))}\u2026` : label;

  const parts = [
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
  ];

  return svgEl(
    "g",
    {
      class: "rack-device-label",
      "data-label-for": labelKey,
      "data-device-id": sanitizeSvgId(device.id),
      "pointer-events": "none",
    },
    parts.join(""),
  );
}

function renderHardwareItem(
  rack: RackSpec,
  item: CableManagementItem,
  face: ViewFace,
  scopeId: string,
  pduCtx: {
    readonly resolveZeroUPdu: (slug: string) => ZeroUPduCatalogSpec | undefined;
    readonly portsByDeviceFace: ReadonlyMap<string, readonly ResolvedPort[]>;
    readonly portTooltips: ReadonlyMap<string, string>;
    readonly deviceLabels: ReadonlyMap<string, string>;
    readonly allowHttpsImages: boolean;
  },
): string {
  const channelW = sideChannelWidthMm(rack.widthMm);
  const panelLeft = channelW;
  const rackH = rackHeightMm(rack.uTotal);
  const fill = resolveHardwareFill(item);

  if (item.kind === "vertical-duct") {
    const { badgeX } = computeUBadgeGeometry(rack);
    const frame = verticalDuctFrame(rack, item);
    return renderVerticalDuct({
      rack,
      item,
      face,
      ...frame,
      fill,
      badgeX,
      scopeId,
    });
  }

  if (item.kind === "pdu-0u") {
    const catalog = item.slug ? pduCtx.resolveZeroUPdu(item.slug) : undefined;
    const geom = computeZeroUPduGeometry(rack, item, catalog);
    const pduPorts = pduCtx.portsByDeviceFace.get(`${item.id}:${face}`) ?? [];
    const rawHref = item.imageHref ?? catalog?.imageHref;
    const faceplateSvg = rawHref
      ? renderClippedFaceplateImage({
          face,
          imageHref: rawHref,
          rearImageHref: rawHref,
          allowHttpsImages: pduCtx.allowHttpsImages,
          clipIdSeed: `${scopeId}_pdu_${item.id}_${face}`,
          xMm: geom.xMm,
          yMm: geom.yMm,
          widthMm: geom.widthMm,
          heightMm: geom.heightMm,
          rx: 3,
        })
      : undefined;

    const parts = [
      svgEl("rect", {
        x: fmtNum(geom.xMm),
        y: fmtNum(geom.yMm),
        width: fmtNum(geom.widthMm),
        height: fmtNum(geom.heightMm),
        rx: 3,
        fill,
        stroke: "var(--rack-hw-stroke)",
        "stroke-width": 1.2,
      }),
    ];

    if (faceplateSvg !== undefined) {
      parts.push(faceplateSvg);
    }

    const deviceLabel = pduCtx.deviceLabels.get(item.id) ?? item.label ?? catalog?.name ?? item.id;
    for (const port of pduPorts) {
      const portTooltip =
        pduCtx.portTooltips.get(port.key) ?? formatPortTooltip({ deviceLabel, port });
      parts.push(renderPortIcon(port, portTooltip));
    }

    if (item.label && pduPorts.length === 0 && faceplateSvg === undefined) {
      const { badgeX } = computeUBadgeGeometry(rack);
      let stripLeft = geom.xMm;
      let stripRight = geom.xMm + geom.widthMm;
      if (geom.side === "left") {
        // Center rotated label inside the unobstructed left strip clear of U-position badges
        const clearRight = Math.min(geom.xMm + geom.widthMm, badgeX - 2);
        if (clearRight > geom.xMm + 6) {
          stripRight = clearRight;
        } else {
          stripLeft = Math.max(2, badgeX - 10);
          stripRight = Math.max(stripLeft + 6, badgeX - 2);
        }
      }
      const stripWidth = Math.max(6, stripRight - stripLeft);
      const cx = (stripLeft + stripRight) / 2;
      const cy = geom.yMm + geom.heightMm / 2;
      const maxLabelSpan = Math.max(0, geom.heightMm - 12);

      if (maxLabelSpan >= 10) {
        const approxCharW = (fs: number): number => fs * 0.56;
        let fontSize = Math.min(9, Math.max(6, stripWidth * 0.65));
        const trimmed = item.label.trim();
        if (trimmed.length * approxCharW(fontSize) > maxLabelSpan) {
          fontSize = Math.max(6, maxLabelSpan / Math.max(1, trimmed.length * 0.56));
        }
        const maxChars = Math.max(1, Math.floor(maxLabelSpan / approxCharW(fontSize)));
        const displayLabel =
          trimmed.length > maxChars
            ? maxChars >= 2
              ? `${trimmed.slice(0, maxChars - 1)}\u2026`
              : trimmed.slice(0, 1)
            : trimmed;

        parts.push(
          svgEl(
            "text",
            {
              x: fmtNum(cx),
              y: fmtNum(cy),
              transform: `rotate(-90, ${fmtNum(cx)}, ${fmtNum(cy)})`,
              "text-anchor": "middle",
              "dominant-baseline": "central",
              "font-size": fmtNum(fontSize),
              "font-weight": "600",
              fill: "var(--rack-hw-text)",
              "pointer-events": "none",
            },
            escapeXml(displayLabel),
          ),
        );
      }
    }

    const power = catalog?.power || item.power ? { ...catalog?.power, ...item.power } : undefined;
    const powerSummary = power ? formatDevicePowerSummary(power) : undefined;
    const tooltip = powerSummary ? `${deviceLabel} \u2014 ${powerSummary}` : deviceLabel;

    return svgEl(
      "g",
      {
        id: sanitizeSvgId(`${scopeId}_${item.id}_${face}`),
        "data-hw-kind": item.kind,
        "data-tooltip": tooltip,
      },
      parts.join(""),
    );
  }

  if (item.kind === "lighting") {
    const y = item.side === "bottom" ? rackH - 10 : 4;
    return svgEl(
      "g",
      { id: sanitizeSvgId(`${scopeId}_${item.id}_${face}`), "data-hw-kind": item.kind },
      svgEl("rect", {
        x: fmtNum(panelLeft + RAIL_WIDTH_MM),
        y: fmtNum(y),
        width: fmtNum(CLEAR_OPENING_MM),
        height: 6,
        rx: 2,
        fill,
      }),
    );
  }

  if (item.kind === "velcro" || item.kind === "zip-tie") {
    return "";
  }

  const uStart = item.uStart ?? 1;
  const uHeight = item.uHeight ?? 1;
  const yTop = uToTopYMm(rack.uTotal, uStart, uHeight);
  const h = uHeight * U_HEIGHT_MM;

  if (item.kind === "brush-passthrough") {
    return renderBrushPassthrough({ item, face, panelLeft, yTop, heightMm: h, fill, scopeId });
  }
  if (item.kind === "finger-duct") {
    return renderFingerDuct({ item, face, panelLeft, yTop, heightMm: h, fill, scopeId });
  }
  if (item.kind === "d-ring") {
    return renderDRing({ item, face, panelLeft, yTop, heightMm: h, fill, scopeId });
  }
  if (item.kind === "lacing-bar") {
    return renderLacingBar({ item, face, panelLeft, yTop, heightMm: h, scopeId });
  }
  if (item.kind === "slack-spool") {
    return renderSlackSpool({ rack, item, face, panelLeft, yTop, heightMm: h, scopeId });
  }

  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(panelLeft + 2),
      y: fmtNum(yTop + 2),
      width: fmtNum(PANEL_WIDTH_MM - 4),
      height: fmtNum(h - 4),
      rx: 2,
      fill,
      "fill-opacity": item.kind === "rails-cma" ? 0.18 : undefined,
      stroke: "var(--rack-hw-stroke)",
      "stroke-width": 1,
      "stroke-dasharray": item.kind === "rails-cma" ? "6 3" : undefined,
    }),
  ];

  if (item.label) {
    parts.push(
      svgEl(
        "text",
        {
          x: fmtNum(panelLeft + PANEL_WIDTH_MM / 2),
          y: fmtNum(yTop + h / 2 + 3),
          "text-anchor": "middle",
          "font-size": 9,
          fill: "var(--rack-hw-text)",
        },
        escapeXml(item.label),
      ),
    );
  }

  return svgEl(
    "g",
    { id: sanitizeSvgId(`${scopeId}_${item.id}_${face}`), "data-hw-kind": item.kind },
    parts.join(""),
  );
}

function formatPortalTooltip(marker: PortalMarker): string {
  const cableDesc = marker.label ? `${marker.cableId} (${marker.label})` : marker.cableId;
  return `Passthrough ${marker.portalId}: ${cableDesc} (${marker.face} \u2192 ${marker.targetFace})`;
}

function renderPortalMarker(marker: PortalMarker, cableStroke: string): string {
  const size = 11;
  const half = size / 2;
  const x = marker.xMm - half;
  const y = marker.yMm - half;
  const tooltip = formatPortalTooltip(marker);
  const arrowPath =
    marker.targetFace === "rear"
      ? `M ${fmtNum(marker.xMm - 0.3)} ${fmtNum(marker.yMm)} L ${fmtNum(marker.xMm + 3.1)} ${fmtNum(marker.yMm)} M ${fmtNum(marker.xMm + 1.4)} ${fmtNum(marker.yMm - 1.9)} L ${fmtNum(marker.xMm + 3.2)} ${fmtNum(marker.yMm)} L ${fmtNum(marker.xMm + 1.4)} ${fmtNum(marker.yMm + 1.9)}`
      : `M ${fmtNum(marker.xMm + 3.1)} ${fmtNum(marker.yMm)} L ${fmtNum(marker.xMm - 0.3)} ${fmtNum(marker.yMm)} M ${fmtNum(marker.xMm + 1.4)} ${fmtNum(marker.yMm - 1.9)} L ${fmtNum(marker.xMm - 0.4)} ${fmtNum(marker.yMm)} L ${fmtNum(marker.xMm + 1.4)} ${fmtNum(marker.yMm + 1.9)}`;

  const parts = [
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: size,
      height: size,
      rx: 3.5,
      fill: "none",
      stroke: "var(--rack-portal-halo)",
      "stroke-width": 2.4,
    }),
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: size,
      height: size,
      rx: 3.5,
      fill: "var(--rack-portal-bg)",
      stroke: cableStroke,
      "stroke-width": 1.6,
    }),
    svgEl("circle", {
      cx: fmtNum(marker.xMm - 2.4),
      cy: fmtNum(marker.yMm),
      r: 1.5,
      fill: cableStroke,
    }),
    svgEl("path", {
      d: arrowPath,
      fill: "none",
      stroke: "var(--rack-portal-text)",
      "stroke-width": 1.25,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  ];
  return svgEl(
    "g",
    {
      class: "rack-portal-marker",
      "data-portal-id": sanitizeSvgId(marker.portalId),
      "data-label-target": sanitizeSvgId(`${marker.portalId}_${marker.face}`),
      "data-cable-id": sanitizeSvgId(marker.cableId),
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
      "pointer-events": "all",
    },
    parts.join(""),
  );
}

function formatLengthMm(mm: number): string {
  return mm >= 1000 ? `${fmtNum(mm / 1000)}m` : `${Math.round(mm)}mm`;
}

function formatCableTooltip(
  segment: RoutedSegment,
  cable?: CableSpec,
  resolved?: ResolvedCableSpec,
  entryById?: ReadonlyMap<string, ResolvedCabinetEntry>,
): string {
  const parts: string[] = [segment.label ?? segment.cableId];
  if (resolved?.catalog) {
    parts.push(`${resolved.catalog.name} \u2022 ${fmtNum(resolved.catalog.lengthM)}m`);
  }
  if (segment.purchasedLengthMm !== undefined) {
    const modeSuffix = segment.lengthMode ? ` (${segment.lengthMode})` : "";
    parts.push(`Purchased: ${formatLengthMm(segment.purchasedLengthMm)}${modeSuffix}`);
  }
  if (segment.routedLengthMm !== undefined) {
    parts.push(`Routed: ${formatLengthMm(segment.routedLengthMm)}`);
  }
  if (segment.serviceLoopMm !== undefined && segment.serviceLoopMm > 0) {
    parts.push(`Service loop: ${formatLengthMm(segment.serviceLoopMm)}`);
  }
  if (segment.excessSlackMm !== undefined && segment.excessSlackMm > 0) {
    parts.push(`Excess slack: ${formatLengthMm(segment.excessSlackMm)}`);
  }
  if (segment.slackLoop) {
    const methodText =
      segment.slackLoop.method === "vertical-hairpin"
        ? "vertical hairpin"
        : segment.slackLoop.method === "spool-racetrack"
          ? `spool wrap, ${segment.slackLoop.loopCount} ${segment.slackLoop.loopCount === 1 ? "pass" : "passes"}`
          : segment.slackLoop.method === "lacing-fold"
            ? `lacing-bar fold, ${segment.slackLoop.loopCount} ${segment.slackLoop.loopCount === 1 ? "pass" : "passes"}`
            : `${segment.slackLoop.loopCount} ${segment.slackLoop.loopCount === 1 ? "pass" : "passes"}`;
    parts.push(`Slack: ${methodText} (${formatLengthMm(segment.slackLoop.slackMm)})`);
  }
  const avSpecs: string[] = [];
  if (resolved?.sdiStandard !== undefined) {
    avSpecs.push(resolved.sdiStandard.toUpperCase());
  }
  if (resolved?.impedanceOhms !== undefined) {
    avSpecs.push(`${resolved.impedanceOhms}\u03a9`);
  }
  const showMaxDist =
    cable?.maxDistanceM !== undefined ||
    resolved?.catalog?.maxDistanceM !== undefined ||
    (resolved?.maxDistanceM !== undefined &&
      (resolved.category === "video" ||
        resolved.category === "audio" ||
        resolved.category === "lighting" ||
        segment.externalExit !== undefined));
  if (showMaxDist && resolved?.maxDistanceM !== undefined) {
    avSpecs.push(`max ${fmtNum(resolved.maxDistanceM)}m`);
  }
  if (avSpecs.length > 0) {
    parts.push(avSpecs.join(", "));
  }
  if (segment.externalExit) {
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
  if (cable?.fromAdapter) {
    parts.push(`Adapter: ${formatAdapterSummary(cable.fromAdapter)}`);
  }
  if (cable?.toAdapter) {
    parts.push(`Adapter: ${formatAdapterSummary(cable.toAdapter)}`);
  }
  return parts.join(" \u2022 ");
}

function renderAdapterBadge(params: {
  readonly cable: CableSpec;
  readonly port: ResolvedPort;
  readonly adapter: CableAdapterSpec;
  readonly end: "from" | "to";
}): string {
  const pillWidth = 22;
  const pillHeight = 10;
  const offsetY = params.port.yMm >= 16 ? -11 : 11;
  const cx = params.port.xMm;
  const cy = params.port.yMm + offsetY;
  const x = cx - pillWidth / 2;
  const y = cy - pillHeight / 2;
  const tooltipText = `Adapter: ${formatAdapterSummary(params.adapter)}`;

  const parts = [
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(pillWidth),
      height: fmtNum(pillHeight),
      rx: 3,
      fill: "none",
      stroke: "var(--rack-cable-halo)",
      "stroke-width": 2.4,
    }),
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(pillWidth),
      height: fmtNum(pillHeight),
      rx: 3,
      fill: "var(--rack-adapter-bg)",
      stroke: "var(--rack-adapter-stroke)",
      "stroke-width": 1.1,
    }),
    svgEl(
      "text",
      {
        x: fmtNum(cx),
        y: fmtNum(cy),
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-size": 6.2,
        "font-weight": "700",
        fill: "var(--rack-adapter-text)",
        "pointer-events": "none",
      },
      "ADP",
    ),
  ];

  return svgEl(
    "g",
    {
      class: "rack-adapter-badge",
      "data-adapter-end": params.end,
      "data-cable-id": sanitizeSvgId(params.cable.id),
      "data-adapter-from": params.adapter.from,
      "data-adapter-to": params.adapter.to,
      "data-tooltip": tooltipText,
      role: "img",
      "aria-label": tooltipText,
      tabindex: "0",
      "pointer-events": "all",
    },
    parts.join(""),
  );
}

function renderCableSegment(
  segment: RoutedSegment,
  cable?: CableSpec,
  crossedLabelKeys: readonly string[] = [],
  resolved?: ResolvedCableSpec,
  entryById?: ReadonlyMap<string, ResolvedCabinetEntry>,
): string {
  if (!isSafeSvgPathD(segment.svgPathD)) {
    return "";
  }
  const rawColor = isValidColor(segment.color) ? segment.color : "#2e4fa2";
  const color = resolveCableColorCss(rawColor);
  const coreWidth = cableStrokeWidthMm(segment.odMm);
  const haloWidth = coreWidth + 2.6;

  const parts: string[] = [
    // Two-stroke halo under-path for visual separation over rack & other cables
    svgEl("path", {
      d: segment.svgPathD,
      fill: "none",
      stroke: "var(--rack-cable-halo)",
      "stroke-width": fmtNum(haloWidth),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
    svgEl("path", {
      d: segment.svgPathD,
      fill: "none",
      stroke: color,
      "stroke-width": fmtNum(coreWidth),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  ];

  const tooltipText = formatCableTooltip(segment, cable, resolved, entryById);
  if (segment.label) {
    parts.push(svgEl("title", {}, escapeXml(tooltipText)));
  }

  for (const marker of segment.portalMarkers) {
    parts.push(renderPortalMarker(marker, color));
  }

  if (segment.slackLoop && segment.slackLoop.face === segment.face) {
    parts.push(renderSlackLoop(segment.slackLoop, segment.cableId, color, segment.odMm));
  }

  if (segment.externalExit) {
    parts.push(renderExternalExitBadge(segment.externalExit, segment.cableId, color));
  }

  return svgEl(
    "g",
    {
      "data-cable-id": sanitizeSvgId(segment.cableId),
      "data-cable-category": segment.category,
      ...(cable?.slug ? { "data-cable-slug": cable.slug } : {}),
      ...(resolved?.unidirectional ? { "data-unidirectional": "true" } : {}),
      ...(crossedLabelKeys.length > 0 ? { "data-crossed-labels": crossedLabelKeys.join(" ") } : {}),
      "data-tooltip": tooltipText,
    },
    parts.join(""),
  );
}

function renderDiagnosticMarker(diag: Diagnostic): string {
  if (!diag.location) {
    return "";
  }
  const fill =
    diag.severity === "error"
      ? "var(--rack-diag-error)"
      : diag.severity === "warning"
        ? "var(--rack-diag-warn)"
        : "var(--rack-diag-info)";
  const badgeText = diag.severity === "error" ? "!" : diag.severity === "warning" ? "W" : "i";
  const diagTooltip = `[${diag.code}] ${diag.message}`;
  const parts = [
    svgEl("circle", {
      cx: fmtNum(diag.location.xMm),
      cy: fmtNum(diag.location.yMm),
      r: 8,
      fill,
      stroke: "var(--rack-cable-halo)",
      "stroke-width": 1.5,
    }),
    svgEl(
      "text",
      {
        x: fmtNum(diag.location.xMm),
        y: fmtNum(diag.location.yMm + 3),
        "text-anchor": "middle",
        "font-size": 9,
        "font-weight": "700",
        fill: "#ffffff",
      },
      badgeText,
    ),
    svgEl("title", {}, escapeXml(diagTooltip)),
  ];
  return svgEl(
    "g",
    {
      "data-diagnostic-code": sanitizeSvgId(diag.code),
      "data-tooltip": diagTooltip,
    },
    parts.join(""),
  );
}

function layerForHardware(kind: CableManagementItem["kind"]): SvgLayerName {
  if (kind === "rails-cma") {
    return "rails-cma";
  }
  if (kind === "lighting") {
    return "accessories";
  }
  return "cable-management";
}

function layerForCableCategory(category: RoutedSegment["category"]): SvgLayerName {
  if (category === "power") {
    return "cables-power";
  }
  if (category === "av" || category === "video") {
    return "cables-video";
  }
  if (category === "audio") {
    return "cables-audio";
  }
  if (category === "lighting") {
    return "cables-lighting";
  }
  return "cables-data";
}

export function composeRackSvg(
  rack: RackSpec,
  ports: ReadonlyMap<string, ResolvedPort>,
  options: RenderOptions = {},
): string {
  const view: ViewMode = options.view ?? rack.view ?? "front";
  const hiddenSet = resolveHiddenLayers(options);
  const allowHttpsImages = options.allowHttpsImages ?? false;
  const routeResult = resolveRouteResult(rack, ports, options);
  const fallbackRegistry =
    options.resolveDeviceMetadata &&
    options.resolveAddInCard &&
    options.resolveStorageDrive &&
    options.resolveModule &&
    options.resolveShelfItem &&
    options.resolveRackModel &&
    options.resolveZeroUPdu
      ? undefined
      : createDefaultRegistry();
  const resolveMetadata = (slug: string): DeviceMetadata | undefined =>
    options.resolveDeviceMetadata
      ? options.resolveDeviceMetadata(slug)
      : fallbackRegistry?.getMetadata(slug);
  const resolveAddInCard = (slug: string): AddInCardSpec | undefined =>
    options.resolveAddInCard
      ? options.resolveAddInCard(slug)
      : fallbackRegistry?.getAddInCard(slug);
  const resolveStorageDrive = (slug: string): StorageDriveSpec | undefined =>
    options.resolveStorageDrive
      ? options.resolveStorageDrive(slug)
      : fallbackRegistry?.getStorageDrive(slug);
  const resolveModule = (slug: string): ModuleSpec | undefined =>
    options.resolveModule ? options.resolveModule(slug) : fallbackRegistry?.getModule(slug);
  const resolveShelfItem = (slug: string): ShelfItemCatalogSpec | undefined =>
    options.resolveShelfItem
      ? options.resolveShelfItem(slug)
      : fallbackRegistry?.getShelfItem(slug);
  const resolveRackModel = (slug: string): RackModelSpec | undefined =>
    options.resolveRackModel
      ? options.resolveRackModel(slug)
      : fallbackRegistry?.getRackModel(slug);
  const resolveZeroUPdu = (slug: string): ZeroUPduCatalogSpec | undefined =>
    options.resolveZeroUPdu ? options.resolveZeroUPdu(slug) : fallbackRegistry?.getZeroUPdu(slug);

  const rackConfig = resolveRackConfiguration(rack, resolveRackModel);
  const rackH = rackHeightMm(rack.uTotal);
  const rackLayout = buildRackLayout(rack, rack.hardware);
  const resolvedCabinetEntries = resolveCabinetEntries(rackLayout, rackConfig.enclosure);
  const entryById = new Map<string, ResolvedCabinetEntry>(
    resolvedCabinetEntries.map((e) => [e.id, e]),
  );
  const cabinetEntryLayer: SvgLayerName = hasVisibleEnclosure(rackConfig.enclosure)
    ? "enclosure-panels"
    : "cable-management";
  const { placements, totalWidth, totalHeight } = computeViewLayout(
    view,
    rack.widthMm,
    rackConfig.depthMm,
    rackH,
  );
  const contentSignature = [
    rack.model ?? "",
    rack.widthMm,
    rackConfig.depthMm,
    rackConfig.usableDepthMm,
    rack.devices.map((d) => `${d.id}:${d.slug ?? ""}:${d.uStart}:${d.uHeight}:${d.face}`).join(","),
    rack.hardware.map((h) => `${h.id}:${h.kind}:${h.uStart ?? ""}:${h.side ?? ""}`).join(","),
    rack.cables
      .map((c) => {
        const fromSig = isExternalEndpoint(c.from)
          ? `ext:${c.from.label}`
          : `${c.from.deviceId}:${c.from.portId}`;
        const toSig = isExternalEndpoint(c.to)
          ? `ext:${c.to.label}`
          : `${c.to.deviceId}:${c.to.portId}`;
        return `${c.id}:${fromSig}->${toSig}`;
      })
      .join(","),
  ].join("|");
  const scopeId = computeEnclosureScopeId({
    ...(rack.name !== undefined ? { rackName: rack.name } : {}),
    uTotal: rack.uTotal,
    view,
    ...(rackConfig.color !== undefined ? { color: rackConfig.color } : {}),
    contentSignature,
  });
  const enclosureDefIds = createEnclosureDefIds(scopeId);
  const needsEnclosureDefs = hasVisibleEnclosure(rackConfig.enclosure);

  // Build port-to-cable connection index & formatted tooltip strings
  const deviceLabels = new Map<string, string>(rack.devices.map((d) => [d.id, d.name ?? d.id]));
  for (const hw of rack.hardware) {
    if (hw.kind === "pdu-0u" && !deviceLabels.has(hw.id)) {
      const catalog = hw.slug ? resolveZeroUPdu(hw.slug) : undefined;
      deviceLabels.set(hw.id, hw.label ?? catalog?.name ?? hw.id);
    }
  }
  const cablesById = new Map<string, CableSpec>(rack.cables.map((c) => [c.id, c]));
  const portIndex = buildPortIndex(ports);
  const portConnections = new Map<string, PortConnectionInfo>();
  for (const cable of rack.cables) {
    const resolvedFrom = isExternalEndpoint(cable.from)
      ? undefined
      : lookupPort(ports, portIndex, cable.from);
    const resolvedTo = isExternalEndpoint(cable.to)
      ? undefined
      : lookupPort(ports, portIndex, cable.to);
    const fromKey = isExternalEndpoint(cable.from)
      ? undefined
      : (resolvedFrom?.key ?? `${cable.from.deviceId}:${cable.from.portId}`);
    const toKey = isExternalEndpoint(cable.to)
      ? undefined
      : (resolvedTo?.key ?? `${cable.to.deviceId}:${cable.to.portId}`);
    const fromDevLabel = isExternalEndpoint(cable.from)
      ? cable.from.label
      : (deviceLabels.get(cable.from.deviceId) ?? cable.from.deviceId);
    const toDevLabel = isExternalEndpoint(cable.to)
      ? cable.to.label
      : (deviceLabels.get(cable.to.deviceId) ?? cable.to.deviceId);
    if (fromKey && !portConnections.has(fromKey)) {
      portConnections.set(fromKey, {
        cableId: cable.id,
        ...(cable.label !== undefined ? { cableLabel: cable.label } : {}),
        remoteDeviceLabel: toDevLabel,
        remotePortId: isExternalEndpoint(cable.to)
          ? "external"
          : (resolvedTo?.portId ?? cable.to.portId),
        ...(cable.fromAdapter !== undefined ? { adapter: cable.fromAdapter } : {}),
      });
    }
    if (toKey && !portConnections.has(toKey)) {
      portConnections.set(toKey, {
        cableId: cable.id,
        ...(cable.label !== undefined ? { cableLabel: cable.label } : {}),
        remoteDeviceLabel: fromDevLabel,
        remotePortId: isExternalEndpoint(cable.from)
          ? "external"
          : (resolvedFrom?.portId ?? cable.from.portId),
        ...(cable.toAdapter !== undefined ? { adapter: cable.toAdapter } : {}),
      });
    }
  }

  const portTooltips = new Map<string, string>();
  for (const port of ports.values()) {
    const deviceLabel = deviceLabels.get(port.deviceId) ?? port.deviceId;
    const connection = portConnections.get(port.key);
    portTooltips.set(
      port.key,
      formatPortTooltip({
        deviceLabel,
        port,
        ...(connection !== undefined ? { connection } : {}),
      }),
    );
  }

  // Group ports by deviceId + face for deterministic rendering
  const portsByDeviceFace = new Map<string, ResolvedPort[]>();
  for (const port of ports.values()) {
    const key = `${port.deviceId}:${port.face}`;
    const list = portsByDeviceFace.get(key) ?? [];
    list.push(port);
    portsByDeviceFace.set(key, list);
  }
  for (const list of portsByDeviceFace.values()) {
    list.sort((a, b) => a.portId.localeCompare(b.portId));
  }

  // Bucket elements per semantic layer
  const layerContent = new Map<SvgLayerName, string[]>();
  for (const layer of ALL_LAYERS) {
    layerContent.set(layer, []);
  }
  const portHitTargetsMarkup: string[] = [];
  const cableTiesMarkup: string[] = [];
  const uLabelsMarkup: string[] = [];

  const framesMarkup: string[] = [];
  for (const placement of placements) {
    const wrap = (inner: string): string =>
      inner.length === 0
        ? ""
        : svgEl(
            "g",
            {
              transform: `translate(${fmtNum(placement.offsetX)}, ${fmtNum(placement.offsetY)})`,
            },
            inner,
          );

    // Top panel cap strip renders on every visible view inside enclosure-panels
    const topCapSvg = renderTopPanelCapStrip({
      panel: rackConfig.enclosure.topPanel,
      widthMm: placement.widthMm,
    });
    if (topCapSvg.length > 0) {
      layerContent.get("enclosure-panels")?.push(wrap(topCapSvg));
    }

    if (isSideFace(placement.face)) {
      framesMarkup.push(
        renderSideRackFrame({
          rack,
          config: rackConfig,
          face: placement.face,
          offsetX: placement.offsetX,
          offsetY: placement.offsetY,
        }),
      );
      uLabelsMarkup.push(
        renderSideULabels({
          rack,
          face: placement.face,
          offsetX: placement.offsetX,
          offsetY: placement.offsetY,
        }),
      );

      const sideBuckets = renderSideViewContents({
        rack,
        config: rackConfig,
        face: placement.face,
        ports,
        ...(routeResult ? { routeResult } : {}),
        resolveMetadata,
        resolveShelfItem,
        resolveZeroUPdu,
        ...(options.resolveCable ? { resolveCable: options.resolveCable } : {}),
        scopeId,
        hiddenLayers: hiddenSet,
      });
      if (sideBuckets.devices.length > 0) {
        layerContent.get(placement.face)?.push(wrap(sideBuckets.devices));
      }
      if (sideBuckets.labels.length > 0) {
        layerContent.get("labels")?.push(wrap(sideBuckets.labels));
      }
      if (sideBuckets.cableManagement.length > 0) {
        layerContent.get("cable-management")?.push(wrap(sideBuckets.cableManagement));
      }
      if (sideBuckets.railsCma.length > 0) {
        layerContent.get("rails-cma")?.push(wrap(sideBuckets.railsCma));
      }
      if (sideBuckets.accessories.length > 0) {
        layerContent.get("accessories")?.push(wrap(sideBuckets.accessories));
      }
      if (sideBuckets.cablesData.length > 0) {
        layerContent.get("cables-data")?.push(wrap(sideBuckets.cablesData));
      }
      if (sideBuckets.cablesPower.length > 0) {
        layerContent.get("cables-power")?.push(wrap(sideBuckets.cablesPower));
      }
      if (sideBuckets.cablesAv.length > 0) {
        layerContent.get("cables-video")?.push(wrap(sideBuckets.cablesAv));
      }
      if (sideBuckets.cablesVideo.length > 0) {
        layerContent.get("cables-video")?.push(wrap(sideBuckets.cablesVideo));
      }
      if (sideBuckets.cablesAudio.length > 0) {
        layerContent.get("cables-audio")?.push(wrap(sideBuckets.cablesAudio));
      }
      if (sideBuckets.cablesLighting.length > 0) {
        layerContent.get("cables-lighting")?.push(wrap(sideBuckets.cablesLighting));
      }
      if (sideBuckets.cableTies.length > 0) {
        cableTiesMarkup.push(wrap(sideBuckets.cableTies));
      }

      // Side enclosure panel (high z-order)
      const sidePanelKey = placement.face === "left" ? "leftPanel" : "rightPanel";
      const sidePanelSvg = renderEnclosureSurface({
        face: sidePanelKey,
        panel: rackConfig.enclosure[sidePanelKey],
        widthMm: rackConfig.depthMm,
        heightMm: rackH,
        defIds: enclosureDefIds,
        isDoor: false,
        sideFace: placement.face,
      });
      if (sidePanelSvg.length > 0) {
        layerContent.get("enclosure-panels")?.push(wrap(sidePanelSvg));
      }

      // Cabinet cable entry collars on side view (aligned to front/rear vertical trunks)
      const sideGeom = computeSideViewGeometry(
        rackConfig.depthMm,
        rackConfig.usableDepthMm,
        placement.face,
      );
      const { baseFrontTrunkX, baseRearTrunkX } = computeSideBaseTrunks(sideGeom);
      const sideEntriesSvg = renderCabinetCableEntries({
        entries: resolvedCabinetEntries,
        face: placement.face,
        widthMm: rackConfig.depthMm,
        heightMm: rackH,
        frontTrunkX: baseFrontTrunkX,
        rearTrunkX: baseRearTrunkX,
      });
      if (sideEntriesSvg.length > 0) {
        layerContent.get(cabinetEntryLayer)?.push(wrap(sideEntriesSvg));
      }

      // Door edge profile strips along FRONT / REAR vertical edges of side views
      const frontEdgeX = placement.face === "left" ? rackConfig.depthMm : -6;
      const rearEdgeX = placement.face === "left" ? -6 : rackConfig.depthMm;
      const frontEdgeSvg = renderDoorEdgeProfile({
        face: "frontDoor",
        panel: rackConfig.enclosure.frontDoor,
        edgeX: frontEdgeX,
        heightMm: rackH,
      });
      const rearEdgeSvg = renderDoorEdgeProfile({
        face: "rearDoor",
        panel: rackConfig.enclosure.rearDoor,
        edgeX: rearEdgeX,
        heightMm: rackH,
      });
      const edgesCombined = `${frontEdgeSvg}${rearEdgeSvg}`;
      if (edgesCombined.length > 0) {
        layerContent.get("enclosure-doors")?.push(wrap(edgesCombined));
      }

      if (routeResult) {
        const diagItems = routeResult.diagnostics
          .filter((d) => d.location?.face === placement.face)
          .map((d) => renderDiagnosticMarker(d))
          .join("");
        if (diagItems.length > 0) {
          layerContent.get("diagnostics")?.push(wrap(diagItems));
        }
      }
      continue;
    }

    const offset: FaceOffset = {
      face: placement.face,
      offsetX: placement.offsetX,
      offsetY: placement.offsetY,
    };
    framesMarkup.push(renderRackFrame(rack, offset));
    uLabelsMarkup.push(renderRackULabels(rack, offset));

    // Devices visible on this face (native-face devices render on top of opposite-face full-depth devices)
    const faceDevices = rack.devices
      .filter((d) => {
        const meta = d.slug ? resolveMetadata(d.slug) : undefined;
        return (
          d.face === offset.face ||
          d.isFullDepth === true ||
          resolveDeviceShelf(d, meta) !== undefined ||
          (portsByDeviceFace.get(`${d.id}:${offset.face}`)?.length ?? 0) > 0 ||
          normalizeDriveBayArrays(d.driveBays ?? meta?.driveBays).some(
            (b) => (b.face ?? "front") === offset.face,
          ) ||
          resolveDeviceModuleBays(d, meta).some((b) =>
            moduleBayMatchesFace(b.face ?? d.face, offset.face),
          )
        );
      })
      .slice()
      .sort(
        (a, b) =>
          Number(a.face === offset.face) - Number(b.face === offset.face) ||
          b.uStart - a.uStart ||
          a.id.localeCompare(b.id),
      );

    const panelLeft = sideChannelWidthMm(rack.widthMm);
    const devSvg = faceDevices
      .map((d) => {
        const meta = d.slug ? resolveMetadata(d.slug) : undefined;
        const span = resolveDeviceHorizontalSpan(d, panelLeft, meta);
        const driveBays = normalizeDriveBayArrays(d.driveBays ?? meta?.driveBays);
        const pcieSlots = resolveDevicePcieSlots(d, meta);
        const moduleBays = resolveDeviceModuleBays(d, meta);
        const shelfSpec = resolveDeviceShelf(d, meta);
        const shelfGeom = shelfSpec
          ? computeShelfGeometry({
              rack,
              device: d,
              shelf: shelfSpec,
              panelLeftMm: panelLeft,
            })
          : undefined;
        const resolvedPower = resolveDevicePower(d, meta);
        const powerSummary = resolvedPower ? formatDevicePowerSummary(resolvedPower) : undefined;
        return renderDeviceOnFace(
          rack,
          d,
          offset.face,
          span,
          portsByDeviceFace.get(`${d.id}:${offset.face}`) ?? [],
          portTooltips,
          allowHttpsImages,
          driveBays,
          pcieSlots,
          moduleBays,
          shelfGeom,
          resolveAddInCard,
          resolveStorageDrive,
          resolveModule,
          resolveShelfItem,
          scopeId,
          powerSummary,
        );
      })
      .join("");
    if (devSvg.length > 0) {
      layerContent.get(offset.face)?.push(wrap(devSvg));
    }

    const labelsSvg = faceDevices
      .map((d) => {
        const meta = d.slug ? resolveMetadata(d.slug) : undefined;
        const span = resolveDeviceHorizontalSpan(d, panelLeft, meta);
        const shelfSpec = resolveDeviceShelf(d, meta);
        const shelfGeom = shelfSpec
          ? computeShelfGeometry({
              rack,
              device: d,
              shelf: shelfSpec,
              panelLeftMm: panelLeft,
            })
          : undefined;
        return renderDeviceLabelOverlay(rack, d, offset.face, span, shelfGeom);
      })
      .join("");
    if (labelsSvg.length > 0) {
      layerContent.get("labels")?.push(wrap(labelsSvg));
    }

    // Transparent port hit-target overlay rendered above cable layers so connected ports stay hoverable
    const facePdu0uIds = rack.hardware
      .filter(
        (hw) =>
          hw.kind === "pdu-0u" &&
          ((hw.face ?? "front") === "both" || (hw.face ?? "front") === offset.face),
      )
      .map((hw) => hw.id);
    const hitPorts: ResolvedPort[] = [
      ...faceDevices.flatMap((d) => portsByDeviceFace.get(`${d.id}:${offset.face}`) ?? []),
      ...facePdu0uIds.flatMap((id) => portsByDeviceFace.get(`${id}:${offset.face}`) ?? []),
    ];
    const hitSvg = hitPorts
      .map((port) =>
        renderPortHitTarget(
          port,
          portTooltips.get(port.key) ??
            formatPortTooltip({
              deviceLabel: deviceLabels.get(port.deviceId) ?? port.deviceId,
              port,
            }),
        ),
      )
      .join("");
    if (hitSvg.length > 0) {
      portHitTargetsMarkup.push(wrap(hitSvg));
    }

    // Hardware items on this face
    const hwByLayer = new Map<SvgLayerName, string[]>();
    const hwLabelsParts: string[] = [];
    for (const hw of rack.hardware) {
      const hwFace = hw.face ?? "front";
      if (hwFace !== "both" && hwFace !== offset.face) {
        continue;
      }
      const targetLayer = layerForHardware(hw.kind);
      const bucket = hwByLayer.get(targetLayer) ?? [];
      bucket.push(
        renderHardwareItem(rack, hw, offset.face, scopeId, {
          resolveZeroUPdu,
          portsByDeviceFace,
          portTooltips,
          deviceLabels,
          allowHttpsImages,
        }),
      );
      hwByLayer.set(targetLayer, bucket);
      const hwLabelSvg = renderHardwareLabelOverlay(
        rack,
        hw,
        offset.face,
        hiddenSet.has("cable-management"),
      );
      if (hwLabelSvg.length > 0) {
        hwLabelsParts.push(hwLabelSvg);
      }
    }
    if (hwLabelsParts.length > 0) {
      layerContent.get("labels")?.push(wrap(hwLabelsParts.join("")));
    }
    for (const [layer, items] of hwByLayer.entries()) {
      layerContent.get(layer)?.push(wrap(items.join("")));
    }

    // Routed cable segments & inline adapter badges on this face
    const segByLayer = new Map<SvgLayerName, string[]>();
    if (routeResult) {
      for (const seg of routeResult.segments) {
        if (seg.face !== offset.face) {
          continue;
        }
        const targetLayer = layerForCableCategory(seg.category);
        const bucket = segByLayer.get(targetLayer) ?? [];
        const crossedLabels = findCrossedPassthroughLabelKeys(rack, offset.face, seg);
        const cable = cablesById.get(seg.cableId);
        const resolved = cable ? resolveCableSpec(cable, options.resolveCable) : undefined;
        bucket.push(renderCableSegment(seg, cable, crossedLabels, resolved, entryById));
        segByLayer.set(targetLayer, bucket);
      }
    }

    for (const cable of rack.cables) {
      const resolvedCable = resolveCableSpec(cable, options.resolveCable);
      if (!resolvedCable) {
        continue;
      }
      const category = resolvedCable.category;
      const targetLayer = layerForCableCategory(category);
      if (cable.fromAdapter && !isExternalEndpoint(cable.from)) {
        const fromPort = lookupPort(ports, portIndex, cable.from);
        if (fromPort && fromPort.face === offset.face) {
          const bucket = segByLayer.get(targetLayer) ?? [];
          bucket.push(
            renderAdapterBadge({
              cable,
              port: fromPort,
              adapter: cable.fromAdapter,
              end: "from",
            }),
          );
          segByLayer.set(targetLayer, bucket);
        }
      }
      if (cable.toAdapter && !isExternalEndpoint(cable.to)) {
        const toPort = lookupPort(ports, portIndex, cable.to);
        if (toPort && toPort.face === offset.face) {
          const bucket = segByLayer.get(targetLayer) ?? [];
          bucket.push(
            renderAdapterBadge({
              cable,
              port: toPort,
              adapter: cable.toAdapter,
              end: "to",
            }),
          );
          segByLayer.set(targetLayer, bucket);
        }
      }
    }

    for (const [layer, items] of segByLayer.entries()) {
      layerContent.get(layer)?.push(wrap(items.join("")));
    }

    // Deduplicated bundle ties rendered above all cable layers on this face
    if (routeResult) {
      const cableLayerById = new Map<string, SvgLayerName>();
      for (const seg of routeResult.segments) {
        if (seg.face === offset.face) {
          cableLayerById.set(seg.cableId, layerForCableCategory(seg.category));
        }
      }
      const isTieVisible = (cableIds: readonly string[] | undefined): boolean => {
        if (!cableIds || cableIds.length === 0) {
          return true;
        }
        return cableIds.some((id) => {
          const layer = cableLayerById.get(id);
          return layer === undefined || !hiddenSet.has(layer);
        });
      };

      const faceTieParts: string[] = [];
      if (routeResult.bundleTies !== undefined) {
        for (const tie of routeResult.bundleTies) {
          if (tie.face !== offset.face) continue;
          if (!isTieVisible(tie.cableIds)) continue;
          faceTieParts.push(renderCableTiePoint(tie));
        }
      } else {
        const seenLegacy = new Set<string>();
        for (const seg of routeResult.segments) {
          if (seg.face !== offset.face || !seg.tiePoints) continue;
          if (hiddenSet.has(layerForCableCategory(seg.category))) continue;
          for (const tp of seg.tiePoints) {
            if (tp.face !== offset.face) continue;
            const key = `${tp.kind}:${tp.orientation ?? "horizontal"}:${tp.xMm}:${tp.yMm}:${tp.spanMm ?? ""}:${(tp.cableIds ?? [seg.cableId]).join(",")}`;
            if (seenLegacy.has(key)) continue;
            seenLegacy.add(key);
            faceTieParts.push(renderCableTiePoint(tp, seg.cableId));
          }
        }
      }
      if (faceTieParts.length > 0) {
        cableTiesMarkup.push(wrap(faceTieParts.join("")));
      }

      // Diagnostics located on this face
      const diagItems = routeResult.diagnostics
        .filter((d) => d.location && (d.location.face ?? "front") === offset.face)
        .map((d) => renderDiagnosticMarker(d))
        .join("");
      if (diagItems.length > 0) {
        layerContent.get("diagnostics")?.push(wrap(diagItems));
      }
    }

    // Cabinet cable entry collars on front / rear view
    const faceEntriesSvg = renderCabinetCableEntries({
      entries: resolvedCabinetEntries,
      face: offset.face,
      widthMm: rack.widthMm,
      heightMm: rackH,
    });
    if (faceEntriesSvg.length > 0) {
      layerContent.get(cabinetEntryLayer)?.push(wrap(faceEntriesSvg));
    }

    // Front / rear enclosure door (highest interior-covering z-order)
    const doorKey = offset.face === "front" ? "frontDoor" : "rearDoor";
    const doorSvg = renderEnclosureSurface({
      face: doorKey,
      panel: rackConfig.enclosure[doorKey],
      widthMm: rack.widthMm,
      heightMm: rackH,
      defIds: enclosureDefIds,
      isDoor: true,
    });
    if (doorSvg.length > 0) {
      layerContent.get("enclosure-doors")?.push(wrap(doorSvg));
    }
  }

  const rootChildren: string[] = [];
  const titleText = options.title ?? rack.name;
  if (titleText) {
    rootChildren.push(svgEl("title", {}, escapeXml(titleText)));
  }
  rootChildren.push(svgEl("style", {}, buildThemeStyle()));
  if (needsEnclosureDefs) {
    rootChildren.push(buildEnclosureDefs(enclosureDefIds));
  }
  rootChildren.push(
    svgEl("rect", {
      x: 0,
      y: 0,
      width: fmtNum(totalWidth),
      height: fmtNum(totalHeight),
      fill: "var(--rack-bg)",
    }),
  );
  rootChildren.push(framesMarkup.join(""));

  for (const layer of ALL_LAYERS) {
    if (layer === "cables-data") {
      rootChildren.push(
        svgEl(
          "g",
          {
            class: "rack-u-labels",
            "data-role": "u-labels",
            "pointer-events": "none",
          },
          uLabelsMarkup.join(""),
        ),
      );
    }
    if (layer === "enclosure-panels") {
      if (cableTiesMarkup.length > 0) {
        rootChildren.push(
          svgEl(
            "g",
            {
              class: "rack-cable-ties",
              "data-layer": "cable-ties",
              display: hiddenSet.has("cable-management") ? "none" : undefined,
            },
            cableTiesMarkup.join(""),
          ),
        );
      }
      rootChildren.push(
        svgEl("g", { "data-layer": "port-hit-targets" }, portHitTargetsMarkup.join("")),
      );
    }
    const content = (layerContent.get(layer) ?? []).join("");
    rootChildren.push(
      svgEl(
        "g",
        {
          class: layer === "labels" ? "rack-layer-labels" : undefined,
          "data-layer": layer,
          "pointer-events": layer === "labels" ? "none" : undefined,
          display: hiddenSet.has(layer) ? "none" : undefined,
        },
        content,
      ),
    );
  }

  return svgEl(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      class: "rack-diagram",
      viewBox: `0 0 ${fmtNum(totalWidth)} ${fmtNum(totalHeight)}`,
      role: "img",
      "aria-label": titleText ?? `${rack.uTotal}U Rack Diagram`,
    },
    rootChildren.join(""),
  );
}
