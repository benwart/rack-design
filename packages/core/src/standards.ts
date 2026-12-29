import type { CablePhysicalDefaults, CableType, RackWidthMm } from "./types.js";

/** Current canonical Rack YAML DSL schema version (SemVer). */
export const CURRENT_SCHEMA_VERSION = "2.2.0";

/** Alias for the latest supported Rack YAML DSL schema version. */
export const LATEST_DSL_SCHEMA_VERSION = CURRENT_SCHEMA_VERSION;

/** Supported Rack YAML DSL major schema version. */
export const SUPPORTED_SCHEMA_MAJOR = 2;

/** Supported Rack YAML DSL minor schema version for SUPPORTED_SCHEMA_MAJOR. */
export const SUPPORTED_SCHEMA_MINOR = 2;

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
    version: "1.1.0",
    label: "v1.1.0",
    latest: false,
    path: "/dsl/v1.1/",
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

/** Standard M.2 2280 card width in millimeters. */
export const M2_2280_WIDTH_MM = 22.0;

/** Standard M.2 2280 card length in millimeters. */
export const M2_2280_LENGTH_MM = 80.0;

/** Standard M.2 expansion slot pitch in millimeters. */
export const M2_SLOT_PITCH_MM = 24.0;

/** Standard full-height Mini PCIe card width in millimeters. */
export const MINI_PCIE_WIDTH_MM = 30.0;

/** Standard full-height Mini PCIe card length in millimeters. */
export const MINI_PCIE_LENGTH_MM = 50.8;

/** Standard Mini PCIe expansion slot pitch in millimeters. */
export const MINI_PCIE_SLOT_PITCH_MM = 32.0;

/** Standard commercial in-cabinet patch cable lengths in meters. */
export const STANDARD_IN_CABINET_LENGTHS_M = [0.15, 0.3, 0.5, 0.6, 1.0, 1.5, 1.8, 3.0] as const;

/** Commercial copper patch cable length ladders (mm). */
export const STANDARD_COPPER_LENGTHS_MM = {
  imperial: [152, 305, 457, 610, 914, 1524, 2134, 3048, 4572],
  metric: [150, 300, 500, 600, 1000, 1500, 2000, 3000, 5000],
} as const;

/** Commercial fiber patch cable length ladders (mm). */
export const STANDARD_FIBER_LENGTHS_MM = {
  imperial: [500, 1000, 2000, 3000, 5000, 7000, 10000],
  metric: [500, 1000, 2000, 3000, 5000, 7000, 10000],
} as const;

/** Commercial DAC twinax cable length ladders (mm). */
export const STANDARD_DAC_LENGTHS_MM = {
  imperial: [500, 1000, 1500, 2000, 3000, 5000],
  metric: [500, 1000, 1500, 2000, 3000, 5000],
} as const;

/** Commercial power cord length ladders (mm). */
export const STANDARD_POWER_LENGTHS_MM = {
  imperial: [305, 610, 914, 1219, 1829, 3048],
  metric: [300, 600, 1000, 1200, 1800, 3000],
} as const;

/** Commercial AV / SDI / audio / DMX cable length ladders (mm). */
export const STANDARD_AV_LENGTHS_MM = {
  imperial: [152, 305, 457, 610, 914, 1829, 3048],
  metric: [150, 300, 500, 600, 1000, 1800, 3000],
} as const;

/** Excess slack threshold above which unmanaged slack triggers a warning (mm). */
export const EXCESS_SLACK_WARN_MM = 600;

/** Minimum in-rack excess slack required to route visual slack (mm). */
export const SLACK_ROUTE_MIN_MM = 250;

/** Maximum rendered racetrack turns per cable on a dedicated slack spool. */
export const MAX_VISIBLE_SLACK_TURNS = 3;

/** Maximum rendered horizontal folds per cable on a lacing bar / horizontal manager. */
export const MAX_VISIBLE_LACING_FOLDS = 2;

/** Maximum visual lanes per shared slack spool. */
export const MAX_SPOOL_LANES = 8;

/** Maximum cabinet cable entry openings per rack enclosure. */
export const MAX_CABINET_ENTRIES = 16;

/** Maximum spacing between velcro hook-and-loop cable straps (mm). */
export const VELCRO_MAX_SPACING_MM = 450;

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

/** Visual SVG stroke width (mm) for a cable jacket of outer diameter `odMm`. */
export function cableStrokeWidthMm(odMm: number): number {
  const safeOd = Number.isFinite(odMm) && odMm > 0 ? odMm : 1;
  return Math.max(1.5, Math.min(10, safeOd * 0.65));
}

