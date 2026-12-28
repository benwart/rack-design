import type { CableAdapterSpec, PortConnector, ResolvedPort } from "../types.js";
import { escapeXml, fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

export interface PortConnectionInfo {
  readonly cableId: string;
  readonly cableLabel?: string;
  readonly remoteDeviceLabel: string;
  readonly remotePortId: string;
  readonly adapter?: CableAdapterSpec;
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
  const headDetails = params.port.direction
    ? `${formatConnectorLabel(connector)}, ${params.port.face}, ${params.port.direction}`
    : `${formatConnectorLabel(connector)}, ${params.port.face}`;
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

export function portHitBox(connector: PortConnector): { width: number; height: number } {
  switch (connector) {
    case "db25":
      return { width: 22, height: 10 };
    case "vga":
    case "qsfp-dd":
      return { width: 20, height: 10 };
    case "db9":
      return { width: 18, height: 10 };
    case "qsfp":
    case "qsfp+":
    case "qsfp28":
      return { width: 17, height: 10 };
    case "nema-l5-30":
      return { width: 16, height: 16 };
    case "c13":
    case "c14":
    case "c19":
    case "c20":
    case "nema-5-15":
    case "nema-5-20":
      return { width: 16, height: 12 };
    case "usp-rps":
      return { width: 16, height: 11 };
    case "phoenix":
      return { width: 16, height: 10 };
    case "dc-terminal":
      return { width: 15, height: 11 };
    case "xlr-3":
    case "xlr-4":
    case "xlr-5":
    case "speakon":
    case "ethercon":
    case "smpte-311m":
    case "opticalcon":
    case "powercon-20a":
    case "powercon-true1":
      return { width: 14, height: 14 };
    case "c8":
    case "sfp":
    case "sfp+":
    case "sfp28":
    case "hdmi":
    case "displayport":
    case "sata":
    case "usb-a":
      return { width: 14, height: 10 };
    case "bnc":
      return { width: 13, height: 12 };
    case "dc-barrel":
    case "sma":
    case "trs":
    case "ts":
    case "rca":
      return { width: 12, height: 12 };
    case "micro-bnc":
    case "din-1-0-2-3":
    case "trs-3-5":
      return { width: 10, height: 10 };
    default:
      return { width: 12, height: 10 };
  }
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

function renderRj45Shape(cx: number, cy: number, stroke: string): string {
  // 8P8C modular jack: wide lower body with centered top latch-tab notch
  const xL = fmtNum(cx - 4.8);
  const xR = fmtNum(cx + 4.8);
  const xNL = fmtNum(cx - 2.2);
  const xNR = fmtNum(cx + 2.2);
  const yTop = fmtNum(cy - 4.2);
  const yStep = fmtNum(cy - 2.2);
  const yBot = fmtNum(cy + 4.2);
  const d = `M ${xNL} ${yTop} L ${xNR} ${yTop} L ${xNR} ${yStep} L ${xR} ${yStep} L ${xR} ${yBot} L ${xL} ${yBot} L ${xL} ${yStep} L ${xNL} ${yStep} Z`;
  return [
    svgEl("path", {
      d,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 3.2),
      y1: fmtNum(cy + 2.4),
      x2: fmtNum(cx + 3.2),
      y2: fmtNum(cy + 2.4),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "0.8 0.8",
    }),
  ].join("");
}

function renderSfpShape(cx: number, cy: number, stroke: string, isQsfp: boolean): string {
  const w = isQsfp ? 15 : 12;
  const h = isQsfp ? 8 : 7.4;
  const parts = [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.8,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.5),
      y1: fmtNum(cy - 1.2),
      x2: fmtNum(cx + w / 2 - 1.5),
      y2: fmtNum(cy - 1.2),
      stroke,
      "stroke-width": 0.8,
    }),
  ];
  if (isQsfp) {
    parts.push(
      svgEl("line", {
        x1: fmtNum(cx),
        y1: fmtNum(cy - h / 2 + 1),
        x2: fmtNum(cx),
        y2: fmtNum(cy + h / 2 - 1),
        stroke,
        "stroke-width": 0.8,
      }),
    );
  } else {
    parts.push(
      svgEl("rect", {
        x: fmtNum(cx - 2),
        y: fmtNum(cy + 0.5),
        width: 4,
        height: 1.8,
        fill: stroke,
      }),
    );
  }
  return parts.join("");
}

