import {
  isAlias,
  isMap,
  isNode,
  isPair,
  isScalar,
  isSeq,
  LineCounter,
  type Node,
  parseDocument,
  type YAMLMap,
} from "yaml";
import { BUILTIN_RACK_MODELS } from "../registry/rack-models.js";
import {
  CABLE_TYPES,
  CLEAR_OPENING_MM,
  CURRENT_SCHEMA_VERSION,
  MAX_CABINET_ENTRIES,
  SUPPORTED_SCHEMA_MAJOR,
  SUPPORTED_SCHEMA_MINOR,
} from "../standards.js";
import type {
  AudioSignalLevel,
  AvProtocol,
  CabinetCableEntrySpec,
  CabinetEntryEdge,
  CabinetEntryKind,
  CabinetEntryPurpose,
  CableAdapterSpec,
  CableCategory,
  CableEndpoint,
  CableLengthMode,
  CableLengthUnit,
  CableManagementItem,
  CableManagementKind,
  CableSpec,
  CableTermination,
  CableType,
  CardFormFactor,
  DeviceHorizontalAlign,
  DeviceMountKitEarSide,
  DeviceMountKitSpec,
  DeviceMountKitStyle,
  DevicePlacement,
  DevicePowerSpec,
  Diagnostic,
  DriveBayArraySpec,
  DriveBayFormFactor,
  DriveBayOrientation,
  DriveBaySlotSpec,
  DriveInterface,
  DriveMediaType,
  EnclosureFanAirflow,
  EnclosureFanPlacement,
  EnclosureFanSpec,
  EnclosureHingeSide,
  EnclosureMaterial,
  EnclosurePanelSpec,
  ExitDirection,
  ExternalEndpointSpec,
  ExternalExitEdge,
  ExternalFlowDirection,
  InlineDriveSpec,
  InstalledCardSpec,
  InstalledModuleSpec,
  ModuleBayFace,
  ModuleBayKind,
  ModuleBaySpec,
  PcieBracketHeight,
  PcieSlotOrientation,
  PcieSlotSpec,
  PcieSlotWidth,
  PortConnector,
  PortCoord,
  PortDirection,
  PortGender,
  PortRef,
  PortRotationDeg,
  RackEnclosureSpec,
  RackFinish,
  RackShelfMountStyle,
  RackShelfSpec,
  RackShelfSupportDirection,
  RackSide,
  RackSpec,
  RackWidthMm,
  SdiStandard,
  ServiceLoopPolicy,
  ShelfItemSpec,
  SideFace,
  ViewFace,
  ViewMode,
} from "../types.js";
import { isExternalEndpoint } from "../types.js";
import {
  FORBIDDEN_KEYS,
  isNonNegativeFiniteInRange,
  isPositiveFiniteInRange,
  isValidColor,
  isValidDriveBayText,
  isValidId,
  isValidPortId,
  isValidPortRotationDeg,
  isValidSafeLabel,
  isValidSlug,
  MAX_ADAPTER_LABEL_LEN,
  MAX_BANDWIDTH_GBPS,
  MAX_CABINET_ENTRY_AREA_MM2,
  MAX_CABINET_ENTRY_WIDTH_MM,
  MAX_CABLE_LENGTH_MM,
  MAX_CABLES,
  MAX_CARD_PORTS,
  MAX_DEVICE_DEPTH_MM,
  MAX_DEVICE_PORTS,
  MAX_DEVICES,
  MAX_DMX_UNIVERSE,
  MAX_DRIVE_BAY_ARRAYS,
  MAX_DRIVE_BAYS,
  MAX_ENCLOSURE_FANS,
  MAX_ENCLOSURE_LABEL_LEN,
  MAX_EXTERNAL_LABEL_LEN,
  MAX_FAN_DIAMETER_MM,
  MAX_HARDWARE,
  MAX_HEAT_DISSIPATION_BTU_HR,
  MAX_IMPEDANCE_OHMS,
  MAX_IN_RACK_SLACK_MM,
  MAX_INPUT_AMPS,
  MAX_INSTALLED_CARDS,
  MAX_INSTALLED_MODULES,
  MAX_MODULE_BAY_SPAN,
  MAX_MODULE_BAYS,
  MAX_MODULE_DIMENSION_MM,
  MAX_MODULE_FORM_FACTORS,
  MAX_MODULE_PORTS,
  MAX_NOMINAL_VOLTAGE_V,
  MAX_OUTLET_BANK_LEN,
  MAX_PCIE_GEN,
  MAX_PCIE_LANES,
  MAX_PCIE_SLOTS,
  MAX_POWER_WATTS,
  MAX_PSU_COUNT,
  MAX_RACK_DEPTH_MM,
  MAX_SERVICE_LOOP_MM,
  MAX_SHELF_CLEARANCE_U,
  MAX_SHELF_DECK_THICKNESS_MM,
  MAX_SHELF_ITEM_DIMENSION_MM,
  MAX_SHELF_ITEM_PORTS,
  MAX_SHELF_ITEMS,
  MAX_SHELF_LOAD_KG,
  MAX_SIDE_CLEARANCE_MM,
  MAX_SPEED_GBPS,
  MAX_UPS_BATTERY_WH,
  MAX_UPS_CAPACITY_VA,
  MAX_UPS_RUNTIME_MIN,
  MAX_YAML_ALIAS_COUNT,
  MAX_YAML_BYTES,
  MAX_ZERO_U_PDU_DIMENSION_MM,
  MAX_ZERO_U_PDU_PORTS,
  MIN_FAN_DIAMETER_MM,
  parseCableLengthMm,
  utf8ByteLength,
  validateImageHref,
  validateSchemaVersion,
} from "./validators.js";

export interface SchemaParserEntry {
  readonly major: number;
  readonly minor: number;
  readonly version: string;
  readonly parse: (
    ctx: ParseContext,
    rootMap: YAMLMap,
    schemaVersion: string,
  ) => RackSpec | undefined;
}

export interface ParseRackOptions {
  readonly allowHttpsImages?: boolean;
  readonly schemas?: ReadonlyMap<number, SchemaParserEntry>;
}

export interface ParseRackResult {
  readonly ok: boolean;
  readonly spec?: RackSpec;
  readonly diagnostics: readonly Diagnostic[];
}

const VALID_CABLE_TYPES: ReadonlySet<string> = new Set(CABLE_TYPES);
const VALID_CATEGORIES: ReadonlySet<string> = new Set([
  "data",
  "power",
  "av",
  "video",
  "audio",
  "lighting",
]);
const VALID_SDI_STANDARDS: ReadonlySet<string> = new Set(["hd-sdi", "3g-sdi", "6g-sdi", "12g-sdi"]);
const VALID_AUDIO_SIGNAL_LEVELS: ReadonlySet<string> = new Set([
  "mic",
  "line",
  "speaker",
  "aes-ebu",
  "dmx",
]);
const VALID_AV_PROTOCOLS: ReadonlySet<string> = new Set([
  "dante",
  "aes67",
  "aes50",
  "ndi",
  "sacn",
  "artnet",
  "sdi",
  "dmx",
  "smpte-2110",
  "madi",
]);
const VALID_CABLE_LENGTH_MODES: ReadonlySet<string> = new Set(["standard", "custom"]);
const VALID_CABLE_LENGTH_UNITS: ReadonlySet<string> = new Set(["metric", "imperial"]);
const VALID_CABLE_TERMINATIONS: ReadonlySet<string> = new Set(["factory", "field"]);
const VALID_EXTERNAL_EXIT_EDGES: ReadonlySet<string> = new Set([
  "top",
  "bottom",
  "left",
  "right",
  "rear",
]);
const VALID_CABINET_ENTRY_KINDS: ReadonlySet<string> = new Set([
  "brush",
  "grommet",
  "knockout",
  "conduit",
]);
const VALID_CABINET_ENTRY_PURPOSES: ReadonlySet<string> = new Set(["any", "data", "power"]);
const VALID_EXTERNAL_FLOW_DIRECTIONS: ReadonlySet<string> = new Set(["ingress", "egress"]);
const VALID_VERTICAL_SIDES: ReadonlySet<string> = new Set(["left", "right"]);
const VALID_FACES: ReadonlySet<string> = new Set(["front", "rear"]);
const VALID_VIEW_MODES: ReadonlySet<string> = new Set([
  "front",
  "rear",
  "left",
  "right",
  "side-by-side",
  "4-wide",
  "2x2",
  "1x2",
  "1x4",
]);
const VALID_RACK_FINISHES: ReadonlySet<string> = new Set([
  "matte-black",
  "powder-coated",
  "anodized-silver",
  "brushed-aluminum",
  "raw-steel",
  "white",
]);
const VALID_ENCLOSURE_MATERIALS: ReadonlySet<string> = new Set([
  "open",
  "solid",
  "mesh",
  "perforated",
  "glass",
  "acrylic",
]);
const VALID_FAN_PLACEMENTS: ReadonlySet<string> = new Set([
  "top",
  "bottom",
  "center",
  "front",
  "rear",
  "distributed",
]);
const VALID_FAN_AIRFLOWS: ReadonlySet<string> = new Set(["intake", "exhaust"]);
const VALID_HINGE_SIDES: ReadonlySet<string> = new Set(["left", "right", "split"]);
const VALID_HW_FACES: ReadonlySet<string> = new Set(["front", "rear", "both"]);
const VALID_SIDES: ReadonlySet<string> = new Set(["left", "right", "both", "top", "bottom"]);
const VALID_EXIT_DIRS: ReadonlySet<string> = new Set(["up", "down", "left", "right", "out"]);
const VALID_DRIVE_FORM_FACTORS: ReadonlySet<string> = new Set(["2.5", "3.5", "m.2"]);
const VALID_DRIVE_ORIENTATIONS: ReadonlySet<string> = new Set(["horizontal", "vertical"]);
const VALID_DRIVE_INTERFACES: ReadonlySet<string> = new Set(["sata", "sas", "nvme"]);
const VALID_CARD_FORM_FACTORS: ReadonlySet<string> = new Set(["pcie", "m.2", "mini-pcie"]);

function isBracketlessCardFormFactor(formFactor?: CardFormFactor): boolean {
  return formFactor === "m.2" || formFactor === "mini-pcie";
}
const VALID_PCIE_ORIENTATIONS: ReadonlySet<string> = new Set(["horizontal", "vertical"]);
const VALID_PCIE_LANES: ReadonlySet<number> = new Set([1, 2, 4, 8, 16]);
const VALID_DEVICE_ALIGNS: ReadonlySet<string> = new Set(["left", "center", "right"]);
const VALID_MOUNT_KIT_STYLES: ReadonlySet<string> = new Set(["rack-ears", "extended-ear", "shelf"]);
const VALID_MOUNT_KIT_EAR_SIDES: ReadonlySet<string> = new Set(["left", "right", "both"]);
const VALID_SHELF_MOUNT_STYLES: ReadonlySet<string> = new Set([
  "cantilever",
  "four-post",
  "sliding",
]);
const VALID_SHELF_SUPPORT_DIRECTIONS: ReadonlySet<string> = new Set(["below", "flush", "above"]);
const VALID_DRIVE_MEDIA: ReadonlySet<string> = new Set([
  "hdd",
  "ssd",
  "nvme",
  "sas",
  "sata",
  "empty",
]);
const VALID_HW_KINDS: ReadonlySet<string> = new Set([
  "brush-passthrough",
  "finger-duct",
  "d-ring",
  "vertical-duct",
  "pdu-0u",
  "velcro",
  "zip-tie",
  "lacing-bar",
  "slack-spool",
  "rails-cma",
  "lighting",
]);
const VALID_CONNECTORS: ReadonlySet<string> = new Set([
  "rj45",
  "sfp",
  "sfp+",
  "sfp28",
  "qsfp",
  "qsfp+",
  "qsfp28",
  "qsfp-dd",
  "lc",
  "sc",
  "hdmi",
  "vga",
  "usb-a",
  "usb-c",
  "sata",
  "mini-sas",
  "c8",
  "c13",
  "c14",
  "c19",
  "c20",
  "nema-5-15",
  "nema-5-20",
  "nema-l5-30",
  "usp-rps",
  "dc-barrel",
  "dc-terminal",
  "sma",
  "bnc",
  "micro-bnc",
  "din-1-0-2-3",
  "db9",
  "console",
  "displayport",
  "smpte-311m",
  "opticalcon",
  "xlr-3",
  "xlr-4",
  "xlr-5",
  "trs",
  "trs-3-5",
  "ts",
  "rca",
  "speakon",
  "db25",
  "phoenix",
  "ethercon",
  "powercon-20a",
  "powercon-true1",
  "other",
]);
const VALID_PORT_DIRECTIONS: ReadonlySet<string> = new Set(["input", "output", "bidirectional"]);
const VALID_PORT_GENDERS: ReadonlySet<string> = new Set(["male", "female"]);
const VALID_MODULE_BAY_KINDS: ReadonlySet<string> = new Set(["interface", "psu", "fan", "storage"]);

interface SourcePos {
  readonly line: number;
  readonly column: number;
}

interface ParseContext {
  readonly lineCounter: LineCounter;
  readonly diagnostics: Diagnostic[];
  readonly allowHttpsImages: boolean;
}

function posOf(ctx: ParseContext, node: unknown): SourcePos {
  if (isNode(node) && node.range) {
    const lc = ctx.lineCounter.linePos(node.range[0]);
    return { line: lc.line, column: lc.col };
  }
  return { line: 1, column: 1 };
}

function addError(ctx: ParseContext, code: string, message: string, node?: unknown): void {
  const pos = posOf(ctx, node);
  ctx.diagnostics.push({
    severity: "error",
    code,
    message,
    line: pos.line,
    column: pos.column,
  });
}

function addWarning(ctx: ParseContext, code: string, message: string, node?: unknown): void {
  const pos = posOf(ctx, node);
  ctx.diagnostics.push({
    severity: "warning",
    code,
    message,
    line: pos.line,
    column: pos.column,
  });
}

function scanAstSecurity(ctx: ParseContext, root: unknown): void {
  let aliasCount = 0;

  const visit = (node: unknown): void => {
    if (isAlias(node)) {
      aliasCount += 1;
      if (aliasCount > MAX_YAML_ALIAS_COUNT) {
        addError(
          ctx,
          "YAML_ALIAS_LIMIT",
          `YAML alias count exceeds maximum of ${MAX_YAML_ALIAS_COUNT}`,
          node,
        );
      }
      return;
    }
    if (isMap(node)) {
      for (const pair of node.items) {
        if (isPair(pair)) {
          if (isScalar(pair.key) && typeof pair.key.value === "string") {
            if (FORBIDDEN_KEYS.has(pair.key.value)) {
              addError(
                ctx,
                "FORBIDDEN_KEY",
                `Forbidden key '${pair.key.value}' is not allowed`,
                pair.key,
              );
            }
          }
          visit(pair.value);
        }
      }
      return;
    }
    if (isSeq(node)) {
      for (const item of node.items) {
        visit(item);
      }
    }
  };

  visit(root);
}

function getFieldNode(map: YAMLMap, keys: readonly string[]): Node | undefined {
  for (const pair of map.items) {
    if (isPair(pair) && isScalar(pair.key) && typeof pair.key.value === "string") {
      if (keys.includes(pair.key.value) && isNode(pair.value)) {
        return pair.value;
      }
    }
  }
  return undefined;
}

function readString(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
  required = false,
): { readonly value?: string; readonly node?: Node } {
  const node = getFieldNode(map, keys);
  if (!node) {
    if (required) {
      addError(ctx, "MISSING_FIELD", `Missing required field '${keys[0]}'`, map);
    }
    return {};
  }
  if (!isScalar(node) || typeof node.value !== "string") {
    addError(ctx, "INVALID_TYPE", `Field '${keys[0]}' must be a string`, node);
    return { node };
  }
  return { value: node.value, node };
}

function readNumber(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
  required = false,
): { readonly value?: number; readonly node?: Node } {
  const node = getFieldNode(map, keys);
  if (!node) {
    if (required) {
      addError(ctx, "MISSING_FIELD", `Missing required field '${keys[0]}'`, map);
    }
    return {};
  }
  if (!isScalar(node) || typeof node.value !== "number" || !Number.isFinite(node.value)) {
    addError(ctx, "INVALID_TYPE", `Field '${keys[0]}' must be a finite number`, node);
    return { node };
  }
  return { value: node.value, node };
}

function readBoolean(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
): { readonly value?: boolean; readonly node?: Node } {
  const node = getFieldNode(map, keys);
  if (!node) {
    return {};
  }
  if (!isScalar(node) || typeof node.value !== "boolean") {
    addError(ctx, "INVALID_TYPE", `Field '${keys[0]}' must be a boolean`, node);
    return { node };
  }
  return { value: node.value, node };
}

function validateOptionalColor(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
): string | undefined {
  const { value, node } = readString(ctx, map, keys);
  if (value === undefined) {
    return undefined;
  }
  if (!isValidColor(value)) {
    addError(ctx, "INVALID_COLOR", `Invalid color '${value}'`, node);
    return undefined;
  }
  return value;
}

function validateOptionalImageHref(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
): string | undefined {
  const { value, node } = readString(ctx, map, keys);
  if (value === undefined) {
    return undefined;
  }
  const check = validateImageHref(value, ctx.allowHttpsImages);
  if (!check.ok) {
    addError(ctx, "INVALID_IMAGE_HREF", check.reason, node);
    return undefined;
  }
  return check.value;
}

function readViewFace(ctx: ParseContext, map: YAMLMap, label: string): ViewFace {
  const faceField = readString(ctx, map, ["face"]);
  if (faceField.value === undefined) {
    return "front";
  }
  if (VALID_FACES.has(faceField.value)) {
    return faceField.value as ViewFace;
  }
  addError(ctx, "INVALID_FACE", `Invalid ${label} '${faceField.value}'`, faceField.node);
  return "front";
}

function readBoundedPositiveNumber(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
  max: number,
  errorCode: string,
): number | undefined {
  const field = readNumber(ctx, map, keys);
  if (field.value === undefined) {
    return undefined;
  }
  if (!isPositiveFiniteInRange(field.value, max)) {
    addError(
      ctx,
      errorCode,
      `Field '${keys[0]}' must be a finite number in (0, ${max}], got ${field.value}`,
      field.node,
    );
    return undefined;
  }
  return field.value;
}

function readBoundedNonNegativeNumber(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
  max: number,
  errorCode: string,
): number | undefined {
  const field = readNumber(ctx, map, keys);
  if (field.value === undefined) {
    return undefined;
  }
  if (!isNonNegativeFiniteInRange(field.value, max)) {
    addError(
      ctx,
      errorCode,
      `Field '${keys[0]}' must be a finite number in [0, ${max}], got ${field.value}`,
      field.node,
    );
    return undefined;
  }
  return field.value;
}

function parseSupportedCables(
  ctx: ParseContext,
  seqNode: Node | undefined,
): CableType[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'supportedCables' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length > CABLE_TYPES.length) {
    addError(
      ctx,
      "INVALID_SUPPORTED_CABLES",
      `Field 'supportedCables' exceeds maximum of ${CABLE_TYPES.length} entries`,
      seqNode,
    );
    return undefined;
  }
  const cables: CableType[] = [];
  const seen = new Set<string>();
  for (const item of seqNode.items) {
    if (!isScalar(item) || typeof item.value !== "string") {
      addError(ctx, "INVALID_CABLE_TYPE", "Each 'supportedCables' entry must be a string", item);
      continue;
    }
    if (!VALID_CABLE_TYPES.has(item.value)) {
      addError(ctx, "INVALID_CABLE_TYPE", `Invalid cable type '${item.value}'`, item);
      continue;
    }
    if (!seen.has(item.value)) {
      seen.add(item.value);
      cables.push(item.value as CableType);
    }
  }
  return cables;
}

