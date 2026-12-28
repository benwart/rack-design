import {
  CURRENT_SCHEMA_VERSION,
  SUPPORTED_SCHEMA_MAJOR,
  SUPPORTED_SCHEMA_MINOR,
} from "../standards.js";
import type { PortGender, PortRotationDeg } from "../types.js";

export const MAX_YAML_BYTES = 256 * 1024;
export const MAX_YAML_ALIAS_COUNT = 25;
export const MAX_SCHEMA_VERSION_LEN = 32;
export const MAX_DEVICES = 200;
export const MAX_DEVICE_PORTS = 128;
export const MAX_HARDWARE = 200;
export const MAX_CABLES = 1000;
export const MAX_DRIVE_BAYS = 64;
export const MAX_DRIVE_BAY_ARRAYS = 8;
export const MAX_DRIVE_BAY_TEXT_LEN = 64;
export const MAX_ADAPTER_LABEL_LEN = 64;
export const MAX_OUTLET_BANK_LEN = 32;
export const MAX_PCIE_SLOTS = 32;
export const MAX_INSTALLED_CARDS = 32;
export const MAX_CARD_PORTS = 16;
export const MAX_MODULE_BAYS = 48;
export const MAX_INSTALLED_MODULES = 48;
export const MAX_MODULE_PORTS = 32;
export const MAX_MODULE_FORM_FACTORS = 16;
export const MAX_MODULE_BAY_SPAN = 16;
export const MAX_MODULE_DIMENSION_MM = 2000;
export const MAX_SHELF_ITEMS = 16;
export const MAX_SHELF_ITEM_PORTS = 32;
export const MAX_SHELF_ITEM_DIMENSION_MM = 2000;
export const MAX_SHELF_DECK_THICKNESS_MM = 25;
export const MAX_SHELF_LOAD_KG = 500;
export const MAX_SHELF_CLEARANCE_U = 12;
export const MAX_ZERO_U_PDU_DIMENSION_MM = 2500;
export const MAX_ZERO_U_PDU_PORTS = 64;
export const MAX_PCIE_GEN = 7;
export const MAX_PCIE_LANES = 16;
export const MAX_SPEED_GBPS = 10_000;
export const MAX_BANDWIDTH_GBPS = 10_000;
export const MAX_POWER_WATTS = 100_000;
export const MAX_PSU_COUNT = 16;
export const MAX_HEAT_DISSIPATION_BTU_HR = 500_000;
export const MAX_UPS_CAPACITY_VA = 500_000;
export const MAX_UPS_BATTERY_WH = 500_000;
export const MAX_UPS_RUNTIME_MIN = 10_000;
export const MAX_NOMINAL_VOLTAGE_V = 1_000;
export const MAX_INPUT_AMPS = 1_000;
export const MAX_RACK_DEPTH_MM = 2500;
export const MAX_DEVICE_DEPTH_MM = 2500;
export const MAX_SIDE_CLEARANCE_MM = 500;
export const MAX_ENCLOSURE_FANS = 12;
export const MAX_FAN_DIAMETER_MM = 250;
export const MIN_FAN_DIAMETER_MM = 20;
export const MAX_ENCLOSURE_LABEL_LEN = 64;
export const MAX_CABLE_LENGTH_MM = 2_000_000;
export const MAX_SERVICE_LOOP_MM = 5_000;
export const MAX_IN_RACK_SLACK_MM = 10_000;
export const MAX_CABINET_ENTRY_WIDTH_MM = 500;
export const MAX_CABINET_ENTRY_AREA_MM2 = 100_000;
export const MAX_DMX_UNIVERSE = 63_999;
export const MAX_IMPEDANCE_OHMS = 1_000;
export const MAX_EXTERNAL_LABEL_LEN = 64;
export const MAX_CABLE_LENGTH_STR_LEN = 32;

const CABLE_LENGTH_PATTERN = /^(\d{1,7}(?:\.\d{1,4})?)\s?(mm|cm|m|in|ft)$/i;

