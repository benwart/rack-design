import {
  type ResolvedShelfItem,
  resolveShelfItems,
  type ShelfGeometry,
} from "../registry/shelf-layout.js";
import { RAIL_WIDTH_MM } from "../registry/subwidth-layout.js";
import { CLEAR_OPENING_MM, PANEL_WIDTH_MM, U_HEIGHT_MM } from "../standards.js";
import type {
  DevicePlacement,
  ResolvedPort,
  ShelfItemCatalogSpec,
  StorageDriveSpec,
  ViewFace,
} from "../types.js";
import { renderDriveBayArray } from "./drive-bays.js";
import { renderClippedFaceplateImage, resolveValidatedFaceplateHref } from "./faceplate-image.js";
import { formatDevicePowerSummary } from "./side-view.js";
import { escapeXml, fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

export function formatShelfTooltip(params: {
  readonly deviceLabel: string;
  readonly shelfGeom: ShelfGeometry;
  readonly itemCount: number;
  readonly totalWeightKg: number;
}): string {
  const { deviceLabel, shelfGeom, itemCount, totalWeightKg } = params;
  const parts: string[] = [
    `${deviceLabel} \u2014 ${shelfGeom.mountStyle} shelf (${shelfGeom.supportDirection} support, ${shelfGeom.deckThicknessMm} mm deck)`,
    `Usable: ${shelfGeom.usableWidthMm} \u00d7 ${shelfGeom.usableHeightMm} mm (${shelfGeom.effectiveHeadroomU}U)`,
  ];
  if (itemCount > 0) {
    parts.push(`${itemCount} ${itemCount === 1 ? "item" : "items"}`);
  }
  if (shelfGeom.maxLoadKg !== undefined) {
    if (totalWeightKg > 0) {
      parts.push(`${Number(totalWeightKg.toFixed(2))} / ${shelfGeom.maxLoadKg} kg`);
    } else {
      parts.push(`Max load: ${shelfGeom.maxLoadKg} kg`);
    }
  } else if (totalWeightKg > 0) {
    parts.push(`${Number(totalWeightKg.toFixed(2))} kg`);
  }
  return parts.join(" \u2022 ");
}

export function formatShelfItemTooltip(deviceLabel: string, item: ResolvedShelfItem): string {
  const parts: string[] = [
    `${deviceLabel} \u2014 ${item.name} (${item.item.id})`,
    `${item.widthMm} \u00d7 ${item.heightMm} mm`,
  ];
  if (item.depthMm !== undefined) {
    parts.push(`${item.depthMm} mm deep`);
  }
  if (item.weightKg !== undefined) {
    parts.push(`${item.weightKg} kg`);
  }
  if (item.power) {
    const powerSummary = formatDevicePowerSummary(item.power);
    if (powerSummary) {
      parts.push(powerSummary);
    }
  }
  return parts.join(" \u2022 ");
}

function truncateLabel(text: string, maxWidthMm: number, fontSize: number): string {
  const trimmed = text.trim();
  const maxChars = Math.max(3, Math.floor(maxWidthMm / (fontSize * 0.58)));
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(1, maxChars - 1))}\u2026`;
}

function renderSupportBracket(params: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly screwX: number;
  readonly side: "left" | "right";
  readonly deckTopYMm: number;
  readonly shelfBottomYMm: number;
}): string {
  const { x, y, width, height, screwX, side, deckTopYMm, shelfBottomYMm } = params;
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(width),
      height: fmtNum(height),
      rx: 1.4,
      fill: "var(--rack-shelf-bracket-bg)",
      stroke: "var(--rack-shelf-bracket-stroke)",
      "stroke-width": 0.9,
    }),
  ];

  // Mounting screw circles aligned with rail holes
  if (height >= 16) {
    parts.push(
      svgEl("circle", {
        cx: fmtNum(screwX),
        cy: fmtNum(y + Math.min(8, height * 0.28)),
        r: 1.5,
        fill: "var(--rack-mount-kit-slot)",
      }),
      svgEl("circle", {
        cx: fmtNum(screwX),
        cy: fmtNum(y + height - Math.min(8, height * 0.28)),
        r: 1.5,
        fill: "var(--rack-mount-kit-slot)",
      }),
    );
  } else {
    parts.push(
      svgEl("circle", {
        cx: fmtNum(screwX),
        cy: fmtNum(y + height / 2),
        r: 1.4,
        fill: "var(--rack-mount-kit-slot)",
      }),
    );
  }

  // Angled support gusset lip connecting rail ear to the horizontal deck
  const gussetW = 5;
  const gussetTopY = Math.max(y, deckTopYMm - 7);
  if (side === "left") {
    const innerX = x + width;
    const pts = `${fmtNum(innerX)},${fmtNum(gussetTopY)} ${fmtNum(innerX + gussetW)},${fmtNum(deckTopYMm)} ${fmtNum(innerX + gussetW)},${fmtNum(shelfBottomYMm)} ${fmtNum(innerX)},${fmtNum(shelfBottomYMm)}`;
    parts.push(
      svgEl("polygon", {
        points: pts,
        fill: "var(--rack-shelf-bracket-bg)",
        stroke: "var(--rack-shelf-bracket-stroke)",
        "stroke-width": 0.7,
        "stroke-linejoin": "round",
      }),
    );
  } else {
    const innerX = x;
    const pts = `${fmtNum(innerX)},${fmtNum(gussetTopY)} ${fmtNum(innerX - gussetW)},${fmtNum(deckTopYMm)} ${fmtNum(innerX - gussetW)},${fmtNum(shelfBottomYMm)} ${fmtNum(innerX)},${fmtNum(shelfBottomYMm)}`;
    parts.push(
      svgEl("polygon", {
        points: pts,
        fill: "var(--rack-shelf-bracket-bg)",
        stroke: "var(--rack-shelf-bracket-stroke)",
        "stroke-width": 0.7,
        "stroke-linejoin": "round",
      }),
    );
  }

  return parts.join("");
}

function renderShelfItem(
  deviceId: string,
  deviceLabel: string,
  item: ResolvedShelfItem,
  face: ViewFace,
  allowHttpsImages: boolean,
  scopeId: string,
  itemFacePorts: readonly ResolvedPort[],
  resolveStorageDrive?: (slug: string) => StorageDriveSpec | undefined,
): string {
  const tooltip = formatShelfItemTooltip(deviceLabel, item);
  const hasPortsOnFace = item.ports.some((p) => p.face === face);
  const hasBaysOnFace = item.driveBays.some((b) => (b.face ?? "front") === face);
  const faceplateSvg = renderClippedFaceplateImage({
    face,
    ...(item.imageHref !== undefined ? { imageHref: item.imageHref } : {}),
    ...(item.rearImageHref !== undefined ? { rearImageHref: item.rearImageHref } : {}),
    allowHttpsImages,
    clipIdSeed: `${scopeId}_cs_${deviceId}_${item.item.id}_${face}`,
    xMm: item.xMm,
    yMm: item.yMm,
    widthMm: item.widthMm,
    heightMm: item.heightMm,
    rx: 2.5,
  });
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(item.xMm),
      y: fmtNum(item.yMm),
      width: fmtNum(item.widthMm),
      height: fmtNum(item.heightMm),
      rx: 2.5,
      fill: "var(--rack-shelf-item-bg)",
      stroke: "var(--rack-shelf-item-stroke)",
      "stroke-width": 1.15,
    }),
  ];

  const hasSchematicLabel = faceplateSvg === undefined && item.widthMm >= 32 && item.heightMm >= 16;

  if (faceplateSvg !== undefined) {
    parts.push(faceplateSvg);
  } else {
    // Crisp top bezel accent stripe
    parts.push(
      svgEl("rect", {
        x: fmtNum(item.xMm + 2),
        y: fmtNum(item.yMm + 1.5),
        width: fmtNum(Math.max(2, item.widthMm - 4)),
        height: 2,
        rx: 0.8,
        fill: "var(--rack-shelf-item-accent)",
      }),
    );

    // Item label positioned clear of lower-half port icons and drive bays
    if (hasSchematicLabel) {
      const fontSize = Math.min(7.5, Math.max(5.8, item.heightMm * 0.19));
      const labelY =
        hasPortsOnFace || hasBaysOnFace
          ? item.yMm + Math.min(10.5, Math.max(7.5, item.heightMm * 0.25))
          : item.yMm + item.heightMm / 2 + 0.8;
      parts.push(
        svgEl(
          "text",
          {
            x: fmtNum(item.xMm + item.widthMm / 2),
            y: fmtNum(labelY),
            "text-anchor": "middle",
            "dominant-baseline": "central",
            "font-size": fmtNum(fontSize),
            "font-weight": "600",
            fill: "var(--rack-shelf-item-text)",
            "pointer-events": "none",
          },
          escapeXml(truncateLabel(item.name, item.widthMm - 10, fontSize)),
        ),
      );
    }
  }

  if (hasBaysOnFace) {
    const labelBand = hasSchematicLabel ? Math.min(14, Math.max(10, item.heightMm * 0.34)) : 0;
    const itemUHeight = Math.max(1, Math.round(item.heightMm / U_HEIGHT_MM));
    for (let arrayIndex = 0; arrayIndex < item.driveBays.length; arrayIndex++) {
      const bayArray = item.driveBays[arrayIndex];
      if (!bayArray || (bayArray.face ?? "front") !== face) {
        continue;
      }
      const reserveTop = labelBand > 0 && bayArray.dyMm === undefined;
      const baysSvg = renderDriveBayArray({
        deviceId: `${deviceId}_${item.item.id}`,
        deviceLabel: `${deviceLabel} / ${item.name}`,
        uHeight: itemUHeight,
        face,
        clearLeftX: item.xMm,
        clearRightX: item.xMm + item.widthMm,
        deviceTopY: reserveTop ? item.yMm + labelBand : item.yMm,
        deviceHeightMm: reserveTop ? Math.max(0, item.heightMm - labelBand) : item.heightMm,
        driveBays: bayArray,
        facePorts: itemFacePorts,
        ...(resolveStorageDrive ? { resolveStorageDrive } : {}),
        arrayIndex,
      });
      if (baysSvg.length > 0) {
        parts.push(baysSvg);
      }
    }
  }

  return svgEl(
    "g",
    {
      "data-shelf-item": sanitizeSvgId(`${deviceId}_${item.item.id}`),
      "data-shelf-item-id": sanitizeSvgId(item.item.id),
      "data-shelf-item-slug": item.item.slug ? sanitizeSvgId(item.item.slug) : undefined,
      "data-width-mm": fmtNum(item.widthMm),
      "data-height-mm": fmtNum(item.heightMm),
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export interface RenderRackShelfParams {
  readonly device: DevicePlacement;
  readonly deviceLabel: string;
  readonly face: ViewFace;
  readonly shelfGeom: ShelfGeometry;
  readonly resolveShelfItem: (slug: string) => ShelfItemCatalogSpec | undefined;
  readonly resolveStorageDrive?: (slug: string) => StorageDriveSpec | undefined;
  readonly deviceFacePorts?: readonly ResolvedPort[];
  readonly allowHttpsImages?: boolean;
  readonly scopeId?: string;
}

export function renderRackShelf(params: RenderRackShelfParams): string {
  const {
    device,
    deviceLabel,
    face,
    shelfGeom,
    resolveShelfItem,
    resolveStorageDrive,
    deviceFacePorts = [],
  } = params;
  const allowHttpsImages = params.allowHttpsImages ?? false;
  const scopeId = params.scopeId ?? "rack";
  const items = resolveShelfItems({
    device,
    shelfGeom,
    resolveShelfItem,
  });

  const totalWeightKg = items.reduce((sum, item) => sum + (item.weightKg ?? 0), 0);
  const shelfTooltip = formatShelfTooltip({
    deviceLabel,
    shelfGeom,
    itemCount: items.length,
    totalWeightKg,
  });

  const panelLeft = shelfGeom.panelLeftMm;
  const panelRight = panelLeft + PANEL_WIDTH_MM;
  const earWidth = Math.max(4, RAIL_WIDTH_MM - 1);
  const clampedSupportU = Math.min(shelfGeom.renderHeadroomU, shelfGeom.supportU);
  const supportSpanH = clampedSupportU * U_HEIGHT_MM;

  let bracketY: number;
  let bracketH: number;
  if (shelfGeom.supportDirection === "above") {
    bracketH = Math.max(8, supportSpanH - 2);
    bracketY = shelfGeom.headroomTopYMm + 1;
  } else if (shelfGeom.supportDirection === "flush") {
    bracketH = Math.min(12, Math.max(6, shelfGeom.deckThicknessMm + 5));
    bracketY = shelfGeom.shelfBottomYMm - bracketH;
  } else {
    bracketH = Math.max(8, supportSpanH - 2);
    bracketY = shelfGeom.shelfBottomYMm - bracketH;
  }

  const headroomH = Math.max(2, shelfGeom.deckTopYMm - shelfGeom.headroomTopYMm - 1);

  const parts: string[] = [];

  // 1. Subtle open-air headroom frame above the metal shelf deck
  parts.push(
    svgEl("rect", {
      x: fmtNum(shelfGeom.usableLeftMm),
      y: fmtNum(shelfGeom.headroomTopYMm + 1),
      width: fmtNum(shelfGeom.usableWidthMm),
      height: fmtNum(headroomH),
      rx: 1.5,
      fill: "var(--rack-shelf-headroom-bg)",
      stroke: "var(--rack-shelf-headroom-stroke)",
      "stroke-width": 0.9,
      "stroke-dasharray": "4 3",
      "stroke-opacity": 0.65,
      "data-shelf-headroom": "true",
      "data-usable-height-mm": fmtNum(shelfGeom.usableHeightMm),
    }),
  );

  // 2. Left & right rail mounting support ears + gussets
  const supportParts = [
    renderSupportBracket({
      x: panelLeft + 1,
      y: bracketY,
      width: earWidth,
      height: bracketH,
      screwX: panelLeft + 7,
      side: "left",
      deckTopYMm: shelfGeom.deckTopYMm,
      shelfBottomYMm: shelfGeom.shelfBottomYMm,
    }),
    renderSupportBracket({
      x: panelRight - RAIL_WIDTH_MM,
      y: bracketY,
      width: earWidth,
      height: bracketH,
      screwX: panelRight - 7,
      side: "right",
      deckTopYMm: shelfGeom.deckTopYMm,
      shelfBottomYMm: shelfGeom.shelfBottomYMm,
    }),
  ];
  parts.push(
    svgEl(
      "g",
      {
        "data-shelf-support": shelfGeom.supportDirection,
        "data-shelf-mount-style": shelfGeom.mountStyle,
        "data-tooltip": shelfTooltip,
        tabindex: "0",
        role: "img",
        "aria-label": shelfTooltip,
      },
      supportParts.join(""),
    ),
  );

  // 3. Solid horizontal metal shelf deck bar at bottom of shelf
  parts.push(
    svgEl(
      "g",
      {
        "data-shelf-deck": "true",
        "data-deck-thickness-mm": fmtNum(shelfGeom.deckThicknessMm),
        "data-deck-top-y": fmtNum(shelfGeom.deckTopYMm),
        "data-tooltip": shelfTooltip,
        tabindex: "0",
        role: "img",
        "aria-label": shelfTooltip,
      },
      [
        svgEl("rect", {
          x: fmtNum(panelLeft + RAIL_WIDTH_MM),
          y: fmtNum(shelfGeom.deckTopYMm),
          width: fmtNum(CLEAR_OPENING_MM),
          height: fmtNum(shelfGeom.deckThicknessMm),
          rx: 0.8,
          fill: "var(--rack-shelf-deck-bg)",
          stroke: "var(--rack-shelf-deck-stroke)",
          "stroke-width": 0.9,
        }),
        svgEl("line", {
          x1: fmtNum(panelLeft + RAIL_WIDTH_MM + 1),
          y1: fmtNum(shelfGeom.deckTopYMm + 0.55),
          x2: fmtNum(panelLeft + RAIL_WIDTH_MM + CLEAR_OPENING_MM - 1),
          y2: fmtNum(shelfGeom.deckTopYMm + 0.55),
          stroke: "var(--rack-shelf-deck-highlight)",
          "stroke-width": 0.7,
        }),
      ].join(""),
    ),
  );

  // 4. Shelf items resting flush on top of the deck
  for (const item of items) {
    const hasFaceImage =
      resolveValidatedFaceplateHref({
        face,
        ...(item.imageHref !== undefined ? { imageHref: item.imageHref } : {}),
        ...(item.rearImageHref !== undefined ? { rearImageHref: item.rearImageHref } : {}),
        allowHttpsImages,
      }) !== undefined;
    const visibleOnFace =
      item.face === face ||
      hasFaceImage ||
      item.ports.some((p) => p.face === face) ||
      item.driveBays.some((b) => (b.face ?? "front") === face);
    if (!visibleOnFace) {
      continue;
    }
    const portPrefix = `${item.item.id}/`;
    const itemFacePorts = deviceFacePorts.filter((p) => p.portId.startsWith(portPrefix));
    parts.push(
      renderShelfItem(
        device.id,
        deviceLabel,
        item,
        face,
        allowHttpsImages,
        scopeId,
        itemFacePorts,
        resolveStorageDrive,
      ),
    );
  }

  return svgEl(
    "g",
    {
      "data-rack-shelf": sanitizeSvgId(`${device.id}_${face}`),
      "data-shelf-style": shelfGeom.mountStyle,
      "data-shelf-headroom-u": shelfGeom.effectiveHeadroomU,
    },
    parts.join(""),
  );
}