/**
 * Authoritative physical defaults for all 30 cable types from
 * EIA/TIA-568, ITU-T G.652/G.657, SFF-8431, MIL-C-17, TIA/EIA-232-F,
 * TIA/EIA-422-B, SMPTE ST 207M/2082/311M, AES3, ANSI E1.11 (DMX512-A),
 * and UL 62 / NEC Art. 400.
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
    defaultColor: "#1c57ab",
    supportedConnectors: ["rj45", "console", "ethercon"],
    standardLengthsMm: STANDARD_COPPER_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    maxDistanceM: 100,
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
    defaultColor: "#165e88",
    supportedConnectors: ["rj45", "ethercon"],
    standardLengthsMm: STANDARD_COPPER_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    maxDistanceM: 100,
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
    defaultColor: "#10654e",
    supportedConnectors: ["rj45", "ethercon"],
    standardLengthsMm: STANDARD_COPPER_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    maxDistanceM: 100,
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
    defaultColor: "#1c6711",
    supportedConnectors: ["rj45", "console"],
    standardLengthsMm: STANDARD_COPPER_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 250,
    forbidsZipTie: true,
    maxDistanceM: 100,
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
    defaultColor: "#126170",
    supportedConnectors: ["sfp", "sfp+", "sfp28", "qsfp", "qsfp+", "qsfp28", "qsfp-dd", "lc", "sc"],
    standardLengthsMm: STANDARD_FIBER_LENGTHS_MM,
    minFactorySlackMm: 150,
    minFieldServiceLoopMm: 500,
    forbidsZipTie: true,
    maxDistanceM: 400,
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
    defaultColor: "#2d6510",
    supportedConnectors: ["sfp", "sfp+", "sfp28", "qsfp", "qsfp+", "qsfp28", "qsfp-dd", "lc", "sc"],
    standardLengthsMm: STANDARD_FIBER_LENGTHS_MM,
    minFactorySlackMm: 150,
    minFieldServiceLoopMm: 500,
    forbidsZipTie: true,
    maxDistanceM: 10_000,
    maxSpeedGbps: 400,
  },
  hdmi: {
    type: "hdmi",
    category: "video",
    label: "HDMI (Copper / AOC)",
    standard: "Vendor specs (Belden / Extron / Kramer)",
    odMm: 6.5,
    odRangeMm: [4.5, 8.5],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 50,
    bootClearanceMm: 30,
    defaultColor: "#9c1990",
    supportedConnectors: ["hdmi"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 15,
    maxBandwidthGbps: 48,
  },
  vga: {
    type: "vga",
    category: "video",
    label: "VGA (Analog RGB Coax)",
    standard: "Vendor specs (multi-coax)",
    odMm: 9.0,
    odRangeMm: [8.0, 10.0],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 75,
    bootClearanceMm: 40,
    defaultColor: "#6920c5",
    supportedConnectors: ["vga"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 30,
    maxBandwidthGbps: 1.5,
  },
  usb: {
    type: "usb",
    category: "data",
    label: "USB (USB-A / USB-C / 3.x)",
    standard: "Vendor specs",
    odMm: 4.5,
    odRangeMm: [3.5, 6.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 27,
    bootClearanceMm: 20,
    defaultColor: "#a71b5f",
    supportedConnectors: ["usb-a", "usb-c", "console"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 200,
    forbidsZipTie: false,
    maxDistanceM: 5,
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
    defaultColor: "#695811",
    supportedConnectors: ["sata", "mini-sas"],
    standardLengthsMm: STANDARD_DAC_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 200,
    forbidsZipTie: false,
    maxDistanceM: 10,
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
    defaultColor: "#11672b",
    supportedConnectors: ["sfp", "sfp+", "sfp28", "qsfp", "qsfp+", "qsfp28", "qsfp-dd"],
    standardLengthsMm: STANDARD_DAC_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    maxDistanceM: 7,
    maxSpeedGbps: 400,
  },
  "power-ac": {
    type: "power-ac",
    category: "power",
    label: "AC Power C13 / C19 / powerCON (SJT)",
    standard: "UL 62 / NEC Art. 400",
    odMm: 8.0,
    odRangeMm: [6.5, 11.5],
    bendMultiplier: 6,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 48,
    bootClearanceMm: 35,
    defaultColor: "#ad1c24",
    supportedConnectors: [
      "c8",
      "c13",
      "c14",
      "c19",
      "c20",
      "nema-5-15",
      "nema-5-20",
      "nema-l5-30",
      "powercon-20a",
      "powercon-true1",
    ],
    standardLengthsMm: STANDARD_POWER_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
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
    defaultColor: "#ab1c43",
    supportedConnectors: ["usp-rps", "dc-barrel", "dc-terminal", "xlr-4"],
    standardLengthsMm: STANDARD_POWER_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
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
    defaultColor: "#116718",
    supportedConnectors: ["sma", "bnc", "micro-bnc", "din-1-0-2-3"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    impedanceOhms: 50,
    maxDistanceM: 100,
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
    standardLengthsMm: STANDARD_COPPER_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 250,
    forbidsZipTie: false,
    maxDistanceM: 15,
  },
  "serial-rs422": {
    type: "serial-rs422",
    category: "data",
    label: "RS-422 Serial (Sony 9-Pin DB9)",
    standard: "TIA/EIA-422-B / SMPTE 207M",
    odMm: 5.0,
    odRangeMm: [4.0, 6.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 30,
    bootClearanceMm: 25,
    defaultColor: "#096642",
    supportedConnectors: ["db9", "rj45"],
    standardLengthsMm: STANDARD_COPPER_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 250,
    forbidsZipTie: false,
    maxDistanceM: 1200,
  },
  "gpi-tally-db25": {
    type: "gpi-tally-db25",
    category: "data",
    label: "GPI / Tally Control (DB25)",
    standard: "Broadcast Contact-Closure GPI/Tally",
    odMm: 7.5,
    odRangeMm: [6.0, 9.0],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 60,
    bootClearanceMm: 35,
    defaultColor: "#185b9a",
    supportedConnectors: ["db25"],
    standardLengthsMm: STANDARD_COPPER_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 100,
  },
  "sdi-3g": {
    type: "sdi-3g",
    category: "video",
    label: "3G-SDI Coax (75Ω BNC)",
    standard: "SMPTE ST 424",
    odMm: 6.0,
    odRangeMm: [4.5, 7.0],
    bendMultiplier: 10,
    dynamicBendMultiplier: 15,
    minBendRadiusMm: 60,
    bootClearanceMm: 30,
    defaultColor: "#2041c5",
    supportedConnectors: ["bnc", "micro-bnc", "din-1-0-2-3"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    maxDistanceM: 100,
    impedanceOhms: 75,
    sdiStandard: "3g-sdi",
    maxBandwidthGbps: 3,
  },
  "sdi-12g": {
    type: "sdi-12g",
    category: "video",
    label: "12G-SDI Coax (75Ω BNC)",
    standard: "SMPTE ST 2082-1",
    odMm: 7.0,
    odRangeMm: [6.0, 8.0],
    bendMultiplier: 10,
    dynamicBendMultiplier: 15,
    minBendRadiusMm: 70,
    bootClearanceMm: 35,
    defaultColor: "#2320c5",
    supportedConnectors: ["bnc", "micro-bnc", "din-1-0-2-3"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    maxDistanceM: 80,
    impedanceOhms: 75,
    sdiStandard: "12g-sdi",
    maxBandwidthGbps: 12,
  },
  displayport: {
    type: "displayport",
    category: "video",
    label: "DisplayPort (DP 2.1)",
    standard: "VESA DisplayPort 2.1",
    odMm: 7.0,
    odRangeMm: [5.5, 8.5],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 56,
    bootClearanceMm: 30,
    defaultColor: "#881fbf",
    supportedConnectors: ["displayport"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 5,
    maxBandwidthGbps: 80,
  },
  "smpte-fiber": {
    type: "smpte-fiber",
    category: "video",
    label: "SMPTE 311M Hybrid Camera Fiber",
    standard: "SMPTE ST 311M / opticalCON",
    odMm: 9.2,
    odRangeMm: [8.5, 10.5],
    bendMultiplier: 10,
    dynamicBendMultiplier: 15,
    minBendRadiusMm: 92,
    bootClearanceMm: 45,
    defaultColor: "#10635e",
    supportedConnectors: ["smpte-311m", "opticalcon"],
    standardLengthsMm: STANDARD_FIBER_LENGTHS_MM,
    minFactorySlackMm: 150,
    minFieldServiceLoopMm: 500,
    forbidsZipTie: true,
    maxDistanceM: 1000,
    maxBandwidthGbps: 48,
  },
  "sync-coax": {
    type: "sync-coax",
    category: "video",
    label: "Genlock / Word Clock Sync Coax (75Ω BNC)",
    standard: "SMPTE ST 170 / AES11",
    odMm: 5.0,
    odRangeMm: [4.0, 6.0],
    bendMultiplier: 8,
    dynamicBendMultiplier: 12,
    minBendRadiusMm: 40,
    bootClearanceMm: 25,
    defaultColor: "#4620c5",
    supportedConnectors: ["bnc", "micro-bnc", "din-1-0-2-3"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: true,
    maxDistanceM: 150,
    impedanceOhms: 75,
  },
  "audio-xlr": {
    type: "audio-xlr",
    category: "audio",
    label: "Balanced Audio XLR (Mic / Line)",
    standard: "IEC 61076-2-103 / AES14",
    odMm: 6.0,
    odRangeMm: [5.0, 7.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 36,
    bootClearanceMm: 35,
    defaultColor: "#5b5c0f",
    supportedConnectors: ["xlr-3", "xlr-5"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 100,
    signalLevel: "line",
    balanced: true,
  },
  "audio-aes-ebu": {
    type: "audio-aes-ebu",
    category: "audio",
    label: "AES/EBU Digital Audio (110Ω)",
    standard: "AES3 / IEC 60958-4",
    odMm: 6.0,
    odRangeMm: [5.0, 7.0],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 48,
    bootClearanceMm: 35,
    defaultColor: "#4e6010",
    supportedConnectors: ["xlr-3", "db25"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 100,
    impedanceOhms: 110,
    signalLevel: "aes-ebu",
    balanced: true,
  },
  "audio-trs": {
    type: "audio-trs",
    category: "audio",
    label: 'Balanced Audio 1/4" TRS',
    standard: "EIA RS-453",
    odMm: 6.0,
    odRangeMm: [5.0, 7.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 36,
    bootClearanceMm: 30,
    defaultColor: "#7b5014",
    supportedConnectors: ["trs", "trs-3-5"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 50,
    signalLevel: "line",
    balanced: true,
  },
  "audio-unbalanced": {
    type: "audio-unbalanced",
    category: "audio",
    label: "Unbalanced Audio (TS / RCA)",
    standard: "IEC 60268-11",
    odMm: 5.0,
    odRangeMm: [4.0, 6.0],
    bendMultiplier: 6,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 30,
    bootClearanceMm: 25,
    defaultColor: "#a21a79",
    supportedConnectors: ["ts", "rca", "trs-3-5"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 250,
    forbidsZipTie: false,
    maxDistanceM: 10,
    signalLevel: "line",
    balanced: false,
  },
  "audio-speaker": {
    type: "audio-speaker",
    category: "audio",
    label: "Speaker Cable (speakON)",
    standard: "IEC 61984 / Neutrik NL2/NL4",
    odMm: 9.5,
    odRangeMm: [8.0, 12.0],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 76,
    bootClearanceMm: 45,
    defaultColor: "#a2301a",
    supportedConnectors: ["speakon"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 50,
    signalLevel: "speaker",
  },
  "audio-snake-db25": {
    type: "audio-snake-db25",
    category: "audio",
    label: "8-Ch Audio Snake (DB25 Tascam/AES)",
    standard: "AES59-2012",
    odMm: 12.0,
    odRangeMm: [10.0, 14.0],
    bendMultiplier: 10,
    dynamicBendMultiplier: 12,
    minBendRadiusMm: 120,
    bootClearanceMm: 45,
    defaultColor: "#8f4417",
    supportedConnectors: ["db25"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 150,
    minFieldServiceLoopMm: 350,
    forbidsZipTie: false,
    maxDistanceM: 30,
    signalLevel: "line",
    balanced: true,
  },
  "audio-install": {
    type: "audio-install",
    category: "audio",
    label: "Install Balanced Audio (Phoenix / Euroblock)",
    standard: "IEC 61984 / Belden 9451",
    odMm: 4.5,
    odRangeMm: [3.5, 5.5],
    bendMultiplier: 6,
    dynamicBendMultiplier: 8,
    minBendRadiusMm: 27,
    bootClearanceMm: 20,
    defaultColor: "#3e6310",
    supportedConnectors: ["phoenix"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 75,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 100,
    signalLevel: "line",
    balanced: true,
  },
  dmx: {
    type: "dmx",
    category: "lighting",
    label: "DMX512-A Lighting Control (120Ω)",
    standard: "ANSI E1.11 (DMX512-A)",
    odMm: 6.2,
    odRangeMm: [5.5, 7.0],
    bendMultiplier: 8,
    dynamicBendMultiplier: 10,
    minBendRadiusMm: 50,
    bootClearanceMm: 35,
    defaultColor: "#951ba7",
    supportedConnectors: ["xlr-5", "xlr-3"],
    standardLengthsMm: STANDARD_AV_LENGTHS_MM,
    minFactorySlackMm: 100,
    minFieldServiceLoopMm: 300,
    forbidsZipTie: false,
    maxDistanceM: 300,
    impedanceOhms: 120,
    signalLevel: "dmx",
    balanced: true,
  },
};

export const CABLE_TYPES: readonly CableType[] = Object.keys(CABLE_DEFAULTS) as CableType[];

export * from "./port-standards.js";