export const ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
export const PORT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}(?:\/[a-zA-Z0-9_-]{1,64})?$/;
export const SLUG_PATTERN = /^[a-zA-Z0-9._+-]{1,64}$/;
export const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
export const SEMVER_PATTERN = /^(0|[1-9]\d{0,9})\.(0|[1-9]\d{0,9})(?:\.(0|[1-9]\d{0,9}))?$/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional security validation for ASCII control chars
const UNSAFE_DRIVE_TEXT_PATTERN = /[<>]|[\u0000-\u001F\u007F]/;
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional security validation for ASCII control chars
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

export const SAFE_CSS_COLORS: ReadonlySet<string> = new Set([
  "aqua",
  "black",
  "blue",
  "coral",
  "crimson",
  "cyan",
  "darkblue",
  "darkcyan",
  "darkgray",
  "darkgreen",
  "darkgrey",
  "darkorange",
  "darkred",
  "darkslategray",
  "darkslategrey",
  "dimgray",
  "dimgrey",
  "dodgerblue",
  "firebrick",
  "forestgreen",
  "fuchsia",
  "gold",
  "goldenrod",
  "gray",
  "green",
  "grey",
  "indigo",
  "ivory",
  "khaki",
  "lavender",
  "lightblue",
  "lightgray",
  "lightgreen",
  "lightgrey",
  "lightslategray",
  "lightslategrey",
  "lime",
  "limegreen",
  "magenta",
  "maroon",
  "mediumblue",
  "mediumseagreen",
  "mediumslateblue",
  "navy",
  "olive",
  "orange",
  "orangered",
  "orchid",
  "plum",
  "purple",
  "red",
  "royalblue",
  "salmon",
  "seagreen",
  "sienna",
  "silver",
  "skyblue",
  "slateblue",
  "slategray",
  "slategrey",
  "steelblue",
  "tan",
  "teal",
  "tomato",
  "turquoise",
  "violet",
  "white",
  "yellow",
  "yellowgreen",
]);

const RASTER_EXT_PATTERN = /\.(?:png|jpe?g|webp)$/i;
const HTTPS_RASTER_PATTERN =
  /^https:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?\/[a-zA-Z0-9._~/-]+\.(?:png|jpe?g|webp)$/i;
const RELATIVE_RASTER_PATTERN = /^(?:\.\/)?[a-zA-Z0-9._~/-]+\.(?:png|jpe?g|webp)$/i;
const BLOCKED_SCHEME_PATTERN = /^(?:javascript|vbscript|file|data|blob|http):/i;
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional security validation for ASCII control chars
const CONTROL_OR_SPACE_PATTERN = /[\u0000-\u0020\u007F]/;

export type ImageHrefValidation =
  { readonly ok: true; readonly value: string } | { readonly ok: false; readonly reason: string };

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function isValidId(value: string): boolean {
  return ID_PATTERN.test(value);
}

export function isValidPortId(value: string): boolean {
  return PORT_ID_PATTERN.test(value);
}

export function isValidSlug(value: string): boolean {
  return SLUG_PATTERN.test(value) && !value.includes("..");
}

export function isValidDriveBayText(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_DRIVE_BAY_TEXT_LEN) {
    return false;
  }
  return !UNSAFE_DRIVE_TEXT_PATTERN.test(value);
}

export function isValidSafeLabel(value: string, maxLen = MAX_ADAPTER_LABEL_LEN): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLen) {
    return false;
  }
  return !UNSAFE_DRIVE_TEXT_PATTERN.test(value);
}

export function isPositiveFiniteInRange(value: number, max: number): boolean {
  return Number.isFinite(value) && value > 0 && value <= max;
}

export function isNonNegativeFiniteInRange(value: number, max: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= max;
}

export function isValidPortRotationDeg(value: number): value is PortRotationDeg {
  return value === 0 || value === 90 || value === 180 || value === 270;
}

