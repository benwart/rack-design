import {
  computeModuleBayGeometries,
  computePcieSlotGeometries,
  createDefaultRegistry,
  type DeviceRegistry,
  type ModuleBayGeometry,
  normalizeDriveBayArrays,
  type PcieSlotGeometry,
  RAIL_WIDTH_MM,
  resolveDeviceHorizontalSpan,
  resolveDeviceModuleBays,
  resolveDevicePcieSlots,
  resolveDeviceShelf,
} from "../registry/index.js";
import {
  CLEAR_OPENING_MM,
  PANEL_WIDTH_MM,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../standards.js";
import type {
  DevicePlacement,
  Diagnostic,
  DriveBayArraySpec,
  DriveBayFormFactor,
  DriveInterface,
  RackSpec,
  ViewFace,
} from "../types.js";
import { validateShelves } from "./shelves.js";

function deviceCenterLocation(
  rack: RackSpec,
  device: DevicePlacement,
  face: ViewFace,
  xOffsetMm = 0,
): { readonly xMm: number; readonly yMm: number; readonly face: ViewFace } {
  const panelLeftMm = sideChannelWidthMm(rack.widthMm);
  const topYMm = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
  const heightMm = device.uHeight * U_HEIGHT_MM;
  return {
    xMm: Number((panelLeftMm + PANEL_WIDTH_MM / 2 + xOffsetMm).toFixed(3)),
    yMm: Number((topYMm + heightMm / 2).toFixed(3)),
    face,
  };
}

function validateDevicePcieCards(
  rack: RackSpec,
  device: DevicePlacement,
  registry: DeviceRegistry,
  diagnostics: Diagnostic[],
): void {
  if (!device.cards || device.cards.length === 0) {
    return;
  }

  const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
  const slots = resolveDevicePcieSlots(device, metadata);
  const panelLeftMm = sideChannelWidthMm(rack.widthMm);
  const deviceTopYMm = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
  const deviceHeightMm = device.uHeight * U_HEIGHT_MM;
  const slotGeoms = computePcieSlotGeometries({
    slots,
    panelLeftMm,
    deviceTopYMm,
    deviceHeightMm,
  });
  const geomById = new Map<string, PcieSlotGeometry>(slotGeoms.map((g) => [g.slot.id, g]));
  const occupiedBySlotId = new Map<string, string>();

  for (const card of device.cards) {
    const slotGeom = geomById.get(card.slot);
    if (!slotGeom) {
      diagnostics.push({
        severity: "error",
        code: "PCIE_SLOT_UNKNOWN",
        message: `Device "${device.id}" card "${card.name ?? card.slug ?? card.slot}" references unknown PCIe slot "${card.slot}".`,
        location: deviceCenterLocation(rack, device, "rear"),
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
      continue;
    }

    const catalog = card.slug ? registry.getAddInCard(card.slug) : undefined;
    const cardLabel = card.name ?? catalog?.name ?? card.slug ?? card.slot;
    const slotFormFactor = slotGeom.slot.formFactor ?? "pcie";
    const cardFormFactor = card.formFactor ?? catalog?.formFactor ?? "pcie";
    const cardHeight = card.height ?? catalog?.height;
    const slotWidth = card.slotWidth ?? catalog?.slotWidth ?? 1;
    const cardLanes = card.lanes ?? catalog?.lanes;
    const cardGen = card.pcieGen ?? catalog?.pcieGen;
    const cardPower = card.powerWatts ?? catalog?.powerWatts;
    const loc = { xMm: slotGeom.cxMm, yMm: slotGeom.cyMm, face: slotGeom.face };

    if (cardFormFactor !== slotFormFactor) {
      diagnostics.push({
        severity: "error",
        code: "PCIE_FORM_FACTOR_INCOMPATIBLE",
        message: `Card "${cardLabel}" (${cardFormFactor}) on "${device.id}" is incompatible with ${slotFormFactor} slot "${slotGeom.slot.id}".`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    }

    if (
      slotFormFactor === "pcie" &&
      cardFormFactor === "pcie" &&
      cardHeight === "full-height" &&
      slotGeom.slot.height === "low-profile"
    ) {
      diagnostics.push({
        severity: "error",
        code: "PCIE_HEIGHT_INCOMPATIBLE",
        message: `Card "${cardLabel}" on "${device.id}" is full-height and cannot fit in low-profile slot "${slotGeom.slot.id}".`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    }

    const contiguous: PcieSlotGeometry[] = [slotGeom];
    for (let offset = 1; offset < slotWidth; offset++) {
      const next = slotGeoms[slotGeom.index + offset];
      if (next && next.face === slotGeom.face && next.orientation === slotGeom.orientation) {
        contiguous.push(next);
      } else {
        break;
      }
    }

    if ((slotFormFactor === "m.2" || slotFormFactor === "mini-pcie") && slotWidth > 1) {
      const slotTypeLabel = slotFormFactor === "m.2" ? "M.2" : "Mini PCIe";
      diagnostics.push({
        severity: "error",
        code: "PCIE_WIDTH_OVERFLOW",
        message: `Card "${cardLabel}" on "${device.id}" requires ${slotWidth} slots, but ${slotTypeLabel} slot "${slotGeom.slot.id}" is single-slot.`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    } else if (slotGeom.slot.maxSlotWidth !== undefined && slotWidth > slotGeom.slot.maxSlotWidth) {
      diagnostics.push({
        severity: "error",
        code: "PCIE_WIDTH_OVERFLOW",
        message: `Card "${cardLabel}" on "${device.id}" requires ${slotWidth} slots, exceeding "${slotGeom.slot.id}" maxSlotWidth of ${slotGeom.slot.maxSlotWidth}.`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    } else if (contiguous.length < slotWidth) {
      diagnostics.push({
        severity: "error",
        code: "PCIE_WIDTH_OVERFLOW",
        message: `Card "${cardLabel}" on "${device.id}" requires ${slotWidth} contiguous slots from "${slotGeom.slot.id}", but only ${contiguous.length} available.`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    }

    for (const spanned of contiguous) {
      const existing = occupiedBySlotId.get(spanned.slot.id);
      if (existing !== undefined) {
        diagnostics.push({
          severity: "error",
          code: "PCIE_SLOT_COLLISION",
          message: `Card "${cardLabel}" on "${device.id}" collides with "${existing}" in PCIe slot "${spanned.slot.id}".`,
          location: { xMm: spanned.cxMm, yMm: spanned.cyMm, face: spanned.face },
          ...(card.line !== undefined ? { line: card.line } : {}),
          ...(card.column !== undefined ? { column: card.column } : {}),
        });
      } else {
        occupiedBySlotId.set(spanned.slot.id, cardLabel);
      }
    }

    if (
      cardLanes !== undefined &&
      slotGeom.slot.lanes !== undefined &&
      cardLanes > slotGeom.slot.lanes
    ) {
      diagnostics.push({
        severity: "warning",
        code: "PCIE_PERF_MISMATCH",
        message: `Card "${cardLabel}" on "${device.id}" expects x${cardLanes} lanes, exceeding slot "${slotGeom.slot.id}" (x${slotGeom.slot.lanes}).`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    }

    if (
      cardGen !== undefined &&
      slotGeom.slot.pcieGen !== undefined &&
      cardGen > slotGeom.slot.pcieGen
    ) {
      diagnostics.push({
        severity: "warning",
        code: "PCIE_PERF_MISMATCH",
        message: `Card "${cardLabel}" on "${device.id}" expects PCIe Gen${cardGen}, exceeding slot "${slotGeom.slot.id}" (Gen${slotGeom.slot.pcieGen}).`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    }

    if (
      cardPower !== undefined &&
      slotGeom.slot.maxPowerWatts !== undefined &&
      cardPower > slotGeom.slot.maxPowerWatts
    ) {
      diagnostics.push({
        severity: "warning",
        code: "PCIE_POWER_MISMATCH",
        message: `Card "${cardLabel}" on "${device.id}" requires ${cardPower}W, exceeding slot "${slotGeom.slot.id}" budget of ${slotGeom.slot.maxPowerWatts}W.`,
        location: loc,
        ...(card.line !== undefined ? { line: card.line } : {}),
        ...(card.column !== undefined ? { column: card.column } : {}),
      });
    }
  }
}

function formatFormFactor(ff: DriveBayFormFactor): string {
  return ff === "m.2" ? "M.2" : `${ff}"`;
}

function validateDriveBayArray(
  rack: RackSpec,
  device: DevicePlacement,
  ownerId: string,
  driveBays: DriveBayArraySpec,
  registry: DeviceRegistry,
  diagnostics: Diagnostic[],
): void {
  if (!driveBays.slots || driveBays.slots.length === 0) {
    return;
  }

  const face: ViewFace = driveBays.face ?? "front";
  const accepted: readonly DriveBayFormFactor[] = driveBays.acceptedFormFactors?.length
    ? driveBays.acceptedFormFactors
    : [driveBays.formFactor];

  for (const slot of driveBays.slots) {
    if (slot.drive === undefined || slot.populated === false || slot.media === "empty") {
      continue;
    }

    const driveSlug = typeof slot.drive === "string" ? slot.drive : slot.drive.slug;
    const catalog = driveSlug ? registry.getStorageDrive(driveSlug) : undefined;
    const inline = typeof slot.drive === "object" ? slot.drive : undefined;

    const driveFormFactor: DriveBayFormFactor | undefined =
      inline?.formFactor ?? catalog?.formFactor;
    const driveInterface: DriveInterface | undefined = inline?.interface ?? catalog?.interface;
    const driveSpeedGbps = inline?.speedGbps ?? catalog?.speedGbps;
    const drivePcieGen = inline?.pcieGen ?? catalog?.pcieGen;
    const drivePcieLanes = inline?.pcieLanes ?? catalog?.pcieLanes;
    const adapter = slot.adapter ?? inline?.adapter;
    const driveLabel = inline?.name ?? catalog?.name ?? driveSlug ?? `Bay ${slot.bay} drive`;

    const xOffset = (((slot.bay - 1) % 6) - 2.5) * 28;
    const loc = deviceCenterLocation(rack, device, face, xOffset);

    if (driveFormFactor !== undefined && !accepted.includes(driveFormFactor)) {
      const validCaddy =
        driveFormFactor === "2.5" && accepted.includes("3.5") && adapter === "2.5-to-3.5-caddy";
      if (!validCaddy) {
        const hint =
          driveFormFactor === "2.5" && accepted.includes("3.5")
            ? ' Use adapter: "2.5-to-3.5-caddy" to mount a 2.5" drive in a 3.5" bay.'
            : "";
        const expectedLabel = accepted.map(formatFormFactor).join("/");
        diagnostics.push({
          severity: "error",
          code: "DRIVE_FORM_FACTOR_INCOMPATIBLE",
          message: `Drive "${driveLabel}" (${formatFormFactor(driveFormFactor)}) in "${ownerId}" bay ${slot.bay} is incompatible with ${expectedLabel} bay.${hint}`,
          location: loc,
          ...(slot.line !== undefined ? { line: slot.line } : {}),
          ...(slot.column !== undefined ? { column: slot.column } : {}),
        });
      }
    }

    if (
      driveBays.supportedInterfaces !== undefined &&
      driveBays.supportedInterfaces.length > 0 &&
      driveInterface !== undefined &&
      !driveBays.supportedInterfaces.includes(driveInterface)
    ) {
      diagnostics.push({
        severity: "error",
        code: "DRIVE_INTERFACE_INCOMPATIBLE",
        message: `Drive "${driveLabel}" (${driveInterface.toUpperCase()}) in "${ownerId}" bay ${slot.bay} is incompatible with backplane interfaces [${driveBays.supportedInterfaces.join(", ")}].`,
        location: loc,
        ...(slot.line !== undefined ? { line: slot.line } : {}),
        ...(slot.column !== undefined ? { column: slot.column } : {}),
      });
    }

    if (
      driveSpeedGbps !== undefined &&
      driveBays.maxSpeedGbps !== undefined &&
      driveSpeedGbps > driveBays.maxSpeedGbps
    ) {
      diagnostics.push({
        severity: "warning",
        code: "DRIVE_SPEED_MISMATCH",
        message: `Drive "${driveLabel}" (${driveSpeedGbps} Gbps) in "${ownerId}" bay ${slot.bay} exceeds bay maxSpeedGbps of ${driveBays.maxSpeedGbps} Gbps.`,
        location: loc,
        ...(slot.line !== undefined ? { line: slot.line } : {}),
        ...(slot.column !== undefined ? { column: slot.column } : {}),
      });
    }

    if (
      drivePcieGen !== undefined &&
      driveBays.pcieGen !== undefined &&
      drivePcieGen > driveBays.pcieGen
    ) {
      diagnostics.push({
        severity: "warning",
        code: "DRIVE_SPEED_MISMATCH",
        message: `Drive "${driveLabel}" (PCIe Gen${drivePcieGen}) in "${ownerId}" bay ${slot.bay} exceeds bay PCIe Gen${driveBays.pcieGen}.`,
        location: loc,
        ...(slot.line !== undefined ? { line: slot.line } : {}),
        ...(slot.column !== undefined ? { column: slot.column } : {}),
      });
    }

    if (
      drivePcieLanes !== undefined &&
      driveBays.pcieLanes !== undefined &&
      drivePcieLanes > driveBays.pcieLanes
    ) {
      diagnostics.push({
        severity: "warning",
        code: "DRIVE_SPEED_MISMATCH",
        message: `Drive "${driveLabel}" (x${drivePcieLanes} lanes) in "${ownerId}" bay ${slot.bay} exceeds bay x${driveBays.pcieLanes} lanes.`,
        location: loc,
        ...(slot.line !== undefined ? { line: slot.line } : {}),
        ...(slot.column !== undefined ? { column: slot.column } : {}),
      });
    }
  }
}

function validateDeviceDriveBays(
  rack: RackSpec,
  device: DevicePlacement,
  registry: DeviceRegistry,
  diagnostics: Diagnostic[],
): void {
  const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
  for (const driveBays of normalizeDriveBayArrays(device.driveBays ?? metadata?.driveBays)) {
    validateDriveBayArray(rack, device, device.id, driveBays, registry, diagnostics);
  }

  if (device.shelfItems && device.shelfItems.length > 0) {
    for (const item of device.shelfItems) {
      const catalog = item.slug ? registry.getShelfItem(item.slug) : undefined;
      for (const driveBays of normalizeDriveBayArrays(item.driveBays ?? catalog?.driveBays)) {
        validateDriveBayArray(
          rack,
          device,
          `${device.id}/${item.id}`,
          driveBays,
          registry,
          diagnostics,
        );
      }
    }
  }
}

function validateSubWidthPlacements(
  rack: RackSpec,
  registry: DeviceRegistry,
  diagnostics: Diagnostic[],
): void {
  const panelLeftMm = sideChannelWidthMm(rack.widthMm);
  const clearLeftMm = panelLeftMm + RAIL_WIDTH_MM;

  const spans = rack.devices.map((device) => {
    const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
    return resolveDeviceHorizontalSpan(device, panelLeftMm, metadata);
  });

  for (let i = 0; i < rack.devices.length; i++) {
    const device = rack.devices[i];
    const span = spans[i];
    if (!device || !span) {
      continue;
    }

    if (span.isSubWidth) {
      const topYMm = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
      const heightMm = device.uHeight * U_HEIGHT_MM;
      const loc = {
        xMm: Number(
          Math.min(
            clearLeftMm + CLEAR_OPENING_MM - 8,
            Math.max(clearLeftMm + 8, span.bodyXMm + span.widthMm / 2),
          ).toFixed(3),
        ),
        yMm: Number((topYMm + heightMm / 2).toFixed(3)),
        face: device.face,
      };

      if (span.xStartMm < -1e-6 || span.xEndMm > CLEAR_OPENING_MM + 1e-6) {
        diagnostics.push({
          severity: "error",
          code: "DEVICE_WIDTH_OVERFLOW",
          message: `Device "${device.id}" horizontal span [${span.xStartMm}..${span.xEndMm} mm] exceeds 19" clear opening (0..${CLEAR_OPENING_MM} mm).`,
          location: loc,
          ...(device.line !== undefined ? { line: device.line } : {}),
          ...(device.column !== undefined ? { column: device.column } : {}),
        });
      }

      if (!span.mountKit) {
        diagnostics.push({
          severity: "warning",
          code: "DEVICE_UNSUPPORTED_MOUNT",
          message: `Sub-width device "${device.id}" (${span.widthMm} mm) has no mountKit; add a mountKit (rack-ears, extended-ear, shelf) or place it in a carrier tray.`,
          location: loc,
          ...(device.line !== undefined ? { line: device.line } : {}),
          ...(device.column !== undefined ? { column: device.column } : {}),
        });
      }
    }
  }

  const isShelfFlags = rack.devices.map((device) => {
    const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
    return resolveDeviceShelf(device, metadata) !== undefined;
  });

  for (let i = 0; i < rack.devices.length; i++) {
    const a = rack.devices[i];
    const spanA = spans[i];
    if (!a || !spanA) {
      continue;
    }
    const aEnd = a.uStart + a.uHeight - 1;
    const occAStart = spanA.spansFullWidth ? 0 : spanA.xStartMm;
    const occAEnd = spanA.spansFullWidth ? CLEAR_OPENING_MM : spanA.xEndMm;

    for (let j = i + 1; j < rack.devices.length; j++) {
      const b = rack.devices[j];
      const spanB = spans[j];
      if (!b || !spanB) {
        continue;
      }
      if (isShelfFlags[i] || isShelfFlags[j]) {
        continue;
      }
      if (a.face !== b.face) {
        continue;
      }
      const bEnd = b.uStart + b.uHeight - 1;
      const uOverlapStart = Math.max(a.uStart, b.uStart);
      const uOverlapEnd = Math.min(aEnd, bEnd);
      if (uOverlapStart > uOverlapEnd) {
        continue;
      }

      const occBStart = spanB.spansFullWidth ? 0 : spanB.xStartMm;
      const occBEnd = spanB.spansFullWidth ? CLEAR_OPENING_MM : spanB.xEndMm;

      if (occAStart < occBEnd - 1e-6 && occBStart < occAEnd - 1e-6) {
        const overlapXStart = Math.max(occAStart, occBStart);
        const overlapXEnd = Math.min(occAEnd, occBEnd);
        const overlapMidX = clearLeftMm + (overlapXStart + overlapXEnd) / 2;
        const overlapTopY = uToTopYMm(rack.uTotal, uOverlapStart, uOverlapEnd - uOverlapStart + 1);
        const overlapH = (uOverlapEnd - uOverlapStart + 1) * U_HEIGHT_MM;
        const reason =
          spanA.spansFullWidth && spanA.isSubWidth
            ? ` (device "${a.id}" mountKit spans full 19" width)`
            : spanB.spansFullWidth && spanB.isSubWidth
              ? ` (device "${b.id}" mountKit spans full 19" width)`
              : "";
        diagnostics.push({
          severity: "error",
          code: "DEVICE_HORIZONTAL_COLLISION",
          message: `Device "${b.id}" collides horizontally with "${a.id}" on ${a.face} face at U${uOverlapStart}${uOverlapEnd > uOverlapStart ? `..U${uOverlapEnd}` : ""}${reason}.`,
          location: {
            xMm: Number(overlapMidX.toFixed(3)),
            yMm: Number((overlapTopY + overlapH / 2).toFixed(3)),
            face: a.face,
          },
          ...(b.line !== undefined ? { line: b.line } : {}),
          ...(b.column !== undefined ? { column: b.column } : {}),
        });
      }
    }
  }
}

function validateDeviceModules(
  rack: RackSpec,
  device: DevicePlacement,
  registry: DeviceRegistry,
  diagnostics: Diagnostic[],
): void {
  if (!device.modules || device.modules.length === 0) {
    return;
  }

  const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
  const moduleBays = resolveDeviceModuleBays(device, metadata);
  const panelLeftMm = sideChannelWidthMm(rack.widthMm);
  const span = resolveDeviceHorizontalSpan(device, panelLeftMm, metadata);
  const deviceTopYMm = uToTopYMm(rack.uTotal, device.uStart, device.uHeight);
  const deviceHeightMm = device.uHeight * U_HEIGHT_MM;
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
  const geomById = new Map<string, ModuleBayGeometry>(bayGeoms.map((g) => [g.bay.id, g]));
  const occupiedByBayId = new Map<string, string>();

  for (const mod of device.modules) {
    const bayGeom = geomById.get(mod.bay);
    if (!bayGeom) {
      diagnostics.push({
        severity: "error",
        code: "MODULE_BAY_UNKNOWN",
        message: `Device "${device.id}" module "${mod.name ?? mod.slug ?? mod.bay}" references unknown module bay "${mod.bay}".`,
        location: deviceCenterLocation(rack, device, device.face),
        ...(mod.line !== undefined ? { line: mod.line } : {}),
        ...(mod.column !== undefined ? { column: mod.column } : {}),
      });
      continue;
    }

    const catalog = mod.slug ? registry.getModule(mod.slug) : undefined;
    const modLabel = mod.name ?? catalog?.name ?? mod.slug ?? mod.bay;
    const baySpan = mod.baySpan ?? catalog?.baySpan ?? 1;
    const modWidthMm = mod.widthMm ?? catalog?.widthMm;
    const modHeightMm = mod.heightMm ?? catalog?.heightMm;
    const formFactor = mod.formFactor ?? catalog?.formFactor;
    const loc = {
      xMm: bayGeom.cxMm,
      yMm: bayGeom.cyMm,
      face: bayGeom.face === "both" ? device.face : bayGeom.face,
    };

    if (
      bayGeom.bay.acceptedFormFactors !== undefined &&
      bayGeom.bay.acceptedFormFactors.length > 0 &&
      formFactor !== undefined &&
      !bayGeom.bay.acceptedFormFactors.includes(formFactor)
    ) {
      diagnostics.push({
        severity: "error",
        code: "MODULE_FORM_FACTOR_INCOMPATIBLE",
        message: `Module "${modLabel}" (formFactor "${formFactor}") in "${device.id}" bay "${bayGeom.bay.id}" is incompatible with acceptedFormFactors [${bayGeom.bay.acceptedFormFactors.join(", ")}].`,
        location: loc,
        ...(mod.line !== undefined ? { line: mod.line } : {}),
        ...(mod.column !== undefined ? { column: mod.column } : {}),
      });
    }

    const contiguous: ModuleBayGeometry[] = [bayGeom];
    for (let offset = 1; offset < baySpan; offset++) {
      const next = bayGeoms[bayGeom.index + offset];
      if (next && next.face === bayGeom.face) {
        contiguous.push(next);
      } else {
        break;
      }
    }

    if (bayGeom.bay.maxBaySpan !== undefined && baySpan > bayGeom.bay.maxBaySpan) {
      diagnostics.push({
        severity: "error",
        code: "MODULE_SIZE_OVERFLOW",
        message: `Module "${modLabel}" on "${device.id}" requires ${baySpan} bays, exceeding "${bayGeom.bay.id}" maxBaySpan of ${bayGeom.bay.maxBaySpan}.`,
        location: loc,
        ...(mod.line !== undefined ? { line: mod.line } : {}),
        ...(mod.column !== undefined ? { column: mod.column } : {}),
      });
    } else if (contiguous.length < baySpan) {
      diagnostics.push({
        severity: "error",
        code: "MODULE_SIZE_OVERFLOW",
        message: `Module "${modLabel}" on "${device.id}" requires ${baySpan} contiguous bays from "${bayGeom.bay.id}", but only ${contiguous.length} available.`,
        location: loc,
        ...(mod.line !== undefined ? { line: mod.line } : {}),
        ...(mod.column !== undefined ? { column: mod.column } : {}),
      });
    }

    const firstBay = contiguous[0] ?? bayGeom;
    const lastBay = contiguous[contiguous.length - 1] ?? bayGeom;
    const spanCapacityWidth = Math.max(
      firstBay.widthMm,
      lastBay.xMm + lastBay.widthMm - firstBay.xMm,
    );

    if (modWidthMm !== undefined && modWidthMm > spanCapacityWidth + 1e-6) {
      diagnostics.push({
        severity: "error",
        code: "MODULE_SIZE_OVERFLOW",
        message: `Module "${modLabel}" width (${modWidthMm} mm) on "${device.id}" exceeds bay "${bayGeom.bay.id}" capacity (${Number(spanCapacityWidth.toFixed(2))} mm).`,
        location: loc,
        ...(mod.line !== undefined ? { line: mod.line } : {}),
        ...(mod.column !== undefined ? { column: mod.column } : {}),
      });
    }

    if (modHeightMm !== undefined && modHeightMm > bayGeom.heightMm + 1e-6) {
      diagnostics.push({
        severity: "error",
        code: "MODULE_SIZE_OVERFLOW",
        message: `Module "${modLabel}" height (${modHeightMm} mm) on "${device.id}" exceeds bay "${bayGeom.bay.id}" capacity (${Number(bayGeom.heightMm.toFixed(2))} mm).`,
        location: loc,
        ...(mod.line !== undefined ? { line: mod.line } : {}),
        ...(mod.column !== undefined ? { column: mod.column } : {}),
      });
    }

    for (const spanned of contiguous) {
      const existing = occupiedByBayId.get(spanned.bay.id);
      if (existing !== undefined) {
        diagnostics.push({
          severity: "error",
          code: "MODULE_BAY_COLLISION",
          message: `Module "${modLabel}" on "${device.id}" collides with "${existing}" in module bay "${spanned.bay.id}".`,
          location: {
            xMm: spanned.cxMm,
            yMm: spanned.cyMm,
            face: spanned.face === "both" ? device.face : spanned.face,
          },
          ...(mod.line !== undefined ? { line: mod.line } : {}),
          ...(mod.column !== undefined ? { column: mod.column } : {}),
        });
      } else {
        occupiedByBayId.set(spanned.bay.id, modLabel);
      }
    }
  }
}

export function validateDeviceSlots(
  rack: RackSpec,
  registry: DeviceRegistry = createDefaultRegistry(),
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  validateSubWidthPlacements(rack, registry, diagnostics);
  for (const device of rack.devices) {
    validateDevicePcieCards(rack, device, registry, diagnostics);
    validateDeviceDriveBays(rack, device, registry, diagnostics);
    validateDeviceModules(rack, device, registry, diagnostics);
  }
  diagnostics.push(...validateShelves(rack, registry));
  return diagnostics;
}
