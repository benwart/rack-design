import { rackHeightMm, sideChannelWidthMm, U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type {
  CableManagementItem,
  PortCoord,
  RackSpec,
  ResolvedPort,
  SideFace,
  ZeroUPduCatalogSpec,
} from "../types.js";

export interface ZeroUPduGeometry {
  readonly side: SideFace;
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly sourceWidthMm: number;
  readonly sourceHeightMm: number;
}

export function computeZeroUPduGeometry(
  rack: RackSpec,
  item: CableManagementItem,
  catalog?: ZeroUPduCatalogSpec,
): ZeroUPduGeometry {
  const side: SideFace = item.side === "left" ? "left" : "right";
  const channelW = sideChannelWidthMm(rack.widthMm);
  const rackH = rackHeightMm(rack.uTotal);

  const rawW = item.widthMm ?? catalog?.widthMm;
  let widthMm: number;
  let xMm: number;
  let sourceWidthMm: number;
  if (rawW !== undefined) {
    widthMm = Math.min(rawW, Math.max(12, channelW - 4));
    xMm =
      side === "left"
        ? (channelW - widthMm) / 2
        : rack.widthMm - channelW + (channelW - widthMm) / 2;
    sourceWidthMm = rawW;
  } else {
    xMm = side === "left" ? 8 : rack.widthMm - channelW + 8;
    widthMm = Math.max(12, channelW - 16);
    sourceWidthMm = widthMm;
  }

  const rawH = item.heightMm ?? catalog?.heightMm;
  let yMm: number;
  let heightMm: number;
  let sourceHeightMm: number;
  if (item.uStart !== undefined) {
    const uH = item.uHeight ?? 1;
    yMm = uToTopYMm(rack.uTotal, item.uStart, uH);
    heightMm = uH * U_HEIGHT_MM;
    sourceHeightMm = rawH ?? heightMm;
  } else if (rawH !== undefined) {
    heightMm = Math.min(rawH, Math.max(12, rackH - 8));
    yMm = Math.max(4, (rackH - heightMm) / 2);
    sourceHeightMm = rawH;
  } else {
    yMm = 8;
    heightMm = rackH - 16;
    sourceHeightMm = heightMm;
  }

  return {
    side,
    xMm: Number(xMm.toFixed(3)),
    yMm: Number(yMm.toFixed(3)),
    widthMm: Number(widthMm.toFixed(3)),
    heightMm: Number(heightMm.toFixed(3)),
    sourceWidthMm: Number(sourceWidthMm.toFixed(3)),
    sourceHeightMm: Number(sourceHeightMm.toFixed(3)),
  };
}

export function resolveZeroUPduPorts(
  rack: RackSpec,
  item: CableManagementItem,
  catalog?: ZeroUPduCatalogSpec,
): readonly ResolvedPort[] {
  const merged = new Map<string, PortCoord>();
  if (catalog?.ports) {
    for (const coord of catalog.ports) {
      merged.set(coord.portId, coord);
    }
  }
  if (item.ports) {
    for (const coord of item.ports) {
      merged.set(coord.portId, coord);
    }
  }

  if (merged.size === 0) {
    return [];
  }

  const geom = computeZeroUPduGeometry(rack, item, catalog);
  const scaleX = geom.sourceWidthMm > 0 ? geom.widthMm / geom.sourceWidthMm : 1;
  const scaleY = geom.sourceHeightMm > 0 ? geom.heightMm / geom.sourceHeightMm : 1;
  const defaultExitDir = geom.side === "left" ? "right" : "left";

  const resolved: ResolvedPort[] = [];
  for (const coord of merged.values()) {
    const localX =
      coord.dxMm !== undefined
        ? coord.dxMm * scaleX
        : coord.nx !== undefined
          ? coord.nx * geom.widthMm
          : geom.widthMm / 2;
    const localY =
      coord.dyMm !== undefined
        ? coord.dyMm * scaleY
        : coord.ny !== undefined
          ? coord.ny * geom.heightMm
          : geom.heightMm / 2;

    resolved.push({
      key: `${item.id}:${coord.portId}`,
      deviceId: item.id,
      portId: coord.portId,
      face: coord.face,
      xMm: Number((geom.xMm + localX).toFixed(3)),
      yMm: Number((geom.yMm + localY).toFixed(3)),
      exitDir: coord.exitDir ?? defaultExitDir,
      ...(coord.connector !== undefined ? { connector: coord.connector } : {}),
      ...(coord.category !== undefined ? { category: coord.category } : {}),
      ...(coord.direction !== undefined ? { direction: coord.direction } : {}),
      ...(coord.gender !== undefined ? { gender: coord.gender } : {}),
      ...(coord.supportedCables !== undefined ? { supportedCables: coord.supportedCables } : {}),
      ...(coord.maxSpeedGbps !== undefined ? { maxSpeedGbps: coord.maxSpeedGbps } : {}),
      ...(coord.maxPowerWatts !== undefined ? { maxPowerWatts: coord.maxPowerWatts } : {}),
      ...(coord.poeWatts !== undefined ? { poeWatts: coord.poeWatts } : {}),
      ...(coord.maxBandwidthGbps !== undefined ? { maxBandwidthGbps: coord.maxBandwidthGbps } : {}),
      ...(coord.outletBank !== undefined ? { outletBank: coord.outletBank } : {}),
      ...(coord.switched !== undefined ? { switched: coord.switched } : {}),
      ...(coord.batteryBacked !== undefined ? { batteryBacked: coord.batteryBacked } : {}),
      ...(coord.surgeProtected !== undefined ? { surgeProtected: coord.surgeProtected } : {}),
      ...(coord.rotationDeg !== undefined ? { rotationDeg: coord.rotationDeg } : {}),
    });
  }

  return resolved;
}
