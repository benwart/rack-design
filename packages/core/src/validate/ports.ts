import { getPortEffectiveDimensions } from "../port-standards.js";
import {
  computeModuleBayGeometries,
  computePcieSlotGeometries,
  computeShelfGeometry,
  computeZeroUPduGeometry,
  createDefaultRegistry,
  type DeviceRegistry,
  RAIL_WIDTH_MM,
  resolveDeviceHorizontalSpan,
  resolveDeviceModuleBays,
  resolveDevicePcieSlots,
  resolveDeviceShelf,
  resolveInstalledCards,
  resolveInstalledModules,
  resolveShelfItems,
} from "../registry/index.js";
import {
  CLEAR_OPENING_MM,
  PANEL_WIDTH_MM,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../standards.js";
import type {
  DeviceMetadata,
  Diagnostic,
  RackSpec,
  ResolvedPort,
  ZeroUPduCatalogSpec,
} from "../types.js";

const COINCIDENT_CENTER_MM = 1.0;
const OVERLAP_EPSILON_MM = 0.05;
const BOUNDS_TOLERANCE_MM = 0.5;
export const MAX_PORT_OVERLAP_DIAGNOSTICS = 64;
const MAX_PORT_OVERLAP_COMPARISONS = 50_000;

interface BoundsBox {
  readonly label: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly line?: number;
  readonly column?: number;
}

export interface ValidatePortsOptions {
  readonly ports: ReadonlyMap<string, ResolvedPort>;
  readonly registry?: DeviceRegistry;
  readonly resolveDeviceMetadata?: (slug: string) => DeviceMetadata | undefined;
  readonly resolveZeroUPdu?: (slug: string) => ZeroUPduCatalogSpec | undefined;
}

function buildContainerBounds(
  rack: RackSpec,
  options: ValidatePortsOptions,
): {
  readonly deviceBoxes: Map<string, BoundsBox>;
  readonly subBoxes: Map<string, BoundsBox>;
} {
  const registry = options.registry ?? createDefaultRegistry();
  const resolveMeta =
    options.resolveDeviceMetadata ?? ((slug: string) => registry.getMetadata(slug));
  const resolveZeroUPdu = options.resolveZeroUPdu ?? ((slug: string) => registry.getZeroUPdu(slug));
  const panelLeftMm = sideChannelWidthMm(rack.widthMm);

  const deviceBoxes = new Map<string, BoundsBox>();
  const subBoxes = new Map<string, BoundsBox>();

  for (const device of rack.devices) {
    const metadata = device.slug ? resolveMeta(device.slug) : undefined;
    const span = resolveDeviceHorizontalSpan(device, panelLeftMm, metadata);
    const deviceTopYMm = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
    const deviceHeightMm = device.uHeight * U_HEIGHT_MM;

    const minX = span.isSubWidth ? span.bodyXMm : panelLeftMm + RAIL_WIDTH_MM;
    const maxX = span.isSubWidth
      ? span.bodyXMm + span.widthMm
      : panelLeftMm + PANEL_WIDTH_MM - RAIL_WIDTH_MM;

    deviceBoxes.set(device.id, {
      label: `device "${device.id}"`,
      minX,
      maxX,
      minY: deviceTopYMm,
      maxY: deviceTopYMm + deviceHeightMm,
      ...(device.line !== undefined ? { line: device.line } : {}),
      ...(device.column !== undefined ? { column: device.column } : {}),
    });

    if (device.cards && device.cards.length > 0) {
      const slots = resolveDevicePcieSlots(device, metadata);
      if (slots.length > 0) {
        const slotGeoms = computePcieSlotGeometries({
          slots,
          panelLeftMm,
          deviceTopYMm,
          deviceHeightMm,
        });
        const cards = resolveInstalledCards({
          device,
          slotGeometries: slotGeoms,
          resolveAddInCard: (slug) => registry.getAddInCard(slug),
        });
        for (const card of cards) {
          subBoxes.set(`${device.id}:${card.card.slot}`, {
            label: `card "${card.card.slot}" on device "${device.id}"`,
            minX: card.xMm,
            maxX: card.xMm + card.widthMm,
            minY: card.yMm,
            maxY: card.yMm + card.heightMm,
            ...(card.card.line !== undefined
              ? { line: card.card.line }
              : device.line !== undefined
                ? { line: device.line }
                : {}),
            ...(card.card.column !== undefined
              ? { column: card.card.column }
              : device.column !== undefined
                ? { column: device.column }
                : {}),
          });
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
        const modules = resolveInstalledModules({
          device,
          bayGeometries: bayGeoms,
          resolveModule: (slug) => registry.getModule(slug),
        });
        for (const mod of modules) {
          subBoxes.set(`${device.id}:${mod.module.bay}`, {
            label: `module bay "${mod.module.bay}" on device "${device.id}"`,
            minX: mod.xMm,
            maxX: mod.xMm + mod.renderWidthMm,
            minY: mod.yMm,
            maxY: mod.yMm + mod.renderHeightMm,
            ...(mod.module.line !== undefined
              ? { line: mod.module.line }
              : device.line !== undefined
                ? { line: device.line }
                : {}),
            ...(mod.module.column !== undefined
              ? { column: mod.module.column }
              : device.column !== undefined
                ? { column: device.column }
                : {}),
          });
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
          subBoxes.set(`${device.id}:${item.item.id}`, {
            label: `shelf item "${item.item.id}" on device "${device.id}"`,
            minX: item.xMm,
            maxX: item.xMm + item.widthMm,
            minY: item.yMm,
            maxY: item.yMm + item.heightMm,
            ...(item.item.line !== undefined
              ? { line: item.item.line }
              : device.line !== undefined
                ? { line: device.line }
                : {}),
            ...(item.item.column !== undefined
              ? { column: item.item.column }
              : device.column !== undefined
                ? { column: device.column }
                : {}),
          });
        }
      }
    }
  }

  for (const hw of rack.hardware) {
    if (hw.kind !== "pdu-0u") {
      continue;
    }
    const catalog = hw.slug ? resolveZeroUPdu(hw.slug) : undefined;
    const geom = computeZeroUPduGeometry(rack, hw, catalog);
    deviceBoxes.set(hw.id, {
      label: `0U PDU "${hw.id}"`,
      minX: geom.xMm,
      maxX: geom.xMm + geom.widthMm,
      minY: geom.yMm,
      maxY: geom.yMm + geom.heightMm,
      ...(hw.line !== undefined ? { line: hw.line } : {}),
      ...(hw.column !== undefined ? { column: hw.column } : {}),
    });
  }

  return { deviceBoxes, subBoxes };
}

export function validatePorts(
  rack: RackSpec,
  options: ValidatePortsOptions,
): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (options.ports.size === 0) {
    return diagnostics;
  }

  const { deviceBoxes, subBoxes } = buildContainerBounds(rack, options);

  // Group ports by (deviceId, face) for pairwise overlap detection
  const byDeviceFace = new Map<string, ResolvedPort[]>();
  for (const port of options.ports.values()) {
    const groupKey = `${port.deviceId}\0${port.face}`;
    const list = byDeviceFace.get(groupKey) ?? [];
    list.push(port);
    byDeviceFace.set(groupKey, list);
  }

  let overlapDiagCount = 0;
  let comparisonCount = 0;

  groupLoop: for (const group of byDeviceFace.values()) {
    const entries = group.map((port) => {
      const dim = getPortEffectiveDimensions(port.connector, port.rotationDeg);
      const halfW = dim.widthMm / 2;
      return {
        port,
        dim,
        minX: port.xMm - halfW,
        maxX: port.xMm + halfW,
      };
    });
    entries.sort((a, b) => a.minX - b.minX);

    for (let i = 0; i < entries.length; i++) {
      const entryA = entries[i];
      if (!entryA) {
        continue;
      }
      const { port: a, dim: dimA, maxX: maxXA } = entryA;
      const xBreakThreshold = Math.max(maxXA - OVERLAP_EPSILON_MM, a.xMm + COINCIDENT_CENTER_MM);

      for (let j = i + 1; j < entries.length; j++) {
        if (
          overlapDiagCount >= MAX_PORT_OVERLAP_DIAGNOSTICS ||
          comparisonCount >= MAX_PORT_OVERLAP_COMPARISONS
        ) {
          break groupLoop;
        }
        const entryB = entries[j];
        if (!entryB) {
          continue;
        }
        if (entryB.minX >= xBreakThreshold) {
          break;
        }
        comparisonCount++;

        const { port: b, dim: dimB } = entryB;
        const dx = Math.abs(a.xMm - b.xMm);
        const dy = Math.abs(a.yMm - b.yMm);
        const dist = Math.hypot(dx, dy);
        const hostBox = deviceBoxes.get(a.deviceId);
        const loc = {
          xMm: Number(((a.xMm + b.xMm) / 2).toFixed(3)),
          yMm: Number(((a.yMm + b.yMm) / 2).toFixed(3)),
          face: a.face,
        };
        const posFields = {
          ...(hostBox?.line !== undefined ? { line: hostBox.line } : {}),
          ...(hostBox?.column !== undefined ? { column: hostBox.column } : {}),
        };

        if (dist < COINCIDENT_CENTER_MM) {
          diagnostics.push({
            severity: "error",
            code: "PORT_OVERLAP",
            message: `Ports "${a.portId}" and "${b.portId}" on "${a.deviceId}" (${a.face}) have coincident centers (${dist.toFixed(2)} mm apart).`,
            location: loc,
            ...posFields,
          });
          overlapDiagCount++;
          continue;
        }

        const overlapX = (dimA.widthMm + dimB.widthMm) / 2 - dx;
        const overlapY = (dimA.heightMm + dimB.heightMm) / 2 - dy;
        if (overlapX > OVERLAP_EPSILON_MM && overlapY > OVERLAP_EPSILON_MM) {
          diagnostics.push({
            severity: "warning",
            code: "PORT_OVERLAP",
            message: `Ports "${a.portId}" (${dimA.widthMm}x${dimA.heightMm} mm) and "${b.portId}" (${dimB.widthMm}x${dimB.heightMm} mm) on "${a.deviceId}" (${a.face}) overlap by ${overlapX.toFixed(2)}x${overlapY.toFixed(2)} mm.`,
            location: loc,
            ...posFields,
          });
          overlapDiagCount++;
        }
      }
    }
  }

  // Bounds check for each resolved port against its host container
  for (const port of options.ports.values()) {
    const slashIdx = port.portId.indexOf("/");
    const subKey = slashIdx > 0 ? `${port.deviceId}:${port.portId.slice(0, slashIdx)}` : undefined;
    const box = (subKey ? subBoxes.get(subKey) : undefined) ?? deviceBoxes.get(port.deviceId);
    if (!box) {
      continue;
    }

    const dims = getPortEffectiveDimensions(port.connector, port.rotationDeg);
    const halfW = dims.widthMm / 2;
    const halfH = dims.heightMm / 2;
    const overLeft = box.minX - (port.xMm - halfW);
    const overRight = port.xMm + halfW - box.maxX;
    const overTop = box.minY - (port.yMm - halfH);
    const overBottom = port.yMm + halfH - box.maxY;

    const maxOverhang = Math.max(overLeft, overRight, overTop, overBottom);
    if (maxOverhang > BOUNDS_TOLERANCE_MM) {
      diagnostics.push({
        severity: "warning",
        code: "PORT_OUT_OF_BOUNDS",
        message: `Port "${port.portId}" (${dims.widthMm}x${dims.heightMm} mm) extends ${maxOverhang.toFixed(2)} mm outside ${box.label} (${port.face}).`,
        location: { xMm: port.xMm, yMm: port.yMm, face: port.face },
        ...(box.line !== undefined ? { line: box.line } : {}),
        ...(box.column !== undefined ? { column: box.column } : {}),
      });
    }
  }

  return diagnostics;
}
