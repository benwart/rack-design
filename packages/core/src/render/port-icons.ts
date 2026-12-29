import {
  getPortEffectiveDimensions,
  getPortStandard,
  resolvePortGender,
} from "../port-standards.js";
import type {
  CableAdapterSpec,
  PortConnector,
  PortGender,
  PortRotationDeg,
  ResolvedPort,
} from "../types.js";
import { escapeXml, fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

export interface PortConnectionInfo {
  readonly cableId: string;
  readonly cableLabel?: string;
  readonly remoteDeviceLabel: string;
  readonly remotePortId: string;
  readonly adapter?: CableAdapterSpec;
}

export interface RenderStandardPortSvgOptions {
  readonly connector: PortConnector;
  readonly cxMm?: number;
  readonly cyMm?: number;
  readonly rotationDeg?: PortRotationDeg;
  readonly gender?: PortGender;
  readonly stroke?: string;
  readonly fill?: string;
  readonly standalone?: boolean;
  readonly id?: string;
}

const VALID_ROTATIONS = new Set<number>([0, 90, 180, 270]);

function normalizeRotationDeg(rotationDeg?: PortRotationDeg): PortRotationDeg {
  if (rotationDeg !== undefined && VALID_ROTATIONS.has(rotationDeg)) {
    return rotationDeg;
  }
  return 0;
}

function normalizePortGender(gender?: PortGender): PortGender | undefined {
  if (gender === "male" || gender === "female") {
    return gender;
  }
  return undefined;
}

const CONNECTOR_LABELS: Readonly<Record<PortConnector, string>> = {
  rj45: "RJ45",
  console: "Console",
  sfp: "SFP",
  "sfp+": "SFP+",
  sfp28: "SFP28",
  qsfp: "QSFP",
  "qsfp+": "QSFP+",
  qsfp28: "QSFP28",
  "qsfp-dd": "QSFP-DD",
  lc: "LC Fiber",
  sc: "SC Fiber",
  hdmi: "HDMI",
  vga: "VGA",
  "usb-a": "USB-A",
  "usb-c": "USB-C",
  sata: "SATA",
  "mini-sas": "Mini-SAS",
  c8: "IEC C8",
  c13: "IEC C13",
  c14: "IEC C14",
  c19: "IEC C19",
  c20: "IEC C20",
  "nema-5-15": "NEMA 5-15",
  "nema-5-20": "NEMA 5-20",
  "nema-l5-30": "NEMA L5-30",
  "usp-rps": "USP-RPS",
  "dc-barrel": "DC Barrel",
  "dc-terminal": "DC Terminal",
  sma: "SMA",
  bnc: "BNC",
  "micro-bnc": "Micro-BNC",
  "din-1-0-2-3": "DIN 1.0/2.3",
  db9: "DB9",
  displayport: "DisplayPort",
  "smpte-311m": "SMPTE 311M",
  opticalcon: "opticalCON",
  "xlr-3": "XLR-3",
  "xlr-4": "XLR-4",
  "xlr-5": "XLR-5",
  trs: '1/4" TRS',
  "trs-3-5": "3.5mm TRS",
  ts: '1/4" TS',
  rca: "RCA",
  speakon: "speakON",
  db25: "DB25",
  phoenix: "Phoenix",
  ethercon: "etherCON",
  "powercon-20a": "powerCON 20A",
  "powercon-true1": "powerCON TRUE1",
  other: "Port",
};

export function formatConnectorLabel(connector: PortConnector): string {
  return CONNECTOR_LABELS[connector];
}

const SIGNAL_LEVEL_LABELS: Readonly<Record<NonNullable<ResolvedPort["signalLevel"]>, string>> = {
  mic: "Mic",
  line: "Line",
  speaker: "Speaker",
  "aes-ebu": "AES/EBU",
  dmx: "DMX",
};

const AV_PROTOCOL_LABELS: Readonly<Record<NonNullable<ResolvedPort["avProtocol"]>, string>> = {
  dante: "Dante",
  aes67: "AES67",
  aes50: "AES50",
  ndi: "NDI",
  sacn: "sACN",
  artnet: "Art-Net",
  sdi: "SDI",
  dmx: "DMX",
  "smpte-2110": "SMPTE 2110",
  madi: "MADI",
};

export function formatPortSpecs(port: ResolvedPort): string | undefined {
  const parts: string[] = [];
  if (port.maxSpeedGbps !== undefined) {
    parts.push(`${port.maxSpeedGbps} Gbps`);
  }
  if (port.maxBandwidthGbps !== undefined) {
    parts.push(`${port.maxBandwidthGbps} Gbps`);
  }
  if (port.sdiStandard !== undefined) {
    parts.push(port.sdiStandard.toUpperCase());
  }
  if (port.impedanceOhms !== undefined) {
    parts.push(`${port.impedanceOhms}\u03a9`);
  }
  if (port.signalLevel !== undefined) {
    parts.push(SIGNAL_LEVEL_LABELS[port.signalLevel]);
  }
  if (port.balanced === true) {
    parts.push("Balanced");
  } else if (port.balanced === false) {
    parts.push("Unbalanced");
  }
  if (port.phantomPower48v) {
    parts.push("+48V");
  }
  if (port.avProtocol !== undefined) {
    parts.push(AV_PROTOCOL_LABELS[port.avProtocol]);
  }
  if (port.dmxUniverse !== undefined) {
    parts.push(`Universe ${port.dmxUniverse}`);
  }
  if (port.poeWatts !== undefined) {
    parts.push(`PoE ${port.poeWatts}W`);
  }
  if (port.maxPowerWatts !== undefined) {
    parts.push(`${port.maxPowerWatts}W`);
  }
  if (port.outletBank) {
    parts.push(port.outletBank);
  }
  if (port.switched) {
    parts.push("Switched");
  }
  if (port.batteryBacked) {
    parts.push("Battery-backed");
  }
  if (port.surgeProtected) {
    parts.push("Surge-protected");
  }
  return parts.length > 0 ? parts.join(", ") : undefined;
}

export function formatAdapterSummary(adapter: CableAdapterSpec): string {
  const bridge = `${adapter.from} \u2192 ${adapter.to}`;
  const head = adapter.label ? `${adapter.label} (${bridge})` : bridge;
  const caps: string[] = [];
  if (adapter.maxSpeedGbps !== undefined) {
    caps.push(`${adapter.maxSpeedGbps} Gbps`);
  }
  if (adapter.maxBandwidthGbps !== undefined) {
    caps.push(`${adapter.maxBandwidthGbps} Gbps`);
  }
  if (adapter.maxPowerWatts !== undefined) {
    caps.push(`${adapter.maxPowerWatts}W`);
  }
  return caps.length > 0 ? `${head} (${caps.join(", ")})` : head;
}

export function formatPortTooltip(params: {
  readonly deviceLabel: string;
  readonly port: ResolvedPort;
  readonly connection?: PortConnectionInfo;
}): string {
  const connector: PortConnector = params.port.connector ?? "rj45";
  const resolvedGender = resolvePortGender({ ...params.port, connector });
  const connectorLabel = resolvedGender
    ? `${formatConnectorLabel(connector)} (${resolvedGender === "female" ? "Female" : "Male"})`
    : formatConnectorLabel(connector);
  const headDetails = params.port.direction
    ? `${connectorLabel}, ${params.port.face}, ${params.port.direction}`
    : `${connectorLabel}, ${params.port.face}`;
  const parts: string[] = [`${params.deviceLabel} \u2014 ${params.port.portId} (${headDetails})`];
  const specs = formatPortSpecs(params.port);
  if (specs) {
    parts.push(specs);
  }
  if (params.connection) {
    const cableDesc = params.connection.cableLabel
      ? `${params.connection.cableId} (${params.connection.cableLabel})`
      : params.connection.cableId;
    parts.push(
      `Connected: ${cableDesc} \u2192 ${params.connection.remoteDeviceLabel}:${params.connection.remotePortId}`,
    );
    if (params.connection.adapter) {
      parts.push(`Adapter: ${formatAdapterSummary(params.connection.adapter)}`);
    }
  }
  return parts.join(" \u2022 ");
}

function portStrokeColor(port: ResolvedPort): string {
  if (port.category === "power") {
    return "var(--rack-port-power)";
  }
  if (
    port.category === "av" ||
    port.category === "video" ||
    port.category === "audio" ||
    port.category === "lighting"
  ) {
    return "var(--rack-port-av)";
  }
  return "var(--rack-port-stroke)";
}

/**
 * Shared Neutrik D-series mounting flange (26.0 x 31.0 mm) with diagonal screw holes
 * at 19.0 x 24.0 mm pitch.
 */
function renderDSeriesFlange(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  const screwDx = w / 2 - 3.5;
  const screwDy = h / 2 - 3.5;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 2.0,
      fill,
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("circle", {
      cx: fmtNum(cx - screwDx),
      cy: fmtNum(cy - screwDy),
      r: 1.4,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + screwDx),
      cy: fmtNum(cy + screwDy),
      r: 1.4,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
  ].join("");
}

/**
 * Shared D-sub mounting flange (DE-15/DE-9 30.8 x 12.55 mm, DB-25 53.05 x 12.55 mm)
 * with left/right thumbscrew standoffs.
 */
function renderDSubFlange(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  const mountOffset = w / 2 - 3.0;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 2.2,
      fill,
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx - mountOffset),
      cy: fmtNum(cy),
      r: 1.5,
      fill,
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + mountOffset),
      cy: fmtNum(cy),
      r: 1.5,
      fill,
      stroke,
      "stroke-width": 0.8,
    }),
  ].join("");
}

