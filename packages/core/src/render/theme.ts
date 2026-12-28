import type { CableType } from "../types.js";

export interface RackThemeTokens {
  readonly bg: string;
  readonly frame: string;
  readonly frameStroke: string;
  readonly channelBg: string;
  readonly rail: string;
  readonly railHole: string;
  readonly uText: string;
  readonly uBadgeBg: string;
  readonly uBadgeBorder: string;
  readonly uBadgeText: string;
  readonly headerText: string;
  readonly deviceBg: string;
  readonly deviceRearBg: string;
  readonly deviceStroke: string;
  readonly deviceText: string;
  readonly labelBg: string;
  readonly labelBorder: string;
  readonly labelText: string;
  readonly portFill: string;
  readonly portStroke: string;
  readonly portPower: string;
  readonly portAv: string;
  readonly bayBg: string;
  readonly bayStroke: string;
  readonly bayLatch: string;
  readonly bayAccent: string;
  readonly bayVent: string;
  readonly bayLed: string;
  readonly bayEmptyBg: string;
  readonly bayEmptyStroke: string;
  readonly pcieSlotBg: string;
  readonly pcieSlotStroke: string;
  readonly pcieCardBg: string;
  readonly pcieCardStroke: string;
  readonly pcieCardAccent: string;
  readonly mountKitBg: string;
  readonly mountKitStroke: string;
  readonly mountKitSlot: string;
  readonly moduleBayBg: string;
  readonly moduleBayStroke: string;
  readonly moduleBg: string;
  readonly moduleStroke: string;
  readonly moduleAccent: string;
  readonly moduleText: string;
  readonly shelfBracketBg: string;
  readonly shelfBracketStroke: string;
  readonly shelfDeckBg: string;
  readonly shelfDeckStroke: string;
  readonly shelfDeckHighlight: string;
  readonly shelfHeadroomBg: string;
  readonly shelfHeadroomStroke: string;
  readonly shelfItemBg: string;
  readonly shelfItemStroke: string;
  readonly shelfItemAccent: string;
  readonly shelfItemText: string;
  readonly cableHalo: string;
  readonly hwFill: string;
  readonly hwStroke: string;
  readonly hwText: string;
  readonly hwRecess: string;
  readonly hwDetail: string;
  readonly hwDetailSubtle: string;
  readonly cmaFill: string;
  readonly accessoryFill: string;
  readonly portalBg: string;
  readonly portalText: string;
  readonly portalHalo: string;
  readonly adapterBg: string;
  readonly adapterStroke: string;
  readonly adapterText: string;
  readonly enclosureSolid: string;
  readonly enclosureSolidBevel: string;
  readonly enclosureBezel: string;
  readonly enclosureBezelStroke: string;
  readonly enclosureMeshFill: string;
  readonly enclosureMeshStroke: string;
  readonly enclosurePerfFill: string;
  readonly enclosurePerfHole: string;
  readonly enclosureGlassTint: string;
  readonly enclosureGlassSheen: string;
  readonly enclosureAcrylicTint: string;
  readonly enclosureAcrylicSheen: string;
  readonly enclosureFanShroud: string;
  readonly enclosureFanBlade: string;
  readonly enclosureHandle: string;
  readonly enclosureHandleStroke: string;
  readonly velcroBg: string;
  readonly velcroStroke: string;
  readonly slackFill: string;
  readonly slackStroke: string;
  readonly lacingBarFill: string;
  readonly lacingBarStroke: string;
  readonly externalBg: string;
  readonly externalStroke: string;
  readonly externalText: string;
  readonly diagError: string;
  readonly diagWarn: string;
  readonly diagInfo: string;
  readonly cables: Readonly<Record<CableType, string>>;
}

/**
 * Perceptually uniform OKLCH (even-Lab) 12-hue palette spaced 30° apart
 * (L=0.45 C=0.14 for light mode, L=0.78 C=0.14 for dark mode).
 * Every cable and passthrough token maintains >= 4.5:1 WCAG 2.1 contrast.
 */