function parseCableAdapter(
  ctx: ParseContext,
  node: Node | undefined,
  fieldName: string,
): CableAdapterSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "string") {
    const raw = node.value.trim();
    if (!isValidSafeLabel(raw, MAX_ADAPTER_LABEL_LEN)) {
      addError(
        ctx,
        "INVALID_ADAPTER",
        `Field '${fieldName}' must be 1..${MAX_ADAPTER_LABEL_LEN} safe characters`,
        node,
      );
      return undefined;
    }
    const parts = raw.toLowerCase().split("-to-");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      addError(
        ctx,
        "INVALID_ADAPTER",
        `Invalid adapter shorthand '${raw}'; expected '<from>-to-<to>' (e.g. 'usb-c-to-hdmi')`,
        node,
      );
      return undefined;
    }
    const [fromRaw, toRaw] = parts;
    if (!VALID_CONNECTORS.has(fromRaw) || !VALID_CONNECTORS.has(toRaw)) {
      addError(
        ctx,
        "INVALID_ADAPTER",
        `Invalid adapter connectors '${fromRaw}' -> '${toRaw}' in '${raw}'`,
        node,
      );
      return undefined;
    }
    return {
      from: fromRaw as PortConnector,
      to: toRaw as PortConnector,
    };
  }
  if (isMap(node)) {
    const fromField = readString(ctx, node, ["from"], true);
    const toField = readString(ctx, node, ["to"], true);
    let from: PortConnector | undefined;
    let to: PortConnector | undefined;
    if (fromField.value !== undefined) {
      if (VALID_CONNECTORS.has(fromField.value)) {
        from = fromField.value as PortConnector;
      } else {
        addError(
          ctx,
          "INVALID_CONNECTOR",
          `Invalid adapter 'from' connector '${fromField.value}'`,
          fromField.node,
        );
      }
    }
    if (toField.value !== undefined) {
      if (VALID_CONNECTORS.has(toField.value)) {
        to = toField.value as PortConnector;
      } else {
        addError(
          ctx,
          "INVALID_CONNECTOR",
          `Invalid adapter 'to' connector '${toField.value}'`,
          toField.node,
        );
      }
    }

    const labelField = readString(ctx, node, ["label"]);
    let label: string | undefined;
    if (labelField.value !== undefined) {
      if (isValidSafeLabel(labelField.value, MAX_ADAPTER_LABEL_LEN)) {
        label = labelField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_ADAPTER_LABEL",
          `Adapter label must be 1..${MAX_ADAPTER_LABEL_LEN} XML-safe characters without '<', '>', or control characters`,
          labelField.node,
        );
      }
    }

    const maxSpeedGbps = readBoundedPositiveNumber(
      ctx,
      node,
      ["maxSpeedGbps", "max_speed_gbps"],
      MAX_SPEED_GBPS,
      "INVALID_PERF_SPEC",
    );
    const maxBandwidthGbps = readBoundedPositiveNumber(
      ctx,
      node,
      ["maxBandwidthGbps", "max_bandwidth_gbps"],
      MAX_BANDWIDTH_GBPS,
      "INVALID_PERF_SPEC",
    );
    const maxPowerWatts = readBoundedPositiveNumber(
      ctx,
      node,
      ["maxPowerWatts", "max_power_watts"],
      MAX_POWER_WATTS,
      "INVALID_PERF_SPEC",
    );

    if (from !== undefined && to !== undefined) {
      return {
        from,
        to,
        ...(label !== undefined ? { label } : {}),
        ...(maxSpeedGbps !== undefined ? { maxSpeedGbps } : {}),
        ...(maxBandwidthGbps !== undefined ? { maxBandwidthGbps } : {}),
        ...(maxPowerWatts !== undefined ? { maxPowerWatts } : {}),
      };
    }
    return undefined;
  }

  addError(
    ctx,
    "INVALID_ADAPTER",
    `Field '${fieldName}' must be a '<from>-to-<to>' string or mapping`,
    node,
  );
  return undefined;
}

function parsePortCoords(ctx: ParseContext, seqNode: Node | undefined): PortCoord[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'ports' must be a sequence", seqNode);
    return undefined;
  }
  const ports: PortCoord[] = [];
  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Port entry must be a mapping", item);
      continue;
    }
    const portIdField = readString(ctx, item, ["portId", "port_id", "id", "name"], true);
    if (portIdField.value !== undefined && !isValidId(portIdField.value)) {
      addError(ctx, "INVALID_ID", `Invalid portId '${portIdField.value}'`, portIdField.node);
    }

    const face = readViewFace(ctx, item, "port face");

    const connField = readString(ctx, item, ["connector"]);
    let connector: PortConnector | undefined;
    if (connField.value !== undefined) {
      if (VALID_CONNECTORS.has(connField.value)) {
        connector = connField.value as PortConnector;
      } else {
        addError(
          ctx,
          "INVALID_CONNECTOR",
          `Invalid port connector '${connField.value}'`,
          connField.node,
        );
      }
    }

    const catField = readString(ctx, item, ["category"]);
    let category: CableCategory | undefined;
    if (catField.value !== undefined) {
      if (VALID_CATEGORIES.has(catField.value)) {
        category = catField.value as CableCategory;
      } else {
        addError(ctx, "INVALID_CATEGORY", `Invalid category '${catField.value}'`, catField.node);
      }
    }

    const dirField = readString(ctx, item, ["direction"]);
    let direction: PortDirection | undefined;
    if (dirField.value !== undefined) {
      if (VALID_PORT_DIRECTIONS.has(dirField.value)) {
        direction = dirField.value as PortDirection;
      } else {
        addError(
          ctx,
          "INVALID_PORT_DIRECTION",
          `Invalid port direction '${dirField.value}'; expected 'input', 'output', or 'bidirectional'`,
          dirField.node,
        );
      }
    }

    const genderField = readString(ctx, item, ["gender"]);
    let gender: PortGender | undefined;
    if (genderField.value !== undefined) {
      if (VALID_PORT_GENDERS.has(genderField.value)) {
        gender = genderField.value as PortGender;
      } else {
        addError(
          ctx,
          "INVALID_PORT_GENDER",
          `Invalid port gender '${genderField.value}'; expected 'male' or 'female'`,
          genderField.node,
        );
      }
    }

    const exitField = readString(ctx, item, ["exitDir", "exit_dir"]);
    let exitDir: ExitDirection | undefined;
    if (exitField.value !== undefined) {
      if (VALID_EXIT_DIRS.has(exitField.value)) {
        exitDir = exitField.value as ExitDirection;
      } else {
        addError(ctx, "INVALID_EXIT_DIR", `Invalid exitDir '${exitField.value}'`, exitField.node);
      }
    }

    const rotNode = getFieldNode(item, ["rotationDeg", "rotation_deg"]);
    let rotationDeg: PortRotationDeg | undefined;
    if (rotNode !== undefined) {
      if (
        isScalar(rotNode) &&
        typeof rotNode.value === "number" &&
        isValidPortRotationDeg(rotNode.value)
      ) {
        rotationDeg = rotNode.value;
      } else {
        addError(
          ctx,
          "INVALID_PORT_ROTATION",
          "Field 'rotationDeg' must be one of 0, 90, 180, or 270",
          rotNode,
        );
      }
    }

    const dxMm = readNumber(ctx, item, ["dxMm", "dx_mm"]).value;
    const dyMm = readNumber(ctx, item, ["dyMm", "dy_mm"]).value;
    const nx = readNumber(ctx, item, ["nx"]).value;
    const ny = readNumber(ctx, item, ["ny"]).value;
    const supportedCables = parseSupportedCables(
      ctx,
      getFieldNode(item, ["supportedCables", "supported_cables"]),
    );
    const maxSpeedGbps = readBoundedPositiveNumber(
      ctx,
      item,
      ["maxSpeedGbps", "max_speed_gbps"],
      MAX_SPEED_GBPS,
      "INVALID_PERF_SPEC",
    );
    const maxPowerWatts = readBoundedPositiveNumber(
      ctx,
      item,
      ["maxPowerWatts", "max_power_watts"],
      MAX_POWER_WATTS,
      "INVALID_PERF_SPEC",
    );
    const poeWatts = readBoundedPositiveNumber(
      ctx,
      item,
      ["poeWatts", "poe_watts"],
      MAX_POWER_WATTS,
      "INVALID_PERF_SPEC",
    );
    const maxBandwidthGbps = readBoundedPositiveNumber(
      ctx,
      item,
      ["maxBandwidthGbps", "max_bandwidth_gbps"],
      MAX_BANDWIDTH_GBPS,
      "INVALID_PERF_SPEC",
    );

    const outletBankField = readString(ctx, item, ["outletBank", "outlet_bank"]);
    let outletBank: string | undefined;
    if (outletBankField.value !== undefined) {
      if (isValidSafeLabel(outletBankField.value, MAX_OUTLET_BANK_LEN)) {
        outletBank = outletBankField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_OUTLET_BANK",
          `Field 'outletBank' must be 1..${MAX_OUTLET_BANK_LEN} XML-safe characters without '<', '>', or control characters`,
          outletBankField.node,
        );
      }
    }
    const switched = readBoolean(ctx, item, ["switched"]).value;
    const batteryBacked = readBoolean(ctx, item, ["batteryBacked", "battery_backed"]).value;
    const surgeProtected = readBoolean(ctx, item, ["surgeProtected", "surge_protected"]).value;

    const impedanceOhms = readBoundedPositiveNumber(
      ctx,
      item,
      ["impedanceOhms", "impedance_ohms"],
      MAX_IMPEDANCE_OHMS,
      "INVALID_AV_SPEC",
    );
    const sdiField = readString(ctx, item, ["sdiStandard", "sdi_standard"]);
    let sdiStandard: SdiStandard | undefined;
    if (sdiField.value !== undefined) {
      if (VALID_SDI_STANDARDS.has(sdiField.value)) {
        sdiStandard = sdiField.value as SdiStandard;
      } else {
        addError(ctx, "INVALID_AV_SPEC", `Invalid sdiStandard '${sdiField.value}'`, sdiField.node);
      }
    }
    const signalLevelField = readString(ctx, item, ["signalLevel", "signal_level"]);
    let signalLevel: AudioSignalLevel | undefined;
    if (signalLevelField.value !== undefined) {
      if (VALID_AUDIO_SIGNAL_LEVELS.has(signalLevelField.value)) {
        signalLevel = signalLevelField.value as AudioSignalLevel;
      } else {
        addError(
          ctx,
          "INVALID_AV_SPEC",
          `Invalid signalLevel '${signalLevelField.value}'`,
          signalLevelField.node,
        );
      }
    }
    const balanced = readBoolean(ctx, item, ["balanced"]).value;
    const phantomPower48v = readBoolean(ctx, item, ["phantomPower48v", "phantom_power_48v"]).value;
    const avProtoField = readString(ctx, item, ["avProtocol", "av_protocol"]);
    let avProtocol: AvProtocol | undefined;
    if (avProtoField.value !== undefined) {
      if (VALID_AV_PROTOCOLS.has(avProtoField.value)) {
        avProtocol = avProtoField.value as AvProtocol;
      } else {
        addError(
          ctx,
          "INVALID_AV_SPEC",
          `Invalid avProtocol '${avProtoField.value}'`,
          avProtoField.node,
        );
      }
    }
    const dmxUnivField = readNumber(ctx, item, ["dmxUniverse", "dmx_universe"]);
    let dmxUniverse: number | undefined;
    if (dmxUnivField.value !== undefined) {
      if (
        Number.isInteger(dmxUnivField.value) &&
        dmxUnivField.value >= 1 &&
        dmxUnivField.value <= MAX_DMX_UNIVERSE
      ) {
        dmxUniverse = dmxUnivField.value;
      } else {
        addError(
          ctx,
          "INVALID_AV_SPEC",
          `Field 'dmxUniverse' must be an integer between 1 and ${MAX_DMX_UNIVERSE}, got ${dmxUnivField.value}`,
          dmxUnivField.node,
        );
      }
    }

    if (portIdField.value !== undefined) {
      ports.push({
        portId: portIdField.value,
        face,
        ...(connector !== undefined ? { connector } : {}),
        ...(category !== undefined ? { category } : {}),
        ...(direction !== undefined ? { direction } : {}),
        ...(gender !== undefined ? { gender } : {}),
        ...(supportedCables !== undefined ? { supportedCables } : {}),
        ...(maxSpeedGbps !== undefined ? { maxSpeedGbps } : {}),
        ...(maxPowerWatts !== undefined ? { maxPowerWatts } : {}),
        ...(poeWatts !== undefined ? { poeWatts } : {}),
        ...(maxBandwidthGbps !== undefined ? { maxBandwidthGbps } : {}),
        ...(outletBank !== undefined ? { outletBank } : {}),
        ...(switched !== undefined ? { switched } : {}),
        ...(batteryBacked !== undefined ? { batteryBacked } : {}),
        ...(surgeProtected !== undefined ? { surgeProtected } : {}),
        ...(impedanceOhms !== undefined ? { impedanceOhms } : {}),
        ...(sdiStandard !== undefined ? { sdiStandard } : {}),
        ...(signalLevel !== undefined ? { signalLevel } : {}),
        ...(balanced !== undefined ? { balanced } : {}),
        ...(phantomPower48v !== undefined ? { phantomPower48v } : {}),
        ...(avProtocol !== undefined ? { avProtocol } : {}),
        ...(dmxUniverse !== undefined ? { dmxUniverse } : {}),
        ...(dxMm !== undefined ? { dxMm } : {}),
        ...(dyMm !== undefined ? { dyMm } : {}),
        ...(nx !== undefined ? { nx } : {}),
        ...(ny !== undefined ? { ny } : {}),
        ...(exitDir !== undefined ? { exitDir } : {}),
        ...(rotationDeg !== undefined ? { rotationDeg } : {}),
      });
    }
  }
  return ports;
}

function normalizePcieHeight(raw: string): PcieBracketHeight | undefined {
  if (raw === "full-height") {
    return "full-height";
  }
  if (raw === "low-profile" || raw === "half-height") {
    return "low-profile";
  }
  return undefined;
}

function readPcieSlotWidth(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
): PcieSlotWidth | undefined {
  const field = readNumber(ctx, map, keys);
  if (field.value === undefined) {
    return undefined;
  }
  if (!Number.isInteger(field.value) || field.value < 1 || field.value > 4) {
    addError(
      ctx,
      "INVALID_PCIE_SLOT_WIDTH",
      `Field '${keys[0]}' must be an integer between 1 and 4, got ${field.value}`,
      field.node,
    );
    return undefined;
  }
  return field.value as PcieSlotWidth;
}

function readPcieLanes(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
): number | undefined {
  const field = readNumber(ctx, map, keys);
  if (field.value === undefined) {
    return undefined;
  }
  if (
    !Number.isInteger(field.value) ||
    field.value < 1 ||
    field.value > MAX_PCIE_LANES ||
    !VALID_PCIE_LANES.has(field.value)
  ) {
    addError(
      ctx,
      "INVALID_PCIE_SPEC",
      `Field '${keys[0]}' must be one of 1, 2, 4, 8, 16, got ${field.value}`,
      field.node,
    );
    return undefined;
  }
  return field.value;
}

function readPcieGen(ctx: ParseContext, map: YAMLMap, keys: readonly string[]): number | undefined {
  const field = readNumber(ctx, map, keys);
  if (field.value === undefined) {
    return undefined;
  }
  if (!Number.isInteger(field.value) || field.value < 1 || field.value > MAX_PCIE_GEN) {
    addError(
      ctx,
      "INVALID_PCIE_SPEC",
      `Field '${keys[0]}' must be an integer between 1 and ${MAX_PCIE_GEN}, got ${field.value}`,
      field.node,
    );
    return undefined;
  }
  return field.value;
}

function parsePcieSlots(ctx: ParseContext, seqNode: Node | undefined): PcieSlotSpec[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'pcieSlots' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length > MAX_PCIE_SLOTS) {
    addError(
      ctx,
      "MAX_PCIE_SLOTS_EXCEEDED",
      `PCIe slot count (${seqNode.items.length}) exceeds maximum of ${MAX_PCIE_SLOTS}`,
      seqNode,
    );
    return undefined;
  }

  const slots: PcieSlotSpec[] = [];
  const seenIds = new Set<string>();

  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "PCIe slot entry must be a mapping", item);
      continue;
    }

    const idField = readString(ctx, item, ["id"], true);
    let idValid = false;
    if (idField.value !== undefined) {
      if (!isValidId(idField.value)) {
        addError(ctx, "INVALID_ID", `Invalid PCIe slot id '${idField.value}'`, idField.node);
      } else if (seenIds.has(idField.value)) {
        addError(ctx, "DUPLICATE_ID", `Duplicate PCIe slot id '${idField.value}'`, idField.node);
      } else {
        seenIds.add(idField.value);
        idValid = true;
      }
    }

    const formFactorField = readString(ctx, item, ["formFactor", "form_factor"]);
    let formFactor: CardFormFactor | undefined;
    let formFactorValid = true;
    if (formFactorField.value !== undefined) {
      if (VALID_CARD_FORM_FACTORS.has(formFactorField.value)) {
        formFactor = formFactorField.value as CardFormFactor;
      } else {
        formFactorValid = false;
        addError(
          ctx,
          "INVALID_CARD_FORM_FACTOR",
          `Invalid card formFactor '${formFactorField.value}'; expected 'pcie', 'm.2', or 'mini-pcie'`,
          formFactorField.node,
        );
      }
    }

    const isBracketless = isBracketlessCardFormFactor(formFactor);
    const heightField = readString(ctx, item, ["height"], !isBracketless);
    let height: PcieBracketHeight | undefined;
    if (heightField.value !== undefined) {
      height = normalizePcieHeight(heightField.value);
      if (!height) {
        addError(
          ctx,
          "INVALID_PCIE_HEIGHT",
          `Invalid PCIe bracket height '${heightField.value}'; expected 'full-height', 'low-profile', or 'half-height'`,
          heightField.node,
        );
      }
    }

    const orientField = readString(ctx, item, ["orientation"]);
    let orientation: PcieSlotOrientation | undefined;
    if (orientField.value !== undefined) {
      if (VALID_PCIE_ORIENTATIONS.has(orientField.value)) {
        orientation = orientField.value as PcieSlotOrientation;
      } else {
        addError(
          ctx,
          "INVALID_PCIE_ORIENTATION",
          `Invalid PCIe slot orientation '${orientField.value}'`,
          orientField.node,
        );
      }
    }

    const maxSlotWidth = readPcieSlotWidth(ctx, item, ["maxSlotWidth", "max_slot_width"]);
    const lanes = readPcieLanes(ctx, item, ["lanes"]);
    const pcieGen = readPcieGen(ctx, item, ["pcieGen", "pcie_gen"]);
    const maxPowerWatts = readBoundedPositiveNumber(
      ctx,
      item,
      ["maxPowerWatts", "max_power_watts"],
      MAX_POWER_WATTS,
      "INVALID_PERF_SPEC",
    );

    const faceField = readString(ctx, item, ["face"]);
    let face: ViewFace | undefined;
    if (faceField.value !== undefined) {
      if (VALID_FACES.has(faceField.value)) {
        face = faceField.value as ViewFace;
      } else {
        addError(
          ctx,
          "INVALID_FACE",
          `Invalid PCIe slot face '${faceField.value}'`,
          faceField.node,
        );
      }
    }

    const dxMm = readNumber(ctx, item, ["dxMm", "dx_mm"]).value;
    const dyMm = readNumber(ctx, item, ["dyMm", "dy_mm"]).value;
    const nx = readNumber(ctx, item, ["nx"]).value;
    const ny = readNumber(ctx, item, ["ny"]).value;

    if (
      idValid &&
      idField.value !== undefined &&
      formFactorValid &&
      (isBracketless || height !== undefined)
    ) {
      slots.push({
        id: idField.value,
        ...(formFactor !== undefined ? { formFactor } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(orientation !== undefined ? { orientation } : {}),
        ...(maxSlotWidth !== undefined ? { maxSlotWidth } : {}),
        ...(lanes !== undefined ? { lanes } : {}),
        ...(pcieGen !== undefined ? { pcieGen } : {}),
        ...(maxPowerWatts !== undefined ? { maxPowerWatts } : {}),
        ...(face !== undefined ? { face } : {}),
        ...(dxMm !== undefined ? { dxMm } : {}),
        ...(dyMm !== undefined ? { dyMm } : {}),
        ...(nx !== undefined ? { nx } : {}),
        ...(ny !== undefined ? { ny } : {}),
      });
    }
  }

  return slots;
}