function renderRj45Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // 8P8C modular jack (13.5 x 11.5 mm): wide lower body with centered top latch-tab notch
  const hw = w / 2;
  const hh = h / 2;
  const xL = fmtNum(cx - hw);
  const xR = fmtNum(cx + hw);
  const xNL = fmtNum(cx - w * 0.23);
  const xNR = fmtNum(cx + w * 0.23);
  const yTop = fmtNum(cy - hh);
  const yStep = fmtNum(cy - hh + h * 0.24);
  const yBot = fmtNum(cy + hh);
  const d = `M ${xNL} ${yTop} L ${xNR} ${yTop} L ${xNR} ${yStep} L ${xR} ${yStep} L ${xR} ${yBot} L ${xL} ${yBot} L ${xL} ${yStep} L ${xNL} ${yStep} Z`;
  return [
    svgEl("path", {
      d,
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - hw + 2.2),
      y1: fmtNum(cy + hh - 2.2),
      x2: fmtNum(cx + hw - 2.2),
      y2: fmtNum(cy + hh - 2.2),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "0.9 0.9",
    }),
  ].join("");
}

function renderSfpShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
  isQsfp: boolean,
): string {
  const parts = [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.8,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.6),
      y1: fmtNum(cy - h * 0.16),
      x2: fmtNum(cx + w / 2 - 1.6),
      y2: fmtNum(cy - h * 0.16),
      stroke,
      "stroke-width": 0.8,
    }),
  ];
  if (isQsfp) {
    parts.push(
      svgEl("line", {
        x1: fmtNum(cx),
        y1: fmtNum(cy - h / 2 + 1.0),
        x2: fmtNum(cx),
        y2: fmtNum(cy + h / 2 - 1.0),
        stroke,
        "stroke-width": 0.8,
      }),
    );
  } else {
    parts.push(
      svgEl("rect", {
        x: fmtNum(cx - 2.4),
        y: fmtNum(cy + 0.8),
        width: 4.8,
        height: 2.0,
        fill: stroke,
      }),
    );
  }
  return parts.join("");
}

function renderDuplexFiberShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // Duplex LC (13.0 x 9.4 mm) or SC (26.0 x 9.4 mm) twin optical sockets
  const padX = Math.max(1.4, w * 0.1);
  const gap = Math.max(1.2, w * 0.08);
  const sockW = (w - padX * 2 - gap) / 2;
  const sockH = h * 0.54;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.9,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("rect", {
      x: fmtNum(cx - w / 2 + padX),
      y: fmtNum(cy - sockH / 2),
      width: fmtNum(sockW),
      height: fmtNum(sockH),
      rx: 0.5,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("rect", {
      x: fmtNum(cx + gap / 2),
      y: fmtNum(cy - sockH / 2),
      width: fmtNum(sockW),
      height: fmtNum(sockH),
      rx: 0.5,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
  ].join("");
}

function renderHdmiShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // Type-A HDMI (15.0 x 5.5 mm): flat top, chamfered lower corners, horizontal contact bar
  const hw = w / 2;
  const hh = h / 2;
  const chamfer = 2.0;
  const points = [
    `${fmtNum(cx - hw)},${fmtNum(cy - hh)}`,
    `${fmtNum(cx + hw)},${fmtNum(cy - hh)}`,
    `${fmtNum(cx + hw)},${fmtNum(cy + hh - chamfer)}`,
    `${fmtNum(cx + hw - chamfer)},${fmtNum(cy + hh)}`,
    `${fmtNum(cx - hw + chamfer)},${fmtNum(cy + hh)}`,
    `${fmtNum(cx - hw)},${fmtNum(cy + hh - chamfer)}`,
  ].join(" ");
  return [
    svgEl("polygon", {
      points,
      fill,
      stroke,
      "stroke-width": 0.95,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - hw + 2.4),
      y1: fmtNum(cy),
      x2: fmtNum(cx + hw - 2.4),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.95,
    }),
  ].join("");
}

function renderVgaShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  cutoutW: number,
  stroke: string,
  fill: string,
  gender: PortGender = "female",
): string {
  // DE-15 D-sub (30.8 x 12.55 mm) with 20.5 mm trapezoid shell + 3 staggered rows of 5 contacts (2.6 mm pitch)
  const shTop = cutoutW / 2;
  const shBot = shTop - 1.6;
  const shH = (h - 2.8) / 2;
  const points = [
    `${fmtNum(cx - shTop)},${fmtNum(cy - shH)}`,
    `${fmtNum(cx + shTop)},${fmtNum(cy - shH)}`,
    `${fmtNum(cx + shBot)},${fmtNum(cy + shH)}`,
    `${fmtNum(cx - shBot)},${fmtNum(cy + shH)}`,
  ].join(" ");
  const isFemale = gender === "female";
  const outerRowOffsets = [-5.2, -2.6, 0, 2.6, 5.2];
  const midRowOffsets = [-4.55, -1.95, 0.65, 3.25, 5.85];
  const renderPin = (dx: number, dy: number): string =>
    isFemale
      ? svgEl("circle", {
          cx: fmtNum(cx + dx),
          cy: fmtNum(cy + dy),
          r: 0.6,
          fill,
          stroke,
          "stroke-width": 0.55,
        })
      : svgEl("circle", {
          cx: fmtNum(cx + dx),
          cy: fmtNum(cy + dy),
          r: 0.5,
          fill: stroke,
        });
  return [
    renderDSubFlange(cx, cy, w, h, stroke, fill),
    svgEl("polygon", {
      points,
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    ...outerRowOffsets.map((dx) => renderPin(dx, -2.1)),
    ...midRowOffsets.map((dx) => renderPin(dx, 0)),
    ...outerRowOffsets.map((dx) => renderPin(dx, 2.1)),
  ].join("");
}

function renderDb9Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  cutoutW: number,
  stroke: string,
  fill: string,
  gender: PortGender = "male",
): string {
  // DE-9 2-row 9-pin D-sub (30.8 x 12.55 mm): 5 top + 4 bottom pins/sockets + mounting thumbscrews
  const shTop = cutoutW / 2;
  const shBot = shTop - 1.6;
  const shH = (h - 2.8) / 2;
  const points = [
    `${fmtNum(cx - shTop)},${fmtNum(cy - shH)}`,
    `${fmtNum(cx + shTop)},${fmtNum(cy - shH)}`,
    `${fmtNum(cx + shBot)},${fmtNum(cy + shH)}`,
    `${fmtNum(cx - shBot)},${fmtNum(cy + shH)}`,
  ].join(" ");
  const isFemale = gender === "female";
  const topRowOffsets = [-5.4, -2.7, 0, 2.7, 5.4];
  const bottomRowOffsets = [-4.05, -1.35, 1.35, 4.05];
  const renderContact = (dx: number, dy: number): string =>
    isFemale
      ? svgEl("circle", {
          cx: fmtNum(cx + dx),
          cy: fmtNum(cy + dy),
          r: 0.8,
          fill,
          stroke,
          "stroke-width": 0.65,
        })
      : svgEl("circle", {
          cx: fmtNum(cx + dx),
          cy: fmtNum(cy + dy),
          r: 0.65,
          fill: stroke,
        });
  return [
    renderDSubFlange(cx, cy, w, h, stroke, fill),
    svgEl("polygon", {
      points,
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    ...topRowOffsets.map((dx) => renderContact(dx, -1.6)),
    ...bottomRowOffsets.map((dx) => renderContact(dx, 1.6)),
  ].join("");
}

function renderUsbAShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // USB 3.2 Type-A (13.1 x 5.7 mm)
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.6,
      fill,
      stroke,
      "stroke-width": 0.95,
    }),
    svgEl("rect", {
      x: fmtNum(cx - w / 2 + 1.3),
      y: fmtNum(cy - h / 2 + 1.0),
      width: fmtNum(w - 2.6),
      height: 1.7,
      fill: stroke,
    }),
  ].join("");
}

function renderUsbCShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // USB Type-C (9.0 x 3.2 mm)
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: fmtNum(h / 2),
      fill,
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.8),
      y1: fmtNum(cy),
      x2: fmtNum(cx + w / 2 - 1.8),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.8,
    }),
  ].join("");
}

function renderSataShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // eSATA / SATA (13.5 x 5.5 mm)
  const lKey = `M ${fmtNum(cx - w / 2 + 1.8)} ${fmtNum(cy - 0.8)} L ${fmtNum(cx + w / 2 - 2.4)} ${fmtNum(cy - 0.8)} L ${fmtNum(cx + w / 2 - 2.4)} ${fmtNum(cy + 1.3)}`;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.6,
      fill,
      stroke,
      "stroke-width": 0.95,
    }),
    svgEl("path", {
      d: lKey,
      fill: "none",
      stroke,
      "stroke-width": 0.95,
    }),
  ].join("");
}

function renderMiniSasShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // External Mini-SAS HD (13.6 x 10.5 mm) with right-side alignment key notch
  const hw = w / 2;
  const hh = h / 2;
  const notch = 1.6;
  const d = [
    `M ${fmtNum(cx - hw)} ${fmtNum(cy - hh)}`,
    `L ${fmtNum(cx + hw)} ${fmtNum(cy - hh)}`,
    `L ${fmtNum(cx + hw)} ${fmtNum(cy - 1.8)}`,
    `L ${fmtNum(cx + hw - notch)} ${fmtNum(cy - 1.8)}`,
    `L ${fmtNum(cx + hw - notch)} ${fmtNum(cy + 1.8)}`,
    `L ${fmtNum(cx + hw)} ${fmtNum(cy + 1.8)}`,
    `L ${fmtNum(cx + hw)} ${fmtNum(cy + hh)}`,
    `L ${fmtNum(cx - hw)} ${fmtNum(cy + hh)}`,
    "Z",
  ].join(" ");
  return [
    svgEl("path", {
      d,
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - hw + 2.4),
      y1: fmtNum(cy),
      x2: fmtNum(cx + hw - 3.2),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.9,
    }),
  ].join("");
}

function renderIecC8Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // IEC 60320 C8 (20.5 x 12.5 mm): bezel + figure-8 2-prong inlet with pinched waist
  const fx = w * 0.42;
  const fy = h * 0.38;
  const waistY = fy * 0.55;
  const d = [
    `M ${fmtNum(cx - fx * 0.46)} ${fmtNum(cy - fy)}`,
    `C ${fmtNum(cx - fx)} ${fmtNum(cy - fy)}, ${fmtNum(cx - fx)} ${fmtNum(cy + fy)}, ${fmtNum(cx - fx * 0.46)} ${fmtNum(cy + fy)}`,
    `C ${fmtNum(cx - fx * 0.18)} ${fmtNum(cy + fy)}, ${fmtNum(cx - fx * 0.12)} ${fmtNum(cy + waistY)}, ${fmtNum(cx)} ${fmtNum(cy + waistY)}`,
    `C ${fmtNum(cx + fx * 0.12)} ${fmtNum(cy + waistY)}, ${fmtNum(cx + fx * 0.18)} ${fmtNum(cy + fy)}, ${fmtNum(cx + fx * 0.46)} ${fmtNum(cy + fy)}`,
    `C ${fmtNum(cx + fx)} ${fmtNum(cy + fy)}, ${fmtNum(cx + fx)} ${fmtNum(cy - fy)}, ${fmtNum(cx + fx * 0.46)} ${fmtNum(cy - fy)}`,
    `C ${fmtNum(cx + fx * 0.18)} ${fmtNum(cy - fy)}, ${fmtNum(cx + fx * 0.12)} ${fmtNum(cy - waistY)}, ${fmtNum(cx)} ${fmtNum(cy - waistY)}`,
    `C ${fmtNum(cx - fx * 0.12)} ${fmtNum(cy - waistY)}, ${fmtNum(cx - fx * 0.18)} ${fmtNum(cy - fy)}, ${fmtNum(cx - fx * 0.46)} ${fmtNum(cy - fy)}`,
    "Z",
  ].join(" ");
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.5,
      fill,
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("path", {
      d,
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    svgEl("circle", { cx: fmtNum(cx - fx * 0.45), cy: fmtNum(cy), r: 1.4, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + fx * 0.45), cy: fmtNum(cy), r: 1.4, fill: stroke }),
  ].join("");
}

function iecC13ShroudPoints(cx: number, cy: number, inW: number, inH: number): string {
  const ihw = inW / 2;
  const ihh = inH / 2;
  const bevel = 4.2;
  return [
    `${fmtNum(cx - ihw + bevel)},${fmtNum(cy - ihh)}`,
    `${fmtNum(cx + ihw - bevel)},${fmtNum(cy - ihh)}`,
    `${fmtNum(cx + ihw)},${fmtNum(cy - ihh + bevel)}`,
    `${fmtNum(cx + ihw)},${fmtNum(cy + ihh)}`,
    `${fmtNum(cx - ihw)},${fmtNum(cy + ihh)}`,
    `${fmtNum(cx - ihw)},${fmtNum(cy - ihh + bevel)}`,
  ].join(" ");
}

function renderIecC13Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // IEC 60320 C13 (27.5 x 19.8 mm, female outlet): recessed housing + 3 dark vertical contact slots
  const inW = w - 4.0;
  const inH = h - 4.0;
  const ihh = inH / 2;
  const points = iecC13ShroudPoints(cx, cy, inW, inH);
  const slotW = 1.8;
  const slots: ReadonlyArray<readonly [number, number, number]> = [
    [cx, cy - ihh + 2.2, 4.4],
    [cx - 5.6, cy + 0.4, 5.0],
    [cx + 5.6, cy + 0.4, 5.0],
  ];
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.4,
      fill,
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("polygon", {
      points,
      fill,
      stroke,
      "stroke-width": 1.05,
      "stroke-linejoin": "round",
    }),
    ...slots.map(([sx, sy, sh]) =>
      svgEl("rect", {
        class: "rack-port-iec-slot",
        x: fmtNum(sx - slotW / 2),
        y: fmtNum(sy),
        width: fmtNum(slotW),
        height: fmtNum(sh),
        rx: 0.35,
        fill: "var(--rack-hw-recess, #0f172a)",
        stroke,
        "stroke-width": 0.65,
      }),
    ),
  ].join("");
}

function renderIecC14Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // IEC 60320 C14 (27.0 x 19.8 mm, male inlet): dark recessed shroud + 3 bright metallic vertical blade prongs
  const inW = w - 4.0;
  const inH = h - 4.0;
  const ihh = inH / 2;
  const points = iecC13ShroudPoints(cx, cy, inW, inH);
  const prongW = 2.2;
  const prongs: ReadonlyArray<readonly [number, number, number]> = [
    [cx, cy - ihh + 2.0, 4.8],
    [cx - 5.6, cy + 0.2, 5.2],
    [cx + 5.6, cy + 0.2, 5.2],
  ];
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.4,
      fill,
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("polygon", {
      class: "rack-port-iec-shroud",
      points,
      fill: "var(--rack-hw-recess, #0f172a)",
      stroke,
      "stroke-width": 1.05,
      "stroke-linejoin": "round",
    }),
    ...prongs.map(([px, py, ph]) =>
      svgEl("rect", {
        class: "rack-port-iec-prong",
        x: fmtNum(px - prongW / 2),
        y: fmtNum(py),
        width: fmtNum(prongW),
        height: fmtNum(ph),
        rx: 0.4,
        fill: "var(--rack-port-metal, #cbd5e1)",
        stroke,
        "stroke-width": 0.55,
      }),
    ),
  ].join("");
}

function renderIecC19Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // IEC 60320 C19 (33.0 x 25.0 mm, female outlet): recessed housing + 3 dark horizontal contact slots
  const inW = w - 4.6;
  const inH = h - 4.6;
  const slotH = 1.8;
  const slots: ReadonlyArray<readonly [number, number, number]> = [
    [cx - 3.0, cy - 4.4, 6.0],
    [cx - 10.0, cy + 3.4, 6.0],
    [cx + 4.0, cy + 3.4, 6.0],
  ];
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.6,
      fill,
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("rect", {
      x: fmtNum(cx - inW / 2),
      y: fmtNum(cy - inH / 2),
      width: fmtNum(inW),
      height: fmtNum(inH),
      rx: 1.2,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    ...slots.map(([sx, sy, sw]) =>
      svgEl("rect", {
        class: "rack-port-iec-slot",
        x: fmtNum(sx),
        y: fmtNum(sy - slotH / 2),
        width: fmtNum(sw),
        height: fmtNum(slotH),
        rx: 0.35,
        fill: "var(--rack-hw-recess, #0f172a)",
        stroke,
        "stroke-width": 0.65,
      }),
    ),
  ].join("");
}

