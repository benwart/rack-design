import { getPortEffectiveDimensions, getPortStandard } from "../port-standards.js";
import {
  CLEAR_OPENING_MM,
  M2_2280_LENGTH_MM,
  M2_2280_WIDTH_MM,
  M2_SLOT_PITCH_MM,
  MINI_PCIE_LENGTH_MM,
  MINI_PCIE_SLOT_PITCH_MM,
  MINI_PCIE_WIDTH_MM,
  PANEL_WIDTH_MM,
  PCIE_BRACKET_THICKNESS_MM,
  PCIE_SLOT_PITCH_MM,
} from "../standards.js";
import type {
  AddInCardSpec,
  CardFormFactor,
  DeviceMetadata,
  DevicePlacement,
  InstalledCardSpec,
  PcieBracketHeight,
  PcieSlotOrientation,
  PcieSlotSpec,
  PcieSlotWidth,
  PortCoord,
  PortRotationDeg,
  ResolvedPort,
  ViewFace,
} from "../types.js";

const RAIL_WIDTH_MM = (PANEL_WIDTH_MM - CLEAR_OPENING_MM) / 2;
const FULL_HEIGHT_RENDER_LEN_MM = 112;
const LOW_PROFILE_RENDER_LEN_MM = 72;

export function bracketRenderLengthMm(height: PcieBracketHeight): number {
  return height === "full-height" ? FULL_HEIGHT_RENDER_LEN_MM : LOW_PROFILE_RENDER_LEN_MM;
}

function cardFormFactorMetrics(
  formFactor: CardFormFactor,
  height?: PcieBracketHeight,
): { readonly lengthMm: number; readonly thicknessMm: number; readonly pitchMm: number } {
  if (formFactor === "m.2") {
    return {
      lengthMm: M2_2280_LENGTH_MM,
      thicknessMm: M2_2280_WIDTH_MM,
      pitchMm: M2_SLOT_PITCH_MM,
    };
  }
  if (formFactor === "mini-pcie") {
    return {
      lengthMm: MINI_PCIE_LENGTH_MM,
      thicknessMm: MINI_PCIE_WIDTH_MM,
      pitchMm: MINI_PCIE_SLOT_PITCH_MM,
    };
  }
  return {
    lengthMm: bracketRenderLengthMm(height ?? "low-profile"),
    thicknessMm: PCIE_BRACKET_THICKNESS_MM,
    pitchMm: PCIE_SLOT_PITCH_MM,
  };
}

export interface PcieSlotGeometry {
  readonly slot: PcieSlotSpec;
  readonly index: number;
  readonly face: ViewFace;
  readonly orientation: PcieSlotOrientation;
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly cxMm: number;
  readonly cyMm: number;
}

export interface ResolvedInstalledCard {
  readonly card: InstalledCardSpec;
  readonly slotGeometry: PcieSlotGeometry;
  readonly occupiedSlotIds: readonly string[];
  readonly name: string;
  readonly formFactor: CardFormFactor;
  readonly height?: PcieBracketHeight;
  readonly slotWidth: PcieSlotWidth;
  readonly lanes?: number;
  readonly pcieGen?: number;
  readonly powerWatts?: number;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly ports: readonly PortCoord[];
}

export function resolveDevicePcieSlots(
  device: DevicePlacement,
  metadata?: DeviceMetadata,
): readonly PcieSlotSpec[] {
  return device.pcieSlots ?? metadata?.pcieSlots ?? [];
}