function parseInstalledCards(
  ctx: ParseContext,
  seqNode: Node | undefined,
): InstalledCardSpec[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'cards' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length > MAX_INSTALLED_CARDS) {
    addError(
      ctx,
      "MAX_INSTALLED_CARDS_EXCEEDED",
      `Installed card count (${seqNode.items.length}) exceeds maximum of ${MAX_INSTALLED_CARDS}`,
      seqNode,
    );
    return undefined;
  }

  const cards: InstalledCardSpec[] = [];
  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Installed card entry must be a mapping", item);
      continue;
    }
    const pos = posOf(ctx, item);
    const slotField = readString(ctx, item, ["slot"], true);
    let slotValid = false;
    if (slotField.value !== undefined) {
      if (!isValidId(slotField.value)) {
        addError(ctx, "INVALID_ID", `Invalid card slot id '${slotField.value}'`, slotField.node);
      } else {
        slotValid = true;
      }
    }

    const slugField = readString(ctx, item, ["slug"]);
    let slug: string | undefined;
    if (slugField.value !== undefined) {
      if (isValidSlug(slugField.value)) {
        slug = slugField.value;
      } else {
        addError(ctx, "INVALID_SLUG", `Invalid card slug '${slugField.value}'`, slugField.node);
      }
    }

    const nameField = readString(ctx, item, ["name"]);
    let name: string | undefined;
    if (nameField.value !== undefined) {
      if (isValidSafeLabel(nameField.value, MAX_ADAPTER_LABEL_LEN)) {
        name = nameField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_CARD_NAME",
          `Card name must be 1..${MAX_ADAPTER_LABEL_LEN} XML-safe characters without '<', '>', or control characters`,
          nameField.node,
        );
      }
    }

    const formFactorField = readString(ctx, item, ["formFactor", "form_factor"]);
    let formFactor: CardFormFactor | undefined;
    if (formFactorField.value !== undefined) {
      if (VALID_CARD_FORM_FACTORS.has(formFactorField.value)) {
        formFactor = formFactorField.value as CardFormFactor;
      } else {
        addError(
          ctx,
          "INVALID_CARD_FORM_FACTOR",
          `Invalid card formFactor '${formFactorField.value}'; expected 'pcie', 'm.2', or 'mini-pcie'`,
          formFactorField.node,
        );
      }
    }

    const heightField = readString(ctx, item, ["height"]);
    let height: PcieBracketHeight | undefined;
    if (heightField.value !== undefined) {
      height = normalizePcieHeight(heightField.value);
      if (!height) {
        addError(
          ctx,
          "INVALID_PCIE_HEIGHT",
          `Invalid card bracket height '${heightField.value}'; expected 'full-height', 'low-profile', or 'half-height'`,
          heightField.node,
        );
      }
    }

    const slotWidth = readPcieSlotWidth(ctx, item, ["slotWidth", "slot_width"]);
    const lanes = readPcieLanes(ctx, item, ["lanes"]);
    const pcieGen = readPcieGen(ctx, item, ["pcieGen", "pcie_gen"]);
    const powerWatts = readBoundedPositiveNumber(
      ctx,
      item,
      ["powerWatts", "power_watts"],
      MAX_POWER_WATTS,
      "INVALID_PERF_SPEC",
    );
    const imageHref = validateOptionalImageHref(ctx, item, ["imageHref", "image_href", "image"]);
    const rearImageHref = validateOptionalImageHref(ctx, item, [
      "rearImageHref",
      "rear_image_href",
      "rearImage",
    ]);

    const portsNode = getFieldNode(item, ["ports"]);
    let ports: PortCoord[] | undefined;
    if (portsNode) {
      if (isSeq(portsNode) && portsNode.items.length > MAX_CARD_PORTS) {
        addError(
          ctx,
          "MAX_CARD_PORTS_EXCEEDED",
          `Card port count (${portsNode.items.length}) exceeds maximum of ${MAX_CARD_PORTS}`,
          portsNode,
        );
      } else {
        ports = parsePortCoords(ctx, portsNode);
      }
    }

    if (slotValid && slotField.value !== undefined) {
      cards.push({
        slot: slotField.value,
        ...(slug !== undefined ? { slug } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(formFactor !== undefined ? { formFactor } : {}),
        ...(height !== undefined ? { height } : {}),
        ...(slotWidth !== undefined ? { slotWidth } : {}),
        ...(lanes !== undefined ? { lanes } : {}),
        ...(pcieGen !== undefined ? { pcieGen } : {}),
        ...(powerWatts !== undefined ? { powerWatts } : {}),
        ...(imageHref !== undefined ? { imageHref } : {}),
        ...(rearImageHref !== undefined ? { rearImageHref } : {}),
        ...(ports !== undefined ? { ports } : {}),
        line: pos.line,
        column: pos.column,
      });
    }
  }

  return cards;
}

function parseSupportedDriveInterfaces(
  ctx: ParseContext,
  seqNode: Node | undefined,
): DriveInterface[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'supportedInterfaces' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length > VALID_DRIVE_INTERFACES.size) {
    addError(
      ctx,
      "INVALID_DRIVE_INTERFACE",
      `Field 'supportedInterfaces' exceeds maximum of ${VALID_DRIVE_INTERFACES.size} entries`,
      seqNode,
    );
    return undefined;
  }
  const interfaces: DriveInterface[] = [];
  const seen = new Set<string>();
  for (const item of seqNode.items) {
    if (!isScalar(item) || typeof item.value !== "string") {
      addError(
        ctx,
        "INVALID_DRIVE_INTERFACE",
        "Each 'supportedInterfaces' entry must be a string",
        item,
      );
      continue;
    }
    if (!VALID_DRIVE_INTERFACES.has(item.value)) {
      addError(
        ctx,
        "INVALID_DRIVE_INTERFACE",
        `Invalid drive interface '${item.value}'; expected 'sata', 'sas', or 'nvme'`,
        item,
      );
      continue;
    }
    if (!seen.has(item.value)) {
      seen.add(item.value);
      interfaces.push(item.value as DriveInterface);
    }
  }
  return interfaces;
}

function parseSlotDrive(
  ctx: ParseContext,
  node: Node | undefined,
): string | InlineDriveSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "string") {
    if (!isValidSlug(node.value)) {
      addError(ctx, "INVALID_SLUG", `Invalid drive slug '${node.value}'`, node);
      return undefined;
    }
    return node.value;
  }
  if (isMap(node)) {
    const slugField = readString(ctx, node, ["slug"]);
    let slug: string | undefined;
    if (slugField.value !== undefined) {
      if (isValidSlug(slugField.value)) {
        slug = slugField.value;
      } else {
        addError(ctx, "INVALID_SLUG", `Invalid drive slug '${slugField.value}'`, slugField.node);
      }
    }

    const nameField = readString(ctx, node, ["name"]);
    let name: string | undefined;
    if (nameField.value !== undefined) {
      if (isValidDriveBayText(nameField.value)) {
        name = nameField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_DRIVE_BAY_TEXT",
          "Drive name must be 1..64 XML-safe characters without '<', '>', or control characters",
          nameField.node,
        );
      }
    }

    const ffNode = getFieldNode(node, ["formFactor", "form_factor"]);
    let formFactor: DriveBayFormFactor | undefined;
    if (ffNode) {
      if (
        isScalar(ffNode) &&
        (typeof ffNode.value === "string" || typeof ffNode.value === "number")
      ) {
        const normalized = String(ffNode.value);
        if (VALID_DRIVE_FORM_FACTORS.has(normalized)) {
          formFactor = normalized as DriveBayFormFactor;
        } else {
          addError(
            ctx,
            "INVALID_DRIVE_FORM_FACTOR",
            `Invalid drive formFactor '${normalized}'; expected '2.5', '3.5', or 'm.2'`,
            ffNode,
          );
        }
      } else {
        addError(ctx, "INVALID_TYPE", "Field 'formFactor' must be '2.5', '3.5', or 'm.2'", ffNode);
      }
    }

    const ifaceField = readString(ctx, node, ["interface"]);
    let driveInterface: DriveInterface | undefined;
    if (ifaceField.value !== undefined) {
      if (VALID_DRIVE_INTERFACES.has(ifaceField.value)) {
        driveInterface = ifaceField.value as DriveInterface;
      } else {
        addError(
          ctx,
          "INVALID_DRIVE_INTERFACE",
          `Invalid drive interface '${ifaceField.value}'; expected 'sata', 'sas', or 'nvme'`,
          ifaceField.node,
        );
      }
    }

    const speedGbps = readBoundedPositiveNumber(
      ctx,
      node,
      ["speedGbps", "speed_gbps"],
      MAX_SPEED_GBPS,
      "INVALID_PERF_SPEC",
    );
    const pcieGen = readPcieGen(ctx, node, ["pcieGen", "pcie_gen"]);
    const pcieLanes = readPcieLanes(ctx, node, ["pcieLanes", "pcie_lanes"]);

    const adapterField = readString(ctx, node, ["adapter"]);
    let adapter: string | undefined;
    if (adapterField.value !== undefined) {
      if (isValidSlug(adapterField.value)) {
        adapter = adapterField.value;
      } else {
        addError(
          ctx,
          "INVALID_ADAPTER",
          `Invalid drive adapter '${adapterField.value}'`,
          adapterField.node,
        );
      }
    }

    return {
      ...(slug !== undefined ? { slug } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(formFactor !== undefined ? { formFactor } : {}),
      ...(driveInterface !== undefined ? { interface: driveInterface } : {}),
      ...(speedGbps !== undefined ? { speedGbps } : {}),
      ...(pcieGen !== undefined ? { pcieGen } : {}),
      ...(pcieLanes !== undefined ? { pcieLanes } : {}),
      ...(adapter !== undefined ? { adapter } : {}),
    };
  }

  addError(ctx, "INVALID_TYPE", "Field 'drive' must be a drive slug string or mapping", node);
  return undefined;
}

function parseDriveBaySlots(
  ctx: ParseContext,
  seqNode: Node | undefined,
  maxBayCount: number,
): DriveBaySlotSpec[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'slots' must be a sequence", seqNode);
    return undefined;
  }

  const slots: DriveBaySlotSpec[] = [];
  const seenBays = new Set<number>();

  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Drive bay slot entry must be a mapping", item);
      continue;
    }

    const bayField = readNumber(ctx, item, ["bay"], true);
    let bayValid = false;
    if (bayField.value !== undefined) {
      if (
        !Number.isInteger(bayField.value) ||
        bayField.value < 1 ||
        (maxBayCount >= 1 && bayField.value > maxBayCount)
      ) {
        addError(
          ctx,
          "INVALID_DRIVE_BAY_SLOT",
          `Drive bay number must be an integer between 1 and ${Math.max(1, maxBayCount)}, got ${bayField.value}`,
          bayField.node,
        );
      } else if (seenBays.has(bayField.value)) {
        addError(
          ctx,
          "DUPLICATE_DRIVE_BAY_SLOT",
          `Duplicate drive bay slot '${bayField.value}'`,
          bayField.node,
        );
      } else {
        seenBays.add(bayField.value);
        bayValid = true;
      }
    }

    const populated = readBoolean(ctx, item, ["populated"]).value;

    const mediaField = readString(ctx, item, ["media"]);
    let media: DriveMediaType | undefined;
    if (mediaField.value !== undefined) {
      if (VALID_DRIVE_MEDIA.has(mediaField.value)) {
        media = mediaField.value as DriveMediaType;
      } else {
        addError(
          ctx,
          "INVALID_DRIVE_MEDIA",
          `Invalid drive media '${mediaField.value}'`,
          mediaField.node,
        );
      }
    }

    const labelField = readString(ctx, item, ["label"]);
    let label: string | undefined;
    if (labelField.value !== undefined) {
      if (isValidDriveBayText(labelField.value)) {
        label = labelField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_DRIVE_BAY_TEXT",
          "Drive bay label must be 1..64 XML-safe characters without '<', '>', or control characters",
          labelField.node,
        );
      }
    }

    const capacityField = readString(ctx, item, ["capacity"]);
    let capacity: string | undefined;
    if (capacityField.value !== undefined) {
      if (isValidDriveBayText(capacityField.value)) {
        capacity = capacityField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_DRIVE_BAY_TEXT",
          "Drive bay capacity must be 1..64 XML-safe characters without '<', '>', or control characters",
          capacityField.node,
        );
      }
    }

    const pos = posOf(ctx, item);
    const drive = parseSlotDrive(ctx, getFieldNode(item, ["drive"]));
    const adapterField = readString(ctx, item, ["adapter"]);
    let adapter: string | undefined;
    if (adapterField.value !== undefined) {
      if (isValidSlug(adapterField.value)) {
        adapter = adapterField.value;
      } else {
        addError(
          ctx,
          "INVALID_ADAPTER",
          `Invalid drive adapter '${adapterField.value}'`,
          adapterField.node,
        );
      }
    }

    if (bayValid && bayField.value !== undefined) {
      slots.push({
        bay: bayField.value,
        ...(populated !== undefined ? { populated } : {}),
        ...(media !== undefined ? { media } : {}),
        ...(label !== undefined ? { label } : {}),
        ...(capacity !== undefined ? { capacity } : {}),
        ...(drive !== undefined ? { drive, line: pos.line, column: pos.column } : {}),
        ...(adapter !== undefined ? { adapter } : {}),
      });
    }
  }

  return slots;
}

function parseAcceptedDriveFormFactors(
  ctx: ParseContext,
  seqNode: Node | undefined,
): DriveBayFormFactor[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'acceptedFormFactors' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length === 0 || seqNode.items.length > VALID_DRIVE_FORM_FACTORS.size) {
    addError(
      ctx,
      "INVALID_DRIVE_FORM_FACTOR",
      `Field 'acceptedFormFactors' must contain 1..${VALID_DRIVE_FORM_FACTORS.size} entries`,
      seqNode,
    );
    return undefined;
  }
  const list: DriveBayFormFactor[] = [];
  const seen = new Set<string>();
  for (const item of seqNode.items) {
    if (!isScalar(item) || (typeof item.value !== "string" && typeof item.value !== "number")) {
      addError(
        ctx,
        "INVALID_DRIVE_FORM_FACTOR",
        "Each 'acceptedFormFactors' entry must be '2.5', '3.5', or 'm.2'",
        item,
      );
      continue;
    }
    const normalized = String(item.value);
    if (!VALID_DRIVE_FORM_FACTORS.has(normalized)) {
      addError(
        ctx,
        "INVALID_DRIVE_FORM_FACTOR",
        `Invalid drive formFactor '${normalized}'; expected '2.5', '3.5', or 'm.2'`,
        item,
      );
      continue;
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      list.push(normalized as DriveBayFormFactor);
    }
  }
  return list.length > 0 ? list : undefined;
}

function parseSingleDriveBayArray(ctx: ParseContext, node: YAMLMap): DriveBayArraySpec | undefined {
  // Accept string ("2.5" / "3.5" / "m.2") or numeric YAML scalar (2.5 / 3.5)
  const ffNode = getFieldNode(node, ["formFactor", "form_factor"]);
  let formFactor: DriveBayFormFactor | undefined;
  if (!ffNode) {
    addError(ctx, "MISSING_FIELD", "Missing required field 'formFactor'", node);
  } else if (
    isScalar(ffNode) &&
    (typeof ffNode.value === "string" || typeof ffNode.value === "number")
  ) {
    const normalized = String(ffNode.value);
    if (VALID_DRIVE_FORM_FACTORS.has(normalized)) {
      formFactor = normalized as DriveBayFormFactor;
    } else {
      addError(
        ctx,
        "INVALID_DRIVE_FORM_FACTOR",
        `Invalid drive bay formFactor '${normalized}'; expected '2.5', '3.5', or 'm.2'`,
        ffNode,
      );
    }
  } else {
    addError(ctx, "INVALID_TYPE", "Field 'formFactor' must be '2.5', '3.5', or 'm.2'", ffNode);
  }

  const acceptedFormFactors = parseAcceptedDriveFormFactors(
    ctx,
    getFieldNode(node, ["acceptedFormFactors", "accepted_form_factors"]),
  );

  const countField = readNumber(ctx, node, ["count"], true);
  let count: number | undefined;
  if (countField.value !== undefined) {
    if (
      !Number.isInteger(countField.value) ||
      countField.value < 1 ||
      countField.value > MAX_DRIVE_BAYS
    ) {
      addError(
        ctx,
        "INVALID_DRIVE_BAY_COUNT",
        `Drive bay count must be an integer between 1 and ${MAX_DRIVE_BAYS}, got ${countField.value}`,
        countField.node,
      );
    } else {
      count = countField.value;
    }
  }

  const rowsField = readNumber(ctx, node, ["rows"]);
  let rows: number | undefined;
  if (rowsField.value !== undefined) {
    if (!Number.isInteger(rowsField.value) || rowsField.value < 1) {
      addError(
        ctx,
        "INVALID_DRIVE_BAY_GRID",
        `Drive bay rows must be a positive integer, got ${rowsField.value}`,
        rowsField.node,
      );
    } else {
      rows = rowsField.value;
    }
  }

  const colsField = readNumber(ctx, node, ["cols"]);
  let cols: number | undefined;
  if (colsField.value !== undefined) {
    if (!Number.isInteger(colsField.value) || colsField.value < 1) {
      addError(
        ctx,
        "INVALID_DRIVE_BAY_GRID",
        `Drive bay cols must be a positive integer, got ${colsField.value}`,
        colsField.node,
      );
    } else {
      cols = colsField.value;
    }
  }

  const effectiveCount = count ?? countField.value ?? 0;
  if (
    rows !== undefined &&
    cols !== undefined &&
    effectiveCount > 0 &&
    rows * cols < effectiveCount
  ) {
    addError(
      ctx,
      "INVALID_DRIVE_BAY_GRID",
      `Drive bay grid (${rows}x${cols} = ${rows * cols}) is smaller than count (${effectiveCount})`,
      node,
    );
  }

  const orientField = readString(ctx, node, ["orientation"]);
  let orientation: DriveBayOrientation | undefined;
  if (orientField.value !== undefined) {
    if (VALID_DRIVE_ORIENTATIONS.has(orientField.value)) {
      orientation = orientField.value as DriveBayOrientation;
    } else {
      addError(
        ctx,
        "INVALID_DRIVE_BAY_ORIENTATION",
        `Invalid drive bay orientation '${orientField.value}'`,
        orientField.node,
      );
    }
  }

  const faceField = readString(ctx, node, ["face"]);
  let face: ViewFace | undefined;
  if (faceField.value !== undefined) {
    if (VALID_FACES.has(faceField.value)) {
      face = faceField.value as ViewFace;
    } else {
      addError(ctx, "INVALID_FACE", `Invalid drive bay face '${faceField.value}'`, faceField.node);
    }
  }

  const hotSwap = readBoolean(ctx, node, ["hotSwap", "hot_swap"]).value;
  const dxMm = readBoundedNonNegativeNumber(
    ctx,
    node,
    ["dxMm", "dx_mm"],
    CLEAR_OPENING_MM,
    "INVALID_DRIVE_BAY_BOUNDS",
  );
  const dyMm = readBoundedNonNegativeNumber(
    ctx,
    node,
    ["dyMm", "dy_mm"],
    MAX_MODULE_DIMENSION_MM,
    "INVALID_DRIVE_BAY_BOUNDS",
  );
  const widthMm = readBoundedPositiveNumber(
    ctx,
    node,
    ["widthMm", "width_mm"],
    CLEAR_OPENING_MM,
    "INVALID_DRIVE_BAY_BOUNDS",
  );
  const heightMm = readBoundedPositiveNumber(
    ctx,
    node,
    ["heightMm", "height_mm"],
    MAX_MODULE_DIMENSION_MM,
    "INVALID_DRIVE_BAY_BOUNDS",
  );

  const mediaField = readString(ctx, node, ["media"]);
  let media: DriveMediaType | undefined;
  if (mediaField.value !== undefined) {
    if (VALID_DRIVE_MEDIA.has(mediaField.value)) {
      media = mediaField.value as DriveMediaType;
    } else {
      addError(
        ctx,
        "INVALID_DRIVE_MEDIA",
        `Invalid drive media '${mediaField.value}'`,
        mediaField.node,
      );
    }
  }

  const supportedInterfaces = parseSupportedDriveInterfaces(
    ctx,
    getFieldNode(node, ["supportedInterfaces", "supported_interfaces"]),
  );
  const maxSpeedGbps = readBoundedPositiveNumber(
    ctx,
    node,
    ["maxSpeedGbps", "max_speed_gbps"],
    MAX_SPEED_GBPS,
    "INVALID_PERF_SPEC",
  );
  const pcieGen = readPcieGen(ctx, node, ["pcieGen", "pcie_gen"]);
  const pcieLanes = readPcieLanes(ctx, node, ["pcieLanes", "pcie_lanes"]);

  const slots = parseDriveBaySlots(ctx, getFieldNode(node, ["slots"]), count ?? MAX_DRIVE_BAYS);

  if (formFactor === undefined || count === undefined) {
    return undefined;
  }

  return {
    formFactor,
    ...(acceptedFormFactors !== undefined ? { acceptedFormFactors } : {}),
    count,
    ...(rows !== undefined ? { rows } : {}),
    ...(cols !== undefined ? { cols } : {}),
    ...(orientation !== undefined ? { orientation } : {}),
    ...(face !== undefined ? { face } : {}),
    ...(hotSwap !== undefined ? { hotSwap } : {}),
    ...(dxMm !== undefined ? { dxMm } : {}),
    ...(dyMm !== undefined ? { dyMm } : {}),
    ...(widthMm !== undefined ? { widthMm } : {}),
    ...(heightMm !== undefined ? { heightMm } : {}),
    ...(media !== undefined ? { media } : {}),
    ...(supportedInterfaces !== undefined ? { supportedInterfaces } : {}),
    ...(maxSpeedGbps !== undefined ? { maxSpeedGbps } : {}),
    ...(pcieGen !== undefined ? { pcieGen } : {}),
    ...(pcieLanes !== undefined ? { pcieLanes } : {}),
    ...(slots !== undefined ? { slots } : {}),
  };
}