function renderDuplexFiberShape(cx: number, cy: number, stroke: string): string {
  // Duplex LC / SC twin square optical sockets
  return [
    svgEl("rect", {
      x: fmtNum(cx - 5.2),
      y: fmtNum(cy - 3.3),
      width: 10.4,
      height: 6.6,
      rx: 0.8,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 4.0),
      y: fmtNum(cy - 1.8),
      width: 3.4,
      height: 3.6,
      rx: 0.4,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("rect", {
      x: fmtNum(cx + 0.6),
      y: fmtNum(cy - 1.8),
      width: 3.4,
      height: 3.6,
      rx: 0.4,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
  ].join("");
}

function renderHdmiShape(cx: number, cy: number, stroke: string): string {
  // Type-A HDMI: flat top, chamfered lower corners, centered horizontal contact bar
  const points = [
    `${fmtNum(cx - 5.8)},${fmtNum(cy - 2.8)}`,
    `${fmtNum(cx + 5.8)},${fmtNum(cy - 2.8)}`,
    `${fmtNum(cx + 5.8)},${fmtNum(cy + 0.6)}`,
    `${fmtNum(cx + 4.1)},${fmtNum(cy + 2.8)}`,
    `${fmtNum(cx - 4.1)},${fmtNum(cy + 2.8)}`,
    `${fmtNum(cx - 5.8)},${fmtNum(cy + 0.6)}`,
  ].join(" ");
  return [
    svgEl("polygon", {
      points,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 3.6),
      y1: fmtNum(cy),
      x2: fmtNum(cx + 3.6),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.1,
    }),
  ].join("");
}

function renderVgaShape(cx: number, cy: number, stroke: string): string {
  // DE-15 D-sub trapezoid + left/right thumbscrew mounting holes
  const points = [
    `${fmtNum(cx - 6.6)},${fmtNum(cy - 3.4)}`,
    `${fmtNum(cx + 6.6)},${fmtNum(cy - 3.4)}`,
    `${fmtNum(cx + 5.4)},${fmtNum(cy + 3.4)}`,
    `${fmtNum(cx - 5.4)},${fmtNum(cy + 3.4)}`,
  ].join(" ");
  return [
    svgEl("circle", {
      cx: fmtNum(cx - 8.4),
      cy: fmtNum(cy),
      r: 1.2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + 8.4),
      cy: fmtNum(cy),
      r: 1.2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("polygon", {
      points,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 4.2),
      y1: fmtNum(cy - 1.1),
      x2: fmtNum(cx + 4.2),
      y2: fmtNum(cy - 1.1),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "0.9 1.1",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 3.8),
      y1: fmtNum(cy + 1.1),
      x2: fmtNum(cx + 3.8),
      y2: fmtNum(cy + 1.1),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "0.9 1.1",
    }),
  ].join("");
}

function renderDb9Shape(cx: number, cy: number, stroke: string): string {
  // DE-9 2-row 9-pin D-sub trapezoid shell (5 top + 4 bottom pins) + mounting thumbscrews
  const points = [
    `${fmtNum(cx - 5.6)},${fmtNum(cy - 3.3)}`,
    `${fmtNum(cx + 5.6)},${fmtNum(cy - 3.3)}`,
    `${fmtNum(cx + 4.5)},${fmtNum(cy + 3.3)}`,
    `${fmtNum(cx - 4.5)},${fmtNum(cy + 3.3)}`,
  ].join(" ");
  const topRowOffsets = [-3.2, -1.6, 0, 1.6, 3.2];
  const bottomRowOffsets = [-2.4, -0.8, 0.8, 2.4];
  return [
    svgEl("circle", {
      cx: fmtNum(cx - 7.4),
      cy: fmtNum(cy),
      r: 1.15,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + 7.4),
      cy: fmtNum(cy),
      r: 1.15,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("polygon", {
      points,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    ...topRowOffsets.map((dx) =>
      svgEl("circle", {
        cx: fmtNum(cx + dx),
        cy: fmtNum(cy - 1.1),
        r: 0.48,
        fill: stroke,
      }),
    ),
    ...bottomRowOffsets.map((dx) =>
      svgEl("circle", {
        cx: fmtNum(cx + dx),
        cy: fmtNum(cy + 1.1),
        r: 0.48,
        fill: stroke,
      }),
    ),
  ].join("");
}

function renderUsbAShape(cx: number, cy: number, stroke: string): string {
  return [
    svgEl("rect", {
      x: fmtNum(cx - 5.5),
      y: fmtNum(cy - 2.6),
      width: 11,
      height: 5.2,
      rx: 0.6,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 4.3),
      y: fmtNum(cy - 1.6),
      width: 8.6,
      height: 1.6,
      fill: stroke,
    }),
  ].join("");
}

function renderUsbCShape(cx: number, cy: number, stroke: string): string {
  return [
    svgEl("rect", {
      x: fmtNum(cx - 4.3),
      y: fmtNum(cy - 2.1),
      width: 8.6,
      height: 4.2,
      rx: 2.1,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 2.6),
      y1: fmtNum(cy),
      x2: fmtNum(cx + 2.6),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.0,
    }),
  ].join("");
}

function renderSataShape(cx: number, cy: number, stroke: string): string {
  const lKey = `M ${fmtNum(cx - 4.4)} ${fmtNum(cy - 0.8)} L ${fmtNum(cx + 3.6)} ${fmtNum(cy - 0.8)} L ${fmtNum(cx + 3.6)} ${fmtNum(cy + 1.1)}`;
  return [
    svgEl("rect", {
      x: fmtNum(cx - 6),
      y: fmtNum(cy - 2.2),
      width: 12,
      height: 4.4,
      rx: 0.6,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("path", {
      d: lKey,
      fill: "none",
      stroke,
      "stroke-width": 1.0,
    }),
  ].join("");
}

function renderMiniSasShape(cx: number, cy: number, stroke: string): string {
  // SFF-8087 / SFF-8643 square outline with right-side alignment key notch
  const d = [
    `M ${fmtNum(cx - 4.6)} ${fmtNum(cy - 4.2)}`,
    `L ${fmtNum(cx + 4.6)} ${fmtNum(cy - 4.2)}`,
    `L ${fmtNum(cx + 4.6)} ${fmtNum(cy - 1.4)}`,
    `L ${fmtNum(cx + 3.2)} ${fmtNum(cy - 1.4)}`,
    `L ${fmtNum(cx + 3.2)} ${fmtNum(cy + 1.4)}`,
    `L ${fmtNum(cx + 4.6)} ${fmtNum(cy + 1.4)}`,
    `L ${fmtNum(cx + 4.6)} ${fmtNum(cy + 4.2)}`,
    `L ${fmtNum(cx - 4.6)} ${fmtNum(cy + 4.2)}`,
    "Z",
  ].join(" ");
  return [
    svgEl("path", {
      d,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 2.6),
      y1: fmtNum(cy),
      x2: fmtNum(cx + 1.8),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.9,
    }),
  ].join("");
}

function renderIecC8Shape(cx: number, cy: number, stroke: string): string {
  // IEC 60320 C8 figure-8 2-prong inlet with pinched center waist
  const d = [
    `M ${fmtNum(cx - 2.6)} ${fmtNum(cy - 3.6)}`,
    `C ${fmtNum(cx - 5.8)} ${fmtNum(cy - 3.6)}, ${fmtNum(cx - 5.8)} ${fmtNum(cy + 3.6)}, ${fmtNum(cx - 2.6)} ${fmtNum(cy + 3.6)}`,
    `C ${fmtNum(cx - 1.1)} ${fmtNum(cy + 3.6)}, ${fmtNum(cx - 0.8)} ${fmtNum(cy + 2.0)}, ${fmtNum(cx)} ${fmtNum(cy + 2.0)}`,
    `C ${fmtNum(cx + 0.8)} ${fmtNum(cy + 2.0)}, ${fmtNum(cx + 1.1)} ${fmtNum(cy + 3.6)}, ${fmtNum(cx + 2.6)} ${fmtNum(cy + 3.6)}`,
    `C ${fmtNum(cx + 5.8)} ${fmtNum(cy + 3.6)}, ${fmtNum(cx + 5.8)} ${fmtNum(cy - 3.6)}, ${fmtNum(cx + 2.6)} ${fmtNum(cy - 3.6)}`,
    `C ${fmtNum(cx + 1.1)} ${fmtNum(cy - 3.6)}, ${fmtNum(cx + 0.8)} ${fmtNum(cy - 2.0)}, ${fmtNum(cx)} ${fmtNum(cy - 2.0)}`,
    `C ${fmtNum(cx - 0.8)} ${fmtNum(cy - 2.0)}, ${fmtNum(cx - 1.1)} ${fmtNum(cy - 3.6)}, ${fmtNum(cx - 2.6)} ${fmtNum(cy - 3.6)}`,
    "Z",
  ].join(" ");
  return [
    svgEl("path", {
      d,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("circle", { cx: fmtNum(cx - 2.5), cy: fmtNum(cy), r: 1.15, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + 2.5), cy: fmtNum(cy), r: 1.15, fill: stroke }),
  ].join("");
}

function renderIecC13Shape(cx: number, cy: number, stroke: string): string {
  // IEC 60320 C13/C14: beveled-top trapezoid with 3 vertical prong slots
  const points = [
    `${fmtNum(cx - 4.0)},${fmtNum(cy - 5.0)}`,
    `${fmtNum(cx + 4.0)},${fmtNum(cy - 5.0)}`,
    `${fmtNum(cx + 7.0)},${fmtNum(cy - 2.0)}`,
    `${fmtNum(cx + 7.0)},${fmtNum(cy + 5.0)}`,
    `${fmtNum(cx - 7.0)},${fmtNum(cy + 5.0)}`,
    `${fmtNum(cx - 7.0)},${fmtNum(cy - 2.0)}`,
  ].join(" ");
  return [
    svgEl("polygon", {
      points,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    // Center upper ground slot
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - 3.2),
      x2: fmtNum(cx),
      y2: fmtNum(cy - 0.4),
      stroke,
      "stroke-width": 1.2,
    }),
    // Left & right lower phase/neutral vertical slots
    svgEl("line", {
      x1: fmtNum(cx - 3.6),
      y1: fmtNum(cy + 0.2),
      x2: fmtNum(cx - 3.6),
      y2: fmtNum(cy + 3.2),
      stroke,
      "stroke-width": 1.2,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 3.6),
      y1: fmtNum(cy + 0.2),
      x2: fmtNum(cx + 3.6),
      y2: fmtNum(cy + 3.2),
      stroke,
      "stroke-width": 1.2,
    }),
  ].join("");
}

function renderIecC19Shape(cx: number, cy: number, stroke: string): string {
  // IEC 60320 C19/C20: rectangular body with 3 horizontal prong slots
  return [
    svgEl("rect", {
      x: fmtNum(cx - 7.5),
      y: fmtNum(cy - 5.0),
      width: 15,
      height: 10,
      rx: 1.2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 1.5),
      y1: fmtNum(cy - 2.2),
      x2: fmtNum(cx + 1.5),
      y2: fmtNum(cy - 2.2),
      stroke,
      "stroke-width": 1.2,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 5.2),
      y1: fmtNum(cy + 1.6),
      x2: fmtNum(cx - 2.2),
      y2: fmtNum(cy + 1.6),
      stroke,
      "stroke-width": 1.2,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 2.2),
      y1: fmtNum(cy + 1.6),
      x2: fmtNum(cx + 5.2),
      y2: fmtNum(cy + 1.6),
      stroke,
      "stroke-width": 1.2,
    }),
  ].join("");
}