export function computePcieSlotGeometries(params: {
  readonly slots: readonly PcieSlotSpec[];
  readonly panelLeftMm: number;
  readonly deviceTopYMm: number;
  readonly deviceHeightMm: number;
}): readonly PcieSlotGeometry[] {
  const autoCountByFaceOrient = new Map<string, number>();
  const results: PcieSlotGeometry[] = [];

  for (let i = 0; i < params.slots.length; i++) {
    const slot = params.slots[i];
    if (!slot) {
      continue;
    }
    const face: ViewFace = slot.face ?? "rear";
    const formFactor: CardFormFactor = slot.formFactor ?? "pcie";
    const metrics = cardFormFactorMetrics(formFactor, slot.height);
    const cardLen = metrics.lengthMm;
    const slotThickness = metrics.thicknessMm;
    const slotPitch = metrics.pitchMm;
    const orientation: PcieSlotOrientation =
      slot.orientation ?? (params.deviceHeightMm >= cardLen + 6 ? "vertical" : "horizontal");

    const widthMm = orientation === "horizontal" ? cardLen : slotThickness;
    const heightMm = orientation === "horizontal" ? slotThickness : cardLen;

    const autoKey = `${face}:${formFactor}:${orientation}`;
    const autoIdx = autoCountByFaceOrient.get(autoKey) ?? 0;

    let cxMm: number;
    if (slot.dxMm !== undefined) {
      cxMm = params.panelLeftMm + slot.dxMm;
    } else if (slot.nx !== undefined) {
      cxMm = params.panelLeftMm + slot.nx * PANEL_WIDTH_MM;
    } else if (orientation === "vertical") {
      cxMm = params.panelLeftMm + RAIL_WIDTH_MM + 14 + autoIdx * slotPitch + slotThickness / 2;
    } else {
      cxMm = params.panelLeftMm + RAIL_WIDTH_MM + 12 + cardLen / 2;
    }

    let cyMm: number;
    if (slot.dyMm !== undefined) {
      cyMm = params.deviceTopYMm + slot.dyMm;
    } else if (slot.ny !== undefined) {
      cyMm = params.deviceTopYMm + slot.ny * params.deviceHeightMm;
    } else if (orientation === "vertical") {
      cyMm = params.deviceTopYMm + params.deviceHeightMm / 2;
    } else {
      cyMm = params.deviceTopYMm + 4 + autoIdx * slotPitch + slotThickness / 2;
    }

    if (
      slot.dxMm === undefined &&
      slot.nx === undefined &&
      slot.dyMm === undefined &&
      slot.ny === undefined
    ) {
      autoCountByFaceOrient.set(autoKey, autoIdx + 1);
    }

    results.push({
      slot,
      index: i,
      face,
      orientation,
      xMm: Number((cxMm - widthMm / 2).toFixed(3)),
      yMm: Number((cyMm - heightMm / 2).toFixed(3)),
      widthMm: Number(widthMm.toFixed(3)),
      heightMm: Number(heightMm.toFixed(3)),
      cxMm: Number(cxMm.toFixed(3)),
      cyMm: Number(cyMm.toFixed(3)),
    });
  }

  return results;
}

export function resolveInstalledCards(params: {
  readonly device: DevicePlacement;
  readonly slotGeometries: readonly PcieSlotGeometry[];
  readonly resolveAddInCard: (slug: string) => AddInCardSpec | undefined;
}): readonly ResolvedInstalledCard[] {
  if (!params.device.cards || params.device.cards.length === 0) {
    return [];
  }

  const geomById = new Map<string, PcieSlotGeometry>(
    params.slotGeometries.map((g) => [g.slot.id, g]),
  );

  const resolved: ResolvedInstalledCard[] = [];
  for (const card of params.device.cards) {
    const slotGeom = geomById.get(card.slot);
    if (!slotGeom) {
      continue;
    }
    const catalog = card.slug ? params.resolveAddInCard(card.slug) : undefined;
    const formFactor: CardFormFactor = card.formFactor ?? catalog?.formFactor ?? "pcie";
    const isBracketless = formFactor === "m.2" || formFactor === "mini-pcie";
    const height: PcieBracketHeight | undefined = isBracketless
      ? (card.height ?? catalog?.height ?? slotGeom.slot.height)
      : (card.height ?? catalog?.height ?? slotGeom.slot.height ?? "low-profile");
    const slotWidth: PcieSlotWidth = card.slotWidth ?? catalog?.slotWidth ?? 1;
    const name = card.name ?? catalog?.name ?? card.slug ?? card.slot;
    const lanes = card.lanes ?? catalog?.lanes;
    const pcieGen = card.pcieGen ?? catalog?.pcieGen;
    const powerWatts = card.powerWatts ?? catalog?.powerWatts;
    const imageHref = card.imageHref ?? catalog?.imageHref;
    const rearImageHref = card.rearImageHref ?? catalog?.rearImageHref;
    const ports = card.ports ?? catalog?.ports ?? [];

    const occupiedSlotIds: string[] = [slotGeom.slot.id];
    for (let offset = 1; offset < slotWidth; offset++) {
      const nextGeom = params.slotGeometries[slotGeom.index + offset];
      if (
        nextGeom &&
        nextGeom.face === slotGeom.face &&
        nextGeom.orientation === slotGeom.orientation
      ) {
        occupiedSlotIds.push(nextGeom.slot.id);
      }
    }

    const metrics = cardFormFactorMetrics(formFactor, height);
    const cardLen = metrics.lengthMm;
    const spanThickness = isBracketless
      ? metrics.thicknessMm
      : (slotWidth - 1) * PCIE_SLOT_PITCH_MM + PCIE_BRACKET_THICKNESS_MM;

    const widthMm = slotGeom.orientation === "horizontal" ? cardLen : spanThickness;
    const heightMm = slotGeom.orientation === "horizontal" ? spanThickness : cardLen;
    const xMm = slotGeom.orientation === "horizontal" ? slotGeom.cxMm - cardLen / 2 : slotGeom.xMm;
    const yMm = slotGeom.orientation === "horizontal" ? slotGeom.yMm : slotGeom.cyMm - cardLen / 2;

    resolved.push({
      card,
      slotGeometry: slotGeom,
      occupiedSlotIds,
      name,
      formFactor,
      ...(height !== undefined ? { height } : {}),
      slotWidth,
      ...(lanes !== undefined ? { lanes } : {}),
      ...(pcieGen !== undefined ? { pcieGen } : {}),
      ...(powerWatts !== undefined ? { powerWatts } : {}),
      ...(imageHref !== undefined ? { imageHref } : {}),
      ...(rearImageHref !== undefined ? { rearImageHref } : {}),
      xMm: Number(xMm.toFixed(3)),
      yMm: Number(yMm.toFixed(3)),
      widthMm: Number(widthMm.toFixed(3)),
      heightMm: Number(heightMm.toFixed(3)),
      ports,
    });
  }

  return resolved;
}

