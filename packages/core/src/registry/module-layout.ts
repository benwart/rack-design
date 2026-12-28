import { getPortEffectiveDimensions } from "../port-standards.js";
import type {
  DeviceMetadata,
  DevicePlacement,
  InstalledModuleSpec,
  ModuleBayFace,
  ModuleBaySpec,
  ModuleSpec,
  PortCoord,
  ResolvedPort,
  ViewFace,
} from "../types.js";

export interface ModuleBayGeometry {
  readonly bay: ModuleBaySpec;
  readonly index: number;
  readonly face: ModuleBayFace;
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly cxMm: number;
  readonly cyMm: number;
}

export function moduleBayMatchesFace(bayFace: ModuleBayFace, targetFace: ViewFace): boolean {
  return bayFace === "both" || bayFace === targetFace;
}

export interface ResolvedInstalledModule {
  readonly module: InstalledModuleSpec;
  readonly bayGeometry: ModuleBayGeometry;
  readonly occupiedBayIds: readonly string[];
  readonly name: string;
  readonly baySpan: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly formFactor?: string;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  /** Rendered box coordinates inside the carrier tray. */
  readonly xMm: number;
  readonly yMm: number;
  readonly renderWidthMm: number;
  readonly renderHeightMm: number;
  readonly ports: readonly PortCoord[];
}

export function resolveDeviceModuleBays(
  device: DevicePlacement,
  metadata?: DeviceMetadata,
): readonly ModuleBaySpec[] {
  return device.moduleBays ?? metadata?.moduleBays ?? [];
}

export function computeModuleBayGeometries(params: {
  readonly bays: readonly ModuleBaySpec[];
  readonly bodyLeftMm: number;
  readonly bodyWidthMm: number;
  readonly deviceTopYMm: number;
  readonly deviceHeightMm: number;
  readonly defaultFace?: ViewFace;
}): readonly ModuleBayGeometry[] {
  const defaultFace: ViewFace = params.defaultFace ?? "front";

  // Precompute centered auto-layout X positions per face for bays without explicit dxMm
  const autoByFace = new Map<ModuleBayFace, { index: number; widthMm: number }[]>();
  for (let i = 0; i < params.bays.length; i++) {
    const bay = params.bays[i];
    if (!bay || bay.dxMm !== undefined) {
      continue;
    }
    const face = bay.face ?? defaultFace;
    const list = autoByFace.get(face) ?? [];
    list.push({ index: i, widthMm: bay.widthMm });
    autoByFace.set(face, list);
  }

  const autoXByIndex = new Map<number, number>();
  for (const list of autoByFace.values()) {
    const count = list.length;
    if (count === 0) {
      continue;
    }
    const totalW = list.reduce((sum, entry) => sum + entry.widthMm, 0);
    const gap = Math.min(8, Math.max(0, (params.bodyWidthMm - totalW) / (count + 1)));
    const groupW = totalW + gap * Math.max(0, count - 1);
    let cursorX = params.bodyLeftMm + Math.max(0, (params.bodyWidthMm - groupW) / 2);
    for (const entry of list) {
      autoXByIndex.set(entry.index, cursorX);
      cursorX += entry.widthMm + gap;
    }
  }

  const results: ModuleBayGeometry[] = [];
  for (let i = 0; i < params.bays.length; i++) {
    const bay = params.bays[i];
    if (!bay) {
      continue;
    }
    const face = bay.face ?? defaultFace;
    const maxHeight = Math.max(8, params.deviceHeightMm - 6);
    const heightMm = Math.min(maxHeight, bay.heightMm ?? Math.max(12, params.deviceHeightMm - 8));
    const xMm =
      bay.dxMm !== undefined
        ? params.bodyLeftMm + bay.dxMm
        : (autoXByIndex.get(i) ?? params.bodyLeftMm);
    const yMm =
      bay.dyMm !== undefined
        ? params.deviceTopYMm + bay.dyMm
        : params.deviceTopYMm + (params.deviceHeightMm - heightMm) / 2;

    results.push({
      bay,
      index: i,
      face,
      xMm: Number(xMm.toFixed(3)),
      yMm: Number(yMm.toFixed(3)),
      widthMm: Number(bay.widthMm.toFixed(3)),
      heightMm: Number(heightMm.toFixed(3)),
      cxMm: Number((xMm + bay.widthMm / 2).toFixed(3)),
      cyMm: Number((yMm + heightMm / 2).toFixed(3)),
    });
  }

  return results;
}