function parseDriveBays(
  ctx: ParseContext,
  node: Node | undefined,
): DriveBayArraySpec | readonly DriveBayArraySpec[] | undefined {
  if (!node) {
    return undefined;
  }
  if (isMap(node)) {
    return parseSingleDriveBayArray(ctx, node);
  }
  if (isSeq(node)) {
    if (node.items.length === 0) {
      addError(ctx, "INVALID_DRIVE_BAYS", "Field 'driveBays' sequence must not be empty", node);
      return undefined;
    }
    if (node.items.length > MAX_DRIVE_BAY_ARRAYS) {
      addError(
        ctx,
        "MAX_DRIVE_BAY_ARRAYS_EXCEEDED",
        `Drive bay array count (${node.items.length}) exceeds maximum of ${MAX_DRIVE_BAY_ARRAYS}`,
        node,
      );
      return undefined;
    }
    const arrays: DriveBayArraySpec[] = [];
    for (const item of node.items) {
      if (!isMap(item)) {
        addError(ctx, "INVALID_TYPE", "Each 'driveBays' entry must be a mapping", item);
        continue;
      }
      const parsed = parseSingleDriveBayArray(ctx, item);
      if (parsed) {
        arrays.push(parsed);
      }
    }
    return arrays.length > 0 ? arrays : undefined;
  }
  addError(ctx, "INVALID_TYPE", "Field 'driveBays' must be a mapping or sequence", node);
  return undefined;
}

function parseMountKit(ctx: ParseContext, node: Node | undefined): DeviceMountKitSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "string") {
    const raw = node.value.trim();
    if (VALID_MOUNT_KIT_STYLES.has(raw)) {
      return { style: raw as DeviceMountKitStyle };
    }
    addError(
      ctx,
      "INVALID_MOUNT_KIT",
      `Invalid mountKit shorthand '${node.value}'; expected 'rack-ears', 'extended-ear', or 'shelf'`,
      node,
    );
    return undefined;
  }
  if (!isMap(node)) {
    addError(ctx, "INVALID_MOUNT_KIT", "Field 'mountKit' must be a string or mapping", node);
    return undefined;
  }

  const slugField = readString(ctx, node, ["slug"]);
  let slug: string | undefined;
  if (slugField.value !== undefined) {
    if (isValidSlug(slugField.value)) {
      slug = slugField.value;
    } else {
      addError(ctx, "INVALID_SLUG", `Invalid mountKit slug '${slugField.value}'`, slugField.node);
    }
  }

  const nameField = readString(ctx, node, ["name"]);
  let name: string | undefined;
  if (nameField.value !== undefined) {
    if (isValidSafeLabel(nameField.value)) {
      name = nameField.value.trim();
    } else {
      addError(
        ctx,
        "INVALID_MOUNT_KIT",
        "Field 'mountKit.name' must be 1..64 XML-safe characters without '<', '>', or control characters",
        nameField.node,
      );
    }
  }

  const styleField = readString(ctx, node, ["style"]);
  let style: DeviceMountKitStyle | undefined;
  if (styleField.value !== undefined) {
    if (VALID_MOUNT_KIT_STYLES.has(styleField.value)) {
      style = styleField.value as DeviceMountKitStyle;
    } else {
      addError(
        ctx,
        "INVALID_MOUNT_KIT",
        `Invalid mountKit style '${styleField.value}'; expected 'rack-ears', 'extended-ear', or 'shelf'`,
        styleField.node,
      );
    }
  }

  const spansFullWidth = readBoolean(ctx, node, ["spansFullWidth", "spans_full_width"]).value;

  const earSideField = readString(ctx, node, ["earSide", "ear_side"]);
  let earSide: DeviceMountKitEarSide | undefined;
  if (earSideField.value !== undefined) {
    if (VALID_MOUNT_KIT_EAR_SIDES.has(earSideField.value)) {
      earSide = earSideField.value as DeviceMountKitEarSide;
    } else {
      addError(
        ctx,
        "INVALID_MOUNT_KIT",
        `Invalid mountKit earSide '${earSideField.value}'; expected 'left', 'right', or 'both'`,
        earSideField.node,
      );
    }
  }

  return {
    ...(slug !== undefined ? { slug } : {}),
    ...(name !== undefined ? { name } : {}),
    ...(style !== undefined ? { style } : {}),
    ...(spansFullWidth !== undefined ? { spansFullWidth } : {}),
    ...(earSide !== undefined ? { earSide } : {}),
  };
}

function parseModuleBays(
  ctx: ParseContext,
  seqNode: Node | undefined,
): ModuleBaySpec[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'moduleBays' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length > MAX_MODULE_BAYS) {
    addError(
      ctx,
      "MAX_MODULE_BAYS_EXCEEDED",
      `Module bay count (${seqNode.items.length}) exceeds maximum of ${MAX_MODULE_BAYS}`,
      seqNode,
    );
    return undefined;
  }

  const bays: ModuleBaySpec[] = [];
  const seenIds = new Set<string>();

  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Module bay entry must be a mapping", item);
      continue;
    }

    const idField = readString(ctx, item, ["id"], true);
    let idValid = false;
    if (idField.value !== undefined) {
      if (!isValidId(idField.value)) {
        addError(ctx, "INVALID_ID", `Invalid module bay id '${idField.value}'`, idField.node);
      } else if (seenIds.has(idField.value)) {
        addError(ctx, "DUPLICATE_ID", `Duplicate module bay id '${idField.value}'`, idField.node);
      } else {
        seenIds.add(idField.value);
        idValid = true;
      }
    }

    const widthField = readNumber(ctx, item, ["widthMm", "width_mm"], true);
    let widthMm: number | undefined;
    if (widthField.value !== undefined) {
      if (isPositiveFiniteInRange(widthField.value, CLEAR_OPENING_MM)) {
        widthMm = widthField.value;
      } else {
        addError(
          ctx,
          "INVALID_MODULE_BAY_WIDTH",
          `Module bay widthMm must be in (0, ${CLEAR_OPENING_MM}], got ${widthField.value}`,
          widthField.node,
        );
      }
    }

    const heightMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["heightMm", "height_mm"],
      MAX_MODULE_DIMENSION_MM,
      "INVALID_MODULE_BAY_HEIGHT",
    );

    const maxBaySpanField = readNumber(ctx, item, ["maxBaySpan", "max_bay_span"]);
    let maxBaySpan: number | undefined;
    if (maxBaySpanField.value !== undefined) {
      if (
        Number.isInteger(maxBaySpanField.value) &&
        maxBaySpanField.value >= 1 &&
        maxBaySpanField.value <= MAX_MODULE_BAY_SPAN
      ) {
        maxBaySpan = maxBaySpanField.value;
      } else {
        addError(
          ctx,
          "INVALID_MODULE_BAY_SPAN",
          `Module bay maxBaySpan must be an integer in 1..${MAX_MODULE_BAY_SPAN}, got ${maxBaySpanField.value}`,
          maxBaySpanField.node,
        );
      }
    }

    const ffNode = getFieldNode(item, ["acceptedFormFactors", "accepted_form_factors"]);
    let acceptedFormFactors: string[] | undefined;
    if (ffNode) {
      if (!isSeq(ffNode)) {
        addError(ctx, "INVALID_TYPE", "Field 'acceptedFormFactors' must be a sequence", ffNode);
      } else if (ffNode.items.length > MAX_MODULE_FORM_FACTORS) {
        addError(
          ctx,
          "INVALID_MODULE_FORM_FACTOR",
          `Field 'acceptedFormFactors' exceeds maximum of ${MAX_MODULE_FORM_FACTORS} entries`,
          ffNode,
        );
      } else {
        const list: string[] = [];
        const seenFf = new Set<string>();
        for (const ffItem of ffNode.items) {
          if (!isScalar(ffItem) || typeof ffItem.value !== "string" || !isValidSlug(ffItem.value)) {
            addError(
              ctx,
              "INVALID_MODULE_FORM_FACTOR",
              "Each 'acceptedFormFactors' entry must be a valid form-factor slug",
              ffItem,
            );
            continue;
          }
          if (!seenFf.has(ffItem.value)) {
            seenFf.add(ffItem.value);
            list.push(ffItem.value);
          }
        }
        acceptedFormFactors = list;
      }
    }

    const faceField = readString(ctx, item, ["face"]);
    let face: ModuleBayFace | undefined;
    if (faceField.value !== undefined) {
      if (VALID_HW_FACES.has(faceField.value)) {
        face = faceField.value as ModuleBayFace;
      } else {
        addError(
          ctx,
          "INVALID_FACE",
          `Invalid module bay face '${faceField.value}'`,
          faceField.node,
        );
      }
    }

    const bayKindField = readString(ctx, item, ["bayKind", "bay_kind"]);
    let bayKind: ModuleBayKind | undefined;
    if (bayKindField.value !== undefined) {
      if (VALID_MODULE_BAY_KINDS.has(bayKindField.value)) {
        bayKind = bayKindField.value as ModuleBayKind;
      } else {
        addError(
          ctx,
          "INVALID_MODULE_BAY_KIND",
          `Invalid module bay kind '${bayKindField.value}'; expected 'interface', 'psu', 'fan', or 'storage'`,
          bayKindField.node,
        );
      }
    }

    const hotSwappable = readBoolean(ctx, item, ["hotSwappable", "hot_swappable"]).value;

    const dxField = readNumber(ctx, item, ["dxMm", "dx_mm"]);
    let dxMm: number | undefined;
    if (dxField.value !== undefined) {
      if (dxField.value >= 0 && dxField.value <= CLEAR_OPENING_MM) {
        dxMm = dxField.value;
      } else {
        addError(
          ctx,
          "INVALID_MODULE_BAY_OFFSET",
          `Module bay dxMm must be in [0, ${CLEAR_OPENING_MM}], got ${dxField.value}`,
          dxField.node,
        );
      }
    }

    const dyField = readNumber(ctx, item, ["dyMm", "dy_mm"]);
    let dyMm: number | undefined;
    if (dyField.value !== undefined) {
      if (dyField.value >= 0 && dyField.value <= MAX_MODULE_DIMENSION_MM) {
        dyMm = dyField.value;
      } else {
        addError(
          ctx,
          "INVALID_MODULE_BAY_OFFSET",
          `Module bay dyMm must be in [0, ${MAX_MODULE_DIMENSION_MM}], got ${dyField.value}`,
          dyField.node,
        );
      }
    }

    if (idValid && idField.value !== undefined && widthMm !== undefined) {
      bays.push({
        id: idField.value,
        widthMm,
        ...(heightMm !== undefined ? { heightMm } : {}),
        ...(maxBaySpan !== undefined ? { maxBaySpan } : {}),
        ...(acceptedFormFactors !== undefined ? { acceptedFormFactors } : {}),
        ...(face !== undefined ? { face } : {}),
        ...(bayKind !== undefined ? { bayKind } : {}),
        ...(hotSwappable !== undefined ? { hotSwappable } : {}),
        ...(dxMm !== undefined ? { dxMm } : {}),
        ...(dyMm !== undefined ? { dyMm } : {}),
      });
    }
  }

  return bays;
}

const MAX_MODULE_BAY_RANGE_LEN = 130;
const MODULE_BAY_PREFIX_PATTERN = /^[a-zA-Z0-9_-]*$/;

interface ParsedModuleBayRange {
  readonly prefix: string;
  readonly start: number;
  readonly end: number;
  readonly padWidth: number;
  readonly count: number;
}

function splitBayRangePart(
  part: string,
): { readonly prefix: string; readonly digits: string } | undefined {
  let digitStart = part.length;
  while (digitStart > 0) {
    const code = part.charCodeAt(digitStart - 1);
    if (code < 48 || code > 57) {
      break;
    }
    digitStart--;
  }
  if (digitStart === part.length) {
    return undefined;
  }
  const prefix = part.slice(0, digitStart);
  if (!MODULE_BAY_PREFIX_PATTERN.test(prefix)) {
    return undefined;
  }
  return { prefix, digits: part.slice(digitStart) };
}

function parseModuleBayRange(raw: string): ParsedModuleBayRange | undefined {
  if (raw.length > MAX_MODULE_BAY_RANGE_LEN) {
    return undefined;
  }
  const sep = raw.indexOf("..");
  if (sep === -1 || raw.indexOf("..", sep + 2) !== -1) {
    return undefined;
  }
  const left = splitBayRangePart(raw.slice(0, sep));
  const right = splitBayRangePart(raw.slice(sep + 2));
  if (!left || !right) {
    return undefined;
  }
  if (right.prefix !== "" && right.prefix !== left.prefix) {
    return undefined;
  }
  const start = Number(left.digits);
  const end = Number(right.digits);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
    return undefined;
  }
  const count = end - start + 1;
  if (!Number.isSafeInteger(count) || count <= 0) {
    return undefined;
  }
  const padWidth = left.digits.length > 1 && left.digits.startsWith("0") ? left.digits.length : 0;
  return { prefix: left.prefix, start, end, padWidth, count };
}

function parseInstalledModules(
  ctx: ParseContext,
  seqNode: Node | undefined,
): InstalledModuleSpec[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'modules' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length > MAX_INSTALLED_MODULES) {
    addError(
      ctx,
      "MAX_INSTALLED_MODULES_EXCEEDED",
      `Installed module count (${seqNode.items.length}) exceeds maximum of ${MAX_INSTALLED_MODULES}`,
      seqNode,
    );
    return undefined;
  }

  const modules: InstalledModuleSpec[] = [];
  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Installed module entry must be a mapping", item);
      continue;
    }
    const pos = posOf(ctx, item);
    const bayNode = getFieldNode(item, ["bay"]);
    const baysNode = getFieldNode(item, ["bays"]);
    let bayField: { readonly value?: string; readonly node?: Node } = {};
    let singleBay: string | undefined;
    let bayRange: ParsedModuleBayRange | undefined;

    if (bayNode && baysNode) {
      addError(
        ctx,
        "INVALID_MODULE_BAY_RANGE",
        "Installed module entry cannot specify both 'bay' and 'bays'",
        baysNode,
      );
    } else {
      bayField = readString(ctx, item, baysNode ? ["bays"] : ["bay"], true);
      if (bayField.value !== undefined) {
        if (bayField.value.includes("..")) {
          bayRange = parseModuleBayRange(bayField.value);
          if (!bayRange) {
            addError(
              ctx,
              "INVALID_MODULE_BAY_RANGE",
              `Invalid module bay range '${bayField.value}'`,
              bayField.node,
            );
          }
        } else if (!isValidId(bayField.value)) {
          addError(ctx, "INVALID_ID", `Invalid module bay '${bayField.value}'`, bayField.node);
        } else {
          singleBay = bayField.value;
        }
      }
    }

    const slugField = readString(ctx, item, ["slug"]);
    let slug: string | undefined;
    if (slugField.value !== undefined) {
      if (isValidSlug(slugField.value)) {
        slug = slugField.value;
      } else {
        addError(ctx, "INVALID_SLUG", `Invalid module slug '${slugField.value}'`, slugField.node);
      }
    }

    const nameField = readString(ctx, item, ["name"]);
    let name: string | undefined;
    if (nameField.value !== undefined) {
      if (isValidSafeLabel(nameField.value)) {
        name = nameField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_MODULE_NAME",
          "Module name must be 1..64 XML-safe characters without '<', '>', or control characters",
          nameField.node,
        );
      }
    }

    const widthMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["widthMm", "width_mm"],
      MAX_MODULE_DIMENSION_MM,
      "INVALID_MODULE_SIZE",
    );
    const heightMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["heightMm", "height_mm"],
      MAX_MODULE_DIMENSION_MM,
      "INVALID_MODULE_SIZE",
    );

    const baySpanField = readNumber(ctx, item, ["baySpan", "bay_span"]);
    let baySpan: number | undefined;
    if (baySpanField.value !== undefined) {
      if (
        Number.isInteger(baySpanField.value) &&
        baySpanField.value >= 1 &&
        baySpanField.value <= MAX_MODULE_BAY_SPAN
      ) {
        baySpan = baySpanField.value;
      } else {
        addError(
          ctx,
          "INVALID_MODULE_BAY_SPAN",
          `Module baySpan must be an integer in 1..${MAX_MODULE_BAY_SPAN}, got ${baySpanField.value}`,
          baySpanField.node,
        );
      }
    }

    const formFactorField = readString(ctx, item, ["formFactor", "form_factor"]);
    let formFactor: string | undefined;
    if (formFactorField.value !== undefined) {
      if (isValidSlug(formFactorField.value)) {
        formFactor = formFactorField.value;
      } else {
        addError(
          ctx,
          "INVALID_MODULE_FORM_FACTOR",
          `Invalid module formFactor '${formFactorField.value}'`,
          formFactorField.node,
        );
      }
    }

    const imageHref = validateOptionalImageHref(ctx, item, ["imageHref", "image_href", "image"]);
    const rearImageHref = validateOptionalImageHref(ctx, item, [
      "rearImageHref",
      "rear_image_href",
      "rearImage",
    ]);

    const portsNode = getFieldNode(item, ["ports"]);
    let ports: PortCoord[] | undefined;
    if (portsNode) {
      if (isSeq(portsNode) && portsNode.items.length > MAX_MODULE_PORTS) {
        addError(
          ctx,
          "MAX_MODULE_PORTS_EXCEEDED",
          `Module port count (${portsNode.items.length}) exceeds maximum of ${MAX_MODULE_PORTS}`,
          portsNode,
        );
      } else {
        ports = parsePortCoords(ctx, portsNode);
      }
    }

    const sharedFields = {
      ...(slug !== undefined ? { slug } : {}),
      ...(name !== undefined ? { name } : {}),
      ...(widthMm !== undefined ? { widthMm } : {}),
      ...(heightMm !== undefined ? { heightMm } : {}),
      ...(baySpan !== undefined ? { baySpan } : {}),
      ...(formFactor !== undefined ? { formFactor } : {}),
      ...(imageHref !== undefined ? { imageHref } : {}),
      ...(rearImageHref !== undefined ? { rearImageHref } : {}),
      ...(ports !== undefined ? { ports } : {}),
      line: pos.line,
      column: pos.column,
    };

    if (bayRange !== undefined) {
      if (baySpan !== undefined && baySpan > 1) {
        addError(
          ctx,
          "INVALID_MODULE_BAY_RANGE",
          "Module bay range cannot be combined with baySpan > 1",
          baySpanField.node,
        );
      } else if (modules.length + bayRange.count > MAX_INSTALLED_MODULES) {
        addError(
          ctx,
          "MAX_INSTALLED_MODULES_EXCEEDED",
          `Installed module count (${modules.length + bayRange.count}) exceeds maximum of ${MAX_INSTALLED_MODULES}`,
          bayField.node,
        );
      } else {
        const expandedBayIds: string[] = [];
        let allIdsValid = true;
        for (let n = bayRange.start; n <= bayRange.end; n++) {
          const suffix =
            bayRange.padWidth > 0 ? String(n).padStart(bayRange.padWidth, "0") : String(n);
          const bayId = `${bayRange.prefix}${suffix}`;
          if (!isValidId(bayId)) {
            addError(
              ctx,
              "INVALID_MODULE_BAY_RANGE",
              `Module bay range '${bayField.value}' produced invalid bay ID '${bayId}'`,
              bayField.node,
            );
            allIdsValid = false;
            break;
          }
          expandedBayIds.push(bayId);
        }
        if (allIdsValid) {
          for (const bayId of expandedBayIds) {
            modules.push({ bay: bayId, ...sharedFields });
          }
        }
      }
    } else if (singleBay !== undefined) {
      if (modules.length + 1 > MAX_INSTALLED_MODULES) {
        addError(
          ctx,
          "MAX_INSTALLED_MODULES_EXCEEDED",
          `Installed module count (${modules.length + 1}) exceeds maximum of ${MAX_INSTALLED_MODULES}`,
          bayField.node,
        );
      } else {
        modules.push({ bay: singleBay, ...sharedFields });
      }
    }
  }

  return modules;
}

