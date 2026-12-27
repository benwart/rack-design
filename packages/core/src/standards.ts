import type { CablePhysicalDefaults, CableType, RackWidthMm } from "./types.js";

/** Current canonical Rack YAML DSL schema version (SemVer). */
export const CURRENT_SCHEMA_VERSION = "1.1.0";

/** Alias for the latest supported Rack YAML DSL schema version. */
export const LATEST_DSL_SCHEMA_VERSION = CURRENT_SCHEMA_VERSION;

/** Supported Rack YAML DSL major schema version. */
export const SUPPORTED_SCHEMA_MAJOR = 1;

/** Supported Rack YAML DSL minor schema version for SUPPORTED_SCHEMA_MAJOR. */
export const SUPPORTED_SCHEMA_MINOR = 1;

export interface DslVersionDescriptor {
  readonly major: number;
  readonly version: string;
  readonly label: string;
  readonly latest: boolean;
  readonly path: string;
}

/** Supported DSL schema versions (single source of truth for core and docs UI). */
export const SUPPORTED_DSL_VERSIONS: readonly DslVersionDescriptor[] = [
  {
    major: SUPPORTED_SCHEMA_MAJOR,
    version: CURRENT_SCHEMA_VERSION,
    label: `v${CURRENT_SCHEMA_VERSION} (latest)`,
    latest: true,
    path: "/dsl-reference/",
  },
  {
    major: 1,
    version: "1.0.0",
    label: "v1.0.0",
    latest: false,
    path: "/dsl/v1.0/",
  },
];

/** Canonical EIA-310 / IEC 60297 1U height in millimeters (1.750 in). */
export const U_HEIGHT_MM = 44.45;

/** Standard 19-inch front panel width in millimeters (19.000 in). */
export const PANEL_WIDTH_MM = 482.6;

/** EIA-310 horizontal mounting-hole pitch in millimeters. */
export const MOUNTING_PITCH_MM = 465.1;

/** Clear chassis opening between vertical mounting rails in millimeters. */
export const CLEAR_OPENING_MM = 450.85;

/** EIA-310 vertical 3-hole pitch within 1U in millimeters (sum = 44.45 mm). */
export const VERTICAL_HOLE_PITCH_MM = [15.875, 15.875, 12.7] as const;

export const CABINET_WIDTH_NARROW_MM: RackWidthMm = 600;
export const CABINET_WIDTH_WIDE_MM: RackWidthMm = 800;

/** Per-side channel width outside the 19-inch panel for 600 mm and 800 mm cabinets. */
export const SIDE_CHANNEL_WIDTH_MM: Readonly<Record<RackWidthMm, number>> = {
  600: (CABINET_WIDTH_NARROW_MM - PANEL_WIDTH_MM) / 2,
  800: (CABINET_WIDTH_WIDE_MM - PANEL_WIDTH_MM) / 2,
};

/** ANSI/TIA-569 pathway fill warning threshold (40%). */
export const TIA_569_FILL_WARN_RATIO = 0.4;

/** Minimum dynamic bend multiplier (8-10x OD) for cables on sliding CMAs. */
export const CMA_DYNAMIC_BEND_MULTIPLIER = 8;

/** Standard PCIe CEM / ATX expansion slot pitch in millimeters (0.800 in). */
export const PCIE_SLOT_PITCH_MM = 20.32;

/** Nominal full-height PCIe bracket length in millimeters. */
export const PCIE_FULL_HEIGHT_BRACKET_MM = 120.0;

/** Nominal low-profile (half-height) PCIe bracket length in millimeters. */
export const PCIE_LOW_PROFILE_BRACKET_MM = 79.2;

/** Single-slot PCIe bracket faceplate thickness inside the 20.32 mm pitch. */
export const PCIE_BRACKET_THICKNESS_MM = 18.4;

export function sideChannelWidthMm(rackWidthMm: RackWidthMm): number {
  return SIDE_CHANNEL_WIDTH_MM[rackWidthMm];
}

export function rackHeightMm(uTotal: number): number {
  if (!Number.isInteger(uTotal) || uTotal < 1) {
    throw new RangeError(`uTotal must be a positive integer, got ${uTotal}`);
  }
  return uTotal * U_HEIGHT_MM;
}

/**
 * Converts 1-indexed EIA-310 U coordinates (U1 at bottom, uTotal at top)
 * to SVG top-down Y coordinate in millimeters: y_top = (uTotal - uTop) * 44.45.
 */