function renderNema515Shape(cx: number, cy: number, stroke: string): string {
  return [
    svgEl("rect", {
      x: fmtNum(cx - 6.5),
      y: fmtNum(cy - 5.2),
      width: 13,
      height: 10.4,
      rx: 2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 3.0),
      y1: fmtNum(cy - 3.2),
      x2: fmtNum(cx - 3.0),
      y2: fmtNum(cy + 0.2),
      stroke,
      "stroke-width": 1.2,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 3.0),
      y1: fmtNum(cy - 3.2),
      x2: fmtNum(cx + 3.0),
      y2: fmtNum(cy + 0.2),
      stroke,
      "stroke-width": 1.2,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy + 2.6),
      r: 1.3,
      fill: stroke,
    }),
  ].join("");
}

function renderNema520Shape(cx: number, cy: number, stroke: string): string {
  // NEMA 5-20R: T-slot neutral on left + vertical hot on right + ground pin below
  return [
    svgEl("rect", {
      x: fmtNum(cx - 6.5),
      y: fmtNum(cy - 5.2),
      width: 13,
      height: 10.4,
      rx: 2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    // Left T-slot neutral (vertical + horizontal crossbar extending left)
    svgEl("line", {
      x1: fmtNum(cx - 2.6),
      y1: fmtNum(cy - 3.2),
      x2: fmtNum(cx - 2.6),
      y2: fmtNum(cy + 0.4),
      stroke,
      "stroke-width": 1.2,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 4.9),
      y1: fmtNum(cy - 1.4),
      x2: fmtNum(cx - 2.6),
      y2: fmtNum(cy - 1.4),
      stroke,
      "stroke-width": 1.2,
    }),
    // Right vertical hot slot
    svgEl("line", {
      x1: fmtNum(cx + 3.0),
      y1: fmtNum(cy - 3.2),
      x2: fmtNum(cx + 3.0),
      y2: fmtNum(cy + 0.4),
      stroke,
      "stroke-width": 1.2,
    }),
    // Ground pin
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy + 2.6),
      r: 1.3,
      fill: stroke,
    }),
  ].join("");
}

