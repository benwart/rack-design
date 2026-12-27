import type {
  DeviceMetadata,
  DevicePowerSpec,
  RackSpec,
  ShelfItemCatalogSpec,
  ZeroUPduCatalogSpec,
} from "../types.js";
import { createDefaultRegistry } from "./registry.js";

export interface RackPowerSummary {
  readonly totalMaxPowerWatts: number;
  readonly totalPoeBudgetWatts: number;
  readonly totalHeatDissipationBtuHr: number;
  readonly totalUpsCapacityVa: number;
  readonly totalUpsBatteryWh: number;
  readonly hasUpsBackup: boolean;
  readonly deviceCount: number;
  readonly shelfItemCount: number;
  readonly zeroUPduCount: number;
}

export interface ComputeRackPowerOptions {
  readonly resolveDeviceMetadata?: (slug: string) => DeviceMetadata | undefined;
  readonly resolveShelfItem?: (slug: string) => ShelfItemCatalogSpec | undefined;
  readonly resolveZeroUPdu?: (slug: string) => ZeroUPduCatalogSpec | undefined;
}

function mergePower(
  base?: DevicePowerSpec,
  override?: DevicePowerSpec,
): DevicePowerSpec | undefined {
  if (!base && !override) {
    return undefined;
  }
  return { ...base, ...override };
}

export function computeRackPowerSummary(
  rack: RackSpec,
  options?: ComputeRackPowerOptions,
): RackPowerSummary {
  const needsDefault =
    !options?.resolveDeviceMetadata || !options?.resolveShelfItem || !options?.resolveZeroUPdu;
  const fallbackRegistry = needsDefault ? createDefaultRegistry() : undefined;

  const resolveDeviceMetadata =
    options?.resolveDeviceMetadata ?? ((slug: string) => fallbackRegistry?.getMetadata(slug));
  const resolveShelfItem =
    options?.resolveShelfItem ?? ((slug: string) => fallbackRegistry?.getShelfItem(slug));
  const resolveZeroUPdu =
    options?.resolveZeroUPdu ?? ((slug: string) => fallbackRegistry?.getZeroUPdu(slug));

  let totalMaxPowerWatts = 0;
  let totalPoeBudgetWatts = 0;
  let totalHeatDissipationBtuHr = 0;
  let totalUpsCapacityVa = 0;
  let totalUpsBatteryWh = 0;
  let hasUpsBackup = false;
  let deviceCount = 0;
  let shelfItemCount = 0;
  let zeroUPduCount = 0;

  const accumulate = (power?: DevicePowerSpec): void => {
    if (!power) {
      return;
    }
    if (power.maxPowerWatts !== undefined) {
      totalMaxPowerWatts += power.maxPowerWatts;
    }
    if (power.poeBudgetWatts !== undefined) {
      totalPoeBudgetWatts += power.poeBudgetWatts;
    }
    if (power.heatDissipationBtuHr !== undefined) {
      totalHeatDissipationBtuHr += power.heatDissipationBtuHr;
    }
    if (power.upsCapacityVa !== undefined) {
      totalUpsCapacityVa += power.upsCapacityVa;
      if (power.upsCapacityVa > 0) {
        hasUpsBackup = true;
      }
    }
    if (power.upsBatteryWh !== undefined) {
      totalUpsBatteryWh += power.upsBatteryWh;
      if (power.upsBatteryWh > 0) {
        hasUpsBackup = true;
      }
    }
    if (power.upsBatteryBackup === true) {
      hasUpsBackup = true;
    }
  };

  for (const device of rack.devices) {
    deviceCount += 1;
    const meta = device.slug ? resolveDeviceMetadata(device.slug) : undefined;
    accumulate(mergePower(meta?.power, device.power));

    if (device.shelfItems) {
      for (const item of device.shelfItems) {
        shelfItemCount += 1;
        const shelfCatalog = item.slug ? resolveShelfItem(item.slug) : undefined;
        accumulate(mergePower(shelfCatalog?.power, item.power));
      }
    }
  }

  for (const hw of rack.hardware) {
    if (hw.kind !== "pdu-0u") {
      continue;
    }
    zeroUPduCount += 1;
    const pduCatalog = hw.slug ? resolveZeroUPdu(hw.slug) : undefined;
    accumulate(mergePower(pduCatalog?.power, hw.power));
  }

  return {
    totalMaxPowerWatts,
    totalPoeBudgetWatts,
    totalHeatDissipationBtuHr,
    totalUpsCapacityVa,
    totalUpsBatteryWh,
    hasUpsBackup,
    deviceCount,
    shelfItemCount,
    zeroUPduCount,
  };
}
