export type { BuiltinDeviceEntry } from "./builtins.js";
export {
  BUILTIN_ADD_IN_CARDS,
  BUILTIN_CABLES,
  BUILTIN_DEVICES,
  BUILTIN_MODULES,
  BUILTIN_SHELF_ITEMS,
  BUILTIN_STORAGE_DRIVES,
  BUILTIN_ZERO_U_PDUS,
} from "./builtins.js";
export type { ResolvedCableSpec } from "./cables.js";
export { BUILTIN_CABLE_MAP, resolveCableSpec } from "./cables.js";
export { normalizeDriveBayArrays } from "./drive-bays.js";
export type { ModuleBayGeometry, ResolvedInstalledModule } from "./module-layout.js";
export {
  computeModuleBayGeometries,
  moduleBayMatchesFace,
  resolveDeviceModuleBays,
  resolveInstalledModules,
  resolveModulePorts,
} from "./module-layout.js";
export type { PcieSlotGeometry, ResolvedInstalledCard } from "./pcie-layout.js";
export {
  bracketRenderLengthMm,
  computePcieSlotGeometries,
  resolveCardPorts,
  resolveDevicePcieSlots,
  resolveInstalledCards,
} from "./pcie-layout.js";
export type { ComputeRackPowerOptions, RackPowerSummary } from "./power.js";
export { computeRackPowerSummary } from "./power.js";
export type {
  ResolvedRackConfiguration,
  ResolvedRackEnclosure,
} from "./rack-models.js";
export {
  BUILTIN_RACK_MODELS,
  DEFAULT_RACK_DEPTH_MM,
  DEFAULT_RACK_DEPTH_OVERHEAD_MM,
  resolveRackConfiguration,
} from "./rack-models.js";
export type { DeviceRegistryOptions } from "./registry.js";
export { createDefaultRegistry, DeviceRegistry } from "./registry.js";
export { resolvePorts } from "./resolve-ports.js";
export type { ResolvedShelfItem, ShelfGeometry } from "./shelf-layout.js";
export {
  computeShelfGeometry,
  DEFAULT_SHELF_DECK_THICKNESS_MM,
  DEFAULT_SHELF_ITEM_GAP_MM,
  DEFAULT_SHELF_USABLE_WIDTH_MM,
  resolveDeviceShelf,
  resolveShelfItemPorts,
  resolveShelfItems,
} from "./shelf-layout.js";
export type { ResolvedDeviceHorizontalSpan } from "./subwidth-layout.js";
export { RAIL_WIDTH_MM, resolveDeviceHorizontalSpan } from "./subwidth-layout.js";
export type { ZeroUPduGeometry } from "./zero-u-pdu-layout.js";
export { computeZeroUPduGeometry, resolveZeroUPduPorts } from "./zero-u-pdu-layout.js";
