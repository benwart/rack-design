import {
  computeShelfGeometry,
  createDefaultRegistry,
  type DeviceRegistry,
  resolveDeviceShelf,
  resolveShelfItems,
} from "../registry/index.js";
import { PANEL_WIDTH_MM, sideChannelWidthMm, U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type { Diagnostic, RackSpec } from "../types.js";

export function validateShelves(
  rack: RackSpec,
  registry: DeviceRegistry = createDefaultRegistry(),
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const panelLeftMm = sideChannelWidthMm(rack.widthMm);

  for (const device of rack.devices) {
    const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
    const shelfSpec = resolveDeviceShelf(device, metadata);
    if (!shelfSpec) {
      continue;
    }

    const shelfGeom = computeShelfGeometry({
      rack,
      device,
      shelf: shelfSpec,
      panelLeftMm,
    });

    const shelfCenterX = Number((panelLeftMm + PANEL_WIDTH_MM / 2).toFixed(3));

    // 1. Shelf clearance exceeding rack top
    if (shelfGeom.reservedTopU > rack.uTotal) {
      diagnostics.push({
        severity: "error",
        code: "SHELF_CLEARANCE_COLLISION",
        message: `Shelf "${device.id}" reserved headroom (U${device.uStart}..U${shelfGeom.reservedTopU}) exceeds rack height of ${rack.uTotal}U.`,
        location: {
          xMm: shelfCenterX,
          yMm: Number((shelfGeom.headroomTopYMm + 8).toFixed(3)),
          face: device.face,
        },
        ...(device.line !== undefined ? { line: device.line } : {}),
        ...(device.column !== undefined ? { column: device.column } : {}),
      });
    }

    // 2. Other rack devices colliding with shelf reserved headroom or bottom mount support
    const shelfPhysicalTopU = device.uStart + device.uHeight - 1;
    const supportTopU = device.uStart + shelfGeom.supportU - 1;
    const shelfIsFullDepth =
      device.isFullDepth ??
      metadata?.isFullDepth ??
      (shelfGeom.mountStyle === "four-post" || shelfGeom.mountStyle === "sliding");

    for (const other of rack.devices) {
      if (other.id === device.id) {
        continue;
      }
      const otherMeta = other.slug ? registry.getMetadata(other.slug) : undefined;
      const otherIsFullDepth = other.isFullDepth ?? otherMeta?.isFullDepth ?? false;
      const facesConflict = other.face === device.face || shelfIsFullDepth || otherIsFullDepth;
      if (!facesConflict) {
        continue;
      }

      const otherTopU = other.uStart + other.uHeight - 1;
      const overlapStart = Math.max(device.uStart, other.uStart);
      const overlapEnd = Math.min(shelfGeom.reservedTopU, otherTopU);
      if (overlapStart > overlapEnd) {
        continue;
      }

      const intrudesHeadroomAbove = overlapEnd > shelfPhysicalTopU;
      const intrudesSupport = overlapStart <= supportTopU;
      const overlapUCount = overlapEnd - overlapStart + 1;
      const clampedOverlapEnd = Math.min(overlapEnd, rack.uTotal);
      const clampedOverlapCount = Math.max(1, clampedOverlapEnd - overlapStart + 1);
      const overlapTopY = uToTopYMm(rack.uTotal, overlapStart, clampedOverlapCount);
      const overlapMidY = Number(
        (overlapTopY + (clampedOverlapCount * U_HEIGHT_MM) / 2).toFixed(3),
      );
      const uLabel = overlapUCount > 1 ? `U${overlapStart}..U${overlapEnd}` : `U${overlapStart}`;

      const detail = intrudesHeadroomAbove
        ? `reserved headroom above shelf "${device.id}" (clearanceU=${shelfGeom.effectiveHeadroomU})`
        : intrudesSupport
          ? `bottom mount support of shelf "${device.id}"`
          : `open headroom of shelf "${device.id}"`;

      diagnostics.push({
        severity: "error",
        code: "SHELF_CLEARANCE_COLLISION",
        message: `Device "${other.id}" at ${uLabel} collides with ${detail}.`,
        location: {
          xMm: shelfCenterX,
          yMm: overlapMidY,
          face: other.face,
        },
        ...(other.line !== undefined ? { line: other.line } : {}),
        ...(other.column !== undefined ? { column: other.column } : {}),
      });
    }

    // 3. Validate shelf items (width, collision, height, weight)
    const items = resolveShelfItems({
      device,
      shelfGeom,
      resolveShelfItem: (slug) => registry.getShelfItem(slug),
    });

    if (items.length === 0) {
      continue;
    }

    let totalWeightKg = 0;

    for (const item of items) {
      const clampedCenterX = Number(
        Math.min(
          shelfGeom.usableLeftMm + shelfGeom.usableWidthMm - 8,
          Math.max(shelfGeom.usableLeftMm + 8, item.xMm + item.widthMm / 2),
        ).toFixed(3),
      );
      const itemCenterY = Number(
        Math.max(shelfGeom.headroomTopYMm + 8, item.yMm + item.heightMm / 2).toFixed(3),
      );
      const loc = { xMm: clampedCenterX, yMm: itemCenterY, face: item.face };

      if (item.xStartMm < -1e-6 || item.xEndMm > shelfGeom.usableWidthMm + 1e-6) {
        diagnostics.push({
          severity: "error",
          code: "SHELF_WIDTH_OVERFLOW",
          message: `Shelf item "${item.name}" (${item.item.id}) horizontal span [${item.xStartMm}..${item.xEndMm} mm] exceeds shelf "${device.id}" usableWidthMm (${shelfGeom.usableWidthMm} mm).`,
          location: loc,
          ...(item.item.line !== undefined ? { line: item.item.line } : {}),
          ...(item.item.column !== undefined ? { column: item.item.column } : {}),
        });
      }

      if (item.heightMm > shelfGeom.usableHeightMm + 1e-6) {
        diagnostics.push({
          severity: "error",
          code: "SHELF_HEIGHT_OVERFLOW",
          message: `Shelf item "${item.name}" (${item.item.id}) height (${item.heightMm} mm) exceeds usable headroom (${shelfGeom.usableHeightMm} mm) above shelf "${device.id}" deck (${shelfGeom.effectiveHeadroomU}U minus ${shelfGeom.deckThicknessMm} mm deck).`,
          location: loc,
          ...(item.item.line !== undefined ? { line: item.item.line } : {}),
          ...(item.item.column !== undefined ? { column: item.item.column } : {}),
        });
      }

      if (item.weightKg !== undefined) {
        totalWeightKg += item.weightKg;
      }
    }

    // Horizontal pairwise collisions on the same shelf face
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a) {
        continue;
      }
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (!b || a.face !== b.face) {
          continue;
        }
        if (a.xStartMm < b.xEndMm - 1e-6 && b.xStartMm < a.xEndMm - 1e-6) {
          const overlapStart = Math.max(a.xStartMm, b.xStartMm);
          const overlapEnd = Math.min(a.xEndMm, b.xEndMm);
          const midX = Number(
            (shelfGeom.usableLeftMm + (overlapStart + overlapEnd) / 2).toFixed(3),
          );
          const midY = Number(
            Math.max(
              shelfGeom.headroomTopYMm + 8,
              shelfGeom.deckTopYMm - Math.min(a.heightMm, b.heightMm) / 2,
            ).toFixed(3),
          );
          diagnostics.push({
            severity: "error",
            code: "SHELF_ITEM_COLLISION",
            message: `Shelf item "${b.name}" (${b.item.id}) overlaps horizontally with "${a.name}" (${a.item.id}) on shelf "${device.id}" (${a.face} face).`,
            location: { xMm: midX, yMm: midY, face: a.face },
            ...(b.item.line !== undefined ? { line: b.item.line } : {}),
            ...(b.item.column !== undefined ? { column: b.item.column } : {}),
          });
        }
      }
    }

    // Weight load check
    if (shelfGeom.maxLoadKg !== undefined && totalWeightKg > shelfGeom.maxLoadKg + 1e-6) {
      diagnostics.push({
        severity: "warning",
        code: "SHELF_LOAD_EXCEEDED",
        message: `Total weight on shelf "${device.id}" (${Number(totalWeightKg.toFixed(2))} kg) exceeds rated maxLoadKg (${shelfGeom.maxLoadKg} kg).`,
        location: {
          xMm: shelfCenterX,
          yMm: Number((shelfGeom.deckTopYMm - 6).toFixed(3)),
          face: device.face,
        },
        ...(device.line !== undefined ? { line: device.line } : {}),
        ...(device.column !== undefined ? { column: device.column } : {}),
      });
    }
  }

  return diagnostics;
}
