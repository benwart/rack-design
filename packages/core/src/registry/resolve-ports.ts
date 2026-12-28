import { getPortEffectiveDimensions } from "../port-standards.js";
import { CLEAR_OPENING_MM, sideChannelWidthMm, U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type {
  DeviceMetadata,
  DevicePlacement,
  DevicePortSpec,
  PortCoord,
  RackSpec,
  ResolvedPort,
  ViewFace,
} from "../types.js";
import {
  computeModuleBayGeometries,
  resolveDeviceModuleBays,
  resolveInstalledModules,
  resolveModulePorts,
} from "./module-layout.js";
import {
  computePcieSlotGeometries,
  resolveCardPorts,
  resolveDevicePcieSlots,
  resolveInstalledCards,
} from "./pcie-layout.js";
import { createDefaultRegistry, type DeviceRegistry } from "./registry.js";
import {
  computeShelfGeometry,
  resolveDeviceShelf,
  resolveShelfItemPorts,
  resolveShelfItems,
} from "./shelf-layout.js";
import {
  RAIL_WIDTH_MM,
  type ResolvedDeviceHorizontalSpan,
  resolveDeviceHorizontalSpan,
} from "./subwidth-layout.js";
import { resolveZeroUPduPorts } from "./zero-u-pdu-layout.js";

const EDGE_MARGIN_MM = 28;

function synthesizeCoordsFromMetadata(
  meta: DeviceMetadata,
  defaultFace: ViewFace,
  refWidthMm: number,
  isSubWidth: boolean,
): readonly PortCoord[] {
  const specs: DevicePortSpec[] = [
    ...meta.interfaces,
    ...(meta.consolePorts ?? []),
    ...(meta.powerPorts ?? []),
    ...(meta.frontPorts ?? []),
    ...(meta.rearPorts ?? []),
  ];

  const byFace = new Map<ViewFace, DevicePortSpec[]>();
  byFace.set("front", []);
  byFace.set("rear", []);

  const seen = new Set<string>();
  for (const spec of specs) {
    if (seen.has(spec.name)) {
      continue;
    }
    seen.add(spec.name);
    const face = spec.face ?? defaultFace;
    byFace.get(face)?.push(spec);
  }

  const edgeMargin = isSubWidth ? Math.min(16, refWidthMm * 0.08) : EDGE_MARGIN_MM;
  const coords: PortCoord[] = [];
  for (const [face, faceSpecs] of byFace.entries()) {
    const count = faceSpecs.length;
    if (count === 0) {
      continue;
    }
    const widths = faceSpecs.map(
      (s) => getPortEffectiveDimensions(s.connector, s.rotationDeg).widthMm,
    );
    const totalW = widths.reduce((sum, w) => sum + w, 0);
    const innerWidth = Math.max(0, refWidthMm - 2 * edgeMargin);
    const useFullWidth = totalW > innerWidth;
    const spanLeft = useFullWidth ? 0 : edgeMargin;
    const spanWidth = useFullWidth ? refWidthMm : innerWidth;
    const gap = count > 1 && totalW <= spanWidth ? (spanWidth - totalW) / (count + 1) : 0;
    let cursor = spanLeft + gap;

    for (let i = 0; i < count; i++) {
      const spec = faceSpecs[i];
      const w = widths[i] ?? 10;
      if (!spec) {
        continue;
      }
      let dxMm: number;
      if (count === 1) {
        dxMm = refWidthMm / 2;
      } else if (totalW <= spanWidth) {
        dxMm = cursor + w / 2;
        cursor += w + gap;
      } else {
        const usableWidth = Math.max(0, refWidthMm - 2 * edgeMargin);
        dxMm = edgeMargin + (i * usableWidth) / (count - 1);
      }
      coords.push({
        portId: spec.name,
        face,
        ...(spec.connector !== undefined ? { connector: spec.connector } : {}),
        ...(spec.category !== undefined ? { category: spec.category } : {}),
        ...(spec.direction !== undefined ? { direction: spec.direction } : {}),
        ...(spec.gender !== undefined ? { gender: spec.gender } : {}),
        ...(spec.supportedCables !== undefined ? { supportedCables: spec.supportedCables } : {}),
        ...(spec.maxSpeedGbps !== undefined ? { maxSpeedGbps: spec.maxSpeedGbps } : {}),
        ...(spec.maxPowerWatts !== undefined ? { maxPowerWatts: spec.maxPowerWatts } : {}),
        ...(spec.poeWatts !== undefined ? { poeWatts: spec.poeWatts } : {}),
        ...(spec.maxBandwidthGbps !== undefined ? { maxBandwidthGbps: spec.maxBandwidthGbps } : {}),
        ...(spec.outletBank !== undefined ? { outletBank: spec.outletBank } : {}),
        ...(spec.switched !== undefined ? { switched: spec.switched } : {}),
        ...(spec.batteryBacked !== undefined ? { batteryBacked: spec.batteryBacked } : {}),
        ...(spec.surgeProtected !== undefined ? { surgeProtected: spec.surgeProtected } : {}),
        ...(spec.impedanceOhms !== undefined ? { impedanceOhms: spec.impedanceOhms } : {}),
        ...(spec.sdiStandard !== undefined ? { sdiStandard: spec.sdiStandard } : {}),
        ...(spec.signalLevel !== undefined ? { signalLevel: spec.signalLevel } : {}),
        ...(spec.balanced !== undefined ? { balanced: spec.balanced } : {}),
        ...(spec.phantomPower48v !== undefined ? { phantomPower48v: spec.phantomPower48v } : {}),
        ...(spec.avProtocol !== undefined ? { avProtocol: spec.avProtocol } : {}),
        ...(spec.dmxUniverse !== undefined ? { dmxUniverse: spec.dmxUniverse } : {}),
        ...(spec.rotationDeg !== undefined ? { rotationDeg: spec.rotationDeg } : {}),
        dxMm: Number(dxMm.toFixed(2)),
        ny: 0.5,
        exitDir: "out",
      });
    }
  }
  return coords;
}

function collectDevicePortCoords(
  device: DevicePlacement,
  registry: DeviceRegistry,
  span: ResolvedDeviceHorizontalSpan,
): readonly PortCoord[] {
  const merged = new Map<string, PortCoord>();

  if (device.slug) {
    const overlay = registry.getOverlay(device.slug);
    if (overlay) {
      for (const port of overlay.ports) {
        merged.set(port.portId, port);
      }
    } else {
      const meta = registry.getMetadata(device.slug);
      if (meta) {
        for (const port of synthesizeCoordsFromMetadata(
          meta,
          device.face,
          span.widthMm,
          span.isSubWidth,
        )) {
          merged.set(port.portId, port);
        }
      }
    }
  }

  if (device.ports) {
    for (const port of device.ports) {
      merged.set(port.portId, port);
    }
  }

  return [...merged.values()];
}

function resolveCoord(
  device: DevicePlacement,
  coord: PortCoord,
  originXMm: number,
  refWidthMm: number,
  deviceTopYMm: number,
  deviceHeightMm: number,
): ResolvedPort {
  const localX =
    coord.dxMm !== undefined
      ? coord.dxMm
      : coord.nx !== undefined
        ? coord.nx * refWidthMm
        : refWidthMm / 2;
  const localY =
    coord.dyMm !== undefined
      ? coord.dyMm
      : coord.ny !== undefined
        ? coord.ny * deviceHeightMm
        : deviceHeightMm / 2;

  const key = `${device.id}:${coord.portId}`;
  return {
    key,
    deviceId: device.id,
    portId: coord.portId,
    face: coord.face,
    xMm: Number((originXMm + localX).toFixed(3)),
    yMm: Number((deviceTopYMm + localY).toFixed(3)),
    exitDir: coord.exitDir ?? "out",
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
    ...(coord.impedanceOhms !== undefined ? { impedanceOhms: coord.impedanceOhms } : {}),
    ...(coord.sdiStandard !== undefined ? { sdiStandard: coord.sdiStandard } : {}),
    ...(coord.signalLevel !== undefined ? { signalLevel: coord.signalLevel } : {}),
    ...(coord.balanced !== undefined ? { balanced: coord.balanced } : {}),
    ...(coord.phantomPower48v !== undefined ? { phantomPower48v: coord.phantomPower48v } : {}),
    ...(coord.avProtocol !== undefined ? { avProtocol: coord.avProtocol } : {}),
    ...(coord.dmxUniverse !== undefined ? { dmxUniverse: coord.dmxUniverse } : {}),
    ...(coord.rotationDeg !== undefined ? { rotationDeg: coord.rotationDeg } : {}),
  };
}

export function resolvePorts(
  rack: RackSpec,
  registry: DeviceRegistry = createDefaultRegistry(),
): ReadonlyMap<string, ResolvedPort> {
  const resolved = new Map<string, ResolvedPort>();
  const panelLeftMm = sideChannelWidthMm(rack.widthMm);

  for (const device of rack.devices) {
    const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
    const span = resolveDeviceHorizontalSpan(device, panelLeftMm, metadata);
    const deviceTopYMm = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
    const deviceHeightMm = device.uHeight * U_HEIGHT_MM;
    const coords = collectDevicePortCoords(device, registry, span);

    for (const coord of coords) {
      const port = resolveCoord(
        device,
        coord,
        span.bodyXMm,
        span.widthMm,
        deviceTopYMm,
        deviceHeightMm,
      );
      resolved.set(port.key, port);
    }

    if (device.cards && device.cards.length > 0) {
      const pcieSlots = resolveDevicePcieSlots(device, metadata);
      if (pcieSlots.length > 0) {
        const slotGeoms = computePcieSlotGeometries({
          slots: pcieSlots,
          panelLeftMm,
          deviceTopYMm,
          deviceHeightMm,
        });
        const installedCards = resolveInstalledCards({
          device,
          slotGeometries: slotGeoms,
          resolveAddInCard: (slug) => registry.getAddInCard(slug),
        });
        for (const card of installedCards) {
          for (const cardPort of resolveCardPorts(device.id, card)) {
            resolved.set(cardPort.key, cardPort);
          }
        }
      }
    }

    if (device.modules && device.modules.length > 0) {
      const moduleBays = resolveDeviceModuleBays(device, metadata);
      if (moduleBays.length > 0) {
        const bayBodyLeft = span.isSubWidth ? span.bodyXMm : panelLeftMm + RAIL_WIDTH_MM;
        const bayBodyWidth = span.isSubWidth ? span.widthMm : CLEAR_OPENING_MM;
        const bayGeoms = computeModuleBayGeometries({
          bays: moduleBays,
          bodyLeftMm: bayBodyLeft,
          bodyWidthMm: bayBodyWidth,
          deviceTopYMm,
          deviceHeightMm,
          defaultFace: device.face,
        });
        const installedModules = resolveInstalledModules({
          device,
          bayGeometries: bayGeoms,
          resolveModule: (slug) => registry.getModule(slug),
        });
        for (const mod of installedModules) {
          for (const modPort of resolveModulePorts(device.id, mod)) {
            resolved.set(modPort.key, modPort);
          }
        }
      }
    }

    if (device.shelfItems && device.shelfItems.length > 0) {
      const shelfSpec = resolveDeviceShelf(device, metadata);
      if (shelfSpec) {
        const shelfGeom = computeShelfGeometry({
          rack,
          device,
          shelf: shelfSpec,
          panelLeftMm,
        });
        const items = resolveShelfItems({
          device,
          shelfGeom,
          resolveShelfItem: (slug) => registry.getShelfItem(slug),
        });
        for (const item of items) {
          for (const itemPort of resolveShelfItemPorts(device.id, item)) {
            resolved.set(itemPort.key, itemPort);
          }
        }
      }
    }
  }

  for (const hw of rack.hardware) {
    if (hw.kind !== "pdu-0u") {
      continue;
    }
    const catalog = hw.slug ? registry.getZeroUPdu(hw.slug) : undefined;
    for (const port of resolveZeroUPduPorts(rack, hw, catalog)) {
      resolved.set(port.key, port);
    }
  }

  return resolved;
}