export const THEME_PALETTE: Readonly<{
  readonly light: RackThemeTokens;
  readonly dark: RackThemeTokens;
}> = {
  light: {
    bg: "#f8fafc",
    frame: "#cbd5e1",
    frameStroke: "#64748b",
    channelBg: "#e2e8f0",
    rail: "#94a3b8",
    railHole: "#475569",
    uText: "#334155",
    uBadgeBg: "#ffffff",
    uBadgeBorder: "#475569",
    uBadgeText: "#0f172a",
    headerText: "#0f172a",
    deviceBg: "#1e293b",
    deviceRearBg: "#334155",
    deviceStroke: "#475569",
    deviceText: "#f8fafc",
    labelBg: "#f8fafc",
    labelBorder: "#475569",
    labelText: "#0f172a",
    portFill: "#0f172a",
    portStroke: "#94a3b8",
    portPower: "#ef4444",
    portAv: "#a855f7",
    bayBg: "#0f172a",
    bayStroke: "#64748b",
    bayLatch: "#334155",
    bayAccent: "#38bdf8",
    bayVent: "#475569",
    bayLed: "#22c55e",
    bayEmptyBg: "#162032",
    bayEmptyStroke: "#475569",
    pcieSlotBg: "#1e293b",
    pcieSlotStroke: "#64748b",
    pcieCardBg: "#0f172a",
    pcieCardStroke: "#94a3b8",
    pcieCardAccent: "#38bdf8",
    mountKitBg: "#64748b",
    mountKitStroke: "#334155",
    mountKitSlot: "#1e293b",
    moduleBayBg: "#162032",
    moduleBayStroke: "#64748b",
    moduleBg: "#0f172a",
    moduleStroke: "#94a3b8",
    moduleAccent: "#38bdf8",
    moduleText: "#f1f5f9",
    shelfBracketBg: "#64748b",
    shelfBracketStroke: "#334155",
    shelfDeckBg: "#475569",
    shelfDeckStroke: "#1e293b",
    shelfDeckHighlight: "#94a3b8",
    shelfHeadroomBg: "rgba(100, 116, 139, 0.08)",
    shelfHeadroomStroke: "#64748b",
    shelfItemBg: "#0f172a",
    shelfItemStroke: "#94a3b8",
    shelfItemAccent: "#38bdf8",
    shelfItemText: "#f8fafc",
    cableHalo: "#f8fafc",
    hwFill: "#e2e8f0",
    hwStroke: "#64748b",
    hwText: "#0f172a",
    hwRecess: "#d5dee9",
    hwDetail: "#94a3b8",
    hwDetailSubtle: "#aebbc9",
    cmaFill: "#64748b",
    accessoryFill: "#facc15",
    portalBg: "#0f172a",
    portalText: "#f8fafc",
    portalHalo: "#f8fafc",
    adapterBg: "#fef3c7",
    adapterStroke: "#b45309",
    adapterText: "#78350f",
    enclosureSolid: "#334155",
    enclosureSolidBevel: "#475569",
    enclosureBezel: "#1e293b",
    enclosureBezelStroke: "#0f172a",
    enclosureMeshFill: "#1e293b",
    enclosureMeshStroke: "#334155",
    enclosurePerfFill: "#334155",
    enclosurePerfHole: "#0f172a",
    enclosureGlassTint: "#0ea5e9",
    enclosureGlassSheen: "#ffffff",
    enclosureAcrylicTint: "#e2e8f0",
    enclosureAcrylicSheen: "#ffffff",
    enclosureFanShroud: "#0f172a",
    enclosureFanBlade: "#64748b",
    enclosureHandle: "#cbd5e1",
    enclosureHandleStroke: "#0f172a",
    velcroBg: "#1e293b",
    velcroStroke: "#64748b",
    slackFill: "rgba(30, 64, 175, 0.12)",
    slackStroke: "#1e40af",
    lacingBarFill: "#475569",
    lacingBarStroke: "#1e293b",
    externalBg: "#0f172a",
    externalStroke: "#475569",
    externalText: "#f8fafc",
    diagError: "#dc2626",
    diagWarn: "#d97706",
    diagInfo: "#0284c7",
    cables: {
      "power-ac": "#ad1c24",
      "audio-speaker": "#a2301a",
      "audio-snake-db25": "#8f4417",
      "audio-trs": "#7b5014",
      "sata-sas": "#695811",
      "audio-xlr": "#5b5c0f",
      "audio-aes-ebu": "#4e6010",
      "audio-install": "#3e6310",
      "fiber-os2": "#2d6510",
      "cat6-slim": "#1c6711",
      coax: "#116718",
      "dac-twinax": "#11672b",
      "serial-rs232": "#006735",
      "serial-rs422": "#096642",
      "cat6a-shielded": "#10654e",
      "smpte-fiber": "#10635e",
      "fiber-om3-om4": "#126170",
      "cat6a-utp": "#165e88",
      "gpi-tally-db25": "#185b9a",
      cat6: "#1c57ab",
      "sdi-3g": "#2041c5",
      "sdi-12g": "#2320c5",
      "sync-coax": "#4620c5",
      vga: "#6920c5",
      displayport: "#881fbf",
      dmx: "#951ba7",
      hdmi: "#9c1990",
      "audio-unbalanced": "#a21a79",
      usb: "#a71b5f",
      "power-dc": "#ab1c43",
    },
  },
  dark: {
    bg: "#0f172a",
    frame: "#1e293b",
    frameStroke: "#475569",
    channelBg: "#111827",
    rail: "#334155",
    railHole: "#94a3b8",
    uText: "#cbd5e1",
    uBadgeBg: "#0f172a",
    uBadgeBorder: "#94a3b8",
    uBadgeText: "#f8fafc",
    headerText: "#f1f5f9",
    deviceBg: "#1e293b",
    deviceRearBg: "#273449",
    deviceStroke: "#64748b",
    deviceText: "#f1f5f9",
    labelBg: "#020617",
    labelBorder: "#64748b",
    labelText: "#f8fafc",
    portFill: "#020617",
    portStroke: "#cbd5e1",
    portPower: "#ff958d",
    portAv: "#bda7ff",
    bayBg: "#0b1120",
    bayStroke: "#94a3b8",
    bayLatch: "#334155",
    bayAccent: "#38bdf8",
    bayVent: "#64748b",
    bayLed: "#4ade80",
    bayEmptyBg: "#172033",
    bayEmptyStroke: "#475569",
    pcieSlotBg: "#172033",
    pcieSlotStroke: "#64748b",
    pcieCardBg: "#0b1120",
    pcieCardStroke: "#94a3b8",
    pcieCardAccent: "#38bdf8",
    mountKitBg: "#475569",
    mountKitStroke: "#94a3b8",
    mountKitSlot: "#1e293b",
    moduleBayBg: "#172033",
    moduleBayStroke: "#64748b",
    moduleBg: "#0b1120",
    moduleStroke: "#cbd5e1",
    moduleAccent: "#38bdf8",
    moduleText: "#f8fafc",
    shelfBracketBg: "#475569",
    shelfBracketStroke: "#94a3b8",
    shelfDeckBg: "#64748b",
    shelfDeckStroke: "#cbd5e1",
    shelfDeckHighlight: "#e2e8f0",
    shelfHeadroomBg: "rgba(148, 163, 184, 0.07)",
    shelfHeadroomStroke: "#64748b",
    shelfItemBg: "#0b1120",
    shelfItemStroke: "#cbd5e1",
    shelfItemAccent: "#38bdf8",
    shelfItemText: "#f8fafc",
    cableHalo: "#0f172a",
    hwFill: "#263348",
    hwStroke: "#64748b",
    hwText: "#f1f5f9",
    hwRecess: "#1a2436",
    hwDetail: "#475569",
    hwDetailSubtle: "#334155",
    cmaFill: "#475569",
    accessoryFill: "#e0af3b",
    portalBg: "#f8fafc",
    portalText: "#0f172a",
    portalHalo: "#0f172a",
    adapterBg: "#451a03",
    adapterStroke: "#fbbf24",
    adapterText: "#fef3c7",
    enclosureSolid: "#1e293b",
    enclosureSolidBevel: "#334155",
    enclosureBezel: "#0f172a",
    enclosureBezelStroke: "#475569",
    enclosureMeshFill: "#0f172a",
    enclosureMeshStroke: "#475569",
    enclosurePerfFill: "#1e293b",
    enclosurePerfHole: "#020617",
    enclosureGlassTint: "#38bdf8",
    enclosureGlassSheen: "#e2e8f0",
    enclosureAcrylicTint: "#94a3b8",
    enclosureAcrylicSheen: "#f8fafc",
    enclosureFanShroud: "#020617",
    enclosureFanBlade: "#94a3b8",
    enclosureHandle: "#e2e8f0",
    enclosureHandleStroke: "#020617",
    velcroBg: "#e2e8f0",
    velcroStroke: "#94a3b8",
    slackFill: "rgba(96, 165, 250, 0.16)",
    slackStroke: "#60a5fa",
    lacingBarFill: "#94a3b8",
    lacingBarStroke: "#e2e8f0",
    externalBg: "#f8fafc",
    externalStroke: "#cbd5e1",
    externalText: "#0f172a",
    diagError: "#dc2626",
    diagWarn: "#d97706",
    diagInfo: "#0284c7",
    cables: {
      "power-ac": "#f17a76",
      "audio-speaker": "#ef7f5a",
      "audio-snake-db25": "#ed9345",
      "audio-trs": "#edb645",
      "sata-sas": "#edda45",
      "audio-xlr": "#dbed45",
      "audio-aes-ebu": "#b7ed45",
      "audio-install": "#93ed45",
      "fiber-os2": "#70ed45",
      "cat6-slim": "#4ced45",
      coax: "#45ed63",
      "dac-twinax": "#45ed87",
      "serial-rs232": "#45edab",
      "serial-rs422": "#45edbd",
      "cat6a-shielded": "#45edce",
      "smpte-fiber": "#45e7ed",
      "fiber-om3-om4": "#45c3ed",
      "cat6a-utp": "#4ca3ed",
      "gpi-tally-db25": "#5f9ff0",
      cat6: "#749cf1",
      "sdi-3g": "#8b96f4",
      "sdi-12g": "#9c92f4",
      "sync-coax": "#ac8bf4",
      vga: "#bf84f3",
      displayport: "#d47bf2",
      dmx: "#eb68f0",
      hdmi: "#f06ad9",
      "audio-unbalanced": "#f16fbe",
      usb: "#f174a5",
      "power-dc": "#f2788e",
    },
  },
};

