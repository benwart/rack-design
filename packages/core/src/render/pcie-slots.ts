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
    return "Low-Profile";
  }
  return height === "full-height" ? "Full-Height" : "Low-Profile";
}

function isBracketlessFormFactor(formFactor: string): boolean {
  return formFactor === "m.2" || formFactor === "mini-pcie";
}

export function formatPcieSlotTooltip(deviceLabel: string, slot: PcieSlotSpec): string {
  const formFactor = slot.formFactor ?? "pcie";
  const isBracketless = isBracketlessFormFactor(formFactor);
  const head =
    formFactor === "m.2"
      ? `${deviceLabel} \u2014 ${slot.id} (Empty M.2 2280 Slot)`
      : formFactor === "mini-pcie"
        ? `${deviceLabel} \u2014 ${slot.id} (Empty Mini PCIe Slot)`
        : `${deviceLabel} \u2014 ${slot.id} (Empty PCIe Slot, ${formatHeightLabel(slot.height)})`;
  const parts: string[] = [head];
  const specs: string[] = [];
  if (slot.pcieGen !== undefined || slot.lanes !== undefined) {
    const gen = slot.pcieGen !== undefined ? `Gen${slot.pcieGen}` : "";
    const lanes = slot.lanes !== undefined ? `x${slot.lanes}` : "";
    specs.push(`PCIe ${[gen, lanes].filter(Boolean).join(" ")}`);
  }
  if (!isBracketless && slot.maxSlotWidth !== undefined) {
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
  const formFactor = installed.formFactor;
  const spanLabel =
    installed.occupiedSlotIds.length > 1
      ? `${installed.occupiedSlotIds[0]}..${installed.occupiedSlotIds[installed.occupiedSlotIds.length - 1]}`
      : installed.card.slot;
  const formFactorLabel =
    formFactor === "m.2"
      ? "M.2 2280"
      : formFactor === "mini-pcie"
        ? "Mini PCIe"
        : `${formatHeightLabel(installed.height)}, ${installed.slotWidth}-slot`;
  const parts: string[] = [
    `${deviceLabel} \u2014 ${spanLabel}: ${installed.name}`,
    formFactorLabel,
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

function renderM2CardDetails(params: {
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly orientation: "horizontal" | "vertical";
  readonly populated: boolean;
}): string[] {
  const stroke = params.populated ? "var(--rack-pcie-card-stroke)" : "var(--rack-pcie-slot-stroke)";
  const parts: string[] = [];

  if (params.orientation === "horizontal") {
    // M-key edge connector notch on the left edge (two contact pads separated by M-key cutout)
    const padX = params.xMm + 0.8;
    const padW = 3.2;
    const topH = Math.max(2, params.heightMm * 0.56);
    const notchH = 2.6;
    const botY = params.yMm + 1.4 + topH + notchH;
    const botH = Math.max(2, params.yMm + params.heightMm - 1.4 - botY);
    parts.push(
      svgEl("rect", {
        class: "rack-m2-edge-key",
        x: fmtNum(padX),
        y: fmtNum(params.yMm + 1.4),
        width: fmtNum(padW),
        height: fmtNum(topH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
      svgEl("rect", {
        class: "rack-m2-edge-key",
        x: fmtNum(padX),
        y: fmtNum(botY),
        width: fmtNum(padW),
        height: fmtNum(botH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
    );

    // Mounting standoff screw / hole on the right edge
    const sx = params.xMm + params.widthMm - 4.5;
    const sy = params.yMm + params.heightMm / 2;
    parts.push(
      svgEl("circle", {
        class: "rack-m2-standoff",
        cx: fmtNum(sx),
        cy: fmtNum(sy),
        r: 2.1,
        fill: params.populated ? "var(--rack-pcie-card-bg)" : "none",
        stroke,
        "stroke-width": 0.85,
      }),
    );
    if (params.populated) {
      parts.push(
        svgEl("line", {
          x1: fmtNum(sx - 1.2),
          y1: fmtNum(sy),
          x2: fmtNum(sx + 1.2),
          y2: fmtNum(sy),
          stroke,
          "stroke-width": 0.75,
        }),
        svgEl("line", {
          x1: fmtNum(sx),
          y1: fmtNum(sy - 1.2),
          x2: fmtNum(sx),
          y2: fmtNum(sy + 1.2),
          stroke,
          "stroke-width": 0.75,
        }),
      );
    }
  } else {
    // M-key edge connector notch on the top edge (vertical orientation)
    const padY = params.yMm + 0.8;
    const padH = 3.2;
    const leftW = Math.max(2, params.widthMm * 0.56);
    const notchW = 2.6;
    const rightX = params.xMm + 1.4 + leftW + notchW;
    const rightW = Math.max(2, params.xMm + params.widthMm - 1.4 - rightX);
    parts.push(
      svgEl("rect", {
        class: "rack-m2-edge-key",
        x: fmtNum(params.xMm + 1.4),
        y: fmtNum(padY),
        width: fmtNum(leftW),
        height: fmtNum(padH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
      svgEl("rect", {
        class: "rack-m2-edge-key",
        x: fmtNum(rightX),
        y: fmtNum(padY),
        width: fmtNum(rightW),
        height: fmtNum(padH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
    );

    // Mounting standoff screw / hole on the bottom edge
    const sx = params.xMm + params.widthMm / 2;
    const sy = params.yMm + params.heightMm - 4.5;
    parts.push(
      svgEl("circle", {
        class: "rack-m2-standoff",
        cx: fmtNum(sx),
        cy: fmtNum(sy),
        r: 2.1,
        fill: params.populated ? "var(--rack-pcie-card-bg)" : "none",
        stroke,
        "stroke-width": 0.85,
      }),
    );
    if (params.populated) {
      parts.push(
        svgEl("line", {
          x1: fmtNum(sx - 1.2),
          y1: fmtNum(sy),
          x2: fmtNum(sx + 1.2),
          y2: fmtNum(sy),
          stroke,
          "stroke-width": 0.75,
        }),
        svgEl("line", {
          x1: fmtNum(sx),
          y1: fmtNum(sy - 1.2),
          x2: fmtNum(sx),
          y2: fmtNum(sy + 1.2),
          stroke,
          "stroke-width": 0.75,
        }),
      );
    }
  }

  return parts;
}

function renderStandoffScrew(params: {
  readonly cx: number;
  readonly cy: number;
  readonly className: string;
  readonly stroke: string;
  readonly populated: boolean;
}): string[] {
  const parts: string[] = [
    svgEl("circle", {
      class: params.className,
      cx: fmtNum(params.cx),
      cy: fmtNum(params.cy),
      r: 2.0,
      fill: params.populated ? "var(--rack-pcie-card-bg)" : "none",
      stroke: params.stroke,
      "stroke-width": 0.85,
    }),
  ];
  if (params.populated) {
    parts.push(
      svgEl("line", {
        x1: fmtNum(params.cx - 1.1),
        y1: fmtNum(params.cy),
        x2: fmtNum(params.cx + 1.1),
        y2: fmtNum(params.cy),
        stroke: params.stroke,
        "stroke-width": 0.75,
      }),
      svgEl("line", {
        x1: fmtNum(params.cx),
        y1: fmtNum(params.cy - 1.1),
        x2: fmtNum(params.cx),
        y2: fmtNum(params.cy + 1.1),
        stroke: params.stroke,
        "stroke-width": 0.75,
      }),
    );
  }
  return parts;
}

function renderMiniPcieCardDetails(params: {
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly orientation: "horizontal" | "vertical";
  readonly populated: boolean;
}): string[] {
  const stroke = params.populated ? "var(--rack-pcie-card-stroke)" : "var(--rack-pcie-slot-stroke)";
  const parts: string[] = [];

  if (params.orientation === "horizontal") {
    // 52-pin Mini PCIe edge connector on the left edge (asymmetric 8-pin / 18-pin split)
    const padX = params.xMm + 0.8;
    const padW = 3.2;
    const topH = Math.max(2, (params.heightMm - 2.8) * 0.3);
    const notchH = 2.4;
    const botY = params.yMm + 1.4 + topH + notchH;
    const botH = Math.max(2, params.yMm + params.heightMm - 1.4 - botY);
    parts.push(
      svgEl("rect", {
        class: "rack-mini-pcie-edge-key",
        x: fmtNum(padX),
        y: fmtNum(params.yMm + 1.4),
        width: fmtNum(padW),
        height: fmtNum(topH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
      svgEl("rect", {
        class: "rack-mini-pcie-edge-key",
        x: fmtNum(padX),
        y: fmtNum(botY),
        width: fmtNum(padW),
        height: fmtNum(botH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
    );

    // Two corner mounting standoff holes on the right edge (24.2 mm spacing on 30 mm PCB)
    const sx = params.xMm + params.widthMm - 3.8;
    const insetY = 3.6;
    parts.push(
      ...renderStandoffScrew({
        cx: sx,
        cy: params.yMm + insetY,
        className: "rack-mini-pcie-standoff",
        stroke,
        populated: params.populated,
      }),
      ...renderStandoffScrew({
        cx: sx,
        cy: params.yMm + params.heightMm - insetY,
        className: "rack-mini-pcie-standoff",
        stroke,
        populated: params.populated,
      }),
    );
  } else {
    // 52-pin Mini PCIe edge connector on the top edge (vertical orientation)
    const padY = params.yMm + 0.8;
    const padH = 3.2;
    const leftW = Math.max(2, (params.widthMm - 2.8) * 0.3);
    const notchW = 2.4;
    const rightX = params.xMm + 1.4 + leftW + notchW;
    const rightW = Math.max(2, params.xMm + params.widthMm - 1.4 - rightX);
    parts.push(
      svgEl("rect", {
        class: "rack-mini-pcie-edge-key",
        x: fmtNum(params.xMm + 1.4),
        y: fmtNum(padY),
        width: fmtNum(leftW),
        height: fmtNum(padH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
      svgEl("rect", {
        class: "rack-mini-pcie-edge-key",
        x: fmtNum(rightX),
        y: fmtNum(padY),
        width: fmtNum(rightW),
        height: fmtNum(padH),
        rx: 0.4,
        fill: params.populated ? stroke : "none",
        "fill-opacity": params.populated ? 0.35 : undefined,
        stroke,
        "stroke-width": 0.7,
      }),
    );

    // Two corner mounting standoff holes on the bottom edge
    const sy = params.yMm + params.heightMm - 3.8;
    const insetX = 3.6;
    parts.push(
      ...renderStandoffScrew({
        cx: params.xMm + insetX,
        cy: sy,
        className: "rack-mini-pcie-standoff",
        stroke,
        populated: params.populated,
      }),
      ...renderStandoffScrew({
        cx: params.xMm + params.widthMm - insetX,
        cy: sy,
        className: "rack-mini-pcie-standoff",
        stroke,
        populated: params.populated,
      }),
    );
  }

  return parts;
}

function renderEmptySlotBracket(
  deviceId: string,
  deviceLabel: string,
  geom: PcieSlotGeometry,
): string {
  const formFactor = geom.slot.formFactor ?? "pcie";
  const isBracketless = isBracketlessFormFactor(formFactor);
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

  if (formFactor === "m.2") {
    parts.push(
      ...renderM2CardDetails({
        xMm: geom.xMm,
        yMm: geom.yMm,
        widthMm: geom.widthMm,
        heightMm: geom.heightMm,
        orientation: geom.orientation,
        populated: false,
      }),
    );
  } else if (formFactor === "mini-pcie") {
    parts.push(
      ...renderMiniPcieCardDetails({
        xMm: geom.xMm,
        yMm: geom.yMm,
        widthMm: geom.widthMm,
        heightMm: geom.heightMm,
        orientation: geom.orientation,
        populated: false,
      }),
    );
  } else if (geom.orientation === "horizontal" && geom.widthMm >= 24) {
    // Subtle bracket louver lines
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
      "data-form-factor": formFactor,
      "data-bracket-height": isBracketless ? undefined : geom.slot.height,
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
  const formFactor = installed.formFactor;
  const isBracketless = isBracketlessFormFactor(formFactor);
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
  } else if (formFactor === "m.2") {
    // M.2 2280 PCB motif: M-key edge notch + mounting standoff screw (no PCIe bracket flange)
    parts.push(
      ...renderM2CardDetails({
        xMm: installed.xMm,
        yMm: installed.yMm,
        widthMm: installed.widthMm,
        heightMm: installed.heightMm,
        orientation: installed.slotGeometry.orientation,
        populated: true,
      }),
    );
  } else if (formFactor === "mini-pcie") {
    // Mini PCIe PCB motif: 52-pin keyed edge connector + dual corner mounting standoffs (no PCIe bracket flange)
    parts.push(
      ...renderMiniPcieCardDetails({
        xMm: installed.xMm,
        yMm: installed.yMm,
        widthMm: installed.widthMm,
        heightMm: installed.heightMm,
        orientation: installed.slotGeometry.orientation,
        populated: true,
      }),
    );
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
      "data-form-factor": installed.formFactor,
      "data-bracket-height": isBracketless ? undefined : installed.height,
      "data-slot-width": isBracketless ? undefined : installed.slotWidth,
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
