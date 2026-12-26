import {
  computePcieSlotGeometries,
  createDefaultRegistry,
  type DeviceRegistry,
  type PcieSlotGeometry,
  resolveDevicePcieSlots,
} from "../registry/index.js";
import { PANEL_WIDTH_MM, sideChannelWidthMm, U_HEIGHT_MM, uToTopYMm } from "../standards.js";
import type {
  DevicePlacement,
  Diagnostic,
  DriveBayArraySpec,
  DriveBayFormFactor,
  DriveInterface,
  RackSpec,
  ViewFace,
} from "../types.js";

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
    const cardHeight = card.height ?? catalog?.height;
    const slotWidth = card.slotWidth ?? catalog?.slotWidth ?? 1;
    const cardLanes = card.lanes ?? catalog?.lanes;
    const cardGen = card.pcieGen ?? catalog?.pcieGen;
    const cardPower = card.powerWatts ?? catalog?.powerWatts;
    const loc = { xMm: slotGeom.cxMm, yMm: slotGeom.cyMm, face: slotGeom.face };

    if (cardHeight === "full-height" && slotGeom.slot.height === "low-profile") {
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

    if (slotGeom.slot.maxSlotWidth !== undefined && slotWidth > slotGeom.slot.maxSlotWidth) {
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

function validateDeviceDriveBays(
  rack: RackSpec,
  device: DevicePlacement,
  registry: DeviceRegistry,
  diagnostics: Diagnostic[],
): void {
  const metadata = device.slug ? registry.getMetadata(device.slug) : undefined;
  const driveBays: DriveBayArraySpec | undefined = device.driveBays ?? metadata?.driveBays;
  if (!driveBays?.slots || driveBays.slots.length === 0) {
    return;
  }

  const face: ViewFace = driveBays.face ?? "front";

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

    if (driveFormFactor !== undefined && driveFormFactor !== driveBays.formFactor) {
      const validCaddy =
        driveFormFactor === "2.5" &&
        driveBays.formFactor === "3.5" &&
        adapter === "2.5-to-3.5-caddy";
      if (!validCaddy) {
        const hint =
          driveFormFactor === "2.5" && driveBays.formFactor === "3.5"
            ? ' Use adapter: "2.5-to-3.5-caddy" to mount a 2.5" drive in a 3.5" bay.'
            : "";
        diagnostics.push({
          severity: "error",
          code: "DRIVE_FORM_FACTOR_INCOMPATIBLE",
          message: `Drive "${driveLabel}" (${driveFormFactor}") in "${device.id}" bay ${slot.bay} is incompatible with ${driveBays.formFactor}" bay.${hint}`,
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
        message: `Drive "${driveLabel}" (${driveInterface.toUpperCase()}) in "${device.id}" bay ${slot.bay} is incompatible with backplane interfaces [${driveBays.supportedInterfaces.join(", ")}].`,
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
        message: `Drive "${driveLabel}" (${driveSpeedGbps} Gbps) in "${device.id}" bay ${slot.bay} exceeds bay maxSpeedGbps of ${driveBays.maxSpeedGbps} Gbps.`,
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
        message: `Drive "${driveLabel}" (PCIe Gen${drivePcieGen}) in "${device.id}" bay ${slot.bay} exceeds bay PCIe Gen${driveBays.pcieGen}.`,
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
        message: `Drive "${driveLabel}" (x${drivePcieLanes} lanes) in "${device.id}" bay ${slot.bay} exceeds bay x${driveBays.pcieLanes} lanes.`,
        location: loc,
        ...(slot.line !== undefined ? { line: slot.line } : {}),
        ...(slot.column !== undefined ? { column: slot.column } : {}),
      });
    }
  }
}

export function validateDeviceSlots(
  rack: RackSpec,
  registry: DeviceRegistry = createDefaultRegistry(),
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const device of rack.devices) {
    validateDevicePcieCards(rack, device, registry, diagnostics);
    validateDeviceDriveBays(rack, device, registry, diagnostics);
  }
  return diagnostics;
}