export function isValidPortGender(value: string): value is PortGender {
  return value === "male" || value === "female";
}

/**
 * Parses a human-readable cable length string (e.g. "6in", "0.5ft", "3ft", "1.5m", "1500mm")
 * into positive finite millimeters, bounded by maxMm. ReDoS-safe linear regex.
 */
export function parseCableLengthMm(raw: string, maxMm = MAX_CABLE_LENGTH_MM): number | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_CABLE_LENGTH_STR_LEN) {
    return undefined;
  }
  const match = CABLE_LENGTH_PATTERN.exec(trimmed);
  if (!match) {
    return undefined;
  }
  const num = Number(match[1]);
  const unit = match[2]?.toLowerCase();
  if (!Number.isFinite(num) || num <= 0) {
    return undefined;
  }
  let mm: number;
  switch (unit) {
    case "mm":
      mm = num;
      break;
    case "cm":
      mm = num * 10;
      break;
    case "m":
      mm = num * 1000;
      break;
    case "in":
      mm = num * 25.4;
      break;
    case "ft":
      mm = num * 304.8;
      break;
    default:
      return undefined;
  }
  if (!Number.isFinite(mm) || mm <= 0 || mm > maxMm) {
    return undefined;
  }
  return Math.round(mm * 100) / 100;
}

export function isValidColor(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed !== value || trimmed.length === 0) {
    return false;
  }
  if (HEX_COLOR_PATTERN.test(trimmed)) {
    return true;
  }
  return SAFE_CSS_COLORS.has(trimmed.toLowerCase());
}

export function validateImageHref(href: string, allowHttps = false): ImageHrefValidation {
  if (href.length === 0 || href.length > 512) {
    return { ok: false, reason: "Image href must be 1..512 characters" };
  }
  if (CONTROL_OR_SPACE_PATTERN.test(href)) {
    return { ok: false, reason: "Image href must not contain whitespace or control characters" };
  }
  if (href.includes("\\")) {
    return { ok: false, reason: "Image href must not contain backslashes" };
  }
  if (href.startsWith("//")) {
    return { ok: false, reason: "Protocol-relative image URLs are blocked" };
  }
  if (BLOCKED_SCHEME_PATTERN.test(href)) {
    return { ok: false, reason: "Blocked URI scheme in image href" };
  }
  if (href.includes("?") || href.includes("#")) {
    return { ok: false, reason: "Query strings and fragments are not allowed in image href" };
  }
  if (href.toLowerCase().includes(".svg")) {
    return { ok: false, reason: "SVG image hrefs are blocked" };
  }
  if (href.includes("..")) {
    return { ok: false, reason: "Path traversal ('..') is not allowed in image href" };
  }
  if (!RASTER_EXT_PATTERN.test(href)) {
    return { ok: false, reason: "Image href must end with .png, .jpg, .jpeg, or .webp" };
  }

  if (href.toLowerCase().startsWith("https://")) {
    if (!allowHttps) {
      return { ok: false, reason: "HTTPS image hrefs require allowHttpsImages option" };
    }
    if (!HTTPS_RASTER_PATTERN.test(href)) {
      return { ok: false, reason: "Malformed HTTPS raster image URL" };
    }
    return { ok: true, value: href };
  }

  if (href.includes(":") || href.startsWith("/")) {
    return { ok: false, reason: "Image href must be a safe relative raster path" };
  }
  if (!RELATIVE_RASTER_PATTERN.test(href)) {
    return { ok: false, reason: "Invalid characters in relative image href" };
  }
  return { ok: true, value: href };
}

export interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly normalized: string;
}

export interface SupportedSchemaInfo {
  readonly minor: number;
  readonly version: string;
}