export function resolveInstalledModules(params: {
  readonly device: DevicePlacement;
  readonly bayGeometries: readonly ModuleBayGeometry[];
  readonly resolveModule: (slug: string) => ModuleSpec | undefined;
}): readonly ResolvedInstalledModule[] {
  if (!params.device.modules || params.device.modules.length === 0) {
    return [];
  }

  const geomById = new Map<string, ModuleBayGeometry>(
    params.bayGeometries.map((g) => [g.bay.id, g]),
  );

  const resolved: ResolvedInstalledModule[] = [];
  for (const mod of params.device.modules) {
    const bayGeom = geomById.get(mod.bay);
    if (!bayGeom) {
      continue;
    }
    const catalog = mod.slug ? params.resolveModule(mod.slug) : undefined;
    const name = mod.name ?? catalog?.name ?? mod.slug ?? mod.bay;
    const baySpan = mod.baySpan ?? catalog?.baySpan ?? 1;
    const formFactor = mod.formFactor ?? catalog?.formFactor;
    const imageHref = mod.imageHref ?? catalog?.imageHref;
    const rearImageHref = mod.rearImageHref ?? catalog?.rearImageHref;
    const ports = mod.ports ?? catalog?.ports ?? [];

    const contiguous: ModuleBayGeometry[] = [bayGeom];
    for (let offset = 1; offset < baySpan; offset++) {
      const nextGeom = params.bayGeometries[bayGeom.index + offset];
      if (nextGeom && nextGeom.face === bayGeom.face) {
        contiguous.push(nextGeom);
      } else {
        break;
      }
    }

    const firstBay = contiguous[0] ?? bayGeom;
    const lastBay = contiguous[contiguous.length - 1] ?? bayGeom;
    const spanWidthMm = Math.max(firstBay.widthMm, lastBay.xMm + lastBay.widthMm - firstBay.xMm);
    const widthMm = mod.widthMm ?? catalog?.widthMm ?? spanWidthMm;
    const heightMm = mod.heightMm ?? catalog?.heightMm ?? firstBay.heightMm;

    const renderWidthMm = Math.min(widthMm, spanWidthMm);
    const renderHeightMm = Math.min(heightMm, firstBay.heightMm);
    const xMm = firstBay.xMm + (spanWidthMm - renderWidthMm) / 2;
    const yMm = firstBay.yMm + (firstBay.heightMm - renderHeightMm) / 2;

    resolved.push({
      module: mod,
      bayGeometry: bayGeom,
      occupiedBayIds: contiguous.map((g) => g.bay.id),
      name,
      baySpan,
      widthMm: Number(widthMm.toFixed(3)),
      heightMm: Number(heightMm.toFixed(3)),
      ...(formFactor !== undefined ? { formFactor } : {}),
      ...(imageHref !== undefined ? { imageHref } : {}),
      ...(rearImageHref !== undefined ? { rearImageHref } : {}),
      xMm: Number(xMm.toFixed(3)),
      yMm: Number(yMm.toFixed(3)),
      renderWidthMm: Number(renderWidthMm.toFixed(3)),
      renderHeightMm: Number(renderHeightMm.toFixed(3)),
      ports,
    });
  }

  return resolved;
}