function renderNemaL530Shape(cx: number, cy: number, stroke: string): string {
  // NEMA L5-30 circular twist-lock receptacle with 3 curved blade arcs
  const r = 3.8;
  const arc = (startDeg: number, endDeg: number): string => {
    const a1 = (startDeg * Math.PI) / 180;
    const a2 = (endDeg * Math.PI) / 180;
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const x2 = cx + r * Math.cos(a2);
    const y2 = cy + r * Math.sin(a2);
    return `M ${fmtNum(x1)} ${fmtNum(y1)} A ${fmtNum(r)} ${fmtNum(r)} 0 0 1 ${fmtNum(x2)} ${fmtNum(y2)}`;
  };
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 6.4,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.2,
      fill: "none",
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("path", {
      d: arc(-145, -75),
      fill: "none",
      stroke,
      "stroke-width": 1.3,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(-25, 45),
      fill: "none",
      stroke,
      "stroke-width": 1.3,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(95, 165),
      fill: "none",
      stroke,
      "stroke-width": 1.3,
      "stroke-linecap": "round",
    }),
  ].join("");
}

function renderSfp28Shape(cx: number, cy: number, stroke: string): string {
  // Compact 25G SFP28 cage with top guide bar, bottom latch, and dual-lane notch ticks
  const w = 12;
  const h = 7.4;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.8,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.5),
      y1: fmtNum(cy - 1.2),
      x2: fmtNum(cx + w / 2 - 1.5),
      y2: fmtNum(cy - 1.2),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 2.4),
      y1: fmtNum(cy - h / 2),
      x2: fmtNum(cx - 2.4),
      y2: fmtNum(cy - 1.2),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 2.4),
      y1: fmtNum(cy - h / 2),
      x2: fmtNum(cx + 2.4),
      y2: fmtNum(cy - 1.2),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 2),
      y: fmtNum(cy + 0.6),
      width: 4,
      height: 1.7,
      fill: stroke,
    }),
  ].join("");
}

function renderQsfpPlusShape(cx: number, cy: number, stroke: string): string {
  // 40G QSFP+ cage with center divider and bottom pull-tab ear
  const w = 15;
  const h = 7.6;
  const pullTab = `M ${fmtNum(cx - 2.6)} ${fmtNum(cy + h / 2)} L ${fmtNum(cx - 1.8)} ${fmtNum(cy + h / 2 + 1.4)} L ${fmtNum(cx + 1.8)} ${fmtNum(cy + h / 2 + 1.4)} L ${fmtNum(cx + 2.6)} ${fmtNum(cy + h / 2)}`;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.8,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.5),
      y1: fmtNum(cy - 1.2),
      x2: fmtNum(cx + w / 2 - 1.5),
      y2: fmtNum(cy - 1.2),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - h / 2 + 1),
      x2: fmtNum(cx),
      y2: fmtNum(cy + h / 2 - 1),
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

function renderQsfp28Shape(cx: number, cy: number, stroke: string): string {
  // 100G QSFP28 cage with horizontal guide bar and twin vertical lane markers
  const w = 15;
  const h = 8;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.8,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.5),
      y1: fmtNum(cy - 1.2),
      x2: fmtNum(cx + w / 2 - 1.5),
      y2: fmtNum(cy - 1.2),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 2.6),
      y1: fmtNum(cy - h / 2 + 1),
      x2: fmtNum(cx - 2.6),
      y2: fmtNum(cy + h / 2 - 1),
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 2.6),
      y1: fmtNum(cy - h / 2 + 1),
      x2: fmtNum(cx + 2.6),
      y2: fmtNum(cy + h / 2 - 1),
      stroke,
      "stroke-width": 0.85,
    }),
  ].join("");
}

function renderQsfpDdShape(cx: number, cy: number, stroke: string): string {
  // 400G QSFP-DD double-density wider cage with dual-row contacts
  const w = 17.5;
  const h = 8.4;
  return [
    svgEl("rect", {
      x: fmtNum(cx - w / 2),
      y: fmtNum(cy - h / 2),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 0.9,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - h / 2 + 0.8),
      x2: fmtNum(cx),
      y2: fmtNum(cy + h / 2 - 0.8),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.8),
      y1: fmtNum(cy - 1.5),
      x2: fmtNum(cx + w / 2 - 1.8),
      y2: fmtNum(cy - 1.5),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "1.2 1.0",
    }),
    svgEl("line", {
      x1: fmtNum(cx - w / 2 + 1.8),
      y1: fmtNum(cy + 1.5),
      x2: fmtNum(cx + w / 2 - 1.8),
      y2: fmtNum(cy + 1.5),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "1.2 1.0",
    }),
  ].join("");
}

function renderUspRpsShape(cx: number, cy: number, stroke: string): string {
  // Keyed rectangular multi-pin DC RPS connector with beveled top corners
  const points = [
    `${fmtNum(cx - 5.2)},${fmtNum(cy - 4.4)}`,
    `${fmtNum(cx + 5.2)},${fmtNum(cy - 4.4)}`,
    `${fmtNum(cx + 6.8)},${fmtNum(cy - 2.6)}`,
    `${fmtNum(cx + 6.8)},${fmtNum(cy + 4.4)}`,
    `${fmtNum(cx - 6.8)},${fmtNum(cy + 4.4)}`,
    `${fmtNum(cx - 6.8)},${fmtNum(cy - 2.6)}`,
  ].join(" ");
  return [
    svgEl("polygon", {
      points,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - 3.2),
      x2: fmtNum(cx),
      y2: fmtNum(cy + 3.2),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", { cx: fmtNum(cx - 3.2), cy: fmtNum(cy - 1.4), r: 1.0, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + 3.2), cy: fmtNum(cy - 1.4), r: 1.0, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx - 3.2), cy: fmtNum(cy + 1.8), r: 1.0, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + 3.2), cy: fmtNum(cy + 1.8), r: 1.0, fill: stroke }),
  ].join("");
}

function renderDcBarrelShape(cx: number, cy: number, stroke: string): string {
  // Concentric barrel jack with inner sleeve and center pin
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 4.6,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 2.7,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.1,
      fill: stroke,
    }),
  ].join("");
}