function parseShelf(ctx: ParseContext, node: Node | undefined): RackShelfSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (!isMap(node)) {
    addError(ctx, "INVALID_TYPE", "Field 'shelf' must be a mapping", node);
    return undefined;
  }

  const mountStyleField = readString(ctx, node, ["mountStyle", "mount_style"]);
  let mountStyle: RackShelfMountStyle | undefined;
  if (mountStyleField.value !== undefined) {
    if (VALID_SHELF_MOUNT_STYLES.has(mountStyleField.value)) {
      mountStyle = mountStyleField.value as RackShelfMountStyle;
    } else {
      addError(
        ctx,
        "INVALID_SHELF_SPEC",
        `Invalid shelf mountStyle '${mountStyleField.value}'; expected 'cantilever', 'four-post', or 'sliding'`,
        mountStyleField.node,
      );
    }
  }

  const supportDirField = readString(ctx, node, ["supportDirection", "support_direction"]);
  let supportDirection: RackShelfSupportDirection | undefined;
  if (supportDirField.value !== undefined) {
    if (VALID_SHELF_SUPPORT_DIRECTIONS.has(supportDirField.value)) {
      supportDirection = supportDirField.value as RackShelfSupportDirection;
    } else {
      addError(
        ctx,
        "INVALID_SHELF_SPEC",
        `Invalid shelf supportDirection '${supportDirField.value}'; expected 'below', 'flush', or 'above'`,
        supportDirField.node,
      );
    }
  }

  const supportUField = readNumber(ctx, node, ["supportU", "support_u"]);
  let supportU: number | undefined;
  if (supportUField.value !== undefined) {
    if (
      Number.isInteger(supportUField.value) &&
      supportUField.value >= 1 &&
      supportUField.value <= MAX_SHELF_CLEARANCE_U
    ) {
      supportU = supportUField.value;
    } else {
      addError(
        ctx,
        "INVALID_SHELF_SPEC",
        `Shelf supportU must be an integer in 1..${MAX_SHELF_CLEARANCE_U}, got ${supportUField.value}`,
        supportUField.node,
      );
    }
  }

  const deckThicknessMm = readBoundedPositiveNumber(
    ctx,
    node,
    ["deckThicknessMm", "deck_thickness_mm"],
    MAX_SHELF_DECK_THICKNESS_MM,
    "INVALID_SHELF_SPEC",
  );

  const usableWidthMm = readBoundedPositiveNumber(
    ctx,
    node,
    ["usableWidthMm", "usable_width_mm"],
    CLEAR_OPENING_MM,
    "INVALID_SHELF_SPEC",
  );

  const clearanceUField = readNumber(ctx, node, ["clearanceU", "clearance_u"]);
  let clearanceU: number | undefined;
  if (clearanceUField.value !== undefined) {
    if (
      Number.isInteger(clearanceUField.value) &&
      clearanceUField.value >= 1 &&
      clearanceUField.value <= MAX_SHELF_CLEARANCE_U
    ) {
      clearanceU = clearanceUField.value;
    } else {
      addError(
        ctx,
        "INVALID_SHELF_SPEC",
        `Shelf clearanceU must be an integer in 1..${MAX_SHELF_CLEARANCE_U}, got ${clearanceUField.value}`,
        clearanceUField.node,
      );
    }
  }

  const maxLoadKg = readBoundedPositiveNumber(
    ctx,
    node,
    ["maxLoadKg", "max_load_kg"],
    MAX_SHELF_LOAD_KG,
    "INVALID_SHELF_SPEC",
  );

  return {
    ...(mountStyle !== undefined ? { mountStyle } : {}),
    ...(supportDirection !== undefined ? { supportDirection } : {}),
    ...(supportU !== undefined ? { supportU } : {}),
    ...(deckThicknessMm !== undefined ? { deckThicknessMm } : {}),
    ...(usableWidthMm !== undefined ? { usableWidthMm } : {}),
    ...(clearanceU !== undefined ? { clearanceU } : {}),
    ...(maxLoadKg !== undefined ? { maxLoadKg } : {}),
  };
}

function parseShelfItems(
  ctx: ParseContext,
  seqNode: Node | undefined,
): ShelfItemSpec[] | undefined {
  if (!seqNode) {
    return undefined;
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'shelfItems' must be a sequence", seqNode);
    return undefined;
  }
  if (seqNode.items.length > MAX_SHELF_ITEMS) {
    addError(
      ctx,
      "MAX_SHELF_ITEMS_EXCEEDED",
      `Shelf item count (${seqNode.items.length}) exceeds maximum of ${MAX_SHELF_ITEMS}`,
      seqNode,
    );
    return undefined;
  }

  const items: ShelfItemSpec[] = [];
  const seenIds = new Set<string>();

  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Shelf item entry must be a mapping", item);
      continue;
    }
    const pos = posOf(ctx, item);
    const idField = readString(ctx, item, ["id"], true);
    let idValid = false;
    if (idField.value !== undefined) {
      if (!isValidId(idField.value)) {
        addError(ctx, "INVALID_ID", `Invalid shelf item id '${idField.value}'`, idField.node);
      } else if (seenIds.has(idField.value)) {
        addError(ctx, "DUPLICATE_ID", `Duplicate shelf item id '${idField.value}'`, idField.node);
      } else {
        seenIds.add(idField.value);
        idValid = true;
      }
    }

    const slugField = readString(ctx, item, ["slug"]);
    let slug: string | undefined;
    if (slugField.value !== undefined) {
      if (isValidSlug(slugField.value)) {
        slug = slugField.value;
      } else {
        addError(
          ctx,
          "INVALID_SLUG",
          `Invalid shelf item slug '${slugField.value}'`,
          slugField.node,
        );
      }
    }

    const manufacturerField = readString(ctx, item, ["manufacturer"]);
    let manufacturer: string | undefined;
    if (manufacturerField.value !== undefined) {
      if (isValidSafeLabel(manufacturerField.value)) {
        manufacturer = manufacturerField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_SHELF_ITEM_NAME",
          "Shelf item manufacturer must be 1..64 XML-safe characters without '<', '>', or control characters",
          manufacturerField.node,
        );
      }
    }

    const nameField = readString(ctx, item, ["name"]);
    let name: string | undefined;
    if (nameField.value !== undefined) {
      if (isValidSafeLabel(nameField.value)) {
        name = nameField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_SHELF_ITEM_NAME",
          "Shelf item name must be 1..64 XML-safe characters without '<', '>', or control characters",
          nameField.node,
        );
      }
    }

    const widthMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["widthMm", "width_mm"],
      MAX_SHELF_ITEM_DIMENSION_MM,
      "INVALID_SHELF_ITEM_SIZE",
    );
    const heightMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["heightMm", "height_mm"],
      MAX_SHELF_ITEM_DIMENSION_MM,
      "INVALID_SHELF_ITEM_SIZE",
    );
    const depthMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["depthMm", "depth_mm"],
      MAX_SHELF_ITEM_DIMENSION_MM,
      "INVALID_SHELF_ITEM_SIZE",
    );
    const weightKg = readBoundedPositiveNumber(
      ctx,
      item,
      ["weightKg", "weight_kg"],
      MAX_SHELF_LOAD_KG,
      "INVALID_SHELF_ITEM_WEIGHT",
    );

    const alignField = readString(ctx, item, ["align"]);
    let align: DeviceHorizontalAlign | undefined;
    if (alignField.value !== undefined) {
      if (VALID_DEVICE_ALIGNS.has(alignField.value)) {
        align = alignField.value as DeviceHorizontalAlign;
      } else {
        addError(
          ctx,
          "INVALID_DEVICE_ALIGN",
          `Invalid shelf item align '${alignField.value}'; expected 'left', 'center', or 'right'`,
          alignField.node,
        );
      }
    }

    const xOffsetField = readNumber(ctx, item, ["xOffsetMm", "x_offset_mm"]);
    let xOffsetMm: number | undefined;
    if (xOffsetField.value !== undefined) {
      if (xOffsetField.value >= 0 && xOffsetField.value <= CLEAR_OPENING_MM) {
        xOffsetMm = xOffsetField.value;
      } else {
        addError(
          ctx,
          "INVALID_SHELF_ITEM_OFFSET",
          `Shelf item xOffsetMm must be in [0, ${CLEAR_OPENING_MM}], got ${xOffsetField.value}`,
          xOffsetField.node,
        );
      }
    }

    const faceField = readString(ctx, item, ["face"]);
    let face: ViewFace | undefined;
    if (faceField.value !== undefined) {
      if (VALID_FACES.has(faceField.value)) {
        face = faceField.value as ViewFace;
      } else {
        addError(
          ctx,
          "INVALID_FACE",
          `Invalid shelf item face '${faceField.value}'`,
          faceField.node,
        );
      }
    }

    const imageHref = validateOptionalImageHref(ctx, item, ["imageHref", "image_href", "image"]);
    const rearImageHref = validateOptionalImageHref(ctx, item, [
      "rearImageHref",
      "rear_image_href",
      "rearImage",
    ]);

    const driveBays = parseDriveBays(ctx, getFieldNode(item, ["driveBays", "drive_bays"]));
    const power = parseDevicePower(ctx, getFieldNode(item, ["power"]));

    const portsNode = getFieldNode(item, ["ports"]);
    let ports: PortCoord[] | undefined;
    if (portsNode) {
      if (isSeq(portsNode) && portsNode.items.length > MAX_SHELF_ITEM_PORTS) {
        addError(
          ctx,
          "MAX_SHELF_ITEM_PORTS_EXCEEDED",
          `Shelf item port count (${portsNode.items.length}) exceeds maximum of ${MAX_SHELF_ITEM_PORTS}`,
          portsNode,
        );
      } else {
        ports = parsePortCoords(ctx, portsNode);
      }
    }

    if (idValid && idField.value !== undefined) {
      items.push({
        id: idField.value,
        ...(slug !== undefined ? { slug } : {}),
        ...(manufacturer !== undefined ? { manufacturer } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(widthMm !== undefined ? { widthMm } : {}),
        ...(heightMm !== undefined ? { heightMm } : {}),
        ...(depthMm !== undefined ? { depthMm } : {}),
        ...(weightKg !== undefined ? { weightKg } : {}),
        ...(align !== undefined ? { align } : {}),
        ...(xOffsetMm !== undefined ? { xOffsetMm } : {}),
        ...(face !== undefined ? { face } : {}),
        ...(imageHref !== undefined ? { imageHref } : {}),
        ...(rearImageHref !== undefined ? { rearImageHref } : {}),
        ...(driveBays !== undefined ? { driveBays } : {}),
        ...(power !== undefined ? { power } : {}),
        ...(ports !== undefined ? { ports } : {}),
        line: pos.line,
        column: pos.column,
      });
    }
  }

  return items;
}

function parseDevicePower(ctx: ParseContext, node: Node | undefined): DevicePowerSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (!isMap(node)) {
    addError(ctx, "INVALID_TYPE", "Field 'power' must be a mapping", node);
    return undefined;
  }

  const maxPowerWatts = readBoundedPositiveNumber(
    ctx,
    node,
    ["maxPowerWatts", "max_power_watts"],
    MAX_POWER_WATTS,
    "INVALID_POWER_SPEC",
  );
  const poeBudgetWatts = readBoundedNonNegativeNumber(
    ctx,
    node,
    ["poeBudgetWatts", "poe_budget_watts"],
    MAX_POWER_WATTS,
    "INVALID_POWER_SPEC",
  );

  const psuCountField = readNumber(ctx, node, ["psuCount", "psu_count"]);
  let psuCount: number | undefined;
  if (psuCountField.value !== undefined) {
    if (
      Number.isInteger(psuCountField.value) &&
      psuCountField.value >= 1 &&
      psuCountField.value <= MAX_PSU_COUNT
    ) {
      psuCount = psuCountField.value;
    } else {
      addError(
        ctx,
        "INVALID_POWER_SPEC",
        `Field 'psuCount' must be an integer in 1..${MAX_PSU_COUNT}, got ${psuCountField.value}`,
        psuCountField.node,
      );
    }
  }

  const psuRedundant = readBoolean(ctx, node, ["psuRedundant", "psu_redundant"]).value;
  const psuHotSwap = readBoolean(ctx, node, ["psuHotSwap", "psu_hot_swap"]).value;
  const heatDissipationBtuHr = readBoundedNonNegativeNumber(
    ctx,
    node,
    ["heatDissipationBtuHr", "heat_dissipation_btu_hr"],
    MAX_HEAT_DISSIPATION_BTU_HR,
    "INVALID_POWER_SPEC",
  );
  const upsBatteryBackup = readBoolean(ctx, node, ["upsBatteryBackup", "ups_battery_backup"]).value;
  const upsCapacityVa = readBoundedPositiveNumber(
    ctx,
    node,
    ["upsCapacityVa", "ups_capacity_va"],
    MAX_UPS_CAPACITY_VA,
    "INVALID_POWER_SPEC",
  );
  const upsBatteryWh = readBoundedPositiveNumber(
    ctx,
    node,
    ["upsBatteryWh", "ups_battery_wh"],
    MAX_UPS_BATTERY_WH,
    "INVALID_POWER_SPEC",
  );
  const upsRuntimeFullLoadMin = readBoundedPositiveNumber(
    ctx,
    node,
    ["upsRuntimeFullLoadMin", "ups_runtime_full_load_min"],
    MAX_UPS_RUNTIME_MIN,
    "INVALID_POWER_SPEC",
  );
  const upsRuntimeHalfLoadMin = readBoundedPositiveNumber(
    ctx,
    node,
    ["upsRuntimeHalfLoadMin", "ups_runtime_half_load_min"],
    MAX_UPS_RUNTIME_MIN,
    "INVALID_POWER_SPEC",
  );
  const nominalVoltageV = readBoundedPositiveNumber(
    ctx,
    node,
    ["nominalVoltageV", "nominal_voltage_v"],
    MAX_NOMINAL_VOLTAGE_V,
    "INVALID_POWER_SPEC",
  );
  const maxInputAmps = readBoundedPositiveNumber(
    ctx,
    node,
    ["maxInputAmps", "max_input_amps"],
    MAX_INPUT_AMPS,
    "INVALID_POWER_SPEC",
  );

  return {
    ...(maxPowerWatts !== undefined ? { maxPowerWatts } : {}),
    ...(poeBudgetWatts !== undefined ? { poeBudgetWatts } : {}),
    ...(psuCount !== undefined ? { psuCount } : {}),
    ...(psuRedundant !== undefined ? { psuRedundant } : {}),
    ...(psuHotSwap !== undefined ? { psuHotSwap } : {}),
    ...(heatDissipationBtuHr !== undefined ? { heatDissipationBtuHr } : {}),
    ...(upsBatteryBackup !== undefined ? { upsBatteryBackup } : {}),
    ...(upsCapacityVa !== undefined ? { upsCapacityVa } : {}),
    ...(upsBatteryWh !== undefined ? { upsBatteryWh } : {}),
    ...(upsRuntimeFullLoadMin !== undefined ? { upsRuntimeFullLoadMin } : {}),
    ...(upsRuntimeHalfLoadMin !== undefined ? { upsRuntimeHalfLoadMin } : {}),
    ...(nominalVoltageV !== undefined ? { nominalVoltageV } : {}),
    ...(maxInputAmps !== undefined ? { maxInputAmps } : {}),
  };
}

function parseDevices(
  ctx: ParseContext,
  seqNode: Node | undefined,
  uTotal: number,
): DevicePlacement[] {
  if (!seqNode) {
    return [];
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'devices' must be a sequence", seqNode);
    return [];
  }
  if (seqNode.items.length > MAX_DEVICES) {
    addError(
      ctx,
      "MAX_DEVICES_EXCEEDED",
      `Device count (${seqNode.items.length}) exceeds maximum of ${MAX_DEVICES}`,
      seqNode,
    );
    return [];
  }

  const devices: DevicePlacement[] = [];
  const seenIds = new Set<string>();

  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Device entry must be a mapping", item);
      continue;
    }
    const pos = posOf(ctx, item);
    const idField = readString(ctx, item, ["id"], true);
    if (idField.value !== undefined) {
      if (!isValidId(idField.value)) {
        addError(ctx, "INVALID_ID", `Invalid device id '${idField.value}'`, idField.node);
      } else if (seenIds.has(idField.value)) {
        addError(ctx, "DUPLICATE_ID", `Duplicate device id '${idField.value}'`, idField.node);
      } else {
        seenIds.add(idField.value);
      }
    }

    const uStartField = readNumber(ctx, item, ["uStart", "u_start", "u"], true);
    const uHeightField = readNumber(ctx, item, ["uHeight", "u_height", "height"]);
    const uStart = uStartField.value ?? 1;
    const uHeight = uHeightField.value ?? 1;

    if (
      !Number.isInteger(uStart) ||
      !Number.isInteger(uHeight) ||
      uStart < 1 ||
      uHeight < 1 ||
      uStart + uHeight - 1 > uTotal
    ) {
      addError(
        ctx,
        "OUT_OF_BOUNDS_U",
        `Device U span (${uStart}..${uStart + uHeight - 1}) is out of rack bounds 1..${uTotal}`,
        uStartField.node ?? item,
      );
    }

    const face = readViewFace(ctx, item, "face");

    const name = readString(ctx, item, ["name"]).value;
    const slug = readString(ctx, item, ["slug"]).value;
    const isFullDepth = readBoolean(ctx, item, ["isFullDepth", "is_full_depth"]).value;

    const widthField = readNumber(ctx, item, ["widthMm", "width_mm"]);
    let widthMm: number | undefined;
    if (widthField.value !== undefined) {
      if (isPositiveFiniteInRange(widthField.value, CLEAR_OPENING_MM)) {
        widthMm = widthField.value;
      } else {
        addError(
          ctx,
          "INVALID_DEVICE_WIDTH",
          `Device widthMm must be in (0, ${CLEAR_OPENING_MM}], got ${widthField.value}`,
          widthField.node,
        );
      }
    }

    const depthMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["depthMm", "depth_mm"],
      MAX_DEVICE_DEPTH_MM,
      "INVALID_DEVICE_DEPTH",
    );

    const alignField = readString(ctx, item, ["align"]);
    let align: DeviceHorizontalAlign | undefined;
    if (alignField.value !== undefined) {
      if (VALID_DEVICE_ALIGNS.has(alignField.value)) {
        align = alignField.value as DeviceHorizontalAlign;
      } else {
        addError(
          ctx,
          "INVALID_DEVICE_ALIGN",
          `Invalid device align '${alignField.value}'; expected 'left', 'center', or 'right'`,
          alignField.node,
        );
      }
    }

    const xOffsetField = readNumber(ctx, item, ["xOffsetMm", "x_offset_mm"]);
    let xOffsetMm: number | undefined;
    if (xOffsetField.value !== undefined) {
      if (xOffsetField.value >= 0 && xOffsetField.value <= CLEAR_OPENING_MM) {
        xOffsetMm = xOffsetField.value;
      } else {
        addError(
          ctx,
          "INVALID_DEVICE_OFFSET",
          `Device xOffsetMm must be in [0, ${CLEAR_OPENING_MM}], got ${xOffsetField.value}`,
          xOffsetField.node,
        );
      }
    }

    const mountKit = parseMountKit(ctx, getFieldNode(item, ["mountKit", "mount_kit"]));
    const color = validateOptionalColor(ctx, item, ["color"]);
    const imageHref = validateOptionalImageHref(ctx, item, ["imageHref", "image_href", "image"]);
    const rearImageHref = validateOptionalImageHref(ctx, item, [
      "rearImageHref",
      "rear_image_href",
      "rearImage",
    ]);
    const portsNode = getFieldNode(item, ["ports"]);
    let ports: PortCoord[] | undefined;
    if (portsNode) {
      if (isSeq(portsNode) && portsNode.items.length > MAX_DEVICE_PORTS) {
        addError(
          ctx,
          "MAX_DEVICE_PORTS_EXCEEDED",
          `Device port count (${portsNode.items.length}) exceeds maximum of ${MAX_DEVICE_PORTS}`,
          portsNode,
        );
      } else {
        ports = parsePortCoords(ctx, portsNode);
      }
    }
    const driveBays = parseDriveBays(ctx, getFieldNode(item, ["driveBays", "drive_bays"]));
    const pcieSlots = parsePcieSlots(ctx, getFieldNode(item, ["pcieSlots", "pcie_slots"]));
    const cards = parseInstalledCards(ctx, getFieldNode(item, ["cards"]));
    const moduleBays = parseModuleBays(ctx, getFieldNode(item, ["moduleBays", "module_bays"]));
    const modules = parseInstalledModules(ctx, getFieldNode(item, ["modules"]));
    const shelf = parseShelf(ctx, getFieldNode(item, ["shelf"]));
    const shelfItems = parseShelfItems(ctx, getFieldNode(item, ["shelfItems", "shelf_items"]));
    const power = parseDevicePower(ctx, getFieldNode(item, ["power"]));

    if (idField.value !== undefined) {
      devices.push({
        id: idField.value,
        ...(name !== undefined ? { name } : {}),
        ...(slug !== undefined ? { slug } : {}),
        uStart,
        uHeight,
        face,
        ...(isFullDepth !== undefined ? { isFullDepth } : {}),
        ...(widthMm !== undefined ? { widthMm } : {}),
        ...(depthMm !== undefined ? { depthMm } : {}),
        ...(align !== undefined ? { align } : {}),
        ...(xOffsetMm !== undefined ? { xOffsetMm } : {}),
        ...(mountKit !== undefined ? { mountKit } : {}),
        ...(imageHref !== undefined ? { imageHref } : {}),
        ...(rearImageHref !== undefined ? { rearImageHref } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(ports !== undefined ? { ports } : {}),
        ...(driveBays !== undefined ? { driveBays } : {}),
        ...(pcieSlots !== undefined ? { pcieSlots } : {}),
        ...(cards !== undefined ? { cards } : {}),
        ...(moduleBays !== undefined ? { moduleBays } : {}),
        ...(modules !== undefined ? { modules } : {}),
        ...(shelf !== undefined ? { shelf } : {}),
        ...(shelfItems !== undefined ? { shelfItems } : {}),
        ...(power !== undefined ? { power } : {}),
        line: pos.line,
        column: pos.column,
      });
    }
  }

  return devices;
}