export function resolveModulePorts(
  deviceId: string,
  installed: ResolvedInstalledModule,
): readonly ResolvedPort[] {
  if (installed.ports.length === 0) {
    return [];
  }

  const portsByFace = new Map<ViewFace, PortCoord[]>();
  for (const coord of installed.ports) {
    const portFace: ViewFace =
      installed.bayGeometry.face === "both" ? coord.face : installed.bayGeometry.face;
    const list = portsByFace.get(portFace) ?? [];
    list.push(coord);
    portsByFace.set(portFace, list);
  }

  const padX = Math.min(4, installed.renderWidthMm / 2);
  const padY = Math.min(4, installed.renderHeightMm / 2);
  const resolved: ResolvedPort[] = [];

  for (const [portFace, facePorts] of portsByFace.entries()) {
    const count = facePorts.length;
    const widths = facePorts.map(
      (c) => getPortEffectiveDimensions(c.connector, c.rotationDeg).widthMm,
    );
    const totalW = widths.reduce((sum, w) => sum + w, 0);
    const autoGap =
      count > 1 && totalW <= installed.renderWidthMm
        ? (installed.renderWidthMm - totalW) / (count + 1)
        : 0;
    let autoCursor = autoGap;

    for (let i = 0; i < count; i++) {
      const coord = facePorts[i];
      if (!coord) {
        continue;
      }
      const dims = getPortEffectiveDimensions(coord.connector, coord.rotationDeg);

      let xMm: number;
      if (coord.dxMm !== undefined || coord.nx !== undefined) {
        const localX =
          coord.dxMm !== undefined ? coord.dxMm : (coord.nx ?? 0.5) * installed.renderWidthMm;
        xMm =
          installed.xMm +
          Math.min(Math.max(localX, padX), Math.max(padX, installed.renderWidthMm - padX));
      } else if (count === 1) {
        xMm = installed.xMm + installed.renderWidthMm / 2;
      } else if (totalW <= installed.renderWidthMm) {
        xMm = installed.xMm + autoCursor + dims.widthMm / 2;
        autoCursor += dims.widthMm + autoGap;
      } else {
        const margin = Math.min(18, installed.renderWidthMm / (count + 1));
        const usable = Math.max(0, installed.renderWidthMm - 2 * margin);
        xMm = installed.xMm + margin + (i * usable) / (count - 1);
      }

      let yMm: number;
      if (coord.dyMm !== undefined || coord.ny !== undefined) {
        const localY =
          coord.dyMm !== undefined ? coord.dyMm : (coord.ny ?? 0.62) * installed.renderHeightMm;
        yMm =
          installed.yMm +
          Math.min(Math.max(localY, padY), Math.max(padY, installed.renderHeightMm - padY));
      } else {
        const halfH = dims.heightMm / 2;
        const preferredLocalY = installed.renderHeightMm * 0.64;
        const clampedLocalY =
          dims.heightMm <= installed.renderHeightMm
            ? Math.min(Math.max(preferredLocalY, halfH), installed.renderHeightMm - halfH)
            : installed.renderHeightMm / 2;
        yMm = installed.yMm + clampedLocalY;
      }

      const qualifiedPortId = `${installed.module.bay}/${coord.portId}`;
      resolved.push({
        key: `${deviceId}:${qualifiedPortId}`,
        deviceId,
        portId: qualifiedPortId,
        face: portFace,
        xMm: Number(xMm.toFixed(3)),
        yMm: Number(yMm.toFixed(3)),
        exitDir: coord.exitDir ?? "out",
        ...(coord.connector !== undefined ? { connector: coord.connector } : {}),
        ...(coord.category !== undefined ? { category: coord.category } : {}),
        ...(coord.direction !== undefined ? { direction: coord.direction } : {}),
        ...(coord.gender !== undefined ? { gender: coord.gender } : {}),
        ...(coord.supportedCables !== undefined ? { supportedCables: coord.supportedCables } : {}),
        ...(coord.maxSpeedGbps !== undefined ? { maxSpeedGbps: coord.maxSpeedGbps } : {}),
        ...(coord.maxPowerWatts !== undefined ? { maxPowerWatts: coord.maxPowerWatts } : {}),
        ...(coord.poeWatts !== undefined ? { poeWatts: coord.poeWatts } : {}),
        ...(coord.maxBandwidthGbps !== undefined
          ? { maxBandwidthGbps: coord.maxBandwidthGbps }
          : {}),
        ...(coord.outletBank !== undefined ? { outletBank: coord.outletBank } : {}),
        ...(coord.switched !== undefined ? { switched: coord.switched } : {}),
        ...(coord.batteryBacked !== undefined ? { batteryBacked: coord.batteryBacked } : {}),
        ...(coord.surgeProtected !== undefined ? { surgeProtected: coord.surgeProtected } : {}),
        ...(coord.impedanceOhms !== undefined ? { impedanceOhms: coord.impedanceOhms } : {}),
        ...(coord.sdiStandard !== undefined ? { sdiStandard: coord.sdiStandard } : {}),
        ...(coord.signalLevel !== undefined ? { signalLevel: coord.signalLevel } : {}),
        ...(coord.balanced !== undefined ? { balanced: coord.balanced } : {}),
        ...(coord.phantomPower48v !== undefined ? { phantomPower48v: coord.phantomPower48v } : {}),
        ...(coord.avProtocol !== undefined ? { avProtocol: coord.avProtocol } : {}),
        ...(coord.dmxUniverse !== undefined ? { dmxUniverse: coord.dmxUniverse } : {}),
        ...(coord.rotationDeg !== undefined ? { rotationDeg: coord.rotationDeg } : {}),
      });
    }
  }

  return resolved;
}