function renderDcTerminalShape(cx: number, cy: number, stroke: string): string {
  // 2-screw phoenix / DC terminal block
  return [
    svgEl("rect", {
      x: fmtNum(cx - 6.5),
      y: fmtNum(cy - 4.3),
      width: 13,
      height: 8.6,
      rx: 1.0,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - 4.3),
      x2: fmtNum(cx),
      y2: fmtNum(cy + 4.3),
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", {
      cx: fmtNum(cx - 3.2),
      cy: fmtNum(cy),
      r: 2.1,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 4.3),
      y1: fmtNum(cy - 1.1),
      x2: fmtNum(cx - 2.1),
      y2: fmtNum(cy + 1.1),
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + 3.2),
      cy: fmtNum(cy),
      r: 2.1,
      fill: "none",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 2.1),
      y1: fmtNum(cy - 1.1),
      x2: fmtNum(cx + 4.3),
      y2: fmtNum(cy + 1.1),
      stroke,
      "stroke-width": 0.85,
    }),
  ].join("");
}

function renderSmaShape(cx: number, cy: number, stroke: string): string {
  // RF SMA hex nut outline with concentric dielectric ring and center pin
  const r = 4.8;
  const hexPoints: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i;
    hexPoints.push(`${fmtNum(cx + r * Math.cos(angle))},${fmtNum(cy + r * Math.sin(angle))}`);
  }
  return [
    svgEl("polygon", {
      points: hexPoints.join(" "),
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 2.5,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.0,
      fill: stroke,
    }),
  ].join("");
}

function renderBncShape(cx: number, cy: number, stroke: string): string {
  // RF BNC circular bayonet ring with twin locking lugs and center pin
  return [
    svgEl("line", {
      x1: fmtNum(cx - 5.6),
      y1: fmtNum(cy),
      x2: fmtNum(cx - 4.1),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.5,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx + 4.1),
      y1: fmtNum(cy),
      x2: fmtNum(cx + 5.6),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.5,
      "stroke-linecap": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 4.3,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 2.4,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.0,
      fill: stroke,
    }),
  ].join("");
}

function renderMicroBncShape(cx: number, cy: number, stroke: string): string {
  // Compact Micro-BNC (HD-BNC) circular bayonet coax with short twin locking lugs
  return [
    svgEl("line", {
      x1: fmtNum(cx - 4.4),
      y1: fmtNum(cy),
      x2: fmtNum(cx - 3.2),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.25,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx + 3.2),
      y1: fmtNum(cy),
      x2: fmtNum(cx + 4.4),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.25,
      "stroke-linecap": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 3.3,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.8,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 0.75,
      fill: stroke,
    }),
  ].join("");
}

function renderDin1023Shape(cx: number, cy: number, stroke: string): string {
  // Miniature DIN 1.0/2.3 push-pull coax: circular sleeve with top/bottom release-collar flats
  return [
    svgEl("line", {
      x1: fmtNum(cx - 1.6),
      y1: fmtNum(cy - 4.1),
      x2: fmtNum(cx + 1.6),
      y2: fmtNum(cy - 4.1),
      stroke,
      "stroke-width": 1.05,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 1.6),
      y1: fmtNum(cy + 4.1),
      x2: fmtNum(cx + 1.6),
      y2: fmtNum(cy + 4.1),
      stroke,
      "stroke-width": 1.05,
      "stroke-linecap": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 3.4,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.9,
      fill: "none",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 0.8,
      fill: stroke,
    }),
  ].join("");
}

function renderDisplayPortShape(cx: number, cy: number, stroke: string): string {
  // DisplayPort: rectangular shell with single chamfered bottom-right corner and contact tongue
  const points = [
    `${fmtNum(cx - 5.8)},${fmtNum(cy - 2.9)}`,
    `${fmtNum(cx + 5.8)},${fmtNum(cy - 2.9)}`,
    `${fmtNum(cx + 5.8)},${fmtNum(cy + 0.5)}`,
    `${fmtNum(cx + 3.4)},${fmtNum(cy + 2.9)}`,
    `${fmtNum(cx - 5.8)},${fmtNum(cy + 2.9)}`,
  ].join(" ");
  return [
    svgEl("polygon", {
      points,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 4.0),
      y1: fmtNum(cy),
      x2: fmtNum(cx + 3.6),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 1.1,
    }),
  ].join("");
}

function renderSmpte311mShape(cx: number, cy: number, stroke: string): string {
  // SMPTE 311M hybrid camera fiber: circular flanged barrel with twin optical ferrules + power pins
  return [
    svgEl("rect", {
      x: fmtNum(cx - 5.8),
      y: fmtNum(cy - 5.8),
      width: 11.6,
      height: 11.6,
      rx: 2.2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 4.3,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("circle", { cx: fmtNum(cx - 1.6), cy: fmtNum(cy - 1.3), r: 0.95, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + 1.6), cy: fmtNum(cy - 1.3), r: 0.95, fill: stroke }),
    svgEl("circle", {
      cx: fmtNum(cx - 1.5),
      cy: fmtNum(cy + 1.7),
      r: 0.75,
      fill: "none",
      stroke,
      "stroke-width": 0.8,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + 1.5),
      cy: fmtNum(cy + 1.7),
      r: 0.75,
      fill: "none",
      stroke,
      "stroke-width": 0.8,
    }),
  ].join("");
}