function parseHardware(
  ctx: ParseContext,
  seqNode: Node | undefined,
  uTotal: number,
): CableManagementItem[] {
  if (!seqNode) {
    return [];
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'hardware' must be a sequence", seqNode);
    return [];
  }
  if (seqNode.items.length > MAX_HARDWARE) {
    addError(
      ctx,
      "MAX_HARDWARE_EXCEEDED",
      `Hardware count (${seqNode.items.length}) exceeds maximum of ${MAX_HARDWARE}`,
      seqNode,
    );
    return [];
  }

  const items: CableManagementItem[] = [];
  const seenIds = new Set<string>();

  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Hardware entry must be a mapping", item);
      continue;
    }
    const pos = posOf(ctx, item);
    const idField = readString(ctx, item, ["id"], true);
    if (idField.value !== undefined) {
      if (!isValidId(idField.value)) {
        addError(ctx, "INVALID_ID", `Invalid hardware id '${idField.value}'`, idField.node);
      } else if (seenIds.has(idField.value)) {
        addError(ctx, "DUPLICATE_ID", `Duplicate hardware id '${idField.value}'`, idField.node);
      } else {
        seenIds.add(idField.value);
      }
    }

    const kindField = readString(ctx, item, ["kind"], true);
    let kind: CableManagementKind | undefined;
    if (kindField.value !== undefined) {
      if (VALID_HW_KINDS.has(kindField.value)) {
        kind = kindField.value as CableManagementKind;
      } else {
        addError(
          ctx,
          "INVALID_HARDWARE_KIND",
          `Invalid hardware kind '${kindField.value}'`,
          kindField.node,
        );
      }
    }

    const faceField = readString(ctx, item, ["face"]);
    let face: ViewFace | "both" | undefined;
    if (faceField.value !== undefined) {
      if (VALID_HW_FACES.has(faceField.value)) {
        face = faceField.value as ViewFace | "both";
      } else {
        addError(ctx, "INVALID_FACE", `Invalid hardware face '${faceField.value}'`, faceField.node);
      }
    }

    const sideField = readString(ctx, item, ["side"]);
    let side: RackSide | undefined;
    if (sideField.value !== undefined) {
      if (VALID_SIDES.has(sideField.value)) {
        side = sideField.value as RackSide;
      } else {
        addError(ctx, "INVALID_SIDE", `Invalid hardware side '${sideField.value}'`, sideField.node);
      }
    }

    const uStartField = readNumber(ctx, item, ["uStart", "u_start", "u"]);
    const uHeightField = readNumber(ctx, item, ["uHeight", "u_height", "height"]);
    if (uStartField.value !== undefined) {
      const h = uHeightField.value ?? 1;
      if (
        !Number.isInteger(uStartField.value) ||
        !Number.isInteger(h) ||
        uStartField.value < 1 ||
        h < 1 ||
        uStartField.value + h - 1 > uTotal
      ) {
        addError(
          ctx,
          "OUT_OF_BOUNDS_U",
          `Hardware U span exceeds rack bounds 1..${uTotal}`,
          uStartField.node ?? item,
        );
      }
    }

    const slugField = readString(ctx, item, ["slug"]);
    let slug: string | undefined;
    if (slugField.value !== undefined) {
      if (isValidSlug(slugField.value)) {
        slug = slugField.value;
      } else {
        addError(ctx, "INVALID_SLUG", `Invalid hardware slug '${slugField.value}'`, slugField.node);
      }
    }

    const heightMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["heightMm", "height_mm"],
      MAX_ZERO_U_PDU_DIMENSION_MM,
      "INVALID_HARDWARE_SIZE",
    );
    const widthMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["widthMm", "width_mm"],
      MAX_ZERO_U_PDU_DIMENSION_MM,
      "INVALID_HARDWARE_SIZE",
    );
    const depthMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["depthMm", "depth_mm"],
      MAX_ZERO_U_PDU_DIMENSION_MM,
      "INVALID_HARDWARE_SIZE",
    );
    const imageHref = validateOptionalImageHref(ctx, item, ["imageHref", "image_href", "image"]);
    const power = parseDevicePower(ctx, getFieldNode(item, ["power"]));

    const portsNode = getFieldNode(item, ["ports"]);
    let ports: PortCoord[] | undefined;
    if (portsNode) {
      if (isSeq(portsNode) && portsNode.items.length > MAX_ZERO_U_PDU_PORTS) {
        addError(
          ctx,
          "MAX_HARDWARE_PORTS_EXCEEDED",
          `Hardware port count (${portsNode.items.length}) exceeds maximum of ${MAX_ZERO_U_PDU_PORTS}`,
          portsNode,
        );
      } else {
        ports = parsePortCoords(ctx, portsNode);
      }
    }

    const areaMm2 = readNumber(ctx, item, ["areaMm2", "area_mm2"]).value;
    const label = readString(ctx, item, ["label"]).value;
    const color = validateOptionalColor(ctx, item, ["color"]);

    if (idField.value !== undefined && kind !== undefined) {
      items.push({
        id: idField.value,
        kind,
        ...(slug !== undefined ? { slug } : {}),
        ...(face !== undefined ? { face } : {}),
        ...(uStartField.value !== undefined ? { uStart: uStartField.value } : {}),
        ...(uHeightField.value !== undefined ? { uHeight: uHeightField.value } : {}),
        ...(side !== undefined ? { side } : {}),
        ...(heightMm !== undefined ? { heightMm } : {}),
        ...(widthMm !== undefined ? { widthMm } : {}),
        ...(depthMm !== undefined ? { depthMm } : {}),
        ...(areaMm2 !== undefined ? { areaMm2 } : {}),
        ...(label !== undefined ? { label } : {}),
        ...(color !== undefined ? { color } : {}),
        ...(imageHref !== undefined ? { imageHref } : {}),
        ...(power !== undefined ? { power } : {}),
        ...(ports !== undefined ? { ports } : {}),
        line: pos.line,
        column: pos.column,
      });
    }
  }

  return items;
}

function parseExternalEndpoint(
  ctx: ParseContext,
  node: YAMLMap,
  fieldName: string,
): ExternalEndpointSpec | undefined {
  const extField = readBoolean(ctx, node, ["external"]);
  if (extField.value !== true) {
    addError(
      ctx,
      "INVALID_EXTERNAL_ENDPOINT",
      `Field '${fieldName}.external' must be true for an external endpoint`,
      extField.node ?? node,
    );
    return undefined;
  }

  const labelField = readString(ctx, node, ["label"], true);
  let label: string | undefined;
  if (labelField.value !== undefined) {
    if (isValidSafeLabel(labelField.value, MAX_EXTERNAL_LABEL_LEN)) {
      label = labelField.value.trim();
    } else {
      addError(
        ctx,
        "INVALID_EXTERNAL_LABEL",
        `External endpoint label must be 1..${MAX_EXTERNAL_LABEL_LEN} XML-safe characters without '<', '>', or control characters`,
        labelField.node,
      );
    }
  }

  const exitField = readString(ctx, node, ["exit"]);
  let exit: ExternalExitEdge | undefined;
  if (exitField.value !== undefined) {
    if (VALID_EXTERNAL_EXIT_EDGES.has(exitField.value)) {
      exit = exitField.value as ExternalExitEdge;
    } else {
      addError(
        ctx,
        "INVALID_EXTERNAL_EXIT",
        `Invalid external exit edge '${exitField.value}'; expected top, bottom, left, right, or rear`,
        exitField.node,
      );
    }
  }

  const entryIdField = readString(ctx, node, ["entryId", "entry_id"]);
  let entryId: string | undefined;
  if (entryIdField.value !== undefined) {
    if (isValidId(entryIdField.value)) {
      entryId = entryIdField.value;
    } else {
      addError(
        ctx,
        "INVALID_ID",
        `Invalid external entryId '${entryIdField.value}'`,
        entryIdField.node,
      );
    }
  }

  const dirHintField = readString(ctx, node, ["directionHint", "direction_hint"]);
  let directionHint: ExternalFlowDirection | undefined;
  if (dirHintField.value !== undefined) {
    if (VALID_EXTERNAL_FLOW_DIRECTIONS.has(dirHintField.value)) {
      directionHint = dirHintField.value as ExternalFlowDirection;
    } else {
      addError(
        ctx,
        "INVALID_EXTERNAL_DIRECTION_HINT",
        `Invalid external directionHint '${dirHintField.value}'; expected 'ingress' or 'egress'`,
        dirHintField.node,
      );
    }
  }

  const connField = readString(ctx, node, ["connector"]);
  let connector: PortConnector | undefined;
  if (connField.value !== undefined) {
    if (VALID_CONNECTORS.has(connField.value)) {
      connector = connField.value as PortConnector;
    } else {
      addError(
        ctx,
        "INVALID_CONNECTOR",
        `Invalid external connector '${connField.value}'`,
        connField.node,
      );
    }
  }

  const dirField = readString(ctx, node, ["direction"]);
  let direction: PortDirection | undefined;
  if (dirField.value !== undefined) {
    if (VALID_PORT_DIRECTIONS.has(dirField.value)) {
      direction = dirField.value as PortDirection;
    } else {
      addError(
        ctx,
        "INVALID_PORT_DIRECTION",
        `Invalid external port direction '${dirField.value}'`,
        dirField.node,
      );
    }
  }

  const genderField = readString(ctx, node, ["gender"]);
  let gender: PortGender | undefined;
  if (genderField.value !== undefined) {
    if (VALID_PORT_GENDERS.has(genderField.value)) {
      gender = genderField.value as PortGender;
    } else {
      addError(
        ctx,
        "INVALID_PORT_GENDER",
        `Invalid port gender '${genderField.value}'; expected 'male' or 'female'`,
        genderField.node,
      );
    }
  }

  if (label === undefined) {
    return undefined;
  }
  return {
    external: true,
    label,
    ...(exit !== undefined ? { exit } : {}),
    ...(entryId !== undefined ? { entryId } : {}),
    ...(directionHint !== undefined ? { directionHint } : {}),
    ...(connector !== undefined ? { connector } : {}),
    ...(direction !== undefined ? { direction } : {}),
    ...(gender !== undefined ? { gender } : {}),
  };
}

function parseCableEndpoint(
  ctx: ParseContext,
  node: Node | undefined,
  fieldName: string,
): CableEndpoint | undefined {
  if (!node) {
    addError(ctx, "MISSING_FIELD", `Missing required field '${fieldName}'`);
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "string") {
    const parts = node.value.split(":");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      addError(
        ctx,
        "INVALID_PORT_REF",
        `Port ref '${node.value}' must have 'deviceId:portId' format`,
        node,
      );
      return undefined;
    }
    const [deviceId, portId] = parts;
    if (!isValidId(deviceId) || !isValidPortId(portId)) {
      addError(ctx, "INVALID_ID", `Invalid port reference '${node.value}'`, node);
      return undefined;
    }
    return { deviceId, portId } satisfies PortRef;
  }
  if (isMap(node)) {
    if (getFieldNode(node, ["external"]) !== undefined) {
      return parseExternalEndpoint(ctx, node, fieldName);
    }
    const deviceField = readString(ctx, node, ["deviceId", "device_id", "device"], true);
    const portField = readString(ctx, node, ["portId", "port_id", "port"], true);
    if (deviceField.value !== undefined && !isValidId(deviceField.value)) {
      addError(ctx, "INVALID_ID", `Invalid deviceId '${deviceField.value}'`, deviceField.node);
    }
    if (portField.value !== undefined && !isValidPortId(portField.value)) {
      addError(ctx, "INVALID_ID", `Invalid portId '${portField.value}'`, portField.node);
    }
    if (deviceField.value && portField.value) {
      return { deviceId: deviceField.value, portId: portField.value } satisfies PortRef;
    }
    return undefined;
  }
  addError(ctx, "INVALID_PORT_REF", `Field '${fieldName}' must be 'device:port' or mapping`, node);
  return undefined;
}

function parseOptionalServiceLoopValue(
  ctx: ParseContext,
  node: Node | undefined,
  fieldName: string,
): number | undefined {
  if (!node) {
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "number") {
    if (isNonNegativeFiniteInRange(node.value, MAX_SERVICE_LOOP_MM)) {
      return node.value;
    }
    addError(
      ctx,
      "INVALID_SERVICE_LOOP",
      `Field '${fieldName}' must be in [0, ${MAX_SERVICE_LOOP_MM}] mm`,
      node,
    );
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "string") {
    const trimmed = node.value.trim();
    if (/^0(?:\.0+)?\s?(?:mm|cm|m|in|ft)?$/i.test(trimmed)) {
      return 0;
    }
    const parsed = parseCableLengthMm(trimmed, MAX_SERVICE_LOOP_MM);
    if (parsed !== undefined) {
      return parsed;
    }
    addError(
      ctx,
      "INVALID_SERVICE_LOOP",
      `Invalid service loop length '${node.value}'; expected e.g. '300mm', '1ft', or 0..${MAX_SERVICE_LOOP_MM} mm`,
      node,
    );
    return undefined;
  }
  addError(
    ctx,
    "INVALID_SERVICE_LOOP",
    `Field '${fieldName}' must be a non-negative number (mm) or length string`,
    node,
  );
  return undefined;
}

function parseOptionalInRackSlackValue(
  ctx: ParseContext,
  node: Node | undefined,
  fieldName: string,
): number | undefined {
  if (!node) {
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "number") {
    if (isNonNegativeFiniteInRange(node.value, MAX_IN_RACK_SLACK_MM)) {
      return node.value;
    }
    addError(
      ctx,
      "INVALID_IN_RACK_SLACK",
      `Field '${fieldName}' must be in [0, ${MAX_IN_RACK_SLACK_MM}] mm`,
      node,
    );
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "string") {
    const trimmed = node.value.trim();
    if (/^0(?:\.0+)?\s?(?:mm|cm|m|in|ft)?$/i.test(trimmed)) {
      return 0;
    }
    const parsed = parseCableLengthMm(trimmed, MAX_IN_RACK_SLACK_MM);
    if (parsed !== undefined) {
      return parsed;
    }
    addError(
      ctx,
      "INVALID_IN_RACK_SLACK",
      `Invalid in-rack slack '${node.value}'; expected e.g. '800mm', '1m', '3ft', or 0..${MAX_IN_RACK_SLACK_MM} mm`,
      node,
    );
    return undefined;
  }
  addError(
    ctx,
    "INVALID_IN_RACK_SLACK",
    `Field '${fieldName}' must be a non-negative number (mm) or length string`,
    node,
  );
  return undefined;
}

function parseCableLengthFields(ctx: ParseContext, item: YAMLMap): number | undefined {
  const lengthStrNode = getFieldNode(item, ["length"]);
  const lengthMmNode = getFieldNode(item, ["lengthMm", "length_mm"]);
  const lengthMNode = getFieldNode(item, ["lengthM", "length_m"]);
  const lengthFtNode = getFieldNode(item, ["lengthFt", "length_ft"]);

  const presentNodes = [lengthStrNode, lengthMmNode, lengthMNode, lengthFtNode].filter(
    (n): n is Node => n !== undefined,
  );
  if (presentNodes.length === 0) {
    return undefined;
  }
  if (presentNodes.length > 1) {
    addError(
      ctx,
      "CONFLICTING_CABLE_LENGTH",
      "Specify at most one cable length field ('length', 'lengthMm', 'lengthM', or 'lengthFt')",
      item,
    );
    return undefined;
  }

  if (lengthStrNode) {
    if (isScalar(lengthStrNode) && typeof lengthStrNode.value === "string") {
      const mm = parseCableLengthMm(lengthStrNode.value, MAX_CABLE_LENGTH_MM);
      if (mm !== undefined) {
        return mm;
      }
      addError(
        ctx,
        "INVALID_CABLE_LENGTH",
        `Invalid cable length '${lengthStrNode.value}'; expected e.g. '6in', '3ft', '1.5m', '1500mm' (max ${MAX_CABLE_LENGTH_MM} mm)`,
        lengthStrNode,
      );
      return undefined;
    }
    addError(
      ctx,
      "INVALID_CABLE_LENGTH",
      "Field 'length' must be a length string such as '1.5m' or '3ft'",
      lengthStrNode,
    );
    return undefined;
  }

  if (lengthMmNode) {
    return readBoundedPositiveNumber(
      ctx,
      item,
      ["lengthMm", "length_mm"],
      MAX_CABLE_LENGTH_MM,
      "INVALID_CABLE_LENGTH",
    );
  }

  if (lengthMNode) {
    const m = readBoundedPositiveNumber(
      ctx,
      item,
      ["lengthM", "length_m"],
      MAX_CABLE_LENGTH_MM / 1000,
      "INVALID_CABLE_LENGTH",
    );
    return m !== undefined ? Math.round(m * 1000 * 100) / 100 : undefined;
  }

  if (lengthFtNode) {
    const ft = readBoundedPositiveNumber(
      ctx,
      item,
      ["lengthFt", "length_ft"],
      MAX_CABLE_LENGTH_MM / 304.8,
      "INVALID_CABLE_LENGTH",
    );
    return ft !== undefined ? Math.round(ft * 304.8 * 100) / 100 : undefined;
  }

  return undefined;
}