export function uToTopYMm(uTotal: number, uStart: number, uHeight = 1): number {
  if (!Number.isInteger(uTotal) || uTotal < 1) {
    throw new RangeError(`uTotal must be a positive integer, got ${uTotal}`);
  }
  if (!Number.isInteger(uStart) || uStart < 1) {
    throw new RangeError(`uStart must be a positive integer, got ${uStart}`);
  }
  if (!Number.isInteger(uHeight) || uHeight < 1) {
    throw new RangeError(`uHeight must be a positive integer, got ${uHeight}`);
  }
  const uTop = uStart + uHeight - 1;
  if (uTop > uTotal) {
    throw new RangeError(`Device spanning U${uStart}..U${uTop} exceeds rack height of ${uTotal}U`);
  }
  return (uTotal - uTop) * U_HEIGHT_MM;
}

export function cableCrossSectionAreaMm2(odMm: number): number {
  if (!Number.isFinite(odMm) || odMm <= 0) {
    throw new RangeError(`odMm must be a finite positive number, got ${odMm}`);
  }
  return (Math.PI / 4) * odMm * odMm;
}

/**
 * Authoritative physical defaults for all 15 cable types from
 * EIA/TIA-568, ITU-T G.652/G.657, SFF-8431, MIL-C-17, TIA/EIA-232-F, and UL 62 / NEC Art. 400.
 */