function renderIecC20Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // IEC 60320 C20 (33.0 x 24.5 mm, male inlet): dark recessed shroud + 3 bright metallic horizontal blade prongs
  const inW = w - 4.6;
  const inH = h - 4.6;
  const prongH = 2.2;
  const prongs: ReadonlyArray<readonly [number, number, number]> = [
    [cx - 3.2, cy - 4.4, 6.4],
    [cx - 10.2, cy + 3.4, 6.4],
    [cx + 3.8, cy + 3.4, 6.4],
  ];
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.6,
      fill,
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("rect", {
      class: "rack-port-iec-shroud",
      x: fmtNum(cx - inW / 2),
      y: fmtNum(cy - inH / 2),
      width: fmtNum(inW),
      height: fmtNum(inH),
      rx: 1.2,
      fill: "var(--rack-hw-recess, #0f172a)",
      stroke,
      "stroke-width": 1.05,
    }),
    ...prongs.map(([px, py, pw]) =>
      svgEl("rect", {
        class: "rack-port-iec-prong",
        x: fmtNum(px),
        y: fmtNum(py - prongH / 2),
        width: fmtNum(pw),
        height: fmtNum(prongH),
        rx: 0.4,
        fill: "var(--rack-port-metal, #cbd5e1)",
        stroke,
        "stroke-width": 0.55,
      }),
    ),
  ].join("");
}

function renderNema515Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // NEMA 5-15R (27.5 x 27.5 mm)
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 2.5,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(Math.min(w, h) * 0.4),
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 5.2),
      y1: fmtNum(cy - 6.8),
      x2: fmtNum(cx - 5.2),
      y2: fmtNum(cy + 0.8),
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 5.2),
      y1: fmtNum(cy - 6.0),
      x2: fmtNum(cx + 5.2),
      y2: fmtNum(cy + 0.8),
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy + 6.0),
      r: 2.1,
      fill: stroke,
    }),
  ].join("");
}

function renderNema520Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // NEMA 5-20R (27.5 x 27.5 mm): T-slot neutral on left + vertical hot on right + ground pin
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 2.5,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(Math.min(w, h) * 0.4),
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    // Left T-slot neutral (vertical + horizontal crossbar extending left)
    svgEl("line", {
      x1: fmtNum(cx - 4.8),
      y1: fmtNum(cy - 6.8),
      x2: fmtNum(cx - 4.8),
      y2: fmtNum(cy + 0.8),
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 8.6),
      y1: fmtNum(cy - 3.0),
      x2: fmtNum(cx - 4.8),
      y2: fmtNum(cy - 3.0),
      stroke,
      "stroke-width": 1.1,
    }),
    // Right vertical hot slot
    svgEl("line", {
      x1: fmtNum(cx + 5.2),
      y1: fmtNum(cy - 6.0),
      x2: fmtNum(cx + 5.2),
      y2: fmtNum(cy + 0.8),
      stroke,
      "stroke-width": 1.1,
    }),
    // Ground pin
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy + 6.0),
      r: 2.1,
      fill: stroke,
    }),
  ].join("");
}

function renderNemaL530Shape(
  cx: number,
  cy: number,
  w: number,
  stroke: string,
  fill: string,
): string {
  // NEMA L5-30 (Ø40.0 mm) circular twist-lock receptacle with 3 curved blade arcs
  const outerR = w / 2;
  const arcR = outerR * 0.56;
  const arc = (startDeg: number, endDeg: number): string => {
    const a1 = (startDeg * Math.PI) / 180;
    const a2 = (endDeg * Math.PI) / 180;
    const x1 = cx + arcR * Math.cos(a1);
    const y1 = cy + arcR * Math.sin(a1);
    const x2 = cx + arcR * Math.cos(a2);
    const y2 = cy + arcR * Math.sin(a2);
    return `M ${fmtNum(x1)} ${fmtNum(y1)} A ${fmtNum(arcR)} ${fmtNum(arcR)} 0 0 1 ${fmtNum(x2)} ${fmtNum(y2)}`;
  };
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(outerR),
      fill,
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(outerR - 3.0),
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 3.0,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("path", {
      d: arc(-145, -75),
      fill: "none",
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(-25, 45),
      fill: "none",
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(95, 165),
      fill: "none",
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
  ].join("");
}

function renderSfp28Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // 25G SFP28 cage (14.0 x 9.0 mm) with top guide bar, bottom latch, and dual-lane notch ticks
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.8,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.6),
      y1: fmtNum(cy - 1.5),
      x2: fmtNum(cx + w / 2 - 1.6),
      y2: fmtNum(cy - 1.5),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 2.8),
      y1: fmtNum(cy - h / 2),
      x2: fmtNum(cx - 2.8),
      y2: fmtNum(cy - 1.5),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 2.8),
      y1: fmtNum(cy - h / 2),
      x2: fmtNum(cx + 2.8),
      y2: fmtNum(cy - 1.5),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 2.4),
      y: fmtNum(cy + 0.8),
      width: 4.8,
      height: 2.0,
      fill: stroke,
    }),
  ].join("");
}

function renderQsfpPlusShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // 40G QSFP+ cage (18.4 x 8.5 mm) with center divider and bottom pull-tab detail
  const bodyH = h - 1.2;
  const topY = cy - h / 2;
  const botY = topY + bodyH;
  const pullTab = `M ${fmtNum(cx - 3.2)} ${fmtNum(botY)} L ${fmtNum(cx - 2.2)} ${fmtNum(cy + h / 2)} L ${fmtNum(cx + 2.2)} ${fmtNum(cy + h / 2)} L ${fmtNum(cx + 3.2)} ${fmtNum(botY)}`;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(topY),
      width: fmtNum(w),
      height: fmtNum(bodyH),
      rx: 0.8,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.8),
      y1: fmtNum(topY + bodyH * 0.38),
      x2: fmtNum(cx + w / 2 - 1.8),
      y2: fmtNum(topY + bodyH * 0.38),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(topY + 1.0),
      x2: fmtNum(cx),
      y2: fmtNum(botY - 1.0),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("path", {
      d: pullTab,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
      "stroke-linejoin": "round",
    }),
  ].join("");
}

function renderQsfp28Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // 100G QSFP28 cage (18.4 x 8.5 mm) with horizontal guide bar and twin vertical lane markers
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.8,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.8),
      y1: fmtNum(cy - 1.3),
      x2: fmtNum(cx + w / 2 - 1.8),
      y2: fmtNum(cy - 1.3),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 3.2),
      y1: fmtNum(cy - h / 2 + 1.0),
      x2: fmtNum(cx - 3.2),
      y2: fmtNum(cy + h / 2 - 1.0),
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 3.2),
      y1: fmtNum(cy - h / 2 + 1.0),
      x2: fmtNum(cx + 3.2),
      y2: fmtNum(cy + h / 2 - 1.0),
      stroke,
      "stroke-width": 0.85,
    }),
  ].join("");
}

function renderQsfpDdShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // 400G QSFP-DD double-density cage (18.4 x 9.0 mm) with dual-row contacts
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.9,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - h / 2 + 0.9),
      x2: fmtNum(cx),
      y2: fmtNum(cy + h / 2 - 0.9),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 2.0),
      y1: fmtNum(cy - 1.7),
      x2: fmtNum(cx + w / 2 - 2.0),
      y2: fmtNum(cy - 1.7),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "1.2 1.0",
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 2.0),
      y1: fmtNum(cy + 1.7),
      x2: fmtNum(cx + w / 2 - 2.0),
      y2: fmtNum(cy + 1.7),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "1.2 1.0",
    }),
  ].join("");
}

function renderUspRpsShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // Ubiquiti SmartPower RPS (24.0 x 12.0 mm): beveled-top multi-pin DC receptacle
  const hw = w / 2;
  const hh = h / 2;
  const bevel = 2.4;
  const points = [
    `${fmtNum(cx - hw + bevel)},${fmtNum(cy - hh)}`,
    `${fmtNum(cx + hw - bevel)},${fmtNum(cy - hh)}`,
    `${fmtNum(cx + hw)},${fmtNum(cy - hh + bevel)}`,
    `${fmtNum(cx + hw)},${fmtNum(cy + hh)}`,
    `${fmtNum(cx - hw)},${fmtNum(cy + hh)}`,
    `${fmtNum(cx - hw)},${fmtNum(cy - hh + bevel)}`,
  ].join(" ");
  return [
    svgEl("polygon", {
      points,
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - hh + 1.4),
      x2: fmtNum(cx),
      y2: fmtNum(cy + hh - 1.4),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", { cx: fmtNum(cx - 5.5), cy: fmtNum(cy - 1.8), r: 1.2, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + 5.5), cy: fmtNum(cy - 1.8), r: 1.2, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx - 5.5), cy: fmtNum(cy + 2.2), r: 1.2, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + 5.5), cy: fmtNum(cy + 2.2), r: 1.2, fill: stroke }),
  ].join("");
}