const DEFAULT_COLOR_TO_CSS_VAR: ReadonlyMap<string, string> = new Map(
  (Object.entries(THEME_PALETTE.light.cables) as [CableType, string][]).map(([type, hex]) => [
    hex.toLowerCase(),
    `var(--rack-cable-${type}, ${hex})`,
  ]),
);

export function resolveCableColorCss(color: string): string {
  return DEFAULT_COLOR_TO_CSS_VAR.get(color.trim().toLowerCase()) ?? color;
}

function formatThemeVars(tokens: RackThemeTokens): string[] {
  const lines = [
    `  --rack-bg: ${tokens.bg};`,
    `  --rack-frame: ${tokens.frame};`,
    `  --rack-frame-stroke: ${tokens.frameStroke};`,
    `  --rack-channel-bg: ${tokens.channelBg};`,
    `  --rack-rail: ${tokens.rail};`,
    `  --rack-rail-hole: ${tokens.railHole};`,
    `  --rack-u-text: ${tokens.uText};`,
    `  --rack-u-badge-bg: ${tokens.uBadgeBg};`,
    `  --rack-u-badge-border: ${tokens.uBadgeBorder};`,
    `  --rack-u-badge-text: ${tokens.uBadgeText};`,
    `  --rack-header-text: ${tokens.headerText};`,
    `  --rack-device-bg: ${tokens.deviceBg};`,
    `  --rack-device-rear-bg: ${tokens.deviceRearBg};`,
    `  --rack-device-stroke: ${tokens.deviceStroke};`,
    `  --rack-device-text: ${tokens.deviceText};`,
    `  --rack-label-bg: ${tokens.labelBg};`,
    `  --rack-label-border: ${tokens.labelBorder};`,
    `  --rack-label-text: ${tokens.labelText};`,
    `  --rack-port-fill: ${tokens.portFill};`,
    `  --rack-port-stroke: ${tokens.portStroke};`,
    `  --rack-port-power: ${tokens.portPower};`,
    `  --rack-port-av: ${tokens.portAv};`,
    `  --rack-bay-bg: ${tokens.bayBg};`,
    `  --rack-bay-stroke: ${tokens.bayStroke};`,
    `  --rack-bay-latch: ${tokens.bayLatch};`,
    `  --rack-bay-accent: ${tokens.bayAccent};`,
    `  --rack-bay-vent: ${tokens.bayVent};`,
    `  --rack-bay-led: ${tokens.bayLed};`,
    `  --rack-bay-empty-bg: ${tokens.bayEmptyBg};`,
    `  --rack-bay-empty-stroke: ${tokens.bayEmptyStroke};`,
    `  --rack-pcie-slot-bg: ${tokens.pcieSlotBg};`,
    `  --rack-pcie-slot-stroke: ${tokens.pcieSlotStroke};`,
    `  --rack-pcie-card-bg: ${tokens.pcieCardBg};`,
    `  --rack-pcie-card-stroke: ${tokens.pcieCardStroke};`,
    `  --rack-pcie-card-accent: ${tokens.pcieCardAccent};`,
    `  --rack-mount-kit-bg: ${tokens.mountKitBg};`,
    `  --rack-mount-kit-stroke: ${tokens.mountKitStroke};`,
    `  --rack-mount-kit-slot: ${tokens.mountKitSlot};`,
    `  --rack-module-bay-bg: ${tokens.moduleBayBg};`,
    `  --rack-module-bay-stroke: ${tokens.moduleBayStroke};`,
    `  --rack-module-bg: ${tokens.moduleBg};`,
    `  --rack-module-stroke: ${tokens.moduleStroke};`,
    `  --rack-module-accent: ${tokens.moduleAccent};`,
    `  --rack-module-text: ${tokens.moduleText};`,
    `  --rack-shelf-bracket-bg: ${tokens.shelfBracketBg};`,
    `  --rack-shelf-bracket-stroke: ${tokens.shelfBracketStroke};`,
    `  --rack-shelf-deck-bg: ${tokens.shelfDeckBg};`,
    `  --rack-shelf-deck-stroke: ${tokens.shelfDeckStroke};`,
    `  --rack-shelf-deck-highlight: ${tokens.shelfDeckHighlight};`,
    `  --rack-shelf-headroom-bg: ${tokens.shelfHeadroomBg};`,
    `  --rack-shelf-headroom-stroke: ${tokens.shelfHeadroomStroke};`,
    `  --rack-shelf-item-bg: ${tokens.shelfItemBg};`,
    `  --rack-shelf-item-stroke: ${tokens.shelfItemStroke};`,
    `  --rack-shelf-item-accent: ${tokens.shelfItemAccent};`,
    `  --rack-shelf-item-text: ${tokens.shelfItemText};`,
    `  --rack-cable-halo: ${tokens.cableHalo};`,
    `  --rack-hw-fill: ${tokens.hwFill};`,
    `  --rack-hw-stroke: ${tokens.hwStroke};`,
    `  --rack-hw-text: ${tokens.hwText};`,
    `  --rack-hw-recess: ${tokens.hwRecess};`,
    `  --rack-hw-detail: ${tokens.hwDetail};`,
    `  --rack-hw-detail-subtle: ${tokens.hwDetailSubtle};`,
    `  --rack-cma-fill: ${tokens.cmaFill};`,
    `  --rack-accessory-fill: ${tokens.accessoryFill};`,
    `  --rack-portal-bg: ${tokens.portalBg};`,
    `  --rack-portal-text: ${tokens.portalText};`,
    `  --rack-portal-halo: ${tokens.portalHalo};`,
    `  --rack-adapter-bg: ${tokens.adapterBg};`,
    `  --rack-adapter-stroke: ${tokens.adapterStroke};`,
    `  --rack-adapter-text: ${tokens.adapterText};`,
    `  --rack-enclosure-solid: ${tokens.enclosureSolid};`,
    `  --rack-enclosure-solid-bevel: ${tokens.enclosureSolidBevel};`,
    `  --rack-enclosure-bezel: ${tokens.enclosureBezel};`,
    `  --rack-enclosure-bezel-stroke: ${tokens.enclosureBezelStroke};`,
    `  --rack-enclosure-mesh-fill: ${tokens.enclosureMeshFill};`,
    `  --rack-enclosure-mesh-stroke: ${tokens.enclosureMeshStroke};`,
    `  --rack-enclosure-perf-fill: ${tokens.enclosurePerfFill};`,
    `  --rack-enclosure-perf-hole: ${tokens.enclosurePerfHole};`,
    `  --rack-enclosure-glass-tint: ${tokens.enclosureGlassTint};`,
    `  --rack-enclosure-glass-sheen: ${tokens.enclosureGlassSheen};`,
    `  --rack-enclosure-acrylic-tint: ${tokens.enclosureAcrylicTint};`,
    `  --rack-enclosure-acrylic-sheen: ${tokens.enclosureAcrylicSheen};`,
    `  --rack-enclosure-fan-shroud: ${tokens.enclosureFanShroud};`,
    `  --rack-enclosure-fan-blade: ${tokens.enclosureFanBlade};`,
    `  --rack-enclosure-handle: ${tokens.enclosureHandle};`,
    `  --rack-enclosure-handle-stroke: ${tokens.enclosureHandleStroke};`,
    `  --rack-velcro-bg: ${tokens.velcroBg};`,
    `  --rack-velcro-stroke: ${tokens.velcroStroke};`,
    `  --rack-slack-fill: ${tokens.slackFill};`,
    `  --rack-slack-stroke: ${tokens.slackStroke};`,
    `  --rack-lacing-bar-fill: ${tokens.lacingBarFill};`,
    `  --rack-lacing-bar-stroke: ${tokens.lacingBarStroke};`,
    `  --rack-external-bg: ${tokens.externalBg};`,
    `  --rack-external-stroke: ${tokens.externalStroke};`,
    `  --rack-external-text: ${tokens.externalText};`,
    `  --rack-diag-error: ${tokens.diagError};`,
    `  --rack-diag-warn: ${tokens.diagWarn};`,
    `  --rack-diag-info: ${tokens.diagInfo};`,
  ];
  for (const [cableType, hex] of Object.entries(tokens.cables)) {
    lines.push(`  --rack-cable-${cableType}: ${hex};`);
  }
  return lines;
}

export function buildThemeStyle(): string {
  return [
    ".rack-diagram {",
    ...formatThemeVars(THEME_PALETTE.light),
    "  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;",
    "}",
    '[data-md-color-scheme="slate"] .rack-diagram {',
    ...formatThemeVars(THEME_PALETTE.dark),
    "}",
    ".rack-diagram .rack-device-label,",
    ".rack-diagram .rack-hw-label {",
    "  transition: opacity 150ms ease;",
    "}",
    ".rack-diagram .rack-device-label.is-faded,",
    ".rack-diagram .rack-device-label.rack-label-faded,",
    ".rack-diagram .rack-hw-label.is-faded,",
    ".rack-diagram .rack-hw-label.rack-label-faded {",
    "  opacity: 0.06;",
    "}",
    "@media (prefers-reduced-motion: reduce) {",
    "  .rack-diagram .rack-device-label,",
    "  .rack-diagram .rack-hw-label {",
    "    transition: none;",
    "  }",
    "}",
  ].join("\n");
}
