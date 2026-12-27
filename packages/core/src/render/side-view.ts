import { isValidColor } from "../dsl/validators.js";
import type { ResolvedRackConfiguration } from "../registry/rack-models.js";
import {
  computeShelfGeometry,
  resolveDeviceShelf,
  resolveShelfItems,
} from "../registry/shelf-layout.js";
import { buildPortIndex, lookupPort } from "../router/corridors.js";
import {
  CABLE_DEFAULTS,
  rackHeightMm,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../standards.js";
import type {
  CableManagementItem,
  DeviceMetadata,
  DevicePlacement,
  RackSpec,
  ResolvedPort,
  ShelfItemCatalogSpec,
  SideFace,
} from "../types.js";
import { resolveHardwareFill } from "./cable-management.js";
import { escapeXml, fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";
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

function renderSideCableLoops(params: {
  readonly rack: RackSpec;
  readonly geom: SideViewGeometry;
  readonly ports: ReadonlyMap<string, ResolvedPort>;
  readonly deviceSpans: ReadonlyMap<
    string,
    {
      readonly device: DevicePlacement;
      readonly xStart: number;
      readonly xEnd: number;
      readonly yTop: number;
      readonly heightMm: number;
    }
  >;
}): { readonly data: string; readonly power: string; readonly av: string } {
  const { rack, geom, ports, deviceSpans } = params;
  const portIndex = buildPortIndex(ports);
  const buckets: Record<"data" | "power" | "av", string[]> = {
    data: [],
    power: [],
    av: [],
  };

  for (const cable of rack.cables) {
    const defaults = CABLE_DEFAULTS[cable.type];
    const category = cable.category ?? defaults.category;
    const rawColor = cable.color && isValidColor(cable.color) ? cable.color : defaults.defaultColor;
    const color = resolveCableColorCss(rawColor);
    const bootMm = Math.min(44, Math.max(14, defaults.bootClearanceMm));
    const coreWidth = Math.max(1.5, Math.min(6, (cable.odMm ?? defaults.odMm) * 0.55));

    const endpoints = [
      { ref: cable.from, end: "from" as const },
      { ref: cable.to, end: "to" as const },
    ];
    for (const ep of endpoints) {
      const resolvedPort = lookupPort(ports, portIndex, ep.ref);
      const devEntry = deviceSpans.get(ep.ref.deviceId);
      if (!resolvedPort || !devEntry) {
        continue;
      }
      // Show compact side-profile exit loops for rear ports or opposite-face ports
      if (resolvedPort.face !== "rear" && resolvedPort.face === devEntry.device.face) {
        continue;
      }
      const exitAtLeft =
        (geom.face === "left" && resolvedPort.face === "rear") ||
        (geom.face === "right" && resolvedPort.face === "front");
      const anchorX = exitAtLeft ? devEntry.xStart : devEntry.xEnd;
      const dir = exitAtLeft ? -1 : 1;
      const cy = devEntry.yTop + devEntry.heightMm * 0.55;
      const loopR = Math.min(10, Math.max(5, devEntry.heightMm * 0.22));
      const d = `M ${fmtNum(anchorX)} ${fmtNum(cy - 2)} L ${fmtNum(anchorX + dir * (bootMm - loopR))} ${fmtNum(cy - 2)} Q ${fmtNum(anchorX + dir * bootMm)} ${fmtNum(cy - 2)} ${fmtNum(anchorX + dir * bootMm)} ${fmtNum(cy + loopR)} Q ${fmtNum(anchorX + dir * bootMm)} ${fmtNum(cy + loopR * 2)} ${fmtNum(anchorX + dir * (bootMm - loopR))} ${fmtNum(cy + loopR * 2)}`;

      buckets[category].push(
        svgEl(
          "g",
          {
            "data-side-cable-loop": "true",
            "data-cable-id": sanitizeSvgId(cable.id),
            "data-cable-end": ep.end,
            "data-tooltip": cable.label ?? cable.id,
          },
          [
            svgEl("path", {
              d,
              fill: "none",
              stroke: "var(--rack-cable-halo)",
              "stroke-width": fmtNum(coreWidth + 2),
              "stroke-linecap": "round",
            }),
            svgEl("path", {
              d,
              fill: "none",
              stroke: color,
              "stroke-width": fmtNum(coreWidth),
              "stroke-linecap": "round",
            }),
          ].join(""),
        ),
      );
    }
  }

  return {
    data: buckets.data.join(""),
    power: buckets.power.join(""),
    av: buckets.av.join(""),
  };
}

export function renderSideViewContents(params: {
  readonly rack: RackSpec;
  readonly config: ResolvedRackConfiguration;
  readonly face: SideFace;
  readonly ports: ReadonlyMap<string, ResolvedPort>;
  readonly resolveMetadata: (slug: string) => DeviceMetadata | undefined;
  readonly resolveShelfItem: (slug: string) => ShelfItemCatalogSpec | undefined;
  readonly scopeId?: string;
}): SideViewRenderBuckets {
  const { rack, config, face, ports, resolveMetadata, resolveShelfItem, scopeId } = params;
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

  const deviceSpans = new Map<
    string,
    {
      readonly device: DevicePlacement;
      readonly xStart: number;
      readonly xEnd: number;
      readonly yTop: number;
      readonly heightMm: number;
    }
  >();

  const sortedDevices = rack.devices
    .slice()
    .sort((a, b) => b.uStart - a.uStart || a.id.localeCompare(b.id));

  for (const device of sortedDevices) {
    const meta = device.slug ? resolveMetadata(device.slug) : undefined;
    const depthMm = resolveDeviceDepthMm(device, meta, config.usableDepthMm);
    const yTop = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
    const heightMm = device.uHeight * U_HEIGHT_MM;
    const label = device.name ?? device.id;
    const span = computeDeviceSideSpan(geom, device.face, depthMm);

    deviceSpans.set(device.id, {
      device,
      xStart: span.xStart,
      xEnd: span.xEnd,
      yTop,
      heightMm,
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

      devicesParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${device.id}_${face}`),
            "data-device-id": sanitizeSvgId(device.id),
            "data-shelf-side": "true",
            "data-side-face": face,
            "data-depth-mm": fmtNum(depthMm),
            "data-tooltip": `${label} \u2014 ${fmtNum(depthMm)} mm depth`,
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

    const tooltip = `${label} \u2014 ${fmtNum(depthMm)} mm depth (${device.face}-mounted)`;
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
      const ductW = item.kind === "pdu-0u" ? 28 : 34;
      const rearEdgeX =
        face === "left"
          ? Math.max(4, geom.rearLimitX - ductW - 6)
          : Math.min(config.depthMm - ductW - 4, geom.rearLimitX + 6);
      const uStart = item.uStart ?? 1;
      const uHeight = item.uHeight ?? rack.uTotal - uStart + 1;
      const topY = item.uStart !== undefined ? uToTopYMm(rack.uTotal, uStart, uHeight) : 4;
      const h = item.uStart !== undefined ? uHeight * U_HEIGHT_MM : rackH - 8;

      cableMgmtParts.push(
        svgEl(
          "g",
          {
            id: scopedId(`${item.id}_${face}`),
            "data-hw-kind": item.kind,
            "data-tooltip": item.label ?? item.id,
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

  const cableLoops = renderSideCableLoops({ rack, geom, ports, deviceSpans });

  return {
    devices: devicesParts.join(""),
    labels: labelsParts.join(""),
    cableManagement: cableMgmtParts.join(""),
    railsCma: railsCmaParts.join(""),
    accessories: accessoriesParts.join(""),
    cablesData: cableLoops.data,
    cablesPower: cableLoops.power,
    cablesAv: cableLoops.av,
  };
}