function renderDcBarrelShape(
  cx: number,
  cy: number,
  w: number,
  stroke: string,
  fill: string,
): string {
  // DC Barrel jack (Ø11.0 mm, cutout Ø8.0 mm)
  const r = w / 2;
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r),
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.6),
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.2,
      fill: stroke,
    }),
  ].join("");
}

function renderDcTerminalShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // 2-pin 5.08 mm screw/barrier DC terminal (16.0 x 12.0 mm)
  const dx = w * 0.25;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.0,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - h / 2),
      x2: fmtNum(cx),
      y2: fmtNum(cy + h / 2),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", {
      cx: fmtNum(cx - dx),
      cy: fmtNum(cy),
      r: 2.5,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx - dx - 1.4),
      y1: fmtNum(cy - 1.4),
      x2: fmtNum(cx - dx + 1.4),
      y2: fmtNum(cy + 1.4),
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + dx),
      cy: fmtNum(cy),
      r: 2.5,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx + dx - 1.4),
      y1: fmtNum(cy - 1.4),
      x2: fmtNum(cx + dx + 1.4),
      y2: fmtNum(cy + 1.4),
      stroke,
      "stroke-width": 0.85,
    }),
  ].join("");
}

function renderSmaShape(
  cx: number,
  cy: number,
  w: number,
  stroke: string,
  fill: string,
  gender: PortGender = "female",
): string {
  // RF SMA bulkhead hex nut (Ø9.5 mm, cutout Ø6.5 mm): female jack (hollow socket) vs male plug (solid pin)
  const r = w / 2;
  const hexPoints: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i;
    hexPoints.push(`${fmtNum(cx + r * Math.cos(angle))},${fmtNum(cy + r * Math.sin(angle))}`);
  }
  const centerContact =
    gender === "female"
      ? svgEl("circle", {
          cx: fmtNum(cx),
          cy: fmtNum(cy),
          r: 1.15,
          fill,
          stroke,
          "stroke-width": 0.8,
        })
      : svgEl("circle", {
          cx: fmtNum(cx),
          cy: fmtNum(cy),
          r: 1.05,
          fill: stroke,
        });
  return [
    svgEl("polygon", {
      points: hexPoints.join(" "),
      fill,
      stroke,
      "stroke-width": 0.95,
      "stroke-linejoin": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.56),
      fill: "none",
      stroke,
      "stroke-width": 0.8,
    }),
    centerContact,
  ].join("");
}

function renderBncShape(cx: number, cy: number, w: number, stroke: string, fill: string): string {
  // RF BNC circular bayonet jack (Ø14.5 mm, cutout Ø12.8 mm) with twin locking lugs
  const outerHalf = w / 2;
  const bodyR = outerHalf - 1.1;
  return [
    svgEl("line", {
      x1: fmtNum(cx - outerHalf),
      y1: fmtNum(cy),
      x2: fmtNum(cx - bodyR + 0.3),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx + bodyR - 0.3),
      y1: fmtNum(cy),
      x2: fmtNum(cx + outerHalf),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(bodyR),
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(bodyR * 0.56),
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.15,
      fill: stroke,
    }),
  ].join("");
}

function renderMicroBncShape(
  cx: number,
  cy: number,
  w: number,
  stroke: string,
  fill: string,
): string {
  // Micro-BNC / HD-BNC (Ø7.5 mm, cutout Ø6.4 mm) circular bayonet coax with short twin lugs
  const outerHalf = w / 2;
  const bodyR = outerHalf - 0.7;
  return [
    svgEl("line", {
      x1: fmtNum(cx - outerHalf),
      y1: fmtNum(cy),
      x2: fmtNum(cx - bodyR + 0.2),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.95,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx + bodyR - 0.2),
      y1: fmtNum(cy),
      x2: fmtNum(cx + outerHalf),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.95,
      "stroke-linecap": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(bodyR),
      fill,
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(bodyR * 0.54),
      fill: "none",
      stroke,
      "stroke-width": 0.7,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 0.7,
      fill: stroke,
    }),
  ].join("");
}

function renderDin1023Shape(
  cx: number,
  cy: number,
  w: number,
  stroke: string,
  fill: string,
): string {
  // DIN 1.0/2.3 push-pull miniature coax (Ø7.8 mm, cutout Ø6.5 mm) with top/bottom collar flats
  const outerHalf = w / 2;
  const bodyR = outerHalf - 0.65;
  return [
    svgEl("line", {
      x1: fmtNum(cx - 1.5),
      y1: fmtNum(cy - outerHalf),
      x2: fmtNum(cx + 1.5),
      y2: fmtNum(cy - outerHalf),
      stroke,
      "stroke-width": 0.85,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 1.5),
      y1: fmtNum(cy + outerHalf),
      x2: fmtNum(cx + 1.5),
      y2: fmtNum(cy + outerHalf),
      stroke,
      "stroke-width": 0.85,
      "stroke-linecap": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(bodyR),
      fill,
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(bodyR * 0.56),
      fill: "none",
      stroke,
      "stroke-width": 0.7,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 0.75,
      fill: stroke,
    }),
  ].join("");
}

function renderDisplayPortShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // DisplayPort (16.5 x 5.8 mm): rectangular shell with single chamfered bottom-right corner
  const hw = w / 2;
  const hh = h / 2;
  const chamfer = 2.4;
  const points = [
    `${fmtNum(cx - hw)},${fmtNum(cy - hh)}`,
    `${fmtNum(cx + hw)},${fmtNum(cy - hh)}`,
    `${fmtNum(cx + hw)},${fmtNum(cy + hh - chamfer)}`,
    `${fmtNum(cx + hw - chamfer)},${fmtNum(cy + hh)}`,
    `${fmtNum(cx - hw)},${fmtNum(cy + hh)}`,
  ].join(" ");
  return [
    svgEl("polygon", {
      points,
      fill,
      stroke,
      "stroke-width": 0.95,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - hw + 2.2),
      y1: fmtNum(cy),
      x2: fmtNum(cx + hw - 2.8),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.95,
    }),
  ].join("");
}

function renderSmpte311mShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  cutoutDiameterMm: number,
  stroke: string,
  fill: string,
  gender: PortGender = "female",
): string {
  // SMPTE 311M hybrid camera fiber (34.0 x 34.0 mm LEMO flange, Ø22.2 mm barrel)
  const screw = w / 2 - 4.0;
  const barrelR = cutoutDiameterMm / 2;
  const isFemale = gender === "female";
  const contacts = isFemale
    ? [
        svgEl("circle", {
          cx: fmtNum(cx - 3.6),
          cy: fmtNum(cy - 3.0),
          r: 1.8,
          fill,
          stroke,
          "stroke-width": 0.95,
        }),
        svgEl("circle", {
          cx: fmtNum(cx + 3.6),
          cy: fmtNum(cy - 3.0),
          r: 1.8,
          fill,
          stroke,
          "stroke-width": 0.95,
        }),
        svgEl("circle", {
          cx: fmtNum(cx - 3.4),
          cy: fmtNum(cy + 3.8),
          r: 1.5,
          fill,
          stroke,
          "stroke-width": 0.9,
        }),
        svgEl("circle", {
          cx: fmtNum(cx + 3.4),
          cy: fmtNum(cy + 3.8),
          r: 1.5,
          fill,
          stroke,
          "stroke-width": 0.9,
        }),
      ]
    : [
        svgEl("circle", {
          cx: fmtNum(cx),
          cy: fmtNum(cy),
          r: 8.6,
          fill: "none",
          stroke,
          "stroke-width": 0.75,
        }),
        svgEl("circle", { cx: fmtNum(cx - 3.6), cy: fmtNum(cy - 3.0), r: 1.7, fill: stroke }),
        svgEl("circle", { cx: fmtNum(cx + 3.6), cy: fmtNum(cy - 3.0), r: 1.7, fill: stroke }),
        svgEl("circle", { cx: fmtNum(cx - 3.4), cy: fmtNum(cy + 3.8), r: 1.4, fill: stroke }),
        svgEl("circle", { cx: fmtNum(cx + 3.4), cy: fmtNum(cy + 3.8), r: 1.4, fill: stroke }),
      ];
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 2.5,
      fill,
      stroke,
      "stroke-width": 0.95,
    }),
    svgEl("circle", {
      cx: fmtNum(cx - screw),
      cy: fmtNum(cy - screw),
      r: 1.5,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + screw),
      cy: fmtNum(cy - screw),
      r: 1.5,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx - screw),
      cy: fmtNum(cy + screw),
      r: 1.5,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + screw),
      cy: fmtNum(cy + screw),
      r: 1.5,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(barrelR),
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    ...contacts,
  ].join("");
}

function renderOpticalConShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // Neutrik opticalCON D-series (26.0 x 31.0 mm flange, Ø22 mm push-pull shroud, duplex LC)
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 10.6,
      fill: "none",
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 6.0),
      y: fmtNum(cy - 3.2),
      width: 5.0,
      height: 6.4,
      rx: 0.6,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("rect", {
      x: fmtNum(cx + 1.0),
      y: fmtNum(cy - 3.2),
      width: 5.0,
      height: 6.4,
      rx: 0.6,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
  ].join("");
}

function renderDSeriesReleaseLatch(cx: number, cy: number, stroke: string): string {
  // Upper-right push-release latch tab on female Neutrik D-series (clears diagonal screws)
  return svgEl("rect", {
    x: fmtNum(cx + 4.8),
    y: fmtNum(cy - 13.6),
    width: 4.4,
    height: 5.2,
    rx: 0.9,
    fill: stroke,
  });
}

function renderXlr3Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
  gender: PortGender = "female",
): string {
  // 3-pin XLR Neutrik D-series (26.0 x 31.0 mm): female (latch + hollow sockets) vs male (inner shroud + solid pins)
  const isFemale = gender === "female";
  const pinCoords: ReadonlyArray<readonly [number, number]> = [
    [-4.2, -1.6],
    [4.2, -1.6],
    [0, 4.4],
  ];
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    ...(isFemale ? [renderDSeriesReleaseLatch(cx, cy, stroke)] : []),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 10.6,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    ...(!isFemale
      ? [
          svgEl("circle", {
            cx: fmtNum(cx),
            cy: fmtNum(cy),
            r: 8.4,
            fill: "none",
            stroke,
            "stroke-width": 0.7,
          }),
        ]
      : []),
    svgEl("rect", {
      x: fmtNum(cx - 1.8),
      y: fmtNum(cy - 10.8),
      width: 3.6,
      height: 2.0,
      fill: stroke,
    }),
    ...pinCoords.map(([dx, dy]) =>
      isFemale
        ? svgEl("circle", {
            cx: fmtNum(cx + dx),
            cy: fmtNum(cy + dy),
            r: 1.8,
            fill,
            stroke,
            "stroke-width": 1.0,
          })
        : svgEl("circle", {
            cx: fmtNum(cx + dx),
            cy: fmtNum(cy + dy),
            r: 1.45,
            fill: stroke,
          }),
    ),
  ].join("");
}

function renderXlr4Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
  gender: PortGender = "male",
): string {
  // 4-pin broadcast DC XLR Neutrik D-series (26.0 x 31.0 mm): male (shroud + solid pins) vs female (latch + hollow sockets)
  const isFemale = gender === "female";
  const pins: ReadonlyArray<readonly [number, number]> = [
    [-4.4, -2.0],
    [4.4, -2.0],
    [-2.8, 4.0],
    [2.8, 4.0],
  ];
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    ...(isFemale ? [renderDSeriesReleaseLatch(cx, cy, stroke)] : []),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 10.6,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    ...(!isFemale
      ? [
          svgEl("circle", {
            cx: fmtNum(cx),
            cy: fmtNum(cy),
            r: 8.4,
            fill: "none",
            stroke,
            "stroke-width": 0.7,
          }),
        ]
      : []),
    svgEl("rect", {
      x: fmtNum(cx - 1.8),
      y: fmtNum(cy - 10.8),
      width: 3.6,
      height: 2.0,
      fill: stroke,
    }),
    ...pins.map(([dx, dy]) =>
      isFemale
        ? svgEl("circle", {
            cx: fmtNum(cx + dx),
            cy: fmtNum(cy + dy),
            r: 1.55,
            fill,
            stroke,
            "stroke-width": 0.95,
          })
        : svgEl("circle", {
            cx: fmtNum(cx + dx),
            cy: fmtNum(cy + dy),
            r: 1.3,
            fill: stroke,
          }),
    ),
  ].join("");
}

function renderXlr5Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
  gender: PortGender = "female",
): string {
  // 5-pin DMX / intercom XLR Neutrik D-series (26.0 x 31.0 mm): female (latch + hollow sockets) vs male (shroud + solid pins)
  const isFemale = gender === "female";
  const pinAngles = [165, 130, 90, 50, 15];
  const pinR = 5.4;
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    ...(isFemale ? [renderDSeriesReleaseLatch(cx, cy, stroke)] : []),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 10.6,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    ...(!isFemale
      ? [
          svgEl("circle", {
            cx: fmtNum(cx),
            cy: fmtNum(cy),
            r: 8.4,
            fill: "none",
            stroke,
            "stroke-width": 0.7,
          }),
        ]
      : []),
    svgEl("rect", {
      x: fmtNum(cx - 1.8),
      y: fmtNum(cy - 10.8),
      width: 3.6,
      height: 2.0,
      fill: stroke,
    }),
    ...pinAngles.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      const px = fmtNum(cx + pinR * Math.cos(rad));
      const py = fmtNum(cy + pinR * Math.sin(rad) - 0.4);
      return isFemale
        ? svgEl("circle", {
            cx: px,
            cy: py,
            r: 1.3,
            fill,
            stroke,
            "stroke-width": 0.85,
          })
        : svgEl("circle", {
            cx: px,
            cy: py,
            r: 1.1,
            fill: stroke,
          });
    }),
  ].join("");
}

function renderTrsShape(cx: number, cy: number, w: number, stroke: string, fill: string): string {
  // 1/4" TRS balanced phone jack (Ø15.8 mm): hex nut collar + double concentric sleeve/ring bore
  const r = w / 2;
  const hexPoints: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    hexPoints.push(`${fmtNum(cx + r * Math.cos(angle))},${fmtNum(cy + r * Math.sin(angle))}`);
  }
  return [
    svgEl("polygon", {
      points: hexPoints.join(" "),
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.6),
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.3),
      fill: stroke,
    }),
  ].join("");
}

function renderTrs35Shape(cx: number, cy: number, w: number, stroke: string, fill: string): string {
  // 3.5 mm stereo mini-jack (Ø8.0 mm): circular bezel with dashed sleeve collar and bore
  const r = w / 2;
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r),
      fill,
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.62),
      fill: "none",
      stroke,
      "stroke-width": 0.75,
      "stroke-dasharray": "1.6 0.9",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.32),
      fill: stroke,
    }),
  ].join("");
}

function renderTsShape(cx: number, cy: number, w: number, stroke: string, fill: string): string {
  // 1/4" TS unbalanced phone jack (Ø15.8 mm): smooth circular bushing + single bore
  const r = w / 2;
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r),
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.42),
      fill: stroke,
    }),
  ].join("");
}

function renderRcaShape(cx: number, cy: number, w: number, stroke: string, fill: string): string {
  // RCA phono jack (Ø11.0 mm): circular outer ground skirt with 4 cardinal ticks + center pin socket
  const r = w / 2;
  const innerTick = r * 0.58;
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r),
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - r),
      x2: fmtNum(cx),
      y2: fmtNum(cy - innerTick),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy + innerTick),
      x2: fmtNum(cx),
      y2: fmtNum(cy + r),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx - r),
      y1: fmtNum(cy),
      x2: fmtNum(cx - innerTick),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx + innerTick),
      y1: fmtNum(cy),
      x2: fmtNum(cx + r),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.8,
      fill: stroke,
    }),
  ].join("");
}

function renderSpeakonShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // Neutrik speakON NL4MP D-series (26.0 x 31.0 mm): circular shell + top keyway + 4 radial pole slots
  const poles = [-45, 45, 135, 225];
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 10.6,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 2.4),
      y: fmtNum(cy - 11.4),
      width: 4.8,
      height: 2.6,
      rx: 0.5,
      fill: stroke,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 3.4,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    ...poles.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return svgEl("line", {
        x1: fmtNum(cx + 4.4 * Math.cos(rad)),
        y1: fmtNum(cy + 4.4 * Math.sin(rad)),
        x2: fmtNum(cx + 8.0 * Math.cos(rad)),
        y2: fmtNum(cy + 8.0 * Math.sin(rad)),
        stroke,
        "stroke-width": 1.1,
        "stroke-linecap": "round",
      });
    }),
  ].join("");
}

const DB25_TOP_OFFSETS: readonly number[] = [
  -16.5, -13.75, -11.0, -8.25, -5.5, -2.75, 0, 2.75, 5.5, 8.25, 11.0, 13.75, 16.5,
];
const DB25_BOTTOM_OFFSETS: readonly number[] = [
  -15.125, -12.375, -9.625, -6.875, -4.125, -1.375, 1.375, 4.125, 6.875, 9.625, 12.375, 15.125,
];