export function resolveCardPorts(
  deviceId: string,
  installedCard: ResolvedInstalledCard,
): readonly ResolvedPort[] {
  const count = installedCard.ports.length;
  if (count === 0) {
    return [];
  }

  const slotGeom = installedCard.slotGeometry;
  const padX = Math.min(4, installedCard.widthMm / 2);
  const padY = Math.min(4, installedCard.heightMm / 2);

  // Precompute effective rotations (auto-rotate 90° on vertical bracket if needed and allowed)
  const effectiveRotations: (PortRotationDeg | undefined)[] = installedCard.ports.map((coord) => {
    if (coord.rotationDeg !== undefined) {
      return coord.rotationDeg;
    }
    if (slotGeom.orientation === "vertical") {
      const std = getPortStandard(coord.connector);
      if (
        std.allowRotation &&
        std.widthMm > installedCard.widthMm &&
        std.heightMm <= installedCard.widthMm
      ) {
        return 90;
      }
    }
    return undefined;
  });

  const portDims = installedCard.ports.map((coord, idx) =>
    getPortEffectiveDimensions(coord.connector, effectiveRotations[idx] ?? 0),
  );
  const totalW = portDims.reduce((sum, d) => sum + d.widthMm, 0);
  const totalH = portDims.reduce((sum, d) => sum + d.heightMm, 0);
  const autoGapX =
    count > 1 && totalW <= installedCard.widthMm
      ? (installedCard.widthMm - totalW) / (count + 1)
      : 0;
  const autoGapY =
    count > 1 && totalH <= installedCard.heightMm
      ? (installedCard.heightMm - totalH) / (count + 1)
      : 0;
  let cursorX = autoGapX;
  let cursorY = autoGapY;

  const resolved: ResolvedPort[] = [];

  for (let i = 0; i < count; i++) {
    const coord = installedCard.ports[i];
    const dims = portDims[i];
    if (!coord || !dims) {
      continue;
    }
    const rotationDeg = effectiveRotations[i];

    let xMm: number;
    let yMm: number;

    if (coord.dxMm !== undefined || coord.nx !== undefined) {
      const localX =
        coord.dxMm !== undefined ? coord.dxMm : (coord.nx ?? 0.5) * installedCard.widthMm;
      xMm =
        installedCard.xMm +
        Math.min(Math.max(localX, padX), Math.max(padX, installedCard.widthMm - padX));
    } else if (slotGeom.orientation === "horizontal") {
      if (count === 1) {
        xMm = installedCard.xMm + installedCard.widthMm / 2;
      } else if (totalW <= installedCard.widthMm) {
        xMm = installedCard.xMm + cursorX + dims.widthMm / 2;
        cursorX += dims.widthMm + autoGapX;
      } else {
        const margin = Math.min(14, installedCard.widthMm / (count + 1));
        const usable = Math.max(0, installedCard.widthMm - 2 * margin);
        xMm = installedCard.xMm + margin + (i * usable) / (count - 1);
      }
    } else {
      xMm = slotGeom.cxMm;
    }

    if (coord.dyMm !== undefined || coord.ny !== undefined) {
      const localY =
        coord.dyMm !== undefined ? coord.dyMm : (coord.ny ?? 0.5) * installedCard.heightMm;
      yMm =
        installedCard.yMm +
        Math.min(Math.max(localY, padY), Math.max(padY, installedCard.heightMm - padY));
    } else if (slotGeom.orientation === "vertical") {
      if (count === 1) {
        yMm = installedCard.yMm + installedCard.heightMm / 2;
      } else if (totalH <= installedCard.heightMm) {
        yMm = installedCard.yMm + cursorY + dims.heightMm / 2;
        cursorY += dims.heightMm + autoGapY;
      } else {
        const margin = Math.min(18, installedCard.heightMm / (count + 1));
        const usable = Math.max(0, installedCard.heightMm - 2 * margin);
        yMm = installedCard.yMm + margin + (i * usable) / (count - 1);
      }
    } else {
      yMm = slotGeom.cyMm;
    }

    const qualifiedPortId = `${installedCard.card.slot}/${coord.portId}`;
    resolved.push({
      key: `${deviceId}:${qualifiedPortId}`,
      deviceId,
      portId: qualifiedPortId,
      face: slotGeom.face,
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
      ...(rotationDeg !== undefined ? { rotationDeg } : {}),
    });
  }

  return resolved;
}
