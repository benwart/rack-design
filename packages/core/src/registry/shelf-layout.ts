import { getPortEffectiveDimensions } from "../port-standards.js";
import { CLEAR_OPENING_MM, U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type {
  DeviceMetadata,
  DevicePlacement,
  DevicePowerSpec,
  DriveBayArraySpec,
  PortCoord,
  RackShelfMountStyle,
  RackShelfSpec,
  RackShelfSupportDirection,
  RackSpec,
  ResolvedPort,
  ShelfItemCatalogSpec,
  ShelfItemSpec,
  ViewFace,
} from "../types.js";
import { normalizeDriveBayArrays } from "./drive-bays.js";
import { RAIL_WIDTH_MM } from "./subwidth-layout.js";

export const DEFAULT_SHELF_DECK_THICKNESS_MM = 3.0;
export const DEFAULT_SHELF_USABLE_WIDTH_MM = 440;
export const DEFAULT_SHELF_ITEM_GAP_MM = 12;

export interface ShelfGeometry {
  readonly panelLeftMm: number;
  readonly usableLeftMm: number;
  readonly usableWidthMm: number;
  readonly deckThicknessMm: number;
  readonly deckTopYMm: number;
  readonly shelfBottomYMm: number;
  readonly headroomTopYMm: number;
  readonly effectiveHeadroomU: number;
  readonly renderHeadroomU: number;
  readonly reservedTopU: number;
  readonly usableHeightMm: number;
  readonly supportU: number;
  readonly supportDirection: RackShelfSupportDirection;
  readonly mountStyle: RackShelfMountStyle;
  readonly maxLoadKg?: number;
}

export interface ResolvedShelfItem {
  readonly item: ShelfItemSpec;
  readonly manufacturer?: string;
  readonly name: string;
  readonly face: ViewFace;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly depthMm?: number;
  readonly weightKg?: number;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly driveBays: readonly DriveBayArraySpec[];
  readonly power?: DevicePowerSpec;
  /** Offset of item left edge inside [0, usableWidthMm]. */
  readonly xStartMm: number;
  /** Offset of item right edge inside [0, usableWidthMm]. */
  readonly xEndMm: number;
  /** Absolute SVG X of item left edge. */
  readonly xMm: number;
  /** Absolute SVG Y of item top edge (bottom rests flush on deckTopYMm). */
  readonly yMm: number;
  readonly ports: readonly PortCoord[];
}

export function resolveDeviceShelf(
  device: DevicePlacement,
  metadata?: DeviceMetadata,
): RackShelfSpec | undefined {
  if (device.shelf && metadata?.shelf) {
    return { ...metadata.shelf, ...device.shelf };
  }
  if (device.shelf) {
    return device.shelf;
  }
  if (metadata?.shelf) {
    return metadata.shelf;
  }
  if (device.shelfItems && device.shelfItems.length > 0) {
    return {};
  }
  return undefined;
}

export function computeShelfGeometry(params: {
  readonly rack: RackSpec;
  readonly device: DevicePlacement;
  readonly shelf: RackShelfSpec;
  readonly panelLeftMm: number;
}): ShelfGeometry {
  const { rack, device, shelf, panelLeftMm } = params;
  const mountStyle: RackShelfMountStyle = shelf.mountStyle ?? "cantilever";
  const supportDirection: RackShelfSupportDirection = shelf.supportDirection ?? "below";
  const supportU = Math.max(1, shelf.supportU ?? 1);
  const deckThicknessMm = shelf.deckThicknessMm ?? DEFAULT_SHELF_DECK_THICKNESS_MM;
  const usableWidthMm = Math.min(
    CLEAR_OPENING_MM,
    shelf.usableWidthMm ?? DEFAULT_SHELF_USABLE_WIDTH_MM,
  );
  const effectiveHeadroomU = Math.max(device.uHeight, shelf.clearanceU ?? device.uHeight);
  const reservedTopU = device.uStart + effectiveHeadroomU - 1;
  const maxRenderableU = Math.max(1, rack.uTotal - device.uStart + 1);
  const renderHeadroomU = Math.min(effectiveHeadroomU, maxRenderableU);

  const shelfBottomYMm = uToTopYMm(rack.uTotal, device.uStart, 1) + U_HEIGHT_MM;
  const headroomTopYMm = uToTopYMm(rack.uTotal, device.uStart, renderHeadroomU);
  const deckTopYMm = shelfBottomYMm - deckThicknessMm;
  const usableHeightMm = Math.max(0, effectiveHeadroomU * U_HEIGHT_MM - deckThicknessMm);
  const usableLeftMm = panelLeftMm + RAIL_WIDTH_MM + (CLEAR_OPENING_MM - usableWidthMm) / 2;

  return {
    panelLeftMm: Number(panelLeftMm.toFixed(3)),
    usableLeftMm: Number(usableLeftMm.toFixed(3)),
    usableWidthMm: Number(usableWidthMm.toFixed(3)),
    deckThicknessMm: Number(deckThicknessMm.toFixed(3)),
    deckTopYMm: Number(deckTopYMm.toFixed(3)),
    shelfBottomYMm: Number(shelfBottomYMm.toFixed(3)),
    headroomTopYMm: Number(headroomTopYMm.toFixed(3)),
    effectiveHeadroomU,
    renderHeadroomU,
    reservedTopU,
    usableHeightMm: Number(usableHeightMm.toFixed(3)),
    supportU,
    supportDirection,
    mountStyle,
    ...(shelf.maxLoadKg !== undefined ? { maxLoadKg: shelf.maxLoadKg } : {}),
  };
}

export function resolveShelfItems(params: {
  readonly device: DevicePlacement;
  readonly shelfGeom: ShelfGeometry;
  readonly resolveShelfItem: (slug: string) => ShelfItemCatalogSpec | undefined;
}): readonly ResolvedShelfItem[] {
  const rawItems = params.device.shelfItems;
  if (!rawItems || rawItems.length === 0) {
    return [];
  }

  interface PreparedItem {
    readonly index: number;
    readonly item: ShelfItemSpec;
    readonly manufacturer?: string;
    readonly name: string;
    readonly face: ViewFace;
    readonly widthMm: number;
    readonly heightMm: number;
    readonly depthMm?: number;
    readonly weightKg?: number;
    readonly imageHref?: string;
    readonly rearImageHref?: string;
    readonly driveBays: readonly DriveBayArraySpec[];
    readonly power?: DevicePowerSpec;
    readonly ports: readonly PortCoord[];
    readonly isAutoX: boolean;
  }

  const prepared: PreparedItem[] = rawItems.map((item, index) => {
    const catalog = item.slug ? params.resolveShelfItem(item.slug) : undefined;
    const manufacturer = item.manufacturer ?? catalog?.manufacturer;
    const name = item.name ?? catalog?.name ?? item.slug ?? item.id;
    const face: ViewFace = item.face ?? "front";
    const widthMm = item.widthMm ?? catalog?.widthMm ?? 120;
    const heightMm = item.heightMm ?? catalog?.heightMm ?? 36;
    const depthMm = item.depthMm ?? catalog?.depthMm;
    const weightKg = item.weightKg ?? catalog?.weightKg;
    const imageHref = item.imageHref ?? catalog?.imageHref;
    const rearImageHref = item.rearImageHref ?? catalog?.rearImageHref;
    const driveBays = normalizeDriveBayArrays(item.driveBays ?? catalog?.driveBays);
    const power = catalog?.power || item.power ? { ...catalog?.power, ...item.power } : undefined;
    const ports = item.ports ?? catalog?.ports ?? [];
    const isAutoX = item.xOffsetMm === undefined && item.align === undefined;
    return {
      index,
      item,
      ...(manufacturer !== undefined ? { manufacturer } : {}),
      name,
      face,
      widthMm,
      heightMm,
      ...(depthMm !== undefined ? { depthMm } : {}),
      ...(weightKg !== undefined ? { weightKg } : {}),
      ...(imageHref !== undefined ? { imageHref } : {}),
      ...(rearImageHref !== undefined ? { rearImageHref } : {}),
      driveBays,
      ...(power !== undefined ? { power } : {}),
      ports,
      isAutoX,
    };
  });

  // Compute auto-laid-out horizontal X positions per face
  const autoByFace = new Map<ViewFace, PreparedItem[]>();
  for (const entry of prepared) {
    if (!entry.isAutoX) {
      continue;
    }
    const list = autoByFace.get(entry.face) ?? [];
    list.push(entry);
    autoByFace.set(entry.face, list);
  }

  const autoXStartByIndex = new Map<number, number>();
  for (const list of autoByFace.values()) {
    const count = list.length;
    if (count === 0) {
      continue;
    }
    const totalW = list.reduce((sum, entry) => sum + entry.widthMm, 0);
    if (totalW <= params.shelfGeom.usableWidthMm) {
      const gap = Math.min(
        DEFAULT_SHELF_ITEM_GAP_MM,
        Math.max(0, (params.shelfGeom.usableWidthMm - totalW) / (count + 1)),
      );
      const groupW = totalW + gap * Math.max(0, count - 1);
      let cursor = Math.max(0, (params.shelfGeom.usableWidthMm - groupW) / 2);
      for (const entry of list) {
        autoXStartByIndex.set(entry.index, cursor);
        cursor += entry.widthMm + gap;
      }
    } else {
      let cursor = 0;
      for (const entry of list) {
        autoXStartByIndex.set(entry.index, cursor);
        cursor += entry.widthMm;
      }
    }
  }

  return prepared.map((entry) => {
    let xStartMm: number;
    if (entry.item.xOffsetMm !== undefined) {
      xStartMm = entry.item.xOffsetMm;
    } else if (entry.item.align === "center") {
      xStartMm = (params.shelfGeom.usableWidthMm - entry.widthMm) / 2;
    } else if (entry.item.align === "right") {
      xStartMm = params.shelfGeom.usableWidthMm - entry.widthMm;
    } else if (entry.item.align === "left") {
      xStartMm = 0;
    } else {
      xStartMm = autoXStartByIndex.get(entry.index) ?? 0;
    }

    const xEndMm = xStartMm + entry.widthMm;
    const xMm = params.shelfGeom.usableLeftMm + xStartMm;
    // Rest flush on top of the metal shelf deck
    const yMm = params.shelfGeom.deckTopYMm - entry.heightMm;

    return {
      item: entry.item,
      ...(entry.manufacturer !== undefined ? { manufacturer: entry.manufacturer } : {}),
      name: entry.name,
      face: entry.face,
      widthMm: Number(entry.widthMm.toFixed(3)),
      heightMm: Number(entry.heightMm.toFixed(3)),
      ...(entry.depthMm !== undefined ? { depthMm: entry.depthMm } : {}),
      ...(entry.weightKg !== undefined ? { weightKg: entry.weightKg } : {}),
      ...(entry.imageHref !== undefined ? { imageHref: entry.imageHref } : {}),
      ...(entry.rearImageHref !== undefined ? { rearImageHref: entry.rearImageHref } : {}),
      driveBays: entry.driveBays,
      ...(entry.power !== undefined ? { power: entry.power } : {}),
      xStartMm: Number(xStartMm.toFixed(3)),
      xEndMm: Number(xEndMm.toFixed(3)),
      xMm: Number(xMm.toFixed(3)),
      yMm: Number(yMm.toFixed(3)),
      ports: entry.ports,
    };
  });
}

export function resolveShelfItemPorts(
  deviceId: string,
  resolvedItem: ResolvedShelfItem,
): readonly ResolvedPort[] {
  if (resolvedItem.ports.length === 0) {
    return [];
  }

  // Group ports by face so front and rear ports auto-space independently
  const byFace = new Map<ViewFace, PortCoord[]>();
  for (const coord of resolvedItem.ports) {
    const list = byFace.get(coord.face) ?? [];
    list.push(coord);
    byFace.set(coord.face, list);
  }

  const padX = Math.min(4, resolvedItem.widthMm / 2);
  const padY = Math.min(4, resolvedItem.heightMm / 2);
  const resolved: ResolvedPort[] = [];
  for (const [face, coords] of byFace.entries()) {
    const count = coords.length;
    const widths = coords.map(
      (c) => getPortEffectiveDimensions(c.connector, c.rotationDeg).widthMm,
    );
    const totalW = widths.reduce((sum, w) => sum + w, 0);
    const autoGap =
      count > 1 && totalW <= resolvedItem.widthMm
        ? (resolvedItem.widthMm - totalW) / (count + 1)
        : 0;
    let autoCursor = autoGap;

    for (let i = 0; i < count; i++) {
      const coord = coords[i];
      if (!coord) {
        continue;
      }
      const dims = getPortEffectiveDimensions(coord.connector, coord.rotationDeg);

      let xMm: number;
      if (coord.dxMm !== undefined || coord.nx !== undefined) {
        const localX =
          coord.dxMm !== undefined ? coord.dxMm : (coord.nx ?? 0.5) * resolvedItem.widthMm;
        xMm =
          resolvedItem.xMm +
          Math.min(Math.max(localX, padX), Math.max(padX, resolvedItem.widthMm - padX));
      } else if (count === 1) {
        xMm = resolvedItem.xMm + resolvedItem.widthMm / 2;
      } else if (totalW <= resolvedItem.widthMm) {
        xMm = resolvedItem.xMm + autoCursor + dims.widthMm / 2;
        autoCursor += dims.widthMm + autoGap;
      } else {
        const margin = Math.min(20, resolvedItem.widthMm / (count + 1));
        const usable = Math.max(0, resolvedItem.widthMm - 2 * margin);
        xMm = resolvedItem.xMm + margin + (i * usable) / (count - 1);
      }

      let yMm: number;
      if (coord.dyMm !== undefined || coord.ny !== undefined) {
        const localY =
          coord.dyMm !== undefined ? coord.dyMm : (coord.ny ?? 0.62) * resolvedItem.heightMm;
        yMm =
          resolvedItem.yMm +
          Math.min(Math.max(localY, padY), Math.max(padY, resolvedItem.heightMm - padY));
      } else {
        const halfH = dims.heightMm / 2;
        const preferredLocalY = Math.min(resolvedItem.heightMm - 7, resolvedItem.heightMm * 0.62);
        const clampedLocalY =
          dims.heightMm <= resolvedItem.heightMm
            ? Math.min(Math.max(preferredLocalY, halfH), resolvedItem.heightMm - halfH)
            : resolvedItem.heightMm / 2;
        yMm = resolvedItem.yMm + clampedLocalY;
      }

      const qualifiedPortId = `${resolvedItem.item.id}/${coord.portId}`;
      resolved.push({
        key: `${deviceId}:${qualifiedPortId}`,
        deviceId,
        portId: qualifiedPortId,
        face,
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