function renderDb25Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  cutoutW: number,
  stroke: string,
  fill: string,
  gender: PortGender = "female",
): string {
  // DB25 2-row D-sub (53.05 x 12.55 mm) with 41.3 mm trapezoid shell + 13 top / 12 bottom contacts (2.75 mm pitch)
  const shTop = cutoutW / 2;
  const shBot = shTop - 1.8;
  const shH = (h - 2.8) / 2;
  const points = [
    `${fmtNum(cx - shTop)},${fmtNum(cy - shH)}`,
    `${fmtNum(cx + shTop)},${fmtNum(cy - shH)}`,
    `${fmtNum(cx + shBot)},${fmtNum(cy + shH)}`,
    `${fmtNum(cx - shBot)},${fmtNum(cy + shH)}`,
  ].join(" ");
  const isFemale = gender === "female";
  const renderContact = (dx: number, dy: number): string =>
    isFemale
      ? svgEl("circle", {
          cx: fmtNum(cx + dx),
          cy: fmtNum(cy + dy),
          r: 0.7,
          fill,
          stroke,
          "stroke-width": 0.6,
        })
      : svgEl("circle", {
          cx: fmtNum(cx + dx),
          cy: fmtNum(cy + dy),
          r: 0.55,
          fill: stroke,
        });
  return [
    renderDSubFlange(cx, cy, w, h, stroke, fill),
    svgEl("polygon", {
      points,
      fill,
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    ...DB25_TOP_OFFSETS.map((dx) => renderContact(dx, -1.6)),
    ...DB25_BOTTOM_OFFSETS.map((dx) => renderContact(dx, 1.6)),
  ].join("");
}

function renderPhoenixShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // 3-pole Phoenix / Euroblock terminal strip (15.2 x 9.2 mm)
  const cellW = w / 3;
  const screwXs = [cx - cellW, cx, cx + cellW];
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.0,
      fill,
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("line", {
      x1: fmtNum(cx - cellW / 2),
      y1: fmtNum(cy - h / 2),
      x2: fmtNum(cx - cellW / 2),
      y2: fmtNum(cy + h / 2),
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("line", {
      x1: fmtNum(cx + cellW / 2),
      y1: fmtNum(cy - h / 2),
      x2: fmtNum(cx + cellW / 2),
      y2: fmtNum(cy + h / 2),
      stroke,
      "stroke-width": 0.75,
    }),
    ...screwXs.flatMap((sx) => [
      svgEl("circle", {
        cx: fmtNum(sx),
        cy: fmtNum(cy),
        r: 1.7,
        fill: "none",
        stroke,
        "stroke-width": 0.85,
      }),
      svgEl("line", {
        x1: fmtNum(sx - 1.0),
        y1: fmtNum(cy - 1.0),
        x2: fmtNum(sx + 1.0),
        y2: fmtNum(cy + 1.0),
        stroke,
        "stroke-width": 0.8,
      }),
    ]),
  ].join("");
}

function renderEtherConShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // Neutrik etherCON D-series (26.0 x 31.0 mm): circular D-housing around an RJ45 jack
  const xL = fmtNum(cx - 5.6);
  const xR = fmtNum(cx + 5.6);
  const xNL = fmtNum(cx - 2.6);
  const xNR = fmtNum(cx + 2.6);
  const yTop = fmtNum(cy - 5.2);
  const yStep = fmtNum(cy - 2.6);
  const yBot = fmtNum(cy + 5.2);
  const innerD = `M ${xNL} ${yTop} L ${xNR} ${yTop} L ${xNR} ${yStep} L ${xR} ${yStep} L ${xR} ${yBot} L ${xL} ${yBot} L ${xL} ${yStep} L ${xNL} ${yStep} Z`;
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 10.6,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    svgEl("path", {
      d: innerD,
      fill: "none",
      stroke,
      "stroke-width": 0.95,
      "stroke-linejoin": "round",
    }),
  ].join("");
}

function renderPowerCon20aShape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
): string {
  // Neutrik powerCON 20A D-series (26.0 x 31.0 mm): circular twist-lock shell + 3 curved slots + center key
  const arcR = 6.2;
  const arc = (startDeg: number, endDeg: number): string => {
    const a1 = (startDeg * Math.PI) / 180;
    const a2 = (endDeg * Math.PI) / 180;
    return `M ${fmtNum(cx + arcR * Math.cos(a1))} ${fmtNum(cy + arcR * Math.sin(a1))} A ${fmtNum(arcR)} ${fmtNum(arcR)} 0 0 1 ${fmtNum(cx + arcR * Math.cos(a2))} ${fmtNum(cy + arcR * Math.sin(a2))}`;
  };
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 10.6,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    svgEl("path", {
      d: arc(-150, -85),
      fill: "none",
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(-30, 35),
      fill: "none",
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(90, 155),
      fill: "none",
      stroke,
      "stroke-width": 1.1,
      "stroke-linecap": "round",
    }),
    svgEl("rect", {
      x: fmtNum(cx - 2.0),
      y: fmtNum(cy - 2.0),
      width: 4.0,
      height: 4.0,
      rx: 0.6,
      fill: stroke,
    }),
  ].join("");
}

function renderPowerConTrue1Shape(
  cx: number,
  cy: number,
  w: number,
  h: number,
  stroke: string,
  fill: string,
  gender: PortGender = "male",
): string {
  // Neutrik powerCON TRUE1 D-series (26.0 x 31.0 mm): male NAC3MPX (solid blades) vs female NAC3FPX (hollow slots + release latch)
  const isFemale = gender === "female";
  const blades: ReadonlyArray<readonly [number, number, number, number]> = [
    [-1.1, -5.6, 2.2, 4.4],
    [-6.0, 2.1, 4.4, 2.2],
    [1.6, 2.1, 4.4, 2.2],
  ];
  return [
    renderDSeriesFlange(cx, cy, w, h, stroke, fill),
    ...(isFemale ? [renderDSeriesReleaseLatch(cx, cy, stroke)] : []),
    svgEl("rect", {
      x: fmtNum(cx - 9.5),
      y: fmtNum(cy - 8.5),
      width: 19.0,
      height: 17.0,
      rx: 5.0,
      fill,
      stroke,
      "stroke-width": 1.05,
    }),
    ...blades.map(([dx, dy, bw, bh]) =>
      isFemale
        ? svgEl("rect", {
            x: fmtNum(cx + dx),
            y: fmtNum(cy + dy),
            width: fmtNum(bw),
            height: fmtNum(bh),
            rx: 0.4,
            fill,
            stroke,
            "stroke-width": 0.9,
          })
        : svgEl("rect", {
            x: fmtNum(cx + dx),
            y: fmtNum(cy + dy),
            width: fmtNum(bw),
            height: fmtNum(bh),
            rx: 0.4,
            fill: stroke,
          }),
    ),
  ].join("");
}