function renderOpticalConShape(cx: number, cy: number, stroke: string): string {
  // Neutrik opticalCON: D-series flange with circular push-pull shroud and duplex LC inner sockets
  return [
    svgEl("rect", {
      x: fmtNum(cx - 5.6),
      y: fmtNum(cy - 5.6),
      width: 11.2,
      height: 11.2,
      rx: 2.4,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 4.2,
      fill: "none",
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 2.9),
      y: fmtNum(cy - 1.5),
      width: 2.4,
      height: 3.0,
      rx: 0.3,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("rect", {
      x: fmtNum(cx + 0.5),
      y: fmtNum(cy - 1.5),
      width: 2.4,
      height: 3.0,
      rx: 0.3,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
  ].join("");
}

function renderXlr3Shape(cx: number, cy: number, stroke: string): string {
  // 3-pin XLR circular shell with top keyway notch and 3 triangular pins
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 5.2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 1.2),
      y: fmtNum(cy - 5.4),
      width: 2.4,
      height: 1.4,
      fill: stroke,
    }),
    svgEl("circle", { cx: fmtNum(cx - 2.1), cy: fmtNum(cy - 0.8), r: 0.95, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx + 2.1), cy: fmtNum(cy - 0.8), r: 0.95, fill: stroke }),
    svgEl("circle", { cx: fmtNum(cx), cy: fmtNum(cy + 2.2), r: 0.95, fill: stroke }),
  ].join("");
}

function renderXlr4Shape(cx: number, cy: number, stroke: string): string {
  // 4-pin broadcast DC XLR circular shell with top keyway notch and 4 radial pins
  const pins: ReadonlyArray<readonly [number, number]> = [
    [-2.2, -1.0],
    [2.2, -1.0],
    [-1.4, 2.0],
    [1.4, 2.0],
  ];
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 5.3,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 1.2),
      y: fmtNum(cy - 5.5),
      width: 2.4,
      height: 1.4,
      fill: stroke,
    }),
    ...pins.map(([dx, dy]) =>
      svgEl("circle", {
        cx: fmtNum(cx + dx),
        cy: fmtNum(cy + dy),
        r: 0.85,
        fill: stroke,
      }),
    ),
  ].join("");
}

function renderXlr5Shape(cx: number, cy: number, stroke: string): string {
  // 5-pin DMX XLR circular shell with top keyway notch and 5 pins in lower arc
  const pinAngles = [165, 130, 90, 50, 15];
  const pinR = 2.8;
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 5.4,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 1.2),
      y: fmtNum(cy - 5.6),
      width: 2.4,
      height: 1.4,
      fill: stroke,
    }),
    ...pinAngles.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return svgEl("circle", {
        cx: fmtNum(cx + pinR * Math.cos(rad)),
        cy: fmtNum(cy + pinR * Math.sin(rad) - 0.2),
        r: 0.72,
        fill: stroke,
      });
    }),
  ].join("");
}

function renderTrsShape(cx: number, cy: number, stroke: string): string {
  // 1/4" TRS balanced phone jack: hexagonal nut collar + double concentric sleeve/ring bore
  const r = 4.6;
  const hexPoints: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    hexPoints.push(`${fmtNum(cx + r * Math.cos(angle))},${fmtNum(cy + r * Math.sin(angle))}`);
  }
  return [
    svgEl("polygon", {
      points: hexPoints.join(" "),
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.0,
      "stroke-linejoin": "round",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 2.8,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.35,
      fill: stroke,
    }),
  ].join("");
}

function renderTrs35Shape(cx: number, cy: number, stroke: string): string {
  // 3.5mm stereo mini-jack: compact circular bezel with concentric sleeve collar and bore
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 3.6,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.0,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 2.2,
      fill: "none",
      stroke,
      "stroke-width": 0.8,
      "stroke-dasharray": "1.6 0.9",
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.15,
      fill: stroke,
    }),
  ].join("");
}

function renderTsShape(cx: number, cy: number, stroke: string): string {
  // 1/4" TS unbalanced phone jack: smooth circular bushing + single bore
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 4.4,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 2.0,
      fill: stroke,
    }),
  ].join("");
}

function renderRcaShape(cx: number, cy: number, stroke: string): string {
  // RCA phono jack: circular outer ground skirt with 4 cardinal ticks + center pin socket
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 4.3,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - 4.3),
      x2: fmtNum(cx),
      y2: fmtNum(cy - 2.6),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy + 2.6),
      x2: fmtNum(cx),
      y2: fmtNum(cy + 4.3),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 4.3),
      y1: fmtNum(cy),
      x2: fmtNum(cx - 2.6),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 2.6),
      y1: fmtNum(cy),
      x2: fmtNum(cx + 4.3),
      y2: fmtNum(cy),
      stroke,
      "stroke-width": 0.9,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.5,
      fill: stroke,
    }),
  ].join("");
}

function renderSpeakonShape(cx: number, cy: number, stroke: string): string {
  // Neutrik speakON NL4 twist-lock speaker connector: circular shell with top keyway & 4 radial pole slots
  const poles = [-45, 45, 135, 225];
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 5.4,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("rect", {
      x: fmtNum(cx - 1.5),
      y: fmtNum(cy - 6.0),
      width: 3.0,
      height: 1.8,
      rx: 0.4,
      fill: stroke,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 1.8,
      fill: "none",
      stroke,
      "stroke-width": 0.85,
    }),
    ...poles.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return svgEl("line", {
        x1: fmtNum(cx + 2.2 * Math.cos(rad)),
        y1: fmtNum(cy + 2.2 * Math.sin(rad)),
        x2: fmtNum(cx + 4.2 * Math.cos(rad)),
        y2: fmtNum(cy + 4.2 * Math.sin(rad)),
        stroke,
        "stroke-width": 1.15,
        "stroke-linecap": "round",
      });
    }),
  ].join("");
}