function parseServiceLoopPolicy(
  ctx: ParseContext,
  node: Node | undefined,
): ServiceLoopPolicy | undefined {
  if (!node) {
    return undefined;
  }
  if (!isMap(node)) {
    addError(ctx, "INVALID_TYPE", "Field 'serviceLoopPolicy' must be a mapping", node);
    return undefined;
  }
  const factoryMm = parseOptionalServiceLoopValue(
    ctx,
    getFieldNode(node, ["factoryMm", "factory_mm", "factory"]),
    "serviceLoopPolicy.factoryMm",
  );
  const fieldMm = parseOptionalServiceLoopValue(
    ctx,
    getFieldNode(node, ["fieldMm", "field_mm", "field"]),
    "serviceLoopPolicy.fieldMm",
  );
  return {
    ...(factoryMm !== undefined ? { factoryMm } : {}),
    ...(fieldMm !== undefined ? { fieldMm } : {}),
  };
}

function parseCables(ctx: ParseContext, seqNode: Node | undefined): CableSpec[] {
  if (!seqNode) {
    return [];
  }
  if (!isSeq(seqNode)) {
    addError(ctx, "INVALID_TYPE", "Field 'cables' must be a sequence", seqNode);
    return [];
  }
  if (seqNode.items.length > MAX_CABLES) {
    addError(
      ctx,
      "MAX_CABLES_EXCEEDED",
      `Cable count (${seqNode.items.length}) exceeds maximum of ${MAX_CABLES}`,
      seqNode,
    );
    return [];
  }

  const cables: CableSpec[] = [];
  const seenIds = new Set<string>();

  for (const item of seqNode.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Cable entry must be a mapping", item);
      continue;
    }
    const pos = posOf(ctx, item);
    const idField = readString(ctx, item, ["id"], true);
    if (idField.value !== undefined) {
      if (!isValidId(idField.value)) {
        addError(ctx, "INVALID_ID", `Invalid cable id '${idField.value}'`, idField.node);
      } else if (seenIds.has(idField.value)) {
        addError(ctx, "DUPLICATE_ID", `Duplicate cable id '${idField.value}'`, idField.node);
      } else {
        seenIds.add(idField.value);
      }
    }

    const slugField = readString(ctx, item, ["slug"]);
    let slug: string | undefined;
    if (slugField.value !== undefined) {
      if (isValidSlug(slugField.value)) {
        slug = slugField.value;
      } else {
        addError(ctx, "INVALID_SLUG", `Invalid cable slug '${slugField.value}'`, slugField.node);
      }
    }

    const typeField = readString(ctx, item, ["type"], slugField.value === undefined);
    let type: CableType | undefined;
    if (typeField.value !== undefined) {
      if (VALID_CABLE_TYPES.has(typeField.value)) {
        type = typeField.value as CableType;
      } else {
        addError(
          ctx,
          "INVALID_CABLE_TYPE",
          `Invalid cable type '${typeField.value}'`,
          typeField.node,
        );
      }
    }

    const catField = readString(ctx, item, ["category"]);
    let category: CableCategory | undefined;
    if (catField.value !== undefined) {
      if (VALID_CATEGORIES.has(catField.value)) {
        category = catField.value as CableCategory;
      } else {
        addError(
          ctx,
          "INVALID_CATEGORY",
          `Invalid cable category '${catField.value}'`,
          catField.node,
        );
      }
    }

    const from = parseCableEndpoint(ctx, getFieldNode(item, ["from"]), "from");
    const to = parseCableEndpoint(ctx, getFieldNode(item, ["to"]), "to");
    if (from && to && isExternalEndpoint(from) && isExternalEndpoint(to)) {
      addError(
        ctx,
        "BOTH_ENDPOINTS_EXTERNAL",
        `Cable '${idField.value ?? "?"}' cannot have both 'from' and 'to' as external endpoints`,
        item,
      );
    }
    const color = validateOptionalColor(ctx, item, ["color"]);
    const odMm = readNumber(ctx, item, ["odMm", "od_mm"]).value;
    const minBendRadiusMm = readNumber(ctx, item, ["minBendRadiusMm", "min_bend_radius_mm"]).value;
    const unidirectional = readBoolean(ctx, item, ["unidirectional"]).value;
    const gaugeAwg = readNumber(ctx, item, ["gaugeAwg", "gauge_awg"]).value;
    const speedGbps = readBoundedPositiveNumber(
      ctx,
      item,
      ["speedGbps", "speed_gbps"],
      MAX_SPEED_GBPS,
      "INVALID_PERF_SPEC",
    );
    const powerWatts = readBoundedPositiveNumber(
      ctx,
      item,
      ["powerWatts", "power_watts"],
      MAX_POWER_WATTS,
      "INVALID_PERF_SPEC",
    );
    const bandwidthGbps = readBoundedPositiveNumber(
      ctx,
      item,
      ["bandwidthGbps", "bandwidth_gbps"],
      MAX_BANDWIDTH_GBPS,
      "INVALID_PERF_SPEC",
    );
    const poeWatts = readBoundedPositiveNumber(
      ctx,
      item,
      ["poeWatts", "poe_watts"],
      MAX_POWER_WATTS,
      "INVALID_PERF_SPEC",
    );
    const lengthMm = parseCableLengthFields(ctx, item);
    const lengthModeField = readString(ctx, item, ["lengthMode", "length_mode"]);
    const lengthSpecField = readString(ctx, item, ["lengthSpec", "length_spec"]);
    let lengthMode: CableLengthMode | undefined;
    if (lengthModeField.value !== undefined) {
      if (VALID_CABLE_LENGTH_MODES.has(lengthModeField.value)) {
        lengthMode = lengthModeField.value as CableLengthMode;
      } else {
        addError(
          ctx,
          "INVALID_LENGTH_MODE",
          `Invalid lengthMode '${lengthModeField.value}'; expected 'standard' or 'custom'`,
          lengthModeField.node,
        );
      }
    }
    if (lengthSpecField.value !== undefined) {
      if (VALID_CABLE_LENGTH_MODES.has(lengthSpecField.value)) {
        const aliasMode = lengthSpecField.value as CableLengthMode;
        if (lengthMode !== undefined && lengthMode !== aliasMode) {
          addError(
            ctx,
            "CONFLICTING_LENGTH_MODE",
            `Conflicting lengthMode '${lengthMode}' and lengthSpec '${aliasMode}'`,
            lengthSpecField.node,
          );
        } else {
          lengthMode = aliasMode;
        }
      } else {
        addError(
          ctx,
          "INVALID_LENGTH_MODE",
          `Invalid lengthSpec '${lengthSpecField.value}'; expected 'standard' or 'custom'`,
          lengthSpecField.node,
        );
      }
    }
    const termField = readString(ctx, item, ["termination"]);
    let termination: CableTermination | undefined;
    if (termField.value !== undefined) {
      if (VALID_CABLE_TERMINATIONS.has(termField.value)) {
        termination = termField.value as CableTermination;
      } else {
        addError(
          ctx,
          "INVALID_CABLE_TERMINATION",
          `Invalid termination '${termField.value}'; expected 'factory' or 'field'`,
          termField.node,
        );
      }
    }
    const serviceLoopMmNode = getFieldNode(item, ["serviceLoopMm", "service_loop_mm"]);
    const serviceLoopStrNode = getFieldNode(item, ["serviceLoop", "service_loop"]);
    let serviceLoopMm: number | undefined;
    if (serviceLoopMmNode && serviceLoopStrNode) {
      addError(
        ctx,
        "CONFLICTING_SERVICE_LOOP",
        "Specify at most one of 'serviceLoopMm' or 'serviceLoop'",
        item,
      );
    } else if (serviceLoopMmNode) {
      serviceLoopMm = parseOptionalServiceLoopValue(ctx, serviceLoopMmNode, "serviceLoopMm");
    } else if (serviceLoopStrNode) {
      serviceLoopMm = parseOptionalServiceLoopValue(ctx, serviceLoopStrNode, "serviceLoop");
    }
    const inRackSlackMmNode = getFieldNode(item, ["inRackSlackMm", "in_rack_slack_mm"]);
    const inRackSlackStrNode = getFieldNode(item, ["inRackSlack", "in_rack_slack"]);
    let inRackSlackMm: number | undefined;
    if (inRackSlackMmNode && inRackSlackStrNode) {
      addError(
        ctx,
        "CONFLICTING_IN_RACK_SLACK",
        "Specify at most one of 'inRackSlackMm' or 'inRackSlack'",
        item,
      );
    } else if (inRackSlackMmNode) {
      inRackSlackMm = parseOptionalInRackSlackValue(ctx, inRackSlackMmNode, "inRackSlackMm");
    } else if (inRackSlackStrNode) {
      inRackSlackMm = parseOptionalInRackSlackValue(ctx, inRackSlackStrNode, "inRackSlack");
    }
    const slackHwField = readString(ctx, item, ["slackHardwareId", "slack_hardware_id"]);
    let slackHardwareId: string | undefined;
    if (slackHwField.value !== undefined) {
      if (isValidId(slackHwField.value)) {
        slackHardwareId = slackHwField.value;
      } else {
        addError(
          ctx,
          "INVALID_ID",
          `Invalid slackHardwareId '${slackHwField.value}'`,
          slackHwField.node,
        );
      }
    }
    const impedanceOhms = readBoundedPositiveNumber(
      ctx,
      item,
      ["impedanceOhms", "impedance_ohms"],
      MAX_IMPEDANCE_OHMS,
      "INVALID_AV_SPEC",
    );
    const sdiField = readString(ctx, item, ["sdiStandard", "sdi_standard"]);
    let sdiStandard: SdiStandard | undefined;
    if (sdiField.value !== undefined) {
      if (VALID_SDI_STANDARDS.has(sdiField.value)) {
        sdiStandard = sdiField.value as SdiStandard;
      } else {
        addError(ctx, "INVALID_AV_SPEC", `Invalid sdiStandard '${sdiField.value}'`, sdiField.node);
      }
    }
    const maxDistanceM = readBoundedPositiveNumber(
      ctx,
      item,
      ["maxDistanceM", "max_distance_m"],
      MAX_CABLE_LENGTH_MM / 1000,
      "INVALID_AV_SPEC",
    );
    const fromAdapter = parseCableAdapter(
      ctx,
      getFieldNode(item, ["fromAdapter", "from_adapter"]),
      "fromAdapter",
    );
    const toAdapter = parseCableAdapter(
      ctx,
      getFieldNode(item, ["toAdapter", "to_adapter"]),
      "toAdapter",
    );
    const label = readString(ctx, item, ["label"]).value;
    const viaField = readString(ctx, item, ["viaPassthroughId", "via_passthrough_id", "via"]);
    if (viaField.value !== undefined && !isValidId(viaField.value)) {
      addError(ctx, "INVALID_ID", `Invalid viaPassthroughId '${viaField.value}'`, viaField.node);
    }
    const onCma = readBoolean(ctx, item, ["onCma", "on_cma"]).value;

    if (idField.value !== undefined && (type !== undefined || slug !== undefined) && from && to) {
      cables.push({
        id: idField.value,
        ...(slug !== undefined ? { slug } : {}),
        ...(type !== undefined ? { type } : {}),
        ...(category !== undefined ? { category } : {}),
        from,
        to,
        ...(color !== undefined ? { color } : {}),
        ...(odMm !== undefined ? { odMm } : {}),
        ...(minBendRadiusMm !== undefined ? { minBendRadiusMm } : {}),
        ...(unidirectional !== undefined ? { unidirectional } : {}),
        ...(gaugeAwg !== undefined ? { gaugeAwg } : {}),
        ...(speedGbps !== undefined ? { speedGbps } : {}),
        ...(powerWatts !== undefined ? { powerWatts } : {}),
        ...(bandwidthGbps !== undefined ? { bandwidthGbps } : {}),
        ...(poeWatts !== undefined ? { poeWatts } : {}),
        ...(lengthMm !== undefined ? { lengthMm } : {}),
        ...(lengthMode !== undefined ? { lengthMode } : {}),
        ...(termination !== undefined ? { termination } : {}),
        ...(serviceLoopMm !== undefined ? { serviceLoopMm } : {}),
        ...(inRackSlackMm !== undefined ? { inRackSlackMm } : {}),
        ...(slackHardwareId !== undefined ? { slackHardwareId } : {}),
        ...(impedanceOhms !== undefined ? { impedanceOhms } : {}),
        ...(sdiStandard !== undefined ? { sdiStandard } : {}),
        ...(maxDistanceM !== undefined ? { maxDistanceM } : {}),
        ...(fromAdapter !== undefined ? { fromAdapter } : {}),
        ...(toAdapter !== undefined ? { toAdapter } : {}),
        ...(label !== undefined ? { label } : {}),
        ...(viaField.value !== undefined ? { viaPassthroughId: viaField.value } : {}),
        ...(onCma !== undefined ? { onCma } : {}),
        line: pos.line,
        column: pos.column,
      });
    }
  }

  return cables;
}

function normalizeEnclosureMaterial(raw: string): EnclosureMaterial | undefined {
  if (raw === "none") {
    return "open";
  }
  if (VALID_ENCLOSURE_MATERIALS.has(raw)) {
    return raw as EnclosureMaterial;
  }
  return undefined;
}

function parseEnclosureFans(
  ctx: ParseContext,
  node: Node | undefined,
): EnclosureFanSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (!isMap(node)) {
    addError(ctx, "INVALID_TYPE", "Field 'fans' must be a mapping", node);
    return undefined;
  }

  const countField = readNumber(ctx, node, ["count"], true);
  let count: number | undefined;
  if (countField.value !== undefined) {
    if (
      Number.isInteger(countField.value) &&
      countField.value >= 1 &&
      countField.value <= MAX_ENCLOSURE_FANS
    ) {
      count = countField.value;
    } else {
      addError(
        ctx,
        "INVALID_ENCLOSURE_FANS",
        `Field 'fans.count' must be an integer between 1 and ${MAX_ENCLOSURE_FANS}, got ${countField.value}`,
        countField.node,
      );
    }
  }

  const diameterField = readNumber(ctx, node, ["diameterMm", "diameter_mm"]);
  let diameterMm: number | undefined;
  if (diameterField.value !== undefined) {
    if (
      Number.isFinite(diameterField.value) &&
      diameterField.value > MIN_FAN_DIAMETER_MM &&
      diameterField.value <= MAX_FAN_DIAMETER_MM
    ) {
      diameterMm = diameterField.value;
    } else {
      addError(
        ctx,
        "INVALID_ENCLOSURE_FANS",
        `Field 'fans.diameterMm' must be in (${MIN_FAN_DIAMETER_MM}, ${MAX_FAN_DIAMETER_MM}], got ${diameterField.value}`,
        diameterField.node,
      );
    }
  }

  const placementField = readString(ctx, node, ["placement"]);
  let placement: EnclosureFanPlacement | undefined;
  if (placementField.value !== undefined) {
    if (VALID_FAN_PLACEMENTS.has(placementField.value)) {
      placement = placementField.value as EnclosureFanPlacement;
    } else {
      addError(
        ctx,
        "INVALID_ENCLOSURE_FAN_PLACEMENT",
        `Invalid fan placement '${placementField.value}'`,
        placementField.node,
      );
    }
  }

  const airflowField = readString(ctx, node, ["airflow"]);
  let airflow: EnclosureFanAirflow | undefined;
  if (airflowField.value !== undefined) {
    if (VALID_FAN_AIRFLOWS.has(airflowField.value)) {
      airflow = airflowField.value as EnclosureFanAirflow;
    } else {
      addError(
        ctx,
        "INVALID_ENCLOSURE_FAN_AIRFLOW",
        `Invalid fan airflow '${airflowField.value}'`,
        airflowField.node,
      );
    }
  }

  if (count === undefined) {
    return undefined;
  }

  return {
    count,
    ...(diameterMm !== undefined ? { diameterMm } : {}),
    ...(placement !== undefined ? { placement } : {}),
    ...(airflow !== undefined ? { airflow } : {}),
  };
}

function parseEnclosurePanel(
  ctx: ParseContext,
  node: Node | undefined,
  fieldName: string,
): EnclosurePanelSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (isScalar(node) && typeof node.value === "string") {
    const material = normalizeEnclosureMaterial(node.value);
    if (!material) {
      addError(
        ctx,
        "INVALID_ENCLOSURE_MATERIAL",
        `Invalid enclosure material '${node.value}' for '${fieldName}'`,
        node,
      );
      return undefined;
    }
    return { material };
  }
  if (!isMap(node)) {
    addError(
      ctx,
      "INVALID_TYPE",
      `Field '${fieldName}' must be an enclosure material string or mapping`,
      node,
    );
    return undefined;
  }

  const materialField = readString(ctx, node, ["material"], true);
  let material: EnclosureMaterial | undefined;
  if (materialField.value !== undefined) {
    material = normalizeEnclosureMaterial(materialField.value);
    if (!material) {
      addError(
        ctx,
        "INVALID_ENCLOSURE_MATERIAL",
        `Invalid enclosure material '${materialField.value}' for '${fieldName}'`,
        materialField.node,
      );
    }
  }

  const color = validateOptionalColor(ctx, node, ["color"]);

  const opacityField = readNumber(ctx, node, ["opacity"]);
  let opacity: number | undefined;
  if (opacityField.value !== undefined) {
    if (Number.isFinite(opacityField.value) && opacityField.value > 0 && opacityField.value <= 1) {
      opacity = opacityField.value;
    } else {
      addError(
        ctx,
        "INVALID_ENCLOSURE_OPACITY",
        `Field '${fieldName}.opacity' must be in (0, 1], got ${opacityField.value}`,
        opacityField.node,
      );
    }
  }

  const lockable = readBoolean(ctx, node, ["lockable"]).value;

  const hingeField = readString(ctx, node, ["hingeSide", "hinge_side"]);
  let hingeSide: EnclosureHingeSide | undefined;
  if (hingeField.value !== undefined) {
    if (VALID_HINGE_SIDES.has(hingeField.value)) {
      hingeSide = hingeField.value as EnclosureHingeSide;
    } else {
      addError(
        ctx,
        "INVALID_ENCLOSURE_HINGE_SIDE",
        `Invalid hingeSide '${hingeField.value}' for '${fieldName}'`,
        hingeField.node,
      );
    }
  }

  const fans = parseEnclosureFans(ctx, getFieldNode(node, ["fans"]));

  const labelField = readString(ctx, node, ["label"]);
  let label: string | undefined;
  if (labelField.value !== undefined) {
    if (isValidSafeLabel(labelField.value, MAX_ENCLOSURE_LABEL_LEN)) {
      label = labelField.value.trim();
    } else {
      addError(
        ctx,
        "INVALID_ENCLOSURE_LABEL",
        `Enclosure label must be 1..${MAX_ENCLOSURE_LABEL_LEN} XML-safe characters without '<', '>', or control characters`,
        labelField.node,
      );
    }
  }

  if (material === undefined) {
    return undefined;
  }

  return {
    material,
    ...(color !== undefined ? { color } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(lockable !== undefined ? { lockable } : {}),
    ...(hingeSide !== undefined ? { hingeSide } : {}),
    ...(fans !== undefined ? { fans } : {}),
    ...(label !== undefined ? { label } : {}),
  };
}