export type SchemaVersionValidation =
  | {
      readonly ok: true;
      readonly version: string;
      readonly parsed: ParsedSemver;
      readonly warning?: {
        readonly code: "NEWER_SCHEMA_MINOR";
        readonly message: string;
      };
    }
  | {
      readonly ok: false;
      readonly code: "INVALID_SCHEMA_VERSION" | "UNSUPPORTED_SCHEMA_MAJOR";
      readonly message: string;
    };

function formatSchemaValueForMessage(raw: unknown): string {
  if (typeof raw !== "string") {
    return typeof raw;
  }
  const sanitized = raw.replace(CONTROL_CHAR_PATTERN, "?").slice(0, MAX_SCHEMA_VERSION_LEN);
  return raw.length > MAX_SCHEMA_VERSION_LEN ? `${sanitized}...` : sanitized;
}

export function parseSemver(input: string): ParsedSemver | undefined {
  if (
    typeof input !== "string" ||
    input.length === 0 ||
    input.length > MAX_SCHEMA_VERSION_LEN ||
    CONTROL_CHAR_PATTERN.test(input)
  ) {
    return undefined;
  }
  const match = SEMVER_PATTERN.exec(input);
  if (!match) {
    return undefined;
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = match[3] !== undefined ? Number(match[3]) : 0;
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return undefined;
  }
  return {
    major,
    minor,
    patch,
    normalized: `${major}.${minor}.${patch}`,
  };
}

export function validateSchemaVersion(
  raw: unknown,
  supportedSchemas?: ReadonlyMap<number, SupportedSchemaInfo>,
): SchemaVersionValidation {
  let candidate: string | undefined;
  if (typeof raw === "string") {
    candidate = raw;
  } else if (typeof raw === "number" && Number.isFinite(raw)) {
    candidate = String(raw);
  } else {
    return {
      ok: false,
      code: "INVALID_SCHEMA_VERSION",
      message: `Invalid schemaVersion (${formatSchemaValueForMessage(raw)}); expected a SemVer string such as '${CURRENT_SCHEMA_VERSION}'`,
    };
  }

  const parsed = parseSemver(candidate);
  if (!parsed) {
    return {
      ok: false,
      code: "INVALID_SCHEMA_VERSION",
      message: `Invalid schemaVersion '${formatSchemaValueForMessage(candidate)}'; expected SemVer '<major>.<minor>.<patch>' (max ${MAX_SCHEMA_VERSION_LEN} chars, e.g. '${CURRENT_SCHEMA_VERSION}')`,
    };
  }

  const schemaEntry = supportedSchemas
    ? supportedSchemas.get(parsed.major)
    : parsed.major === SUPPORTED_SCHEMA_MAJOR
      ? { minor: SUPPORTED_SCHEMA_MINOR, version: CURRENT_SCHEMA_VERSION }
      : undefined;

  if (!schemaEntry) {
    const supportedList = supportedSchemas
      ? [...supportedSchemas.keys()]
          .sort((a, b) => a - b)
          .map((major) => `${major}.x`)
          .join(", ")
      : `${SUPPORTED_SCHEMA_MAJOR}.x`;
    const migrationHint =
      parsed.major < SUPPORTED_SCHEMA_MAJOR
        ? ` Migrate to schemaVersion: "${CURRENT_SCHEMA_VERSION}" (see /dsl/v1.1/ for archived v1.x docs).`
        : "";
    return {
      ok: false,
      code: "UNSUPPORTED_SCHEMA_MAJOR",
      message: `Unsupported schemaVersion '${parsed.normalized}': major version ${parsed.major} is not supported (supported: ${supportedList}).${migrationHint}`,
    };
  }

  if (parsed.minor > schemaEntry.minor) {
    return {
      ok: true,
      version: parsed.normalized,
      parsed,
      warning: {
        code: "NEWER_SCHEMA_MINOR",
        message: `schemaVersion '${parsed.normalized}' is newer than supported '${schemaEntry.version}'; newer optional features may be ignored`,
      },
    };
  }

  return {
    ok: true,
    version: parsed.normalized,
    parsed,
  };
}