function renderConnectorGeometry(
  connector: PortConnector,
  cx: number,
  cy: number,
  stroke: string,
  fill: string,
  gender?: PortGender,
): string {
  const spec = getPortStandard(connector);
  const w = spec.widthMm;
  const h = spec.heightMm;

  switch (connector) {
    case "rj45":
    case "console":
      return renderRj45Shape(cx, cy, w, h, stroke, fill);
    case "sfp":
    case "sfp+":
      return renderSfpShape(cx, cy, w, h, stroke, fill, false);
    case "sfp28":
      return renderSfp28Shape(cx, cy, w, h, stroke, fill);
    case "qsfp":
      return renderSfpShape(cx, cy, w, h, stroke, fill, true);
    case "qsfp+":
      return renderQsfpPlusShape(cx, cy, w, h, stroke, fill);
    case "qsfp28":
      return renderQsfp28Shape(cx, cy, w, h, stroke, fill);
    case "qsfp-dd":
      return renderQsfpDdShape(cx, cy, w, h, stroke, fill);
    case "lc":
    case "sc":
      return renderDuplexFiberShape(cx, cy, w, h, stroke, fill);
    case "hdmi":
      return renderHdmiShape(cx, cy, w, h, stroke, fill);
    case "displayport":
      return renderDisplayPortShape(cx, cy, w, h, stroke, fill);
    case "smpte-311m":
      return renderSmpte311mShape(
        cx,
        cy,
        w,
        h,
        spec.cutoutDiameterMm ?? 22.2,
        stroke,
        fill,
        gender ?? spec.defaultGender,
      );
    case "opticalcon":
      return renderOpticalConShape(cx, cy, w, h, stroke, fill);
    case "vga":
      return renderVgaShape(
        cx,
        cy,
        w,
        h,
        spec.cutoutWidthMm ?? 20.5,
        stroke,
        fill,
        gender ?? spec.defaultGender,
      );
    case "db9":
      return renderDb9Shape(
        cx,
        cy,
        w,
        h,
        spec.cutoutWidthMm ?? 20.5,
        stroke,
        fill,
        gender ?? spec.defaultGender,
      );
    case "db25":
      return renderDb25Shape(
        cx,
        cy,
        w,
        h,
        spec.cutoutWidthMm ?? 41.3,
        stroke,
        fill,
        gender ?? spec.defaultGender,
      );
    case "usb-a":
      return renderUsbAShape(cx, cy, w, h, stroke, fill);
    case "usb-c":
      return renderUsbCShape(cx, cy, w, h, stroke, fill);
    case "sata":
      return renderSataShape(cx, cy, w, h, stroke, fill);
    case "mini-sas":
      return renderMiniSasShape(cx, cy, w, h, stroke, fill);
    case "xlr-3":
      return renderXlr3Shape(cx, cy, w, h, stroke, fill, gender ?? spec.defaultGender);
    case "xlr-4":
      return renderXlr4Shape(cx, cy, w, h, stroke, fill, gender ?? spec.defaultGender);
    case "xlr-5":
      return renderXlr5Shape(cx, cy, w, h, stroke, fill, gender ?? spec.defaultGender);
    case "trs":
      return renderTrsShape(cx, cy, w, stroke, fill);
    case "trs-3-5":
      return renderTrs35Shape(cx, cy, w, stroke, fill);
    case "ts":
      return renderTsShape(cx, cy, w, stroke, fill);
    case "rca":
      return renderRcaShape(cx, cy, w, stroke, fill);
    case "speakon":
      return renderSpeakonShape(cx, cy, w, h, stroke, fill);
    case "phoenix":
      return renderPhoenixShape(cx, cy, w, h, stroke, fill);
    case "ethercon":
      return renderEtherConShape(cx, cy, w, h, stroke, fill);
    case "powercon-20a":
      return renderPowerCon20aShape(cx, cy, w, h, stroke, fill);
    case "powercon-true1":
      return renderPowerConTrue1Shape(cx, cy, w, h, stroke, fill, gender ?? spec.defaultGender);
    case "c8":
      return renderIecC8Shape(cx, cy, w, h, stroke, fill);
    case "c13":
      return renderIecC13Shape(cx, cy, w, h, stroke, fill);
    case "c14":
      return renderIecC14Shape(cx, cy, w, h, stroke, fill);
    case "c19":
      return renderIecC19Shape(cx, cy, w, h, stroke, fill);
    case "c20":
      return renderIecC20Shape(cx, cy, w, h, stroke, fill);
    case "nema-5-15":
      return renderNema515Shape(cx, cy, w, h, stroke, fill);
    case "nema-5-20":
      return renderNema520Shape(cx, cy, w, h, stroke, fill);
    case "nema-l5-30":
      return renderNemaL530Shape(cx, cy, w, stroke, fill);
    case "usp-rps":
      return renderUspRpsShape(cx, cy, w, h, stroke, fill);
    case "dc-barrel":
      return renderDcBarrelShape(cx, cy, w, stroke, fill);
    case "dc-terminal":
      return renderDcTerminalShape(cx, cy, w, h, stroke, fill);
    case "sma":
      return renderSmaShape(cx, cy, w, stroke, fill, gender ?? spec.defaultGender);
    case "bnc":
      return renderBncShape(cx, cy, w, stroke, fill);
    case "micro-bnc":
      return renderMicroBncShape(cx, cy, w, stroke, fill);
    case "din-1-0-2-3":
      return renderDin1023Shape(cx, cy, w, stroke, fill);
    default:
      return svgEl("rect", {
        x: fmtNum(cx - w / 2),
        y: fmtNum(cy - h / 2),
        width: fmtNum(w),
        height: fmtNum(h),
        rx: 1.4,
        fill,
        stroke,
        "stroke-width": 1.0,
      });
  }
}

function renderRotatedConnectorGeometry(
  connector: PortConnector,
  cx: number,
  cy: number,
  rotationDeg: PortRotationDeg,
  stroke: string,
  fill: string,
  gender?: PortGender,
): string {
  const geom = renderConnectorGeometry(connector, cx, cy, stroke, fill, gender);
  if (rotationDeg === 0) {
    return geom;
  }
  return svgEl(
    "g",
    {
      transform: `rotate(${rotationDeg} ${fmtNum(cx)} ${fmtNum(cy)})`,
    },
    geom,
  );
}

/**
 * Renders a standalone or embedded real-world mm SVG glyph for any standard PortConnector.
 * Used by rack-design-library and external faceplate generators.
 */
export function renderStandardPortSvg(options: RenderStandardPortSvgOptions): string {
  const connector = options.connector;
  const cx = options.cxMm ?? 0;
  const cy = options.cyMm ?? 0;
  const rotationDeg = normalizeRotationDeg(options.rotationDeg);
  const explicitGender = normalizePortGender(options.gender);
  const resolvedGender = resolvePortGender({
    connector,
    ...(explicitGender !== undefined ? { gender: explicitGender } : {}),
  });
  const stroke = options.stroke ?? "var(--rack-port-stroke)";
  const fill = options.fill ?? "var(--rack-port-fill)";
  const dims = getPortEffectiveDimensions(connector, rotationDeg);
  const inner = renderRotatedConnectorGeometry(
    connector,
    cx,
    cy,
    rotationDeg,
    stroke,
    fill,
    resolvedGender,
  );
  const groupAttrs: Record<string, string | number | undefined> = {
    id: options.id ? sanitizeSvgId(options.id) : undefined,
    "data-connector": connector,
    "data-width-mm": fmtNum(dims.widthMm),
    "data-height-mm": fmtNum(dims.heightMm),
    "data-rotation-deg": rotationDeg !== 0 ? rotationDeg : undefined,
    "data-gender": resolvedGender,
  };

  if (options.standalone) {
    const pad = 1;
    const vbX = cx - dims.widthMm / 2 - pad;
    const vbY = cy - dims.heightMm / 2 - pad;
    const vbW = dims.widthMm + pad * 2;
    const vbH = dims.heightMm + pad * 2;
    return svgEl(
      "svg",
      {
        xmlns: "http://www.w3.org/2000/svg",
        viewBox: `${fmtNum(vbX)} ${fmtNum(vbY)} ${fmtNum(vbW)} ${fmtNum(vbH)}`,
        width: `${fmtNum(vbW)}mm`,
        height: `${fmtNum(vbH)}mm`,
        ...groupAttrs,
      },
      inner,
    );
  }

  return svgEl("g", groupAttrs, inner);
}

export function renderPortIcon(port: ResolvedPort, tooltipText: string): string {
  const connector: PortConnector = port.connector ?? "rj45";
  const rotationDeg = normalizeRotationDeg(port.rotationDeg);
  const resolvedGender = resolvePortGender({ ...port, connector });
  const stroke = portStrokeColor(port);
  const dims = getPortEffectiveDimensions(connector, rotationDeg);
  const hitRect = svgEl("rect", {
    x: fmtNum(port.xMm - dims.widthMm / 2),
    y: fmtNum(port.yMm - dims.heightMm / 2),
    width: fmtNum(dims.widthMm),
    height: fmtNum(dims.heightMm),
    fill: "transparent",
    stroke: "none",
    "pointer-events": "all",
  });
  return svgEl(
    "g",
    {
      "data-port-id": sanitizeSvgId(`${port.deviceId}_${port.portId}`),
      "data-connector": connector,
      "data-port-cx": fmtNum(port.xMm),
      "data-port-cy": fmtNum(port.yMm),
      "data-rotation-deg": rotationDeg !== 0 ? rotationDeg : undefined,
      "data-gender": resolvedGender,
      "data-tooltip": tooltipText,
    },
    `${renderRotatedConnectorGeometry(connector, port.xMm, port.yMm, rotationDeg, stroke, "var(--rack-port-fill)", resolvedGender)}${hitRect}${svgEl("title", {}, escapeXml(tooltipText))}`,
  );
}

export function renderPortHitTarget(port: ResolvedPort, tooltipText: string): string {
  const connector: PortConnector = port.connector ?? "rj45";
  const rotationDeg = normalizeRotationDeg(port.rotationDeg);
  const resolvedGender = resolvePortGender({ ...port, connector });
  const dims = getPortEffectiveDimensions(connector, rotationDeg);
  const portSvgId = sanitizeSvgId(`${port.deviceId}_${port.portId}`);
  const hitRect = svgEl("rect", {
    x: fmtNum(port.xMm - dims.widthMm / 2),
    y: fmtNum(port.yMm - dims.heightMm / 2),
    width: fmtNum(dims.widthMm),
    height: fmtNum(dims.heightMm),
    fill: "transparent",
    stroke: "none",
    "pointer-events": "all",
  });
  return svgEl(
    "g",
    {
      "data-port-hit": portSvgId,
      "data-port-id": portSvgId,
      "data-device-id": sanitizeSvgId(port.deviceId),
      "data-device-key": sanitizeSvgId(`${port.deviceId}_${port.face}`),
      "data-rotation-deg": rotationDeg !== 0 ? rotationDeg : undefined,
      "data-gender": resolvedGender,
      "data-tooltip": tooltipText,
      tabindex: "0",
      role: "img",
      "aria-label": tooltipText,
    },
    `${hitRect}${svgEl("title", {}, escapeXml(tooltipText))}`,
  );
}