function parseCabinetCableEntries(
  ctx: ParseContext,
  node: Node | undefined,
): CabinetCableEntrySpec[] | undefined {
  if (!node) {
    return undefined;
  }
  if (!isSeq(node)) {
    addError(ctx, "INVALID_TYPE", "Field 'enclosure.cableEntries' must be a sequence", node);
    return undefined;
  }
  if (node.items.length > MAX_CABINET_ENTRIES) {
    addError(
      ctx,
      "MAX_CABINET_ENTRIES_EXCEEDED",
      `Cabinet entry count (${node.items.length}) exceeds maximum of ${MAX_CABINET_ENTRIES}`,
      node,
    );
    return undefined;
  }

  const entries: CabinetCableEntrySpec[] = [];
  const seenIds = new Set<string>();

  for (const item of node.items) {
    if (!isMap(item)) {
      addError(ctx, "INVALID_TYPE", "Cabinet cable entry must be a mapping", item);
      continue;
    }

    const idField = readString(ctx, item, ["id"], true);
    let id: string | undefined;
    if (idField.value !== undefined) {
      if (!isValidId(idField.value)) {
        addError(ctx, "INVALID_ID", `Invalid cabinet entry id '${idField.value}'`, idField.node);
      } else if (seenIds.has(idField.value)) {
        addError(
          ctx,
          "DUPLICATE_ID",
          `Duplicate cabinet entry id '${idField.value}'`,
          idField.node,
        );
      } else {
        seenIds.add(idField.value);
        id = idField.value;
      }
    }

    const edgeField = readString(ctx, item, ["edge"], true);
    let edge: CabinetEntryEdge | undefined;
    if (edgeField.value !== undefined) {
      if (VALID_EXTERNAL_EXIT_EDGES.has(edgeField.value)) {
        edge = edgeField.value as CabinetEntryEdge;
      } else {
        addError(
          ctx,
          "INVALID_CABINET_ENTRY_EDGE",
          `Invalid cabinet entry edge '${edgeField.value}'; expected top, bottom, left, right, or rear`,
          edgeField.node,
        );
      }
    }

    const kindField = readString(ctx, item, ["kind"]);
    let kind: CabinetEntryKind | undefined;
    if (kindField.value !== undefined) {
      if (VALID_CABINET_ENTRY_KINDS.has(kindField.value)) {
        kind = kindField.value as CabinetEntryKind;
      } else {
        addError(
          ctx,
          "INVALID_CABINET_ENTRY_KIND",
          `Invalid cabinet entry kind '${kindField.value}'; expected brush, grommet, knockout, or conduit`,
          kindField.node,
        );
      }
    }

    const sideField = readString(ctx, item, ["side"]);
    let side: SideFace | undefined;
    if (sideField.value !== undefined) {
      if (VALID_VERTICAL_SIDES.has(sideField.value)) {
        side = sideField.value as SideFace;
      } else {
        addError(
          ctx,
          "INVALID_CABINET_ENTRY_SIDE",
          `Invalid cabinet entry side '${sideField.value}'; expected left or right`,
          sideField.node,
        );
      }
    }

    const faceField = readString(ctx, item, ["face"]);
    let face: ViewFace | "both" | undefined;
    if (faceField.value !== undefined) {
      if (VALID_HW_FACES.has(faceField.value)) {
        face = faceField.value as ViewFace | "both";
      } else {
        addError(
          ctx,
          "INVALID_FACE",
          `Invalid cabinet entry face '${faceField.value}'; expected front, rear, or both`,
          faceField.node,
        );
      }
    }

    const uStartField = readNumber(ctx, item, ["uStart", "u_start"]);
    let uStart: number | undefined;
    if (uStartField.value !== undefined) {
      if (
        Number.isInteger(uStartField.value) &&
        uStartField.value >= 1 &&
        uStartField.value <= 100
      ) {
        uStart = uStartField.value;
      } else {
        addError(
          ctx,
          "INVALID_U_POSITION",
          `Cabinet entry uStart must be an integer in [1, 100], got ${uStartField.value}`,
          uStartField.node,
        );
      }
    }

    const widthMm = readBoundedPositiveNumber(
      ctx,
      item,
      ["widthMm", "width_mm"],
      MAX_CABINET_ENTRY_WIDTH_MM,
      "INVALID_CABINET_ENTRY_WIDTH",
    );
    const areaMm2 = readBoundedPositiveNumber(
      ctx,
      item,
      ["areaMm2", "area_mm2"],
      MAX_CABINET_ENTRY_AREA_MM2,
      "INVALID_CABINET_ENTRY_AREA",
    );

    const purposeField = readString(ctx, item, ["purpose"]);
    let purpose: CabinetEntryPurpose | undefined;
    if (purposeField.value !== undefined) {
      if (VALID_CABINET_ENTRY_PURPOSES.has(purposeField.value)) {
        purpose = purposeField.value as CabinetEntryPurpose;
      } else {
        addError(
          ctx,
          "INVALID_CABINET_ENTRY_PURPOSE",
          `Invalid cabinet entry purpose '${purposeField.value}'; expected any, data, or power`,
          purposeField.node,
        );
      }
    }

    const labelField = readString(ctx, item, ["label"]);
    let label: string | undefined;
    if (labelField.value !== undefined) {
      if (isValidSafeLabel(labelField.value, MAX_ENCLOSURE_LABEL_LEN)) {
        label = labelField.value.trim();
      } else {
        addError(
          ctx,
          "INVALID_ENCLOSURE_LABEL",
          `Cabinet entry label must be 1..${MAX_ENCLOSURE_LABEL_LEN} XML-safe characters`,
          labelField.node,
        );
      }
    }

    if (id !== undefined && edge !== undefined) {
      entries.push({
        id,
        edge,
        ...(kind !== undefined ? { kind } : {}),
        ...(side !== undefined ? { side } : {}),
        ...(face !== undefined ? { face } : {}),
        ...(uStart !== undefined ? { uStart } : {}),
        ...(widthMm !== undefined ? { widthMm } : {}),
        ...(areaMm2 !== undefined ? { areaMm2 } : {}),
        ...(purpose !== undefined ? { purpose } : {}),
        ...(label !== undefined ? { label } : {}),
      });
    }
  }

  return entries;
}

function parseEnclosure(ctx: ParseContext, node: Node | undefined): RackEnclosureSpec | undefined {
  if (!node) {
    return undefined;
  }
  if (!isMap(node)) {
    addError(ctx, "INVALID_TYPE", "Field 'enclosure' must be a mapping", node);
    return undefined;
  }

  const frontDoor = parseEnclosurePanel(
    ctx,
    getFieldNode(node, ["frontDoor", "front_door"]),
    "frontDoor",
  );
  const rearDoor = parseEnclosurePanel(
    ctx,
    getFieldNode(node, ["rearDoor", "rear_door"]),
    "rearDoor",
  );
  const leftPanel = parseEnclosurePanel(
    ctx,
    getFieldNode(node, ["leftPanel", "left_panel"]),
    "leftPanel",
  );
  const rightPanel = parseEnclosurePanel(
    ctx,
    getFieldNode(node, ["rightPanel", "right_panel"]),
    "rightPanel",
  );
  const topPanel = parseEnclosurePanel(
    ctx,
    getFieldNode(node, ["topPanel", "top_panel"]),
    "topPanel",
  );
  const cableEntries = parseCabinetCableEntries(
    ctx,
    getFieldNode(node, ["cableEntries", "cable_entries"]),
  );

  return {
    ...(frontDoor !== undefined ? { frontDoor } : {}),
    ...(rearDoor !== undefined ? { rearDoor } : {}),
    ...(leftPanel !== undefined ? { leftPanel } : {}),
    ...(rightPanel !== undefined ? { rightPanel } : {}),
    ...(topPanel !== undefined ? { topPanel } : {}),
    ...(cableEntries !== undefined ? { cableEntries } : {}),
  };
}

function readSideClearanceMm(
  ctx: ParseContext,
  map: YAMLMap,
  keys: readonly string[],
): number | undefined {
  const field = readNumber(ctx, map, keys);
  if (field.value === undefined) {
    return undefined;
  }
  if (field.value < 0 || field.value > MAX_SIDE_CLEARANCE_MM) {
    addError(
      ctx,
      "INVALID_SIDE_CLEARANCE",
      `Field '${keys[0]}' must be in [0, ${MAX_SIDE_CLEARANCE_MM}], got ${field.value}`,
      field.node,
    );
    return undefined;
  }
  return field.value;
}

function parseRackV2(
  ctx: ParseContext,
  rootMap: YAMLMap,
  schemaVersion: string,
): RackSpec | undefined {
  const rackSubNode = getFieldNode(rootMap, ["rack"]);
  const headerMap = isMap(rackSubNode) ? rackSubNode : rootMap;

  const name = readString(ctx, headerMap, ["name"]).value;
  const modelField = readString(ctx, headerMap, ["model"]);
  let model: string | undefined;
  if (modelField.value !== undefined) {
    if (isValidSlug(modelField.value)) {
      model = modelField.value;
    } else {
      addError(
        ctx,
        "INVALID_SLUG",
        `Invalid rack model slug '${modelField.value}'`,
        modelField.node,
      );
    }
  }
  const builtinModel = model ? BUILTIN_RACK_MODELS.find((m) => m.slug === model) : undefined;

  const uTotalField = readNumber(
    ctx,
    headerMap,
    ["uTotal", "u_total", "uHeight", "u_height", "units"],
    model === undefined,
  );
  const uTotal = uTotalField.value ?? builtinModel?.uHeight ?? 42;
  if (!Number.isInteger(uTotal) || uTotal < 1 || uTotal > 60) {
    addError(
      ctx,
      "INVALID_U_TOTAL",
      `uTotal must be an integer between 1 and 60, got ${uTotal}`,
      uTotalField.node ?? headerMap,
    );
  }

  const widthField = readNumber(ctx, headerMap, ["widthMm", "width_mm", "width"]);
  let widthMm: RackWidthMm = builtinModel?.widthMm ?? 600;
  if (widthField.value !== undefined) {
    if (widthField.value === 600 || widthField.value === 800) {
      widthMm = widthField.value;
    } else {
      addError(
        ctx,
        "INVALID_WIDTH",
        `widthMm must be 600 or 800, got ${widthField.value}`,
        widthField.node,
      );
    }
  }

  const depthMm = readBoundedPositiveNumber(
    ctx,
    headerMap,
    ["depthMm", "depth_mm", "depth"],
    MAX_RACK_DEPTH_MM,
    "INVALID_RACK_DEPTH",
  );
  const usableDepthNode = getFieldNode(headerMap, ["usableDepthMm", "usable_depth_mm"]);
  const usableDepthMm = readBoundedPositiveNumber(
    ctx,
    headerMap,
    ["usableDepthMm", "usable_depth_mm"],
    MAX_RACK_DEPTH_MM,
    "INVALID_USABLE_DEPTH",
  );
  const effectiveDepthMm = depthMm ?? builtinModel?.depthMm;
  if (
    usableDepthMm !== undefined &&
    effectiveDepthMm !== undefined &&
    usableDepthMm > effectiveDepthMm
  ) {
    addError(
      ctx,
      "INVALID_USABLE_DEPTH",
      `usableDepthMm (${usableDepthMm}) cannot exceed outer depthMm (${effectiveDepthMm})`,
      usableDepthNode ?? headerMap,
    );
  }

  const sideCableClearanceMm = readSideClearanceMm(ctx, headerMap, [
    "sideCableClearanceMm",
    "side_cable_clearance_mm",
  ]);
  const leftCableClearanceMm = readSideClearanceMm(ctx, headerMap, [
    "leftCableClearanceMm",
    "left_cable_clearance_mm",
  ]);
  const rightCableClearanceMm = readSideClearanceMm(ctx, headerMap, [
    "rightCableClearanceMm",
    "right_cable_clearance_mm",
  ]);

  const color = validateOptionalColor(ctx, headerMap, ["color"]);

  const finishField = readString(ctx, headerMap, ["finish"]);
  let finish: RackFinish | undefined;
  if (finishField.value !== undefined) {
    if (VALID_RACK_FINISHES.has(finishField.value)) {
      finish = finishField.value as RackFinish;
    } else {
      addError(
        ctx,
        "INVALID_RACK_FINISH",
        `Invalid rack finish '${finishField.value}'`,
        finishField.node,
      );
    }
  }

  const enclosureNode =
    getFieldNode(headerMap, ["enclosure"]) ??
    (headerMap !== rootMap ? getFieldNode(rootMap, ["enclosure"]) : undefined);
  const enclosure = parseEnclosure(ctx, enclosureNode);

  const viewField =
    getFieldNode(headerMap, ["view"]) !== undefined
      ? readString(ctx, headerMap, ["view"])
      : headerMap !== rootMap
        ? readString(ctx, rootMap, ["view"])
        : {};
  let view: ViewMode | undefined;
  if (viewField.value !== undefined) {
    if (VALID_VIEW_MODES.has(viewField.value)) {
      view = viewField.value as ViewMode;
    } else {
      addError(ctx, "INVALID_VIEW_MODE", `Invalid view mode '${viewField.value}'`, viewField.node);
    }
  }

  const cableLengthUnitField =
    getFieldNode(headerMap, ["cableLengthUnit", "cable_length_unit"]) !== undefined
      ? readString(ctx, headerMap, ["cableLengthUnit", "cable_length_unit"])
      : headerMap !== rootMap
        ? readString(ctx, rootMap, ["cableLengthUnit", "cable_length_unit"])
        : {};
  let cableLengthUnit: CableLengthUnit | undefined;
  if (cableLengthUnitField.value !== undefined) {
    if (VALID_CABLE_LENGTH_UNITS.has(cableLengthUnitField.value)) {
      cableLengthUnit = cableLengthUnitField.value as CableLengthUnit;
    } else {
      addError(
        ctx,
        "INVALID_LENGTH_UNIT",
        `Invalid cableLengthUnit '${cableLengthUnitField.value}'; expected 'metric' or 'imperial'`,
        cableLengthUnitField.node,
      );
    }
  }

  const autoSnapField =
    getFieldNode(headerMap, ["autoSnapStandardLength", "auto_snap_standard_length"]) !== undefined
      ? readBoolean(ctx, headerMap, ["autoSnapStandardLength", "auto_snap_standard_length"])
      : headerMap !== rootMap
        ? readBoolean(ctx, rootMap, ["autoSnapStandardLength", "auto_snap_standard_length"])
        : {};
  const autoSnapStandardLength = autoSnapField.value;

  const serviceLoopPolicyNode =
    getFieldNode(headerMap, ["serviceLoopPolicy", "service_loop_policy"]) ??
    (headerMap !== rootMap
      ? getFieldNode(rootMap, ["serviceLoopPolicy", "service_loop_policy"])
      : undefined);
  const serviceLoopPolicy = parseServiceLoopPolicy(ctx, serviceLoopPolicyNode);

  const devices = parseDevices(ctx, getFieldNode(rootMap, ["devices"]), uTotal);
  const hardware = parseHardware(
    ctx,
    getFieldNode(rootMap, ["hardware", "cable_management", "cableManagement"]),
    uTotal,
  );
  const deviceIds = new Set(devices.map((d) => d.id));
  for (const hw of hardware) {
    if (hw.kind === "pdu-0u" && deviceIds.has(hw.id)) {
      ctx.diagnostics.push({
        severity: "error",
        code: "DUPLICATE_ID",
        message: `0U PDU hardware id '${hw.id}' collides with device id '${hw.id}'`,
        line: hw.line ?? 1,
        column: hw.column ?? 1,
      });
    }
  }
  const cables = parseCables(ctx, getFieldNode(rootMap, ["cables"]));

  const hasErrors = ctx.diagnostics.some((d) => d.severity === "error");
  if (hasErrors) {
    return undefined;
  }

  return {
    schemaVersion,
    ...(name !== undefined ? { name } : {}),
    ...(model !== undefined ? { model } : {}),
    uTotal,
    widthMm,
    ...(depthMm !== undefined ? { depthMm } : {}),
    ...(usableDepthMm !== undefined ? { usableDepthMm } : {}),
    ...(sideCableClearanceMm !== undefined ? { sideCableClearanceMm } : {}),
    ...(leftCableClearanceMm !== undefined ? { leftCableClearanceMm } : {}),
    ...(rightCableClearanceMm !== undefined ? { rightCableClearanceMm } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(finish !== undefined ? { finish } : {}),
    ...(enclosure !== undefined ? { enclosure } : {}),
    ...(view !== undefined ? { view } : {}),
    ...(cableLengthUnit !== undefined ? { cableLengthUnit } : {}),
    ...(autoSnapStandardLength !== undefined ? { autoSnapStandardLength } : {}),
    ...(serviceLoopPolicy !== undefined ? { serviceLoopPolicy } : {}),
    devices,
    hardware,
    cables,
  };
}

/** Versioned DSL parser registry keyed by SemVer major version. */
export const SUPPORTED_DSL_SCHEMAS: ReadonlyMap<number, SchemaParserEntry> = new Map<
  number,
  SchemaParserEntry
>([
  [
    SUPPORTED_SCHEMA_MAJOR,
    {
      major: SUPPORTED_SCHEMA_MAJOR,
      minor: SUPPORTED_SCHEMA_MINOR,
      version: CURRENT_SCHEMA_VERSION,
      parse: parseRackV2,
    },
  ],
]);

function extractSchemaVersionRaw(node: Node): unknown {
  if (!isScalar(node)) {
    return node;
  }
  if (
    typeof node.value === "number" &&
    Number.isFinite(node.value) &&
    typeof node.source === "string"
  ) {
    return node.source;
  }
  return node.value;
}

export function parseRackYaml(yamlText: string, options: ParseRackOptions = {}): ParseRackResult {
  const lineCounter = new LineCounter();
  const ctx: ParseContext = {
    lineCounter,
    diagnostics: [],
    allowHttpsImages: options.allowHttpsImages ?? false,
  };

  if (utf8ByteLength(yamlText) > MAX_YAML_BYTES) {
    ctx.diagnostics.push({
      severity: "error",
      code: "YAML_SIZE_LIMIT",
      message: `YAML input exceeds maximum size of ${MAX_YAML_BYTES} bytes`,
      line: 1,
      column: 1,
    });
    return { ok: false, diagnostics: ctx.diagnostics };
  }

  const doc = parseDocument(yamlText, {
    lineCounter,
    uniqueKeys: true,
  });

  for (const err of doc.errors) {
    const pos = err.linePos?.[0];
    ctx.diagnostics.push({
      severity: "error",
      code: "YAML_SYNTAX_ERROR",
      message: err.message,
      line: pos?.line ?? 1,
      column: pos?.col ?? 1,
    });
  }

  for (const warn of doc.warnings) {
    const pos = warn.linePos?.[0];
    ctx.diagnostics.push({
      severity: "warning",
      code: "YAML_WARNING",
      message: warn.message,
      line: pos?.line ?? 1,
      column: pos?.col ?? 1,
    });
  }

  if (doc.errors.length > 0) {
    return { ok: false, diagnostics: ctx.diagnostics };
  }

  if (!isMap(doc.contents)) {
    addError(ctx, "INVALID_ROOT", "Rack YAML root document must be a mapping", doc.contents);
    return { ok: false, diagnostics: ctx.diagnostics };
  }

  scanAstSecurity(ctx, doc.contents);

  const rootMap = doc.contents;
  const rackSubNode = getFieldNode(rootMap, ["rack"]);
  const headerMap = isMap(rackSubNode) ? rackSubNode : rootMap;
  const schemas = options.schemas ?? SUPPORTED_DSL_SCHEMAS;

  const schemaKeys = ["schemaVersion", "schema_version", "version"] as const;
  const schemaNode =
    getFieldNode(rootMap, schemaKeys) ??
    (headerMap !== rootMap ? getFieldNode(headerMap, schemaKeys) : undefined);

  let resolvedVersion = CURRENT_SCHEMA_VERSION;
  let schemaMajor = SUPPORTED_SCHEMA_MAJOR;

  if (schemaNode !== undefined) {
    const validation = validateSchemaVersion(extractSchemaVersionRaw(schemaNode), schemas);
    if (!validation.ok) {
      addError(ctx, validation.code, validation.message, schemaNode);
      return { ok: false, diagnostics: ctx.diagnostics };
    }
    resolvedVersion = validation.version;
    schemaMajor = validation.parsed.major;
    if (validation.warning) {
      addWarning(ctx, validation.warning.code, validation.warning.message, schemaNode);
    }
  }

  const parserEntry = schemas.get(schemaMajor);
  if (!parserEntry) {
    const supportedList = [...schemas.keys()]
      .sort((a, b) => a - b)
      .map((major) => `${major}.x`)
      .join(", ");
    addError(
      ctx,
      "UNSUPPORTED_SCHEMA_MAJOR",
      `Unsupported schemaVersion '${resolvedVersion}': major version ${schemaMajor} is not supported (supported: ${supportedList})`,
      schemaNode ?? rootMap,
    );
    return { ok: false, diagnostics: ctx.diagnostics };
  }

  const spec = parserEntry.parse(ctx, rootMap, resolvedVersion);
  const hasErrors = ctx.diagnostics.some((d) => d.severity === "error");
  if (hasErrors || !spec) {
    return { ok: false, diagnostics: ctx.diagnostics };
  }

  return { ok: true, spec, diagnostics: ctx.diagnostics };
}
