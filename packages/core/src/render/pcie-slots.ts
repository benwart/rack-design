import {
  computePcieSlotGeometries,
  type PcieSlotGeometry,
  type ResolvedInstalledCard,
  resolveInstalledCards,
} from "../registry/pcie-layout.js";
import type {
  AddInCardSpec,
  DevicePlacement,
  PcieBracketHeight,
  PcieSlotSpec,
  ViewFace,
} from "../types.js";
import { renderClippedFaceplateImage } from "./faceplate-image.js";
import { fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

function formatHeightLabel(height?: PcieBracketHeight): string {
  if (height === undefined) {
    return "M.2";
  }
  return height === "full-height" ? "Full-Height" : "Low-Profile";
}

export function formatPcieSlotTooltip(deviceLabel: string, slot: PcieSlotSpec): string {
  const parts: string[] = [
    `${deviceLabel} \u2014 ${slot.id} (Empty PCIe Slot, ${formatHeightLabel(slot.height)})`,
  ];
  const specs: string[] = [];
  if (slot.pcieGen !== undefined || slot.lanes !== undefined) {
    const gen = slot.pcieGen !== undefined ? `Gen${slot.pcieGen}` : "";
    const lanes = slot.lanes !== undefined ? `x${slot.lanes}` : "";
    specs.push(`PCIe ${[gen, lanes].filter(Boolean).join(" ")}`);
  }
  if (slot.maxSlotWidth !== undefined) {
    specs.push(`max ${slot.maxSlotWidth}-slot`);
  }
  if (slot.maxPowerWatts !== undefined) {
    specs.push(`max ${slot.maxPowerWatts}W`);
  }
  if (specs.length > 0) {
    parts.push(specs.join(" \u2022 "));
  }
  return parts.join(" \u2022 ");
}

export function formatInstalledCardTooltip(
  deviceLabel: string,
  installed: ResolvedInstalledCard,
): string {
  const spanLabel =
    installed.occupiedSlotIds.length > 1
      ? `${installed.occupiedSlotIds[0]}..${installed.occupiedSlotIds[installed.occupiedSlotIds.length - 1]}`
      : installed.card.slot;
  const parts: string[] = [
    `${deviceLabel} \u2014 ${spanLabel}: ${installed.name}`,
    `${formatHeightLabel(installed.height)}, ${installed.slotWidth}-slot`,
  ];
  if (installed.pcieGen !== undefined || installed.lanes !== undefined) {
    const gen = installed.pcieGen !== undefined ? `Gen${installed.pcieGen}` : "";
    const lanes = installed.lanes !== undefined ? `x${installed.lanes}` : "";
    parts.push(`PCIe ${[gen, lanes].filter(Boolean).join(" ")}`);
  }
  if (installed.powerWatts !== undefined) {
    parts.push(`${installed.powerWatts}W`);
  }
  return parts.join(" \u2022 ");
}

function renderEmptySlotBracket(
  deviceId: string,
  deviceLabel: string,
  geom: PcieSlotGeometry,
): string {
  const tooltip = formatPcieSlotTooltip(deviceLabel, geom.slot);
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(geom.xMm),
      y: fmtNum(geom.yMm),
      width: fmtNum(geom.widthMm),
      height: fmtNum(geom.heightMm),
      rx: 1.4,
      fill: "var(--rack-pcie-slot-bg)",
      stroke: "var(--rack-pcie-slot-stroke)",
      "stroke-width": 0.9,
      "stroke-dasharray": "2.4 1.6",
    }),
  ];

  // Subtle bracket louver lines
  if (geom.orientation === "horizontal" && geom.widthMm >= 24) {
    parts.push(
      svgEl("line", {
        x1: fmtNum(geom.xMm + 6),
        y1: fmtNum(geom.cyMm),
        x2: fmtNum(geom.xMm + geom.widthMm - 6),
        y2: fmtNum(geom.cyMm),
        stroke: "var(--rack-pcie-slot-stroke)",
        "stroke-width": 0.7,
        "stroke-dasharray": "3 2.5",
        "stroke-opacity": 0.65,
      }),
    );
  } else if (geom.orientation === "vertical" && geom.heightMm >= 24) {
    parts.push(
      svgEl("line", {
        x1: fmtNum(geom.cxMm),
        y1: fmtNum(geom.yMm + 8),
        x2: fmtNum(geom.cxMm),
        y2: fmtNum(geom.yMm + geom.heightMm - 8),
        stroke: "var(--rack-pcie-slot-stroke)",
        "stroke-width": 0.7,
        "stroke-dasharray": "3 2.5",
        "stroke-opacity": 0.65,
      }),
    );
  }

  return svgEl(
    "g",
    {
      "data-pcie-slot": sanitizeSvgId(`${deviceId}_${geom.slot.id}`),
      "data-slot-id": sanitizeSvgId(geom.slot.id),
      "data-bracket-height": geom.slot.height,
      "data-populated": "false",
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

function renderInstalledCardBracket(
  deviceId: string,
  deviceLabel: string,
  installed: ResolvedInstalledCard,
  face: ViewFace,
  allowHttpsImages: boolean,
  scopeId: string,
): string {
  const tooltip = formatInstalledCardTooltip(deviceLabel, installed);
  const faceplateSvg = renderClippedFaceplateImage({
    face,
    ...(installed.imageHref !== undefined ? { imageHref: installed.imageHref } : {}),
    ...(installed.rearImageHref !== undefined ? { rearImageHref: installed.rearImageHref } : {}),
    allowHttpsImages,
    clipIdSeed: `${scopeId}_cp_${deviceId}_${installed.card.slot}_${face}`,
    xMm: installed.xMm,
    yMm: installed.yMm,
    widthMm: installed.widthMm,
    heightMm: installed.heightMm,
    rx: 1.6,
  });
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(installed.xMm),
      y: fmtNum(installed.yMm),
      width: fmtNum(installed.widthMm),
      height: fmtNum(installed.heightMm),
      rx: 1.6,
      fill: "var(--rack-pcie-card-bg)",
      stroke: "var(--rack-pcie-card-stroke)",
      "stroke-width": 1.1,
    }),
  ];

  if (faceplateSvg !== undefined) {
    parts.push(faceplateSvg);
  } else if (installed.slotGeometry.orientation === "horizontal") {
    // Accent mounting tab on one end of the PCIe bracket
    parts.push(
      svgEl("rect", {
        x: fmtNum(installed.xMm + 1.2),
        y: fmtNum(installed.yMm + 1.5),
        width: 3.2,
        height: fmtNum(Math.max(2, installed.heightMm - 3)),
        rx: 0.7,
        fill: "var(--rack-pcie-card-accent)",
      }),
    );
    // Secondary-slot cooling vent strip for multi-slot cards (2/3/4-slot GPUs)
    if (installed.slotWidth > 1) {
      const ventY = installed.yMm + installed.slotGeometry.heightMm + 6;
      const ventBottom = installed.yMm + installed.heightMm - 4;
      if (ventBottom > ventY + 2) {
        parts.push(
          svgEl("rect", {
            x: fmtNum(installed.xMm + 8),
            y: fmtNum(ventY),
            width: fmtNum(Math.max(4, installed.widthMm - 14)),
            height: fmtNum(ventBottom - ventY),
            rx: 1.0,
            fill: "none",
            stroke: "var(--rack-pcie-card-stroke)",
            "stroke-width": 0.7,
            "stroke-dasharray": "3 2",
            "stroke-opacity": 0.7,
          }),
        );
      }
    }
  } else {
    parts.push(
      svgEl("rect", {
        x: fmtNum(installed.xMm + 1.5),
        y: fmtNum(installed.yMm + 1.2),
        width: fmtNum(Math.max(2, installed.widthMm - 3)),
        height: 3.2,
        rx: 0.7,
        fill: "var(--rack-pcie-card-accent)",
      }),
    );
    if (installed.slotWidth > 1) {
      const ventX = installed.xMm + installed.slotGeometry.widthMm + 4;
      const ventRight = installed.xMm + installed.widthMm - 4;
      if (ventRight > ventX + 2) {
        parts.push(
          svgEl("rect", {
            x: fmtNum(ventX),
            y: fmtNum(installed.yMm + 8),
            width: fmtNum(ventRight - ventX),
            height: fmtNum(Math.max(4, installed.heightMm - 16)),
            rx: 1.0,
            fill: "none",
            stroke: "var(--rack-pcie-card-stroke)",
            "stroke-width": 0.7,
            "stroke-dasharray": "3 2",
            "stroke-opacity": 0.7,
          }),
        );
      }
    }
  }

  return svgEl(
    "g",
    {
      "data-pcie-card": sanitizeSvgId(`${deviceId}_${installed.card.slot}`),
      "data-slot-id": sanitizeSvgId(installed.card.slot),
      "data-card-slug": installed.card.slug ? sanitizeSvgId(installed.card.slug) : undefined,
      "data-bracket-height": installed.height,
      "data-slot-width": installed.slotWidth,
      "data-populated": "true",
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export interface RenderPcieSlotsParams {
  readonly device: DevicePlacement;
  readonly deviceLabel: string;
  readonly face: ViewFace;
  readonly panelLeftMm: number;
  readonly deviceTopYMm: number;
  readonly deviceHeightMm: number;
  readonly pcieSlots: readonly PcieSlotSpec[];
  readonly resolveAddInCard: (slug: string) => AddInCardSpec | undefined;
  readonly allowHttpsImages?: boolean;
  readonly scopeId?: string;
}

export function renderPcieSlots(params: RenderPcieSlotsParams): string {
  if (params.pcieSlots.length === 0) {
    return "";
  }

  const slotGeoms = computePcieSlotGeometries({
    slots: params.pcieSlots,
    panelLeftMm: params.panelLeftMm,
    deviceTopYMm: params.deviceTopYMm,
    deviceHeightMm: params.deviceHeightMm,
  });

  const faceSlots = slotGeoms.filter((g) => g.face === params.face);
  if (faceSlots.length === 0) {
    return "";
  }

  const installedCards = resolveInstalledCards({
    device: params.device,
    slotGeometries: slotGeoms,
    resolveAddInCard: params.resolveAddInCard,
  }).filter((c) => c.slotGeometry.face === params.face);

  const occupiedSlotIds = new Set<string>();
  for (const card of installedCards) {
    for (const id of card.occupiedSlotIds) {
      occupiedSlotIds.add(id);
    }
  }

  const parts: string[] = [];
  for (const slotGeom of faceSlots) {
    if (!occupiedSlotIds.has(slotGeom.slot.id)) {
      parts.push(renderEmptySlotBracket(params.device.id, params.deviceLabel, slotGeom));
    }
  }
  const allowHttpsImages = params.allowHttpsImages ?? false;
  const scopeId = params.scopeId ?? "rack";
  for (const card of installedCards) {
    parts.push(
      renderInstalledCardBracket(
        params.device.id,
        params.deviceLabel,
        card,
        params.face,
        allowHttpsImages,
        scopeId,
      ),
    );
  }

  return svgEl(
    "g",
    {
      "data-pcie-slot-array": sanitizeSvgId(`${params.device.id}_${params.face}`),
    },
    parts.join(""),
  );
}