export const CABLE_DEFAULTS: Readonly<Record<CableType, CablePhysicalDefaults>> = {
  cat6: {
    type: "cat6",
    category: "data",
    label: "Cat6 (U/UTP)",
    standard: "ANSI/TIA-568.2-D",
    odMm: 6.0,
    odRangeMm: [5.5, 6.2],
    bendMultiplier: 4,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 24,
    bootClearanceMm: 20,
    defaultColor: "#2e4fa2",
    supportedConnectors: ["rj45", "console"],
    maxSpeedGbps: 1,
    poeWatts: 90,
  },
  "cat6a-utp": {
    type: "cat6a-utp",
    category: "data",
    label: "Cat6A (U/UTP)",
    standard: "ANSI/TIA-568.2-D",
    odMm: 8.0,
    odRangeMm: [7.2, 8.5],
    bendMultiplier: 4,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 32,
    bootClearanceMm: 25,
    defaultColor: "#005d82",
    supportedConnectors: ["rj45"],
    maxSpeedGbps: 10,
    poeWatts: 90,
  },
  "cat6a-shielded": {
    type: "cat6a-shielded",
    category: "data",
    label: "Cat6A (Shielded F/UTP, S/FTP)",
    standard: "ANSI/TIA-568.2-D",
    odMm: 8.0,
    odRangeMm: [7.5, 8.5],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 64,
    bootClearanceMm: 30,
    defaultColor: "#006453",
    supportedConnectors: ["rj45"],
    maxSpeedGbps: 10,
    poeWatts: 90,
  },
  "cat6-slim": {
    type: "cat6-slim",
    category: "data",
    label: "Cat6 / Cat6A Slim (28 AWG)",
    standard: "ANSI/TIA-568.2-D",
    odMm: 4.2,
    odRangeMm: [3.8, 4.6],
    bendMultiplier: 4,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 17,
    bootClearanceMm: 15,
    defaultColor: "#545b00",
    supportedConnectors: ["rj45", "console"],
    maxSpeedGbps: 1,
    poeWatts: 30,
  },
  "fiber-om3-om4": {
    type: "fiber-om3-om4",
    category: "data",
    label: "Fiber OM3 / OM4 (MMF)",
    standard: "ANSI/TIA-568.3-D / ISO/IEC 11801",
    odMm: 2.5,
    odRangeMm: [2.0, 3.0],
    bendMultiplier: 10,
    dynamicBendMultiplier: 20,
    minBendRadiusMm: 30,
    bootClearanceMm: 25,
    defaultColor: "#006169",
    supportedConnectors: ["sfp", "sfp+", "sfp28", "qsfp", "qsfp+", "qsfp28", "qsfp-dd", "lc", "sc"],
    maxSpeedGbps: 400,
  },
  "fiber-os2": {
    type: "fiber-os2",
    category: "data",
    label: "Fiber OS2 (SMF)",
    standard: "ANSI/TIA-568.3-D / ITU-T G.652.D",
    odMm: 2.5,
    odRangeMm: [2.0, 3.0],
    bendMultiplier: 10,
    dynamicBendMultiplier: 20,
    minBendRadiusMm: 30,
    bootClearanceMm: 25,
    defaultColor: "#6d5000",
    supportedConnectors: ["sfp", "sfp+", "sfp28", "qsfp", "qsfp+", "qsfp28", "qsfp-dd", "lc", "sc"],
    maxSpeedGbps: 400,
  },
  hdmi: {
    type: "hdmi",
    category: "av",
    label: "HDMI (Copper / AOC)",
    standard: "Vendor specs (Belden / Extron / Kramer)",
    odMm: 6.5,
    odRangeMm: [4.5, 8.5],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 50,
    bootClearanceMm: 30,
    defaultColor: "#7a337f",
    supportedConnectors: ["hdmi"],
    maxBandwidthGbps: 48,
  },
  vga: {
    type: "vga",
    category: "av",
    label: "VGA (Analog RGB Coax)",
    standard: "Vendor specs (multi-coax)",
    odMm: 9.0,
    odRangeMm: [8.0, 10.0],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 75,
    bootClearanceMm: 40,
    defaultColor: "#5d4099",
    supportedConnectors: ["vga"],
    maxBandwidthGbps: 1.5,
  },
  usb: {
    type: "usb",
    category: "av",
    label: "USB (USB-A / USB-C / 3.x)",
    standard: "Vendor specs",
    odMm: 4.5,
    odRangeMm: [3.5, 6.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 27,
    bootClearanceMm: 20,
    defaultColor: "#8d2a59",
    supportedConnectors: ["usb-a", "usb-c", "console"],
    maxSpeedGbps: 10,
    maxPowerWatts: 100,
  },
  "sata-sas": {
    type: "sata-sas",
    category: "data",
    label: "SATA / Mini-SAS",
    standard: "SFF / Vendor specs",
    odMm: 5.5,
    odRangeMm: [2.0, 6.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 33,
    bootClearanceMm: 25,
    defaultColor: "#834100",
    supportedConnectors: ["sata", "mini-sas"],
    maxSpeedGbps: 12,
  },
  "dac-twinax": {
    type: "dac-twinax",
    category: "data",
    label: "SFP+ / QSFP DAC (Twinax)",
    standard: "TIA-942 / SFF-8431",
    odMm: 6.0,
    odRangeMm: [5.5, 9.0],
    bendMultiplier: 5,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 30,
    bootClearanceMm: 40,
    defaultColor: "#036819",
    supportedConnectors: ["sfp", "sfp+", "sfp28", "qsfp", "qsfp+", "qsfp28", "qsfp-dd"],
    maxSpeedGbps: 400,
  },
  "power-ac": {
    type: "power-ac",
    category: "power",
    label: "AC Power C13 / C19 (SJT)",
    standard: "UL 62 / NEC Art. 400",
    odMm: 8.0,
    odRangeMm: [6.5, 11.5],
    bendMultiplier: 6,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 48,
    bootClearanceMm: 35,
    defaultColor: "#932b2a",
    supportedConnectors: ["c8", "c13", "c14", "c19", "c20", "nema-5-15", "nema-5-20", "nema-l5-30"],
    maxPowerWatts: 2400,
  },
  "power-dc": {
    type: "power-dc",
    category: "power",
    label: "DC Power (USP-RPS / Barrel / Terminal)",
    standard: "UL 62 / Vendor DC specs",
    odMm: 7.5,
    odRangeMm: [5.0, 10.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 45,
    bootClearanceMm: 35,
    defaultColor: "#952540",
    supportedConnectors: ["usp-rps", "dc-barrel", "dc-terminal"],
    maxPowerWatts: 1500,
  },
  coax: {
    type: "coax",
    category: "data",
    label: "RF / Coax Timing (SMA / BNC)",
    standard: "MIL-C-17 / RG-58 / LMR-195",
    odMm: 5.0,
    odRangeMm: [3.0, 6.5],
    bendMultiplier: 5,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 25,
    bootClearanceMm: 20,
    defaultColor: "#3b6200",
    supportedConnectors: ["sma", "bnc"],
  },
  "serial-rs232": {
    type: "serial-rs232",
    category: "data",
    label: "RS-232 Serial (USB-C / DB9 / Console)",
    standard: "TIA/EIA-232-F",
    odMm: 4.5,
    odRangeMm: [3.5, 6.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 27,
    bootClearanceMm: 20,
    defaultColor: "#006735",
    supportedConnectors: ["usb-c", "usb-a", "console", "db9", "rj45"],
  },
};

export const CABLE_TYPES: readonly CableType[] = Object.keys(CABLE_DEFAULTS) as CableType[];
