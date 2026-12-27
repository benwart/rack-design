import {
  createDefaultRegistry,
  resolveCableSpec,
  resolveDeviceShelf,
  resolvePorts,
  resolveRackConfiguration,
} from "../registry/index.js";
import { buildPortIndex, lookupPort } from "../router/corridors.js";
import { U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type {
  CableCatalogSpec,
  CableSpec,
  CableType,
  DeviceMetadata,
  DevicePlacement,
  Diagnostic,
  PortRef,
  RackModelSpec,
  RackSpec,
  ResolvedPort,
  ShelfItemCatalogSpec,
  ViewFace,
} from "../types.js";
import { isExternalEndpoint } from "../types.js";

const DEPTH_EPSILON_MM = 1e-6;

export interface ValidateRackDepthOptions {
  readonly resolveDeviceMetadata?: (slug: string) => DeviceMetadata | undefined;
  readonly resolveRackModel?: (slug: string) => RackModelSpec | undefined;
  readonly resolveShelfItem?: (slug: string) => ShelfItemCatalogSpec | undefined;
  readonly resolveCable?: (slug: string) => CableCatalogSpec | undefined;
  readonly ports?: ReadonlyMap<string, ResolvedPort>;
}

interface LeftViewRailGeometry {
  readonly frontRailX: number;
  readonly rearLimitX: number;
}

interface ResolvedDeviceDepthInfo {
  readonly device: DevicePlacement;
  readonly metadata?: DeviceMetadata;
  readonly depthMm?: number;
  readonly isShelf: boolean;
  readonly shelfIsFullDepth: boolean;
  readonly isFullDepth: boolean;
}

function computeLeftViewRails(depthMm: number, usableDepthMm: number): LeftViewRailGeometry {
  const slackMm = Math.max(0, depthMm - usableDepthMm);
  const frontSetbackMm = Math.round(slackMm * 0.4);
  const frontRailX = depthMm - frontSetbackMm;
  const rearLimitX = frontRailX - usableDepthMm;
  return { frontRailX, rearLimitX };
}

function roundMm(value: number): number {
  return Number(value.toFixed(3));
}

function deviceCenterYMm(rack: RackSpec, uStart: number, uHeight: number): number {
  const topYMm = uToTopYMm(rack.uTotal, uStart, uHeight);
  return roundMm(topYMm + (uHeight * U_HEIGHT_MM) / 2);
}

function resolvePortFaceFallback(
  device: DevicePlacement,
  metadata: DeviceMetadata | undefined,
  portId: string,
): ViewFace | undefined {
  const inlinePort = device.ports?.find((p) => p.portId === portId);
  if (inlinePort) {
    return inlinePort.face;
  }
  if (!metadata) {
    return undefined;
  }
  const allSpecs = [
    ...metadata.interfaces,
    ...(metadata.powerPorts ?? []),
    ...(metadata.consolePorts ?? []),
    ...(metadata.frontPorts ?? []),
    ...(metadata.rearPorts ?? []),
  ];
  const matched = allSpecs.find((p) => p.name === portId);
  return matched ? (matched.face ?? device.face) : undefined;
}

function resolveEndpointFace(
  ref: PortRef,
  ports: ReadonlyMap<string, ResolvedPort>,
  portIndex: ReadonlyMap<string, ResolvedPort>,
  deviceById: ReadonlyMap<string, ResolvedDeviceDepthInfo>,
): ViewFace | undefined {
  const resolved = lookupPort(ports, portIndex, ref);
  if (resolved) {
    return resolved.face;
  }
  const info = deviceById.get(ref.deviceId);
  if (!info) {
    return undefined;
  }
  return resolvePortFaceFallback(info.device, info.metadata, ref.portId);
}

function findMaxOppositeFaceBootClearance(
  device: DevicePlacement,
  cables: readonly CableSpec[],
  ports: ReadonlyMap<string, ResolvedPort>,
  portIndex: ReadonlyMap<string, ResolvedPort>,
  deviceById: ReadonlyMap<string, ResolvedDeviceDepthInfo>,
  resolveCable?: (slug: string) => CableCatalogSpec | undefined,
):
  | { readonly bootClearanceMm: number; readonly cable: CableSpec; readonly type: CableType }
  | undefined {
  const oppositeFace: ViewFace = device.face === "front" ? "rear" : "front";
  let best:
    | { readonly bootClearanceMm: number; readonly cable: CableSpec; readonly type: CableType }
    | undefined;

  for (const cable of cables) {
    let touchesOppositeFace = false;
    if (!isExternalEndpoint(cable.from) && cable.from.deviceId === device.id) {
      const face = resolveEndpointFace(cable.from, ports, portIndex, deviceById);
      if (face === oppositeFace) {
        touchesOppositeFace = true;
      }
    }
    if (!touchesOppositeFace && !isExternalEndpoint(cable.to) && cable.to.deviceId === device.id) {
      const face = resolveEndpointFace(cable.to, ports, portIndex, deviceById);
      if (face === oppositeFace) {
        touchesOppositeFace = true;
      }
    }
    if (!touchesOppositeFace) {
      continue;
    }

    const resolved = resolveCableSpec(cable, resolveCable);
    if (!resolved) {
      continue;
    }
    const bootClearanceMm = resolved.bootClearanceMm;
    if (!best || bootClearanceMm > best.bootClearanceMm) {
      best = { bootClearanceMm, cable, type: resolved.type };
    }
  }

  return best;
}

function isFlaggedByShelfOverlapValidator(
  a: ResolvedDeviceDepthInfo,
  b: ResolvedDeviceDepthInfo,
): boolean {
  if (a.isShelf && (a.shelfIsFullDepth || b.isFullDepth)) {
    return true;
  }
  if (b.isShelf && (b.shelfIsFullDepth || a.isFullDepth)) {
    return true;
  }
  return false;
}

function validateDeviceDepthAndClearance(
  rack: RackSpec,
  devices: readonly ResolvedDeviceDepthInfo[],
  deviceById: ReadonlyMap<string, ResolvedDeviceDepthInfo>,
  usableDepthMm: number,
  rails: LeftViewRailGeometry,
  ports: ReadonlyMap<string, ResolvedPort>,
  portIndex: ReadonlyMap<string, ResolvedPort>,
  resolveCable: ((slug: string) => CableCatalogSpec | undefined) | undefined,
  diagnostics: Diagnostic[],
): void {
  for (const info of devices) {
    const { device, depthMm } = info;
    if (depthMm === undefined) {
      continue;
    }

    const yCenter = deviceCenterYMm(rack, device.uStart, device.uHeight);

    if (depthMm > usableDepthMm + DEPTH_EPSILON_MM) {
      const overflowEdgeX = device.face === "rear" ? rails.frontRailX : rails.rearLimitX;
      diagnostics.push({
        severity: "error",
        code: "DEVICE_DEPTH_EXCEEDS_RACK",
        message: `Device "${device.id}" depth (${depthMm} mm) exceeds usable rack depth (${usableDepthMm} mm).`,
        location: {
          xMm: roundMm(overflowEdgeX),
          yMm: yCenter,
          face: "left",
        },
        ...(device.line !== undefined ? { line: device.line } : {}),
        ...(device.column !== undefined ? { column: device.column } : {}),
      });
      continue;
    }

    const maxBoot = findMaxOppositeFaceBootClearance(
      device,
      rack.cables,
      ports,
      portIndex,
      deviceById,
      resolveCable,
    );
    if (maxBoot && depthMm + maxBoot.bootClearanceMm > usableDepthMm + DEPTH_EPSILON_MM) {
      const oppositeFace: ViewFace = device.face === "front" ? "rear" : "front";
      const rearEdgeX =
        device.face === "rear" ? rails.rearLimitX + depthMm : rails.frontRailX - depthMm;
      const totalRequiredMm = roundMm(depthMm + maxBoot.bootClearanceMm);
      const line = device.line ?? maxBoot.cable.line;
      const column = device.column ?? maxBoot.cable.column;
      diagnostics.push({
        severity: "warning",
        code: "CABLE_DEPTH_CLEARANCE_EXCEEDED",
        message: `Device "${device.id}" (${depthMm} mm) plus ${oppositeFace} cable "${maxBoot.cable.id}" (${maxBoot.type}, ${maxBoot.bootClearanceMm} mm boot clearance) requires ${totalRequiredMm} mm, exceeding usable rack depth (${usableDepthMm} mm).`,
        cableId: maxBoot.cable.id,
        location: {
          xMm: roundMm(rearEdgeX),
          yMm: yCenter,
          face: "left",
        },
        ...(line !== undefined ? { line } : {}),
        ...(column !== undefined ? { column } : {}),
      });
    }
  }
}

function validateOppositeFaceCollisions(
  rack: RackSpec,
  devices: readonly ResolvedDeviceDepthInfo[],
  usableDepthMm: number,
  rails: LeftViewRailGeometry,
  diagnostics: Diagnostic[],
): void {
  const frontDevices = devices.filter((d) => d.device.face === "front");
  const rearDevices = devices.filter((d) => d.device.face === "rear");

  for (const front of frontDevices) {
    if (front.depthMm === undefined) {
      continue;
    }
    const frontEndU = front.device.uStart + front.device.uHeight - 1;

    for (const rear of rearDevices) {
      if (rear.depthMm === undefined) {
        continue;
      }
      const rearEndU = rear.device.uStart + rear.device.uHeight - 1;
      const overlapStartU = Math.max(front.device.uStart, rear.device.uStart);
      const overlapEndU = Math.min(frontEndU, rearEndU);
      if (overlapStartU > overlapEndU) {
        continue;
      }

      if (isFlaggedByShelfOverlapValidator(front, rear)) {
        continue;
      }

      const combinedDepthMm = front.depthMm + rear.depthMm;
      if (combinedDepthMm <= usableDepthMm + DEPTH_EPSILON_MM) {
        continue;
      }

      const overlapUHeight = overlapEndU - overlapStartU + 1;
      const overlapMidY = deviceCenterYMm(rack, overlapStartU, overlapUHeight);
      const frontLeftX = Math.max(rails.rearLimitX, rails.frontRailX - front.depthMm);
      const rearRightX = Math.min(rails.frontRailX, rails.rearLimitX + rear.depthMm);
      const overlapMidX = roundMm((frontLeftX + rearRightX) / 2);
      const uLabel =
        overlapUHeight > 1 ? `U${overlapStartU}..U${overlapEndU}` : `U${overlapStartU}`;
      const line = rear.device.line ?? front.device.line;
      const column = rear.device.column ?? front.device.column;

      diagnostics.push({
        severity: "error",
        code: "DEVICE_DEPTH_COLLISION",
        message: `Front device "${front.device.id}" (${front.depthMm} mm) and rear device "${rear.device.id}" (${rear.depthMm} mm) collide in depth at ${uLabel} (${roundMm(combinedDepthMm)} mm > ${usableDepthMm} mm usable rack depth).`,
        location: {
          xMm: overlapMidX,
          yMm: overlapMidY,
          face: "left",
        },
        ...(line !== undefined ? { line } : {}),
        ...(column !== undefined ? { column } : {}),
      });
    }
  }
}

function validateShelfItemDepths(
  rack: RackSpec,
  usableDepthMm: number,
  rails: LeftViewRailGeometry,
  resolveShelfItem: (slug: string) => ShelfItemCatalogSpec | undefined,
  diagnostics: Diagnostic[],
): void {
  for (const device of rack.devices) {
    if (!device.shelfItems || device.shelfItems.length === 0) {
      continue;
    }

    const yCenter = deviceCenterYMm(rack, device.uStart, device.uHeight);

    for (const item of device.shelfItems) {
      const catalog = item.slug ? resolveShelfItem(item.slug) : undefined;
      const depthMm = item.depthMm ?? catalog?.depthMm;
      if (depthMm === undefined || depthMm <= usableDepthMm + DEPTH_EPSILON_MM) {
        continue;
      }

      const itemFace: ViewFace = item.face ?? device.face;
      const overflowEdgeX = itemFace === "rear" ? rails.frontRailX : rails.rearLimitX;
      const itemLabel = item.name ?? catalog?.name ?? item.slug ?? item.id;
      const line = item.line ?? device.line;
      const column = item.column ?? device.column;

      diagnostics.push({
        severity: "error",
        code: "SHELF_ITEM_DEPTH_EXCEEDS_RACK",
        message: `Shelf item "${itemLabel}" (${item.id}) on "${device.id}" has depth ${depthMm} mm, exceeding usable rack depth (${usableDepthMm} mm).`,
        location: {
          xMm: roundMm(overflowEdgeX),
          yMm: yCenter,
          face: "left",
        },
        ...(line !== undefined ? { line } : {}),
        ...(column !== undefined ? { column } : {}),
      });
    }
  }
}

export function validateRackDepth(
  rack: RackSpec,
  options: ValidateRackDepthOptions = {},
): Diagnostic[] {
  const needsDefaultRegistry =
    !options.resolveRackModel ||
    !options.resolveDeviceMetadata ||
    !options.resolveShelfItem ||
    !options.ports;
  const defaultRegistry = needsDefaultRegistry ? createDefaultRegistry() : undefined;

  const resolveRackModel =
    options.resolveRackModel ?? ((slug: string) => defaultRegistry?.getRackModel(slug));
  const resolveDeviceMetadata =
    options.resolveDeviceMetadata ?? ((slug: string) => defaultRegistry?.getMetadata(slug));
  const resolveShelfItem =
    options.resolveShelfItem ?? ((slug: string) => defaultRegistry?.getShelfItem(slug));

  const resolvedConfig = resolveRackConfiguration(rack, resolveRackModel);
  const diagnostics: Diagnostic[] = [];

  if (rack.model !== undefined && rack.model.length > 0 && resolvedConfig.model === undefined) {
    diagnostics.push({
      severity: "warning",
      code: "UNKNOWN_RACK_MODEL",
      message: `Unknown rack model "${rack.model}". Falling back to ${resolvedConfig.depthMm} mm outer / ${resolvedConfig.usableDepthMm} mm usable depth.`,
    });
  }

  const rails = computeLeftViewRails(resolvedConfig.depthMm, resolvedConfig.usableDepthMm);
  const ports = options.ports ?? resolvePorts(rack, defaultRegistry);
  const portIndex = buildPortIndex(ports);

  const deviceInfos: ResolvedDeviceDepthInfo[] = rack.devices.map((device) => {
    const metadata = device.slug ? resolveDeviceMetadata(device.slug) : undefined;
    const depthMm = device.depthMm ?? metadata?.depthMm;
    const shelfSpec = resolveDeviceShelf(device, metadata);
    const isShelf = shelfSpec !== undefined;
    const mountStyle = shelfSpec?.mountStyle ?? "cantilever";
    const shelfIsFullDepth =
      device.isFullDepth ??
      metadata?.isFullDepth ??
      (mountStyle === "four-post" || mountStyle === "sliding");
    const isFullDepth = device.isFullDepth ?? metadata?.isFullDepth ?? false;
    return {
      device,
      ...(metadata !== undefined ? { metadata } : {}),
      ...(depthMm !== undefined ? { depthMm } : {}),
      isShelf,
      shelfIsFullDepth,
      isFullDepth,
    };
  });
  const deviceById = new Map<string, ResolvedDeviceDepthInfo>(
    deviceInfos.map((info) => [info.device.id, info]),
  );

  validateDeviceDepthAndClearance(
    rack,
    deviceInfos,
    deviceById,
    resolvedConfig.usableDepthMm,
    rails,
    ports,
    portIndex,
    options.resolveCable,
    diagnostics,
  );
  validateOppositeFaceCollisions(
    rack,
    deviceInfos,
    resolvedConfig.usableDepthMm,
    rails,
    diagnostics,
  );
  validateShelfItemDepths(rack, resolvedConfig.usableDepthMm, rails, resolveShelfItem, diagnostics);

  return diagnostics;
}