function renderDb25Shape(cx: number, cy: number, stroke: string): string {
  // DB25 2-row D-sub trapezoid shell (wider than VGA/DB9) + mounting thumbscrews
  const points = [
    `${fmtNum(cx - 8.4)},${fmtNum(cy - 3.3)}`,
    `${fmtNum(cx + 8.4)},${fmtNum(cy - 3.3)}`,
    `${fmtNum(cx + 7.2)},${fmtNum(cy + 3.3)}`,
    `${fmtNum(cx - 7.2)},${fmtNum(cy + 3.3)}`,
  ].join(" ");
  return [
    svgEl("circle", {
      cx: fmtNum(cx - 9.8),
      cy: fmtNum(cy),
      r: 1.05,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("circle", {
      cx: fmtNum(cx + 9.8),
      cy: fmtNum(cy),
      r: 1.05,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("polygon", {
      points,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 6.2),
      y1: fmtNum(cy - 1.1),
      x2: fmtNum(cx + 6.2),
      y2: fmtNum(cy - 1.1),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "0.7 0.9",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 5.6),
      y1: fmtNum(cy + 1.1),
      x2: fmtNum(cx + 5.6),
      y2: fmtNum(cy + 1.1),
      stroke,
      "stroke-width": 0.9,
      "stroke-dasharray": "0.7 0.9",
    }),
  ].join("");
}

function renderPhoenixShape(cx: number, cy: number, stroke: string): string {
  // 3-pole Phoenix / Euroblock install audio terminal strip
  const screwXs = [cx - 4.4, cx, cx + 4.4];
  return [
    svgEl("rect", {
      x: fmtNum(cx - 7.2),
      y: fmtNum(cy - 4.0),
      width: 14.4,
      height: 8.0,
      rx: 1.0,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx - 2.4),
      y1: fmtNum(cy - 4.0),
      x2: fmtNum(cx - 2.4),
      y2: fmtNum(cy + 4.0),
      stroke,
      "stroke-width": 0.75,
    }),
    svgEl("line", {
      x1: fmtNum(cx + 2.4),
      y1: fmtNum(cy - 4.0),
      x2: fmtNum(cx + 2.4),
      y2: fmtNum(cy + 4.0),
      stroke,
      "stroke-width": 0.75,
    }),
    ...screwXs.flatMap((sx) => [
      svgEl("circle", {
        cx: fmtNum(sx),
        cy: fmtNum(cy),
        r: 1.55,
        fill: "none",
        stroke,
        "stroke-width": 0.85,
      }),
      svgEl("line", {
        x1: fmtNum(sx - 0.9),
        y1: fmtNum(cy - 0.9),
        x2: fmtNum(sx + 0.9),
        y2: fmtNum(cy + 0.9),
        stroke,
        "stroke-width": 0.8,
      }),
    ]),
  ].join("");
}

function renderEtherConShape(cx: number, cy: number, stroke: string): string {
  // Neutrik etherCON: rugged circular D-series housing around an RJ45 modular jack
  const xL = fmtNum(cx - 3.0);
  const xR = fmtNum(cx + 3.0);
  const xNL = fmtNum(cx - 1.4);
  const xNR = fmtNum(cx + 1.4);
  const yTop = fmtNum(cy - 2.8);
  const yStep = fmtNum(cy - 1.4);
  const yBot = fmtNum(cy + 2.8);
  const innerD = `M ${xNL} ${yTop} L ${xNR} ${yTop} L ${xNR} ${yStep} L ${xR} ${yStep} L ${xR} ${yBot} L ${xL} ${yBot} L ${xL} ${yStep} L ${xNL} ${yStep} Z`;
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 5.5,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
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

function renderPowerCon20aShape(cx: number, cy: number, stroke: string): string {
  // Neutrik powerCON 20A (NAC3MPA/MPB): circular twist-lock shell with 3 keyed curved slots + center key
  const r = 3.2;
  const arc = (startDeg: number, endDeg: number): string => {
    const a1 = (startDeg * Math.PI) / 180;
    const a2 = (endDeg * Math.PI) / 180;
    return `M ${fmtNum(cx + r * Math.cos(a1))} ${fmtNum(cy + r * Math.sin(a1))} A ${fmtNum(r)} ${fmtNum(r)} 0 0 1 ${fmtNum(cx + r * Math.cos(a2))} ${fmtNum(cy + r * Math.sin(a2))}`;
  };
  return [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: 5.4,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("path", {
      d: arc(-150, -85),
      fill: "none",
      stroke,
      "stroke-width": 1.25,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(-30, 35),
      fill: "none",
      stroke,
      "stroke-width": 1.25,
      "stroke-linecap": "round",
    }),
    svgEl("path", {
      d: arc(90, 155),
      fill: "none",
      stroke,
      "stroke-width": 1.25,
      "stroke-linecap": "round",
    }),
    svgEl("rect", {
      x: fmtNum(cx - 1.1),
      y: fmtNum(cy - 1.1),
      width: 2.2,
      height: 2.2,
      rx: 0.4,
      fill: stroke,
    }),
  ].join("");
}

function renderPowerConTrue1Shape(cx: number, cy: number, stroke: string): string {
  // Neutrik powerCON TRUE1 TOP: keyed rounded-rect / D-profile IP65 chassis with 3 heavy blade slots
  return [
    svgEl("rect", {
      x: fmtNum(cx - 5.8),
      y: fmtNum(cy - 5.0),
      width: 11.6,
      height: 10.0,
      rx: 3.2,
      fill: "var(--rack-port-fill)",
      stroke,
      "stroke-width": 1.1,
    }),
    svgEl("line", {
      x1: fmtNum(cx),
      y1: fmtNum(cy - 3.1),
      x2: fmtNum(cx),
      y2: fmtNum(cy - 0.6),
      stroke,
      "stroke-width": 1.35,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx - 3.2),
      y1: fmtNum(cy + 1.8),
      x2: fmtNum(cx - 0.9),
      y2: fmtNum(cy + 1.8),
      stroke,
      "stroke-width": 1.35,
      "stroke-linecap": "round",
    }),
    svgEl("line", {
      x1: fmtNum(cx + 0.9),
      y1: fmtNum(cy + 1.8),
      x2: fmtNum(cx + 3.2),
      y2: fmtNum(cy + 1.8),
      stroke,
      "stroke-width": 1.35,
      "stroke-linecap": "round",
    }),
  ].join("");
}

function renderConnectorGeometry(
  connector: PortConnector,
  cx: number,
  cy: number,
  stroke: string,
): string {
  switch (connector) {
    case "rj45":
    case "console":
      return renderRj45Shape(cx, cy, stroke);
    case "sfp":
    case "sfp+":
      return renderSfpShape(cx, cy, stroke, false);
    case "sfp28":
      return renderSfp28Shape(cx, cy, stroke);
    case "qsfp":
      return renderSfpShape(cx, cy, stroke, true);
    case "qsfp+":
      return renderQsfpPlusShape(cx, cy, stroke);
    case "qsfp28":
      return renderQsfp28Shape(cx, cy, stroke);
    case "qsfp-dd":
      return renderQsfpDdShape(cx, cy, stroke);
    case "lc":
    case "sc":
      return renderDuplexFiberShape(cx, cy, stroke);
    case "hdmi":
      return renderHdmiShape(cx, cy, stroke);
    case "displayport":
      return renderDisplayPortShape(cx, cy, stroke);
    case "smpte-311m":
      return renderSmpte311mShape(cx, cy, stroke);
    case "opticalcon":
      return renderOpticalConShape(cx, cy, stroke);
    case "vga":
      return renderVgaShape(cx, cy, stroke);
    case "db9":
      return renderDb9Shape(cx, cy, stroke);
    case "db25":
      return renderDb25Shape(cx, cy, stroke);
    case "usb-a":
      return renderUsbAShape(cx, cy, stroke);
    case "usb-c":
      return renderUsbCShape(cx, cy, stroke);
    case "sata":
      return renderSataShape(cx, cy, stroke);
    case "mini-sas":
      return renderMiniSasShape(cx, cy, stroke);
    case "xlr-3":
      return renderXlr3Shape(cx, cy, stroke);
    case "xlr-4":
      return renderXlr4Shape(cx, cy, stroke);
    case "xlr-5":
      return renderXlr5Shape(cx, cy, stroke);
    case "trs":
      return renderTrsShape(cx, cy, stroke);
    case "trs-3-5":
      return renderTrs35Shape(cx, cy, stroke);
    case "ts":
      return renderTsShape(cx, cy, stroke);
    case "rca":
      return renderRcaShape(cx, cy, stroke);
    case "speakon":
      return renderSpeakonShape(cx, cy, stroke);
    case "phoenix":
      return renderPhoenixShape(cx, cy, stroke);
    case "ethercon":
      return renderEtherConShape(cx, cy, stroke);
    case "powercon-20a":
      return renderPowerCon20aShape(cx, cy, stroke);
    case "powercon-true1":
      return renderPowerConTrue1Shape(cx, cy, stroke);
    case "c8":
      return renderIecC8Shape(cx, cy, stroke);
    case "c13":
    case "c14":
      return renderIecC13Shape(cx, cy, stroke);
    case "c19":
    case "c20":
      return renderIecC19Shape(cx, cy, stroke);
    case "nema-5-15":
      return renderNema515Shape(cx, cy, stroke);
    case "nema-5-20":
      return renderNema520Shape(cx, cy, stroke);
    case "nema-l5-30":
      return renderNemaL530Shape(cx, cy, stroke);
    case "usp-rps":
      return renderUspRpsShape(cx, cy, stroke);
    case "dc-barrel":
      return renderDcBarrelShape(cx, cy, stroke);
    case "dc-terminal":
      return renderDcTerminalShape(cx, cy, stroke);
    case "sma":
      return renderSmaShape(cx, cy, stroke);
    case "bnc":
      return renderBncShape(cx, cy, stroke);
    case "micro-bnc":
      return renderMicroBncShape(cx, cy, stroke);
    case "din-1-0-2-3":
      return renderDin1023Shape(cx, cy, stroke);
    default:
      return svgEl("rect", {
        x: fmtNum(cx - 4.5),
        y: fmtNum(cy - 4),
        width: 9,
        height: 8,
        rx: 1.5,
        fill: "var(--rack-port-fill)",
        stroke,
        "stroke-width": 1.1,
      });
  }
}

export function renderPortIcon(port: ResolvedPort, tooltipText: string): string {
  const connector: PortConnector = port.connector ?? "rj45";
  const stroke = portStrokeColor(port);
  const hit = portHitBox(connector);
  const hitRect = svgEl("rect", {
    x: fmtNum(port.xMm - hit.width / 2),
    y: fmtNum(port.yMm - hit.height / 2),
    width: fmtNum(hit.width),
    height: fmtNum(hit.height),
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
      "data-tooltip": tooltipText,
    },
    `${renderConnectorGeometry(connector, port.xMm, port.yMm, stroke)}${hitRect}${svgEl("title", {}, escapeXml(tooltipText))}`,
  );
}

export function renderPortHitTarget(port: ResolvedPort, tooltipText: string): string {
  const connector: PortConnector = port.connector ?? "rj45";
  const hit = portHitBox(connector);
  const portSvgId = sanitizeSvgId(`${port.deviceId}_${port.portId}`);
  const hitRect = svgEl("rect", {
    x: fmtNum(port.xMm - hit.width / 2),
    y: fmtNum(port.yMm - hit.height / 2),
    width: fmtNum(hit.width),
    height: fmtNum(hit.height),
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
      "data-tooltip": tooltipText,
      tabindex: "0",
      role: "img",
      "aria-label": tooltipText,
    },
    `${hitRect}${svgEl("title", {}, escapeXml(tooltipText))}`,
  );
}
