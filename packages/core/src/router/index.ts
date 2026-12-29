import { type ResolvedCableSpec, resolveCableSpec } from "../registry/cables.js";
import { resolveRackConfiguration } from "../registry/rack-models.js";
import {
  CABLE_DEFAULTS,
  cableStrokeWidthMm,
  EXCESS_SLACK_WARN_MM,
  U_HEIGHT_MM,
} from "../standards.js";
import type {
  BundleTie,
  CableLengthMode,
  CableLengthSummary,
  CableSpec,
  CableTermination,
  Diagnostic,
  ExitDirection,
  ExternalEndpointSpec,
  ExternalExitEdge,
  ExternalExitMarker,
  ExternalFlowDirection,
  PortalMarker,
  ResolvedPort,
  RoutedSegment,
  RouteInput,
  RouteResult,
  SlackLoopPlacement,
  ViewFace,
} from "../types.js";
import { isExternalEndpoint } from "../types.js";
import {
  validateCableCompatibility,
  validateDeviceSlots,
  validatePorts,
  validateRackDepth,
} from "../validate/index.js";
import {
  buildPortIndex,
  computePortExitStub,
  isInsideVerticalSideChannel,
  lookupPort,
  preferredVerticalSide,
  type ResolvedCablePhysics,
  resolveCablePhysics,
  selectHorizontalCorridor,
  selectPortal,
  selectVerticalCorridor,
} from "./corridors.js";
import {
  allocateEntryPoints,
  type CabinetEntrySelection,
  type ExternalBadgeInput,
  type ExternalEntryAllocationRequest,
  type ResolvedCabinetEntry,
  resolveCabinetEntries,
  resolveExternalBadgePositions,
  selectCabinetEntry,
} from "./entries.js";
import { type ChannelCableRef, type ChannelUsage, computeChannelFills } from "./fill.js";
import {
  buildVerticalSCurvePath,
  computeSCurveLengthMm,
  filletPolyline,
  type Point2D,
  type StraightSegment,
} from "./fillets.js";
import {
  buildRackLayout,
  createSeamCorridor,
  type HorizontalCorridor,
  type RackLayout,
  type VerticalCorridor,
  type VerticalSide,
} from "./geometry.js";
import {
  buildLacingFoldPath,
  buildSpoolRacetrackPath,
  computeHairpinTurnY,
  computeManagedSlackMm,
  getVerticalCorridorForHairpin,
  injectVerticalHairpin,
  type SlackPlan,
  selectSlackPlan,
  shouldRouteSlack,
} from "./slack.js";
import { computeBundleTies } from "./ties.js";

export {
  allocateEntryPoints,
  type CabinetEntrySelection,
  type ExternalBadgeInput,
  type ExternalEntryAllocationRequest,
  type ResolvedCabinetEntry,
  resolveCabinetEntries,
  resolveExternalBadgePositions,
  selectCabinetEntry,
} from "./entries.js";
export {
  buildLacingFoldPath,
  buildSpoolRacetrackPath,
  computeHairpinTurnY,
  computeManagedSlackMm,
  type HairpinDirection,
  injectVerticalHairpin,
  type LacingFoldResult,
  type SlackPlan,
  type SpoolRacetrackResult,
  selectSlackPlan,
  shouldRouteSlack,
} from "./slack.js";
export {
  BUNDLE_CLUSTER_MAX_GAP_MM,
  computeBundleTies,
  computeSideBundleTies,
  HORIZONTAL_STATION_STEP_MM,
  RAIL_ANCHOR_REACH_MM,
  type SideLacingBarBand,
  type SideTieEligibleLeg,
  type SideTrunkZone,
  TIE_END_CLEARANCE_MM,
  TIE_WRAP_OVERHANG_MM,
  VERTICAL_STATION_STEP_U,
} from "./ties.js";

import { assignCorridorTracks, type TrackInterval } from "./tracks.js";

const DIRECT_PATCH_MIN_DY_MM = 0.5 * U_HEIGHT_MM;
const DIRECT_PATCH_MAX_DY_MM = 2.5 * U_HEIGHT_MM;
const DIRECT_PATCH_MAX_DX_MM = 60;
const ADJACENT_HORIZONTAL_MAX_DY_MM = 2.5 * U_HEIGHT_MM;

interface LegEndpoint {
  readonly point: Point2D;
  readonly exitDir: ExitDirection;
  readonly isPortal: boolean;
}

interface PlannedLeg {
  readonly legKey: string;
  readonly cableId: string;
  readonly category: RoutedSegment["category"];
  readonly face: ViewFace;
  readonly color: string;
  readonly odMm: number;
  readonly bootClearanceMm: number;
  readonly minBendRadiusMm: number;
  readonly label?: string;
  readonly line?: number;
  readonly column?: number;
  readonly start: LegEndpoint;
  readonly end: LegEndpoint;
  readonly directSCurve: boolean;
  readonly startCorridor?: HorizontalCorridor;
  readonly endCorridor?: HorizontalCorridor;
  readonly verticalCorridor?: VerticalCorridor;
  readonly portalSide?: VerticalSide;
  readonly portalMarkers: readonly PortalMarker[];
  readonly externalExit?: ExternalExitMarker;
  readonly externalEnd?: "start" | "end";
}

interface CableRouteMeta {
  readonly cable: CableSpec;
  readonly resolved: ResolvedCableSpec;
  readonly physics: ResolvedCablePhysics;
  readonly isExternal: boolean;
  readonly preferredSide: VerticalSide;
  readonly primaryFace: ViewFace;
  readonly primaryLocation: { readonly xMm: number; readonly yMm: number; readonly face: ViewFace };
  readonly faces: Set<ViewFace>;
}

interface PendingExternalCable {
  readonly cable: CableSpec;
  readonly resolved: ResolvedCableSpec;
  readonly physics: ResolvedCablePhysics;
  readonly extSpec: ExternalEndpointSpec;
  readonly rackPort: ResolvedPort;
  readonly fromIsExternal: boolean;
  readonly flow: ExternalFlowDirection;
  readonly entrySelection: CabinetEntrySelection;
}

interface CorridorAccumulator {
  readonly meta: HorizontalCorridor | VerticalCorridor;
  readonly kind: "horizontal" | "vertical";
  readonly intervals: TrackInterval[];
  readonly cables: ChannelCableRef[];
}

function registerHorizontal(
  accMap: Map<string, CorridorAccumulator>,
  corridor: HorizontalCorridor,
  intervalId: string,
  x1: number,
  x2: number,
  cableId: string,
  odMm: number,
  destSortKey: number,
): void {
  let acc = accMap.get(corridor.id);
  if (!acc) {
    acc = { meta: corridor, kind: "horizontal", intervals: [], cables: [] };
    accMap.set(corridor.id, acc);
  }
  acc.intervals.push({ id: intervalId, start: x1, end: x2, odMm, destSortKey });
  acc.cables.push({ cableId, odMm });
}

function registerVertical(
  accMap: Map<string, CorridorAccumulator>,
  corridor: VerticalCorridor,
  intervalId: string,
  y1: number,
  y2: number,
  cableId: string,
  odMm: number,
  destSortKey: number,
): void {
  let acc = accMap.get(corridor.id);
  if (!acc) {
    acc = { meta: corridor, kind: "vertical", intervals: [], cables: [] };
    accMap.set(corridor.id, acc);
  }
  acc.intervals.push({ id: intervalId, start: y1, end: y2, odMm, destSortKey });
  acc.cables.push({ cableId, odMm });
}

function canRouteDirectVerticalSCurve(
  start: LegEndpoint,
  end: LegEndpoint,
  minBendRadiusMm: number,
  layout: RackLayout,
): boolean {
  if (
    start.point.x <= layout.panelLeftX ||
    start.point.x >= layout.panelRightX ||
    end.point.x <= layout.panelLeftX ||
    end.point.x >= layout.panelRightX
  ) {
    return false;
  }
  const dx = Math.abs(end.point.x - start.point.x);
  const dy = Math.abs(end.point.y - start.point.y);
  if (dy < DIRECT_PATCH_MIN_DY_MM || dy > DIRECT_PATCH_MAX_DY_MM) {
    return false;
  }
  if (dx <= 1e-6) {
    return true;
  }
  if (dx > DIRECT_PATCH_MAX_DX_MM) {
    return false;
  }
  const minCurvatureRadius = (3 * dy * dy) / (8 * dx);
  return minCurvatureRadius >= minBendRadiusMm;
}

function planPlaneLeg(
  params: {
    legKey: string;
    cableId: string;
    category: RoutedSegment["category"];
    face: ViewFace;
    color: string;
    odMm: number;
    bootClearanceMm: number;
    minBendRadiusMm: number;
    label?: string;
    line?: number;
    column?: number;
    start: LegEndpoint;
    end: LegEndpoint;
    preferredSide: VerticalSide;
    portalSide?: VerticalSide;
    portalMarkers: readonly PortalMarker[];
    externalExit?: ExternalExitMarker;
    externalEnd?: "start" | "end";
  },
  layout: RackLayout,
  corridors: Map<string, CorridorAccumulator>,
): PlannedLeg {
  if (
    params.externalExit === undefined &&
    canRouteDirectVerticalSCurve(params.start, params.end, params.minBendRadiusMm, layout)
  ) {
    return {
      legKey: params.legKey,
      cableId: params.cableId,
      category: params.category,
      face: params.face,
      color: params.color,
      odMm: params.odMm,
      bootClearanceMm: params.bootClearanceMm,
      minBendRadiusMm: params.minBendRadiusMm,
      ...(params.label !== undefined ? { label: params.label } : {}),
      ...(params.line !== undefined ? { line: params.line } : {}),
      ...(params.column !== undefined ? { column: params.column } : {}),
      start: params.start,
      end: params.end,
      directSCurve: true,
      ...(params.portalSide !== undefined ? { portalSide: params.portalSide } : {}),
      portalMarkers: params.portalMarkers,
    };
  }

  let startCorridor = selectHorizontalCorridor(layout, params.face, params.start.point.y);
  let endCorridor = selectHorizontalCorridor(layout, params.face, params.end.point.y);
  const forceVerticalExit =
    params.externalExit !== undefined &&
    (params.externalExit.edge === "top" ||
      params.externalExit.edge === "bottom" ||
      params.externalExit.edge === "rear");
  let sameHorizontal = !forceVerticalExit && startCorridor.id === endCorridor.id;

  // Adjacent-U wide horizontal spans: use the intermediate horizontal seam instead of a tight vertical U-turn.
  const dy = Math.abs(params.end.point.y - params.start.point.y);
  const dx = Math.abs(params.end.point.x - params.start.point.x);
  if (
    !sameHorizontal &&
    !params.start.isPortal &&
    !params.end.isPortal &&
    dy <= ADJACENT_HORIZONTAL_MAX_DY_MM &&
    Math.abs(startCorridor.centerY - endCorridor.centerY) < 2 * params.minBendRadiusMm &&
    dx >= 2 * params.minBendRadiusMm
  ) {
    const midY = (params.start.point.y + params.end.point.y) / 2;
    const sharedCorridor = createSeamCorridor(layout, params.face, midY);
    startCorridor = sharedCorridor;
    endCorridor = sharedCorridor;
    sameHorizontal = true;
  }

  let verticalCorridor: VerticalCorridor | undefined;
  if (!sameHorizontal) {
    verticalCorridor = selectVerticalCorridor(layout, params.face, params.preferredSide);
    registerVertical(
      corridors,
      verticalCorridor,
      `${params.legKey}:v`,
      startCorridor.centerY,
      endCorridor.centerY,
      params.cableId,
      params.odMm,
      params.end.point.y,
    );

    if (!isInsideVerticalSideChannel(params.start.point.x, verticalCorridor.side, layout)) {
      registerHorizontal(
        corridors,
        startCorridor,
        `${params.legKey}:hs`,
        params.start.point.x,
        verticalCorridor.centerX,
        params.cableId,
        params.odMm,
        params.end.point.y,
      );
    }
    if (!isInsideVerticalSideChannel(params.end.point.x, verticalCorridor.side, layout)) {
      registerHorizontal(
        corridors,
        endCorridor,
        `${params.legKey}:he`,
        params.end.point.x,
        verticalCorridor.centerX,
        params.cableId,
        params.odMm,
        params.start.point.y,
      );
    }
  } else {
    registerHorizontal(
      corridors,
      startCorridor,
      `${params.legKey}:hs`,
      params.start.point.x,
      params.end.point.x,
      params.cableId,
      params.odMm,
      params.end.point.x,
    );
  }

  return {
    legKey: params.legKey,
    cableId: params.cableId,
    category: params.category,
    face: params.face,
    color: params.color,
    odMm: params.odMm,
    bootClearanceMm: params.bootClearanceMm,
    minBendRadiusMm: params.minBendRadiusMm,
    ...(params.label !== undefined ? { label: params.label } : {}),
    ...(params.line !== undefined ? { line: params.line } : {}),
    ...(params.column !== undefined ? { column: params.column } : {}),
    start: params.start,
    end: params.end,
    directSCurve: false,
    startCorridor,
    endCorridor,
    ...(verticalCorridor !== undefined ? { verticalCorridor } : {}),
    ...(params.portalSide !== undefined ? { portalSide: params.portalSide } : {}),
    portalMarkers: params.portalMarkers,
    ...(params.externalExit !== undefined ? { externalExit: params.externalExit } : {}),
    ...(params.externalEnd !== undefined ? { externalEnd: params.externalEnd } : {}),
  };
}

function buildLegPolyline(
  leg: PlannedLeg,
  layout: RackLayout,
  trackOffsets: ReadonlyMap<string, number>,
): Point2D[] {
  const hsOffset = trackOffsets.get(`${leg.legKey}:hs`) ?? 0;
  const heOffset = trackOffsets.get(`${leg.legKey}:he`) ?? 0;
  const vOffset = trackOffsets.get(`${leg.legKey}:v`) ?? 0;

  const startY = (leg.startCorridor?.centerY ?? leg.start.point.y) + hsOffset;
  const endY = (leg.endCorridor?.centerY ?? leg.end.point.y) + heOffset;

  const startStub = leg.start.isPortal
    ? leg.start.point
    : computePortExitStub(leg.start.point, leg.start.exitDir, leg.bootClearanceMm, startY);
  const endStub = leg.end.isPortal
    ? leg.end.point
    : computePortExitStub(leg.end.point, leg.end.exitDir, leg.bootClearanceMm, endY);

  if (!leg.verticalCorridor) {
    return [
      leg.start.point,
      startStub,
      { x: startStub.x, y: startY },
      { x: endStub.x, y: startY },
      endStub,
      leg.end.point,
    ];
  }

  const rawVertX = leg.verticalCorridor.centerX + vOffset;
  const vertX = Math.min(Math.max(rawVertX, leg.verticalCorridor.minX), leg.verticalCorridor.maxX);
  const isVerticalEdgeExit =
    leg.externalExit !== undefined &&
    (leg.externalExit.edge === "top" ||
      leg.externalExit.edge === "bottom" ||
      leg.externalExit.edge === "rear");
  const snapStartX =
    isVerticalEdgeExit &&
    (leg.externalEnd !== undefined ? leg.externalEnd === "start" : leg.start.isPortal);
  const snapEndX =
    isVerticalEdgeExit &&
    (leg.externalEnd !== undefined ? leg.externalEnd === "end" : leg.end.isPortal);
  const startPoint = snapStartX ? { x: vertX, y: leg.start.point.y } : leg.start.point;
  const endPoint = snapEndX ? { x: vertX, y: leg.end.point.y } : leg.end.point;
  const effectiveStartStub = snapStartX ? startPoint : startStub;
  const effectiveEndStub = snapEndX ? endPoint : endStub;

  const pts: Point2D[] = [startPoint, effectiveStartStub];
  if (isInsideVerticalSideChannel(startPoint.x, leg.verticalCorridor.side, layout)) {
    pts.push({ x: vertX, y: effectiveStartStub.y });
  } else {
    pts.push({ x: effectiveStartStub.x, y: startY }, { x: vertX, y: startY });
  }

  if (isInsideVerticalSideChannel(endPoint.x, leg.verticalCorridor.side, layout)) {
    pts.push({ x: vertX, y: effectiveEndStub.y });
  } else {
    pts.push({ x: vertX, y: endY }, { x: effectiveEndStub.x, y: endY });
  }

  pts.push(effectiveEndStub, endPoint);
  return pts;
}

function snapUpStandardLength(ladder: readonly number[], requiredMm: number): number {
  for (const rung of ladder) {
    if (rung >= requiredMm) {
      return rung;
    }
  }
  return requiredMm;
}

function hasVelcroOrSlackSupport(face: ViewFace, layout: RackLayout): boolean {
  return layout.rack.hardware.some((item) => {
    if (item.kind !== "velcro" && item.kind !== "lacing-bar" && item.kind !== "slack-spool") {
      return false;
    }
    return item.face === undefined || item.face === "both" || item.face === face;
  });
}

function makeVirtualExternalPort(ext: ExternalEndpointSpec, anchor: ResolvedPort): ResolvedPort {
  return {
    key: `external:${ext.label}`,
    deviceId: "external",
    portId: ext.label,
    face: anchor.face,
    xMm: anchor.xMm,
    yMm: anchor.yMm,
    exitDir: "out",
    ...(ext.connector !== undefined ? { connector: ext.connector } : {}),
    ...(ext.direction !== undefined ? { direction: ext.direction } : {}),
  };
}

export function routeCables(input: RouteInput): RouteResult {
  const layout = buildRackLayout(input.rack, input.hardware);
  const rackConfig = resolveRackConfiguration(input.rack, input.resolveRackModel);
  const cabinetEntries = resolveCabinetEntries(layout, rackConfig.enclosure);
  const portIndex = buildPortIndex(input.ports);
  const diagnostics: Diagnostic[] = [
    ...validateDeviceSlots(input.rack),
    ...validateRackDepth(input.rack, {
      ports: input.ports,
      ...(input.resolveDeviceMetadata
        ? { resolveDeviceMetadata: input.resolveDeviceMetadata }
        : {}),
      ...(input.resolveRackModel ? { resolveRackModel: input.resolveRackModel } : {}),
      ...(input.resolveCable ? { resolveCable: input.resolveCable } : {}),
    }),
    ...validatePorts(input.rack, {
      ports: input.ports,
      ...(input.resolveDeviceMetadata
        ? { resolveDeviceMetadata: input.resolveDeviceMetadata }
        : {}),
      ...(input.resolveZeroUPdu ? { resolveZeroUPdu: input.resolveZeroUPdu } : {}),
    }),
  ];
  const plannedLegs: PlannedLeg[] = [];
  const corridors = new Map<string, CorridorAccumulator>();
  const brushPortalUsedXs = new Map<string, number[]>();
  const cableMetaMap = new Map<string, CableRouteMeta>();
  const pendingExternals: PendingExternalCable[] = [];
  const entryCablesById = new Map<
    string,
    { readonly entry: ResolvedCabinetEntry; readonly cables: ChannelCableRef[] }
  >();

  const hasTopBrush = input.hardware.some(
    (h) =>
      h.kind === "brush-passthrough" && h.uStart !== undefined && h.uStart >= input.rack.uTotal - 1,
  );
  const defaultExternalExitEdge: ExternalExitEdge = hasTopBrush ? "top" : "bottom";

  for (const cable of input.cables) {
    const resolved = resolveCableSpec(cable, input.resolveCable);
    if (cable.slug !== undefined && resolved?.catalog === undefined) {
      if (!resolved) {
        diagnostics.push({
          severity: "error",
          code: "UNKNOWN_CABLE_SLUG",
          message: `Cable "${cable.id}" references unknown cable catalog slug "${cable.slug}" and specifies no fallback type.`,
          cableId: cable.id,
          ...(cable.line !== undefined ? { line: cable.line } : {}),
          ...(cable.column !== undefined ? { column: cable.column } : {}),
        });
        continue;
      }
      diagnostics.push({
        severity: "warning",
        code: "UNKNOWN_CABLE_SLUG",
        message: `Cable "${cable.id}" references unknown cable catalog slug "${cable.slug}"; falling back to type "${resolved.type}".`,
        cableId: cable.id,
        ...(cable.line !== undefined ? { line: cable.line } : {}),
        ...(cable.column !== undefined ? { column: cable.column } : {}),
      });
    }
    if (!resolved) {
      continue;
    }

    const fromIsExternal = isExternalEndpoint(cable.from);
    const toIsExternal = isExternalEndpoint(cable.to);
    if (fromIsExternal && toIsExternal) {
      continue;
    }

    if (fromIsExternal || toIsExternal) {
      const extSpec = fromIsExternal
        ? (cable.from as ExternalEndpointSpec)
        : (cable.to as ExternalEndpointSpec);
      const rackRef = fromIsExternal ? cable.to : cable.from;
      if (isExternalEndpoint(rackRef)) {
        continue;
      }
      const rackPort = lookupPort(input.ports, portIndex, rackRef);
      if (!rackPort) {
        diagnostics.push({
          severity: "error",
          code: "MISSING_PORT",
          message: `Cable "${cable.id}" references unresolved port(s): ${rackRef.deviceId}:${rackRef.portId}`,
          cableId: cable.id,
          ...(cable.line !== undefined ? { line: cable.line } : {}),
          ...(cable.column !== undefined ? { column: cable.column } : {}),
        });
        continue;
      }

      const virtualPort = makeVirtualExternalPort(extSpec, rackPort);
      const fromForCompat = fromIsExternal ? virtualPort : rackPort;
      const toForCompat = toIsExternal ? virtualPort : rackPort;
      diagnostics.push(
        ...validateCableCompatibility(cable, fromForCompat, toForCompat, { resolved }),
      );

      const physics = resolveCablePhysics(cable, fromForCompat, toForCompat, layout, resolved);
      const entrySelection = selectCabinetEntry({
        cable,
        extSpec,
        category: physics.category,
        rackPort,
        defaultExitEdge: defaultExternalExitEdge,
        entries: cabinetEntries,
        enclosure: rackConfig.enclosure,
        layout,
      });
      diagnostics.push(...entrySelection.diagnostics);

      if (entrySelection.entry) {
        let bucket = entryCablesById.get(entrySelection.entry.id);
        if (!bucket) {
          bucket = { entry: entrySelection.entry, cables: [] };
          entryCablesById.set(entrySelection.entry.id, bucket);
        }
        bucket.cables.push({ cableId: cable.id, odMm: physics.odMm });
      }

      const flow: ExternalFlowDirection =
        extSpec.directionHint ?? (fromIsExternal ? "ingress" : "egress");

      pendingExternals.push({
        cable,
        resolved,
        physics,
        extSpec,
        rackPort,
        fromIsExternal,
        flow,
        entrySelection,
      });
      continue;
    }

    const fromPort = lookupPort(input.ports, portIndex, cable.from);
    const toPort = lookupPort(input.ports, portIndex, cable.to);

    if (!fromPort || !toPort) {
      const missing: string[] = [];
      if (!fromPort) missing.push(`${cable.from.deviceId}:${cable.from.portId}`);
      if (!toPort) missing.push(`${cable.to.deviceId}:${cable.to.portId}`);
      diagnostics.push({
        severity: "error",
        code: "MISSING_PORT",
        message: `Cable "${cable.id}" references unresolved port(s): ${missing.join(", ")}`,
        cableId: cable.id,
        ...(cable.line !== undefined ? { line: cable.line } : {}),
        ...(cable.column !== undefined ? { column: cable.column } : {}),
      });
      continue;
    }

    diagnostics.push(...validateCableCompatibility(cable, fromPort, toPort, { resolved }));

    const physics = resolveCablePhysics(cable, fromPort, toPort, layout, resolved);
    const preferredSide = preferredVerticalSide(physics.category, layout);

    cableMetaMap.set(cable.id, {
      cable,
      resolved,
      physics,
      isExternal: false,
      preferredSide,
      primaryFace: fromPort.face,
      primaryLocation: { xMm: fromPort.xMm, yMm: fromPort.yMm, face: fromPort.face },
      faces: new Set<ViewFace>([fromPort.face, toPort.face]),
    });

    if (fromPort.face === toPort.face) {
      plannedLegs.push(
        planPlaneLeg(
          {
            legKey: `${cable.id}:0`,
            cableId: cable.id,
            category: physics.category,
            face: fromPort.face,
            color: physics.color,
            odMm: physics.odMm,
            bootClearanceMm: physics.bootClearanceMm,
            minBendRadiusMm: physics.minBendRadiusMm,
            ...(cable.label !== undefined ? { label: cable.label } : {}),
            ...(cable.line !== undefined ? { line: cable.line } : {}),
            ...(cable.column !== undefined ? { column: cable.column } : {}),
            start: {
              point: { x: fromPort.xMm, y: fromPort.yMm },
              exitDir: fromPort.exitDir,
              isPortal: false,
            },
            end: {
              point: { x: toPort.xMm, y: toPort.yMm },
              exitDir: toPort.exitDir,
              isPortal: false,
            },
            preferredSide,
            portalMarkers: [],
          },
          layout,
          corridors,
        ),
      );
      continue;
    }

    const chosenPortal = selectPortal(cable, fromPort, toPort, preferredSide, layout);
    if (!chosenPortal) {
      diagnostics.push({
        severity: "error",
        code: "MISSING_PASSTHROUGH_PORTAL",
        message: `Cable "${cable.id}" crosses between ${fromPort.face} and ${toPort.face} planes with no available passthrough portal`,
        cableId: cable.id,
        location: { xMm: fromPort.xMm, yMm: fromPort.yMm, face: fromPort.face },
        ...(cable.line !== undefined ? { line: cable.line } : {}),
        ...(cable.column !== undefined ? { column: cable.column } : {}),
      });
      continue;
    }

    let portalX = chosenPortal.xMm;
    if (chosenPortal.portal.kind === "brush-passthrough") {
      const usedXs = brushPortalUsedXs.get(chosenPortal.portal.id) ?? [];
      const minGap = Math.max(14, Math.ceil(physics.odMm + 6));
      const direction = preferredSide === "left" ? 1 : -1;
      while (usedXs.some((x) => Math.abs(x - portalX) < minGap)) {
        const nextX = portalX + direction * minGap;
        if (nextX < layout.panelLeftX + 14 || nextX > layout.panelRightX - 14) {
          break;
        }
        portalX = nextX;
      }
      portalX = Math.min(Math.max(portalX, layout.panelLeftX + 14), layout.panelRightX - 14);
      usedXs.push(portalX);
      brushPortalUsedXs.set(chosenPortal.portal.id, usedXs);
    }

    const portalPoint: Point2D = { x: portalX, y: chosenPortal.yMm };
    const fromMarker: PortalMarker = {
      portalId: chosenPortal.portal.id,
      cableId: cable.id,
      face: fromPort.face,
      xMm: portalPoint.x,
      yMm: portalPoint.y,
      targetFace: toPort.face,
      ...(cable.label !== undefined ? { label: cable.label } : {}),
    };
    const toMarker: PortalMarker = {
      portalId: chosenPortal.portal.id,
      cableId: cable.id,
      face: toPort.face,
      xMm: portalPoint.x,
      yMm: portalPoint.y,
      targetFace: fromPort.face,
      ...(cable.label !== undefined ? { label: cable.label } : {}),
    };

    plannedLegs.push(
      planPlaneLeg(
        {
          legKey: `${cable.id}:0`,
          cableId: cable.id,
          category: physics.category,
          face: fromPort.face,
          color: physics.color,
          odMm: physics.odMm,
          bootClearanceMm: physics.bootClearanceMm,
          minBendRadiusMm: physics.minBendRadiusMm,
          ...(cable.label !== undefined ? { label: cable.label } : {}),
          ...(cable.line !== undefined ? { line: cable.line } : {}),
          ...(cable.column !== undefined ? { column: cable.column } : {}),
          start: {
            point: { x: fromPort.xMm, y: fromPort.yMm },
            exitDir: fromPort.exitDir,
            isPortal: false,
          },
          end: {
            point: portalPoint,
            exitDir: "out",
            isPortal: true,
          },
          preferredSide,
          ...(chosenPortal.portal.side !== undefined
            ? { portalSide: chosenPortal.portal.side }
            : {}),
          portalMarkers: [fromMarker],
        },
        layout,
        corridors,
      ),
      planPlaneLeg(
        {
          legKey: `${cable.id}:1`,
          cableId: cable.id,
          category: physics.category,
          face: toPort.face,
          color: physics.color,
          odMm: physics.odMm,
          bootClearanceMm: physics.bootClearanceMm,
          minBendRadiusMm: physics.minBendRadiusMm,
          ...(cable.label !== undefined ? { label: cable.label } : {}),
          ...(cable.line !== undefined ? { line: cable.line } : {}),
          ...(cable.column !== undefined ? { column: cable.column } : {}),
          start: {
            point: portalPoint,
            exitDir: "out",
            isPortal: true,
          },
          end: {
            point: { x: toPort.xMm, y: toPort.yMm },
            exitDir: toPort.exitDir,
            isPortal: false,
          },
          preferredSide,
          ...(chosenPortal.portal.side !== undefined
            ? { portalSide: chosenPortal.portal.side }
            : {}),
          portalMarkers: [toMarker],
        },
        layout,
        corridors,
      ),
    );
  }

  // Allocate spread entry contact points and collision-free badge positions for external cables.
  if (pendingExternals.length > 0) {
    const allocRequests: ExternalEntryAllocationRequest[] = pendingExternals.map((ext) => {
      const hCorridor = selectHorizontalCorridor(layout, ext.rackPort.face, ext.rackPort.yMm);
      return {
        cableId: ext.cable.id,
        ...(ext.entrySelection.entry !== undefined ? { entry: ext.entrySelection.entry } : {}),
        exitEdge: ext.entrySelection.exitEdge,
        face: ext.entrySelection.targetFace,
        side: ext.entrySelection.side,
        odMm: ext.physics.odMm,
        anchorY: hCorridor.centerY,
      };
    });
    const allocatedPoints = allocateEntryPoints(allocRequests, layout);

    for (const ext of pendingExternals) {
      const { cable, resolved, physics, extSpec, rackPort, fromIsExternal, flow, entrySelection } =
        ext;
      const exitPoint = allocatedPoints.get(cable.id) ?? {
        x: rackPort.xMm,
        y: entrySelection.exitEdge === "top" ? 0 : layout.totalHeightMm,
      };
      const externalExit: ExternalExitMarker = {
        edge: entrySelection.exitEdge,
        xMm: exitPoint.x,
        yMm: exitPoint.y,
        label: extSpec.label,
        ...(entrySelection.entry !== undefined ? { entryId: entrySelection.entry.id } : {}),
        flow,
      };

      const rackEndpoint: LegEndpoint = {
        point: { x: rackPort.xMm, y: rackPort.yMm },
        exitDir: rackPort.exitDir,
        isPortal: false,
      };
      const extEndpoint: LegEndpoint = {
        point: exitPoint,
        exitDir: "out",
        isPortal: true,
      };

      const needsPortal = rackPort.face !== entrySelection.targetFace;
      const chosenPortal = needsPortal
        ? selectPortal(
            cable,
            rackPort,
            {
              ...makeVirtualExternalPort(extSpec, rackPort),
              face: entrySelection.targetFace,
              xMm: exitPoint.x,
              yMm: exitPoint.y,
            },
            entrySelection.side,
            layout,
          )
        : undefined;

      if (needsPortal && chosenPortal) {
        let portalX = chosenPortal.xMm;
        if (chosenPortal.portal.kind === "brush-passthrough") {
          const usedXs = brushPortalUsedXs.get(chosenPortal.portal.id) ?? [];
          const minGap = Math.max(14, Math.ceil(physics.odMm + 6));
          const direction = entrySelection.side === "left" ? 1 : -1;
          while (usedXs.some((x) => Math.abs(x - portalX) < minGap)) {
            const nextX = portalX + direction * minGap;
            if (nextX < layout.panelLeftX + 14 || nextX > layout.panelRightX - 14) {
              break;
            }
            portalX = nextX;
          }
          portalX = Math.min(Math.max(portalX, layout.panelLeftX + 14), layout.panelRightX - 14);
          usedXs.push(portalX);
          brushPortalUsedXs.set(chosenPortal.portal.id, usedXs);
        }
        const portalPoint: Point2D = { x: portalX, y: chosenPortal.yMm };
        const rackFaceMarker: PortalMarker = {
          portalId: chosenPortal.portal.id,
          cableId: cable.id,
          face: rackPort.face,
          xMm: portalPoint.x,
          yMm: portalPoint.y,
          targetFace: entrySelection.targetFace,
          ...(cable.label !== undefined ? { label: cable.label } : {}),
        };
        const exitFaceMarker: PortalMarker = {
          portalId: chosenPortal.portal.id,
          cableId: cable.id,
          face: entrySelection.targetFace,
          xMm: portalPoint.x,
          yMm: portalPoint.y,
          targetFace: rackPort.face,
          ...(cable.label !== undefined ? { label: cable.label } : {}),
        };
        const portalEndpoint: LegEndpoint = {
          point: portalPoint,
          exitDir: "out",
          isPortal: true,
        };

        cableMetaMap.set(cable.id, {
          cable,
          resolved,
          physics,
          isExternal: true,
          preferredSide: entrySelection.side,
          primaryFace: rackPort.face,
          primaryLocation: { xMm: rackPort.xMm, yMm: rackPort.yMm, face: rackPort.face },
          faces: new Set<ViewFace>([rackPort.face, entrySelection.targetFace]),
        });

        plannedLegs.push(
          planPlaneLeg(
            {
              legKey: `${cable.id}:0`,
              cableId: cable.id,
              category: physics.category,
              face: rackPort.face,
              color: physics.color,
              odMm: physics.odMm,
              bootClearanceMm: physics.bootClearanceMm,
              minBendRadiusMm: physics.minBendRadiusMm,
              ...(cable.label !== undefined ? { label: cable.label } : {}),
              ...(cable.line !== undefined ? { line: cable.line } : {}),
              ...(cable.column !== undefined ? { column: cable.column } : {}),
              start: fromIsExternal ? portalEndpoint : rackEndpoint,
              end: fromIsExternal ? rackEndpoint : portalEndpoint,
              preferredSide: entrySelection.side,
              ...(chosenPortal.portal.side !== undefined
                ? { portalSide: chosenPortal.portal.side }
                : {}),
              portalMarkers: [rackFaceMarker],
            },
            layout,
            corridors,
          ),
          planPlaneLeg(
            {
              legKey: `${cable.id}:1`,
              cableId: cable.id,
              category: physics.category,
              face: entrySelection.targetFace,
              color: physics.color,
              odMm: physics.odMm,
              bootClearanceMm: physics.bootClearanceMm,
              minBendRadiusMm: physics.minBendRadiusMm,
              ...(cable.label !== undefined ? { label: cable.label } : {}),
              ...(cable.line !== undefined ? { line: cable.line } : {}),
              ...(cable.column !== undefined ? { column: cable.column } : {}),
              start: fromIsExternal ? extEndpoint : portalEndpoint,
              end: fromIsExternal ? portalEndpoint : extEndpoint,
              preferredSide: entrySelection.side,
              ...(chosenPortal.portal.side !== undefined
                ? { portalSide: chosenPortal.portal.side }
                : {}),
              portalMarkers: [exitFaceMarker],
              externalExit,
              externalEnd: fromIsExternal ? "start" : "end",
            },
            layout,
            corridors,
          ),
        );
        continue;
      }

      cableMetaMap.set(cable.id, {
        cable,
        resolved,
        physics,
        isExternal: true,
        preferredSide: entrySelection.side,
        primaryFace: rackPort.face,
        primaryLocation: { xMm: rackPort.xMm, yMm: rackPort.yMm, face: rackPort.face },
        faces: new Set<ViewFace>([rackPort.face]),
      });

      plannedLegs.push(
        planPlaneLeg(
          {
            legKey: `${cable.id}:0`,
            cableId: cable.id,
            category: physics.category,
            face: rackPort.face,
            color: physics.color,
            odMm: physics.odMm,
            bootClearanceMm: physics.bootClearanceMm,
            minBendRadiusMm: physics.minBendRadiusMm,
            ...(cable.label !== undefined ? { label: cable.label } : {}),
            ...(cable.line !== undefined ? { line: cable.line } : {}),
            ...(cable.column !== undefined ? { column: cable.column } : {}),
            start: fromIsExternal ? extEndpoint : rackEndpoint,
            end: fromIsExternal ? rackEndpoint : extEndpoint,
            preferredSide: entrySelection.side,
            portalMarkers: [],
            externalExit,
            externalEnd: fromIsExternal ? "start" : "end",
          },
          layout,
          corridors,
        ),
      );
    }
  }

  const trackOffsets = new Map<string, number>();

  for (const acc of corridors.values()) {
    const assigned = assignCorridorTracks(acc.intervals, { pinched: acc.meta.pinched });
    for (const [intervalId, track] of assigned.entries()) {
      trackOffsets.set(intervalId, track.offsetMm);
    }
  }

  interface RawSegment {
    readonly leg: PlannedLeg;
    readonly routedSide?: VerticalSide;
    svgPathD: string;
    pathLengthMm: number;
    straightSegments: readonly StraightSegment[];
    externalExit?: ExternalExitMarker;
  }

  const rawSegments: RawSegment[] = [];
  const rawSegmentsByCableId = new Map<string, RawSegment[]>();
  const filletDiagnosticsByLegKey = new Map<string, readonly Diagnostic[]>();

  for (const leg of plannedLegs) {
    const routedSide = leg.verticalCorridor?.side ?? leg.portalSide;
    let svgPathD: string;
    let pathLengthMm: number;
    let straightSegments: readonly StraightSegment[];
    let routedExternalTerminal: Point2D | undefined;

    if (leg.directSCurve) {
      svgPathD = buildVerticalSCurvePath(leg.start.point, leg.end.point);
      pathLengthMm = computeSCurveLengthMm(leg.start.point, leg.end.point);
      straightSegments =
        Math.abs(leg.end.point.x - leg.start.point.x) <= 1e-6
          ? [
              {
                x1: leg.start.point.x,
                y1: leg.start.point.y,
                x2: leg.end.point.x,
                y2: leg.end.point.y,
              },
            ]
          : [];
      if (leg.externalExit !== undefined) {
        routedExternalTerminal = leg.externalEnd === "start" ? leg.start.point : leg.end.point;
      }
    } else {
      const polyline = buildLegPolyline(leg, layout, trackOffsets);
      if (leg.externalExit !== undefined && polyline.length > 0) {
        routedExternalTerminal =
          leg.externalEnd === "start" ? polyline[0] : polyline[polyline.length - 1];
      }
      const filleted = filletPolyline({
        points: polyline,
        minBendRadiusMm: leg.minBendRadiusMm,
        cableId: leg.cableId,
        face: leg.face,
        startIsOutOfPlane: leg.start.isPortal || leg.start.exitDir === "out",
        endIsOutOfPlane: leg.end.isPortal || leg.end.exitDir === "out",
        ...(leg.line !== undefined ? { line: leg.line } : {}),
        ...(leg.column !== undefined ? { column: leg.column } : {}),
      });
      filletDiagnosticsByLegKey.set(leg.legKey, filleted.diagnostics);
      svgPathD = filleted.svgPathD;
      pathLengthMm = filleted.pathLengthMm;
      straightSegments = filleted.straightSegments;
    }

    const syncedExternalExit: ExternalExitMarker | undefined =
      leg.externalExit !== undefined && routedExternalTerminal !== undefined
        ? {
            ...leg.externalExit,
            xMm: Math.round(routedExternalTerminal.x * 100) / 100,
            yMm: Math.round(routedExternalTerminal.y * 100) / 100,
          }
        : leg.externalExit;

    const raw: RawSegment = {
      leg,
      ...(routedSide !== undefined ? { routedSide } : {}),
      svgPathD,
      pathLengthMm,
      straightSegments,
      ...(syncedExternalExit !== undefined ? { externalExit: syncedExternalExit } : {}),
    };
    rawSegments.push(raw);
    const list = rawSegmentsByCableId.get(leg.cableId) ?? [];
    list.push(raw);
    rawSegmentsByCableId.set(leg.cableId, list);
  }

  // Compute collision-free external badge coordinates from final routed terminal coordinates
  // so leader lines always align with actual cables and never cross.
  const finalBadgeInputs: ExternalBadgeInput[] = [];
  for (const raw of rawSegments) {
    if (raw.externalExit !== undefined) {
      finalBadgeInputs.push({
        cableId: raw.leg.cableId,
        face: raw.leg.face,
        marker: raw.externalExit,
      });
    }
  }
  if (finalBadgeInputs.length > 0) {
    const finalBadgePositions = resolveExternalBadgePositions(finalBadgeInputs, layout);
    for (const raw of rawSegments) {
      if (raw.externalExit !== undefined) {
        const badgePos = finalBadgePositions.get(raw.leg.cableId);
        if (badgePos !== undefined) {
          raw.externalExit = {
            ...raw.externalExit,
            badgeXMm: badgePos.badgeXMm,
            badgeYMm: badgePos.badgeYMm,
          };
        }
      }
    }
  }

  const cableSummaries: CableLengthSummary[] = [];
  const summaryByCableId = new Map<string, CableLengthSummary>();
  const slackLoopByCableId = new Map<string, SlackLoopPlacement>();
  const lengthUnit = input.rack.cableLengthUnit ?? "metric";
  const autoSnap = input.rack.autoSnapStandardLength ?? true;
  const interPlaneDepthMm = Math.round(
    (input.rack.usableDepthMm ?? input.rack.depthMm ?? 600) * 0.5,
  );

  interface PlannedSlackEntry {
    readonly cableId: string;
    readonly plan: SlackPlan;
    readonly managedSlackMm: number;
    readonly meta: CableRouteMeta;
    readonly cableSegs: readonly RawSegment[];
  }
  const plannedSlacks: PlannedSlackEntry[] = [];

  for (const [cableId, meta] of cableMetaMap.entries()) {
    const cableSegs = rawSegmentsByCableId.get(cableId);
    if (!cableSegs || cableSegs.length === 0) {
      continue;
    }
    const sum2d = cableSegs.reduce((acc, s) => acc + s.pathLengthMm, 0);
    const depthAllowance = cableSegs.length > 1 ? interPlaneDepthMm : 0;
    const routedLengthMm = Number((sum2d + depthAllowance).toFixed(2));
    const defaults = CABLE_DEFAULTS[meta.resolved.type];
    const termination: CableTermination =
      meta.cable.termination ?? (meta.isExternal ? "field" : "factory");
    const lengthMode: CableLengthMode =
      meta.cable.lengthMode ?? (meta.isExternal ? "custom" : "standard");
    const policyLoop =
      termination === "field"
        ? (input.rack.serviceLoopPolicy?.fieldMm ?? defaults.minFieldServiceLoopMm)
        : (input.rack.serviceLoopPolicy?.factoryMm ?? defaults.minFactorySlackMm);
    const serviceLoopMm = meta.cable.serviceLoopMm ?? policyLoop;
    const requiredLengthMm = Number((routedLengthMm + serviceLoopMm).toFixed(2));

    const isInlineExplicitLength = meta.cable.lengthMm !== undefined;
    const isExplicitLength = meta.resolved.lengthMm !== undefined;
    const purchasedLengthMm =
      meta.resolved.lengthMm !== undefined
        ? meta.resolved.lengthMm
        : lengthMode === "standard" && autoSnap
          ? snapUpStandardLength(defaults.standardLengthsMm[lengthUnit], requiredLengthMm)
          : requiredLengthMm;

    const totalSlackMm = Number((purchasedLengthMm - routedLengthMm).toFixed(2));
    const rawExcessSlackMm = Number(Math.max(0, purchasedLengthMm - requiredLengthMm).toFixed(2));
    const managedSlackMm = computeManagedSlackMm({
      isExternal: meta.isExternal,
      lengthMode,
      excessSlackMm: rawExcessSlackMm,
      ...(meta.cable.inRackSlackMm !== undefined
        ? { inRackSlackMm: meta.cable.inRackSlackMm }
        : {}),
      ...(meta.cable.serviceLoopMm !== undefined
        ? { explicitServiceLoopMm: meta.cable.serviceLoopMm }
        : {}),
    });
    const excessSlackMm = meta.isExternal ? managedSlackMm : rawExcessSlackMm;

    const summary: CableLengthSummary = {
      cableId,
      routedLengthMm,
      serviceLoopMm,
      requiredLengthMm,
      purchasedLengthMm,
      totalSlackMm,
      excessSlackMm,
      lengthMode,
      termination,
      isExternal: meta.isExternal,
      isExplicitLength,
    };
    cableSummaries.push(summary);
    summaryByCableId.set(cableId, summary);

    const posFields = {
      ...(meta.cable.line !== undefined ? { line: meta.cable.line } : {}),
      ...(meta.cable.column !== undefined ? { column: meta.cable.column } : {}),
    };

    // 1. CABLE_LENGTH_TOO_SHORT (explicit inline length shorter than routed path)
    if (isInlineExplicitLength && purchasedLengthMm < routedLengthMm) {
      diagnostics.push({
        severity: "error",
        code: "CABLE_LENGTH_TOO_SHORT",
        message: `Cable "${cableId}" explicit length (${purchasedLengthMm} mm) is shorter than routed path (${routedLengthMm} mm).`,
        cableId,
        location: meta.primaryLocation,
        ...posFields,
      });
    } else if (isInlineExplicitLength && totalSlackMm < serviceLoopMm) {
      // 2. SERVICE_LOOP_INSUFFICIENT
      diagnostics.push({
        severity: "warning",
        code: "SERVICE_LOOP_INSUFFICIENT",
        message: `Cable "${cableId}" provides only ${totalSlackMm} mm of slack, below required ${serviceLoopMm} mm ${termination} service loop.`,
        cableId,
        location: meta.primaryLocation,
        ...posFields,
      });
    }

    // 3. Professional Slack Planning, EXCESS_SLACK_UNMANAGED & SLACK_BEND_RADIUS_VIOLATION
    const routeSlack = shouldRouteSlack({
      managedSlackMm,
      hasExplicitSlackHardware: meta.cable.slackHardwareId !== undefined,
    });
    const needsExcessWarn =
      !meta.isExternal &&
      lengthMode === "standard" &&
      isInlineExplicitLength &&
      rawExcessSlackMm > EXCESS_SLACK_WARN_MM;

    if (routeSlack || needsExcessWarn) {
      const legYBoundsByFace = new Map<ViewFace, { minY: number; maxY: number }>();
      for (const seg of cableSegs) {
        const y1 = seg.leg.start.point.y;
        const y2 = seg.leg.end.point.y;
        const lo = Math.min(y1, y2);
        const hi = Math.max(y1, y2);
        const existing = legYBoundsByFace.get(seg.leg.face);
        if (!existing) {
          legYBoundsByFace.set(seg.leg.face, { minY: lo, maxY: hi });
        } else {
          existing.minY = Math.min(existing.minY, lo);
          existing.maxY = Math.max(existing.maxY, hi);
        }
      }

      const plan = selectSlackPlan({
        cable: meta.cable,
        faces: meta.faces,
        primaryFace: meta.primaryFace,
        preferredSide: meta.preferredSide,
        legYBoundsByFace,
        isExternal: meta.isExternal,
        layout,
      });

      if (!plan) {
        if (needsExcessWarn) {
          diagnostics.push({
            severity: "warning",
            code: "EXCESS_SLACK_UNMANAGED",
            message: `Cable "${cableId}" has ${Math.round(rawExcessSlackMm)} mm excess slack (> ${EXCESS_SLACK_WARN_MM} mm) with no eligible slack manager on ${meta.primaryFace} face.`,
            cableId,
            location: meta.primaryLocation,
            ...posFields,
          });
        }
      } else if (routeSlack) {
        const shouldCheckManagerBend =
          plan.manager !== undefined &&
          (meta.cable.slackHardwareId !== undefined ||
            (isInlineExplicitLength && rawExcessSlackMm > EXCESS_SLACK_WARN_MM) ||
            plan.method !== "vertical-hairpin");
        if (
          shouldCheckManagerBend &&
          plan.manager &&
          plan.manager.widthMm < 2 * meta.physics.minBendRadiusMm
        ) {
          diagnostics.push({
            severity: "warning",
            code: "SLACK_BEND_RADIUS_VIOLATION",
            message: `Slack manager "${plan.manager.id}" width (${Math.round(plan.manager.widthMm)} mm) is narrower than 2x min bend radius (${Math.round(2 * meta.physics.minBendRadiusMm)} mm) for cable "${cableId}".`,
            cableId,
            location: {
              xMm: plan.manager.xMm,
              yMm: plan.manager.yMm,
              face: plan.face,
            },
            ...posFields,
          });
        }
        plannedSlacks.push({ cableId, plan, managedSlackMm, meta, cableSegs });
      }
    }

    // 5. ZIP_TIE_ON_SENSITIVE_CABLE
    if (meta.resolved.forbidsZipTie) {
      const hasZipTie = cableSegs.some(
        (s) =>
          s.leg.verticalCorridor?.pinchKind === "zip-tie" ||
          s.leg.startCorridor?.pinchKind === "zip-tie" ||
          s.leg.endCorridor?.pinchKind === "zip-tie",
      );
      if (hasZipTie) {
        diagnostics.push({
          severity: "warning",
          code: "ZIP_TIE_ON_SENSITIVE_CABLE",
          message: `Sensitive cable "${cableId}" (${meta.resolved.type}) passes through a zip-tie pinched corridor; use hook-and-loop velcro straps instead.`,
          cableId,
          location: meta.primaryLocation,
          ...posFields,
        });
      }
    }

    // 6. MISSING_VELCRO_SUPPORT (opt-in / explicit excess slack only)
    const shouldCheckVelcro =
      (!meta.isExternal &&
        lengthMode === "standard" &&
        isInlineExplicitLength &&
        rawExcessSlackMm > EXCESS_SLACK_WARN_MM) ||
      input.rack.serviceLoopPolicy !== undefined;
    if (shouldCheckVelcro && !hasVelcroOrSlackSupport(meta.primaryFace, layout)) {
      diagnostics.push({
        severity: "warning",
        code: "MISSING_VELCRO_SUPPORT",
        message: `Cable "${cableId}" requires velcro, lacing-bar, or slack-spool support on ${meta.primaryFace} face.`,
        cableId,
        location: meta.primaryLocation,
        ...posFields,
      });
    }
  }

  // Pass 2: Apply vertical-hairpin slack plans (register paired return tracks, re-allocate, re-fillet)
  // and build spool-racetrack / lacing-fold paths + velcro tie anchors.
  interface HairpinLegTask {
    readonly raw: RawSegment;
    readonly vCorr: VerticalCorridor;
    readonly turnY: number;
    readonly entry: PlannedSlackEntry;
  }
  const hairpinTasks: HairpinLegTask[] = [];
  const spoolGroups = new Map<string, PlannedSlackEntry[]>();
  const lacingGroups = new Map<string, PlannedSlackEntry[]>();

  for (const entry of plannedSlacks) {
    const { plan, managedSlackMm, meta, cableSegs } = entry;
    if (plan.method === "vertical-hairpin") {
      const targetRaw =
        cableSegs.find((s) => s.leg.face === plan.face && s.leg.verticalCorridor !== undefined) ??
        cableSegs.find((s) => s.leg.face === plan.face) ??
        cableSegs[0];
      if (!targetRaw) continue;

      const side = plan.verticalSide ?? meta.preferredSide;
      const vCorr =
        targetRaw.leg.verticalCorridor ?? getVerticalCorridorForHairpin(layout, plan.face, side);
      const startY = targetRaw.leg.startCorridor?.centerY ?? targetRaw.leg.start.point.y;
      const endY = targetRaw.leg.endCorridor?.centerY ?? targetRaw.leg.end.point.y;
      const turnY = computeHairpinTurnY({
        startY,
        endY,
        direction: plan.hairpinDirection ?? "down",
        managedSlackMm,
        totalHeightMm: layout.totalHeightMm,
      });

      const minSpanY = Math.min(startY, endY, turnY);
      const maxSpanY = Math.max(startY, endY, turnY);
      if (!targetRaw.leg.verticalCorridor) {
        registerVertical(
          corridors,
          vCorr,
          `${targetRaw.leg.legKey}:v`,
          minSpanY,
          maxSpanY,
          entry.cableId,
          meta.physics.odMm,
          turnY,
        );
      }
      registerVertical(
        corridors,
        vCorr,
        `${targetRaw.leg.legKey}:v-slack`,
        minSpanY,
        maxSpanY,
        entry.cableId,
        meta.physics.odMm,
        turnY + 1,
      );

      // Update multi-pass fill accounting for vertical duct / corridor
      const loopRadiusMm = Math.max(meta.physics.minBendRadiusMm, 25);
      const loopCount = Math.max(1, Math.ceil(managedSlackMm / (2 * Math.PI * loopRadiusMm)));
      const extraPasses = plan.hardwareId !== undefined ? 1 + 2 * loopCount : 2;
      const matchingCorridor =
        corridors.get(vCorr.id) ??
        (plan.hardwareId !== undefined ? corridors.get(plan.hardwareId) : undefined);
      if (matchingCorridor) {
        matchingCorridor.cables.push({
          cableId: entry.cableId,
          odMm: meta.physics.odMm,
          passes: extraPasses,
        });
      }

      hairpinTasks.push({ raw: targetRaw, vCorr, turnY, entry });
    } else if (plan.method === "spool-racetrack" && plan.manager) {
      const list = spoolGroups.get(plan.manager.id) ?? [];
      list.push(entry);
      spoolGroups.set(plan.manager.id, list);
    } else if (plan.method === "lacing-fold" && plan.manager) {
      const groupKey = `${plan.manager.id}:${meta.physics.category === "power" ? "power" : "data"}`;
      const list = lacingGroups.get(groupKey) ?? [];
      list.push(entry);
      lacingGroups.set(groupKey, list);
    }
  }

  const extraSlackTies: BundleTie[] = [];

  if (hairpinTasks.length > 0) {
    const pass2Offsets = new Map<string, number>();
    for (const acc of corridors.values()) {
      const assigned = assignCorridorTracks(acc.intervals, { pinched: acc.meta.pinched });
      for (const [intervalId, track] of assigned.entries()) {
        pass2Offsets.set(intervalId, track.offsetMm);
      }
    }

    for (const task of hairpinTasks) {
      const { raw, vCorr, turnY, entry } = task;
      const { leg } = raw;
      const hsOffset = pass2Offsets.get(`${leg.legKey}:hs`) ?? 0;
      const heOffset = pass2Offsets.get(`${leg.legKey}:he`) ?? 0;
      const vOffset = pass2Offsets.get(`${leg.legKey}:v`) ?? 0;
      const vSlackOffset =
        pass2Offsets.get(`${leg.legKey}:v-slack`) ?? vOffset + Math.max(4, leg.odMm + 2);

      const startY = (leg.startCorridor?.centerY ?? leg.start.point.y) + hsOffset;
      const endY = (leg.endCorridor?.centerY ?? leg.end.point.y) + heOffset;
      const startStub = leg.start.isPortal
        ? leg.start.point
        : computePortExitStub(leg.start.point, leg.start.exitDir, leg.bootClearanceMm, startY);
      const endStub = leg.end.isPortal
        ? leg.end.point
        : computePortExitStub(leg.end.point, leg.end.exitDir, leg.bootClearanceMm, endY);

      const hairpin = injectVerticalHairpin({
        startPoint: leg.start.point,
        startStub,
        endPoint: leg.end.point,
        endStub,
        startY,
        endY,
        startInsideSideChannel: isInsideVerticalSideChannel(leg.start.point.x, vCorr.side, layout),
        endInsideSideChannel: isInsideVerticalSideChannel(leg.end.point.x, vCorr.side, layout),
        vertX: vCorr.centerX + vOffset,
        returnX: vCorr.centerX + vSlackOffset,
        turnY,
        corridorMinX: vCorr.minX,
        corridorMaxX: vCorr.maxX,
        odMm: leg.odMm,
        minBendRadiusMm: leg.minBendRadiusMm,
      });

      const filleted = filletPolyline({
        points: hairpin.points,
        minBendRadiusMm: leg.minBendRadiusMm,
        cableId: leg.cableId,
        face: leg.face,
        startIsOutOfPlane: leg.start.isPortal || leg.start.exitDir === "out",
        endIsOutOfPlane: leg.end.isPortal || leg.end.exitDir === "out",
        ...(leg.line !== undefined ? { line: leg.line } : {}),
        ...(leg.column !== undefined ? { column: leg.column } : {}),
      });
      // Clamp hairpin U-turn to physical channel width without spurious in-channel bend warnings
      // (slack manager width compliance is enforced separately via SLACK_BEND_RADIUS_VIOLATION).
      filletDiagnosticsByLegKey.set(
        leg.legKey,
        filleted.diagnostics.filter(
          (d) =>
            !(
              d.code === "BEND_RADIUS_VIOLATION" &&
              d.location !== undefined &&
              Math.abs(d.location.yMm - hairpin.turnY) <= 1
            ),
        ),
      );
      raw.svgPathD = filleted.svgPathD;
      raw.straightSegments = filleted.straightSegments;

      if (vCorr.pinchKind !== undefined) {
        let bestVertSeg: StraightSegment | undefined;
        let bestLen = 0;
        for (const seg of filleted.straightSegments) {
          if (Math.abs(seg.x1 - seg.x2) > 0.05) continue;
          const len = Math.abs(seg.y2 - seg.y1);
          if (len > bestLen) {
            bestLen = len;
            bestVertSeg = seg;
          }
        }
        if (bestVertSeg && bestLen >= 4) {
          const midY = (bestVertSeg.y1 + bestVertSeg.y2) / 2;
          const segX = (bestVertSeg.x1 + bestVertSeg.x2) / 2;
          const spanMm = Math.max(8, cableStrokeWidthMm(leg.odMm) + 3);
          extraSlackTies.push({
            kind: vCorr.pinchKind,
            orientation: "horizontal",
            xMm: segX,
            yMm: midY,
            spanMm,
            face: leg.face,
            side: vCorr.side,
            categoryGroup: leg.category === "power" ? "power" : "data",
            cableIds: [entry.cableId],
            anchored: true,
            anchorKind: "rail",
          });
        }
      }

      const loopRadiusMm = Math.max(entry.meta.physics.minBendRadiusMm, 25);
      slackLoopByCableId.set(entry.cableId, {
        ...(entry.plan.hardwareId !== undefined ? { hardwareId: entry.plan.hardwareId } : {}),
        face: entry.plan.face,
        xMm: hairpin.turnCenterX,
        yMm: hairpin.turnY,
        radiusMm: loopRadiusMm,
        loopCount: 1,
        slackMm: entry.managedSlackMm,
        method: "vertical-hairpin",
        visibleTurns: 1,
      });
    }
  }

  for (const diags of filletDiagnosticsByLegKey.values()) {
    diagnostics.push(...diags);
  }

  for (const group of spoolGroups.values()) {
    group.sort((a, b) => (a.cableId < b.cableId ? -1 : a.cableId > b.cableId ? 1 : 0));
    for (let i = 0; i < group.length; i++) {
      const entry = group[i] as PlannedSlackEntry;
      const manager = entry.plan.manager;
      if (!manager) continue;
      const result = buildSpoolRacetrackPath({
        cableId: entry.cableId,
        category: entry.meta.physics.category,
        face: entry.plan.face,
        manager,
        slotIndex: i,
        odMm: entry.meta.physics.odMm,
        minBendRadiusMm: entry.meta.physics.minBendRadiusMm,
        managedSlackMm: entry.managedSlackMm,
        layout,
      });
      const loopRadiusMm = Math.max(entry.meta.physics.minBendRadiusMm, 25);
      const loopCount = Math.max(1, Math.ceil(entry.managedSlackMm / (2 * Math.PI * loopRadiusMm)));
      slackLoopByCableId.set(entry.cableId, {
        hardwareId: manager.id,
        face: entry.plan.face,
        xMm: manager.xMm,
        yMm: manager.yMm,
        radiusMm: result.radiusMm,
        loopCount,
        slackMm: entry.managedSlackMm,
        method: "spool-racetrack",
        svgPathD: result.svgPathD,
        slotIndex: result.slotIndex,
        visibleTurns: result.visibleTurns,
      });
      extraSlackTies.push(...result.tieAnchors);

      const extraPasses = 1 + 2 * loopCount;
      const matchingCorridor =
        corridors.get(manager.id) ?? corridors.get(`${manager.id}-${entry.plan.face}`);
      if (matchingCorridor) {
        matchingCorridor.cables.push({
          cableId: entry.cableId,
          odMm: entry.meta.physics.odMm,
          passes: extraPasses,
        });
      }
    }
  }

  for (const group of lacingGroups.values()) {
    group.sort((a, b) => (a.cableId < b.cableId ? -1 : a.cableId > b.cableId ? 1 : 0));
    for (let i = 0; i < group.length; i++) {
      const entry = group[i] as PlannedSlackEntry;
      const manager = entry.plan.manager;
      if (!manager) continue;
      const result = buildLacingFoldPath({
        cableId: entry.cableId,
        category: entry.meta.physics.category,
        face: entry.plan.face,
        manager,
        slotIndexInGroup: i,
        odMm: entry.meta.physics.odMm,
        minBendRadiusMm: entry.meta.physics.minBendRadiusMm,
        managedSlackMm: entry.managedSlackMm,
        layout,
      });
      const loopRadiusMm = Math.max(entry.meta.physics.minBendRadiusMm, 25);
      const loopCount = Math.max(1, Math.ceil(entry.managedSlackMm / (2 * Math.PI * loopRadiusMm)));
      slackLoopByCableId.set(entry.cableId, {
        hardwareId: manager.id,
        face: entry.plan.face,
        xMm: result.xMm,
        yMm: result.yMm,
        radiusMm: result.radiusMm,
        loopCount,
        slackMm: entry.managedSlackMm,
        method: "lacing-fold",
        svgPathD: result.svgPathD,
        slotIndex: result.slotIndex,
        visibleTurns: result.visibleTurns,
      });
      extraSlackTies.push(...result.tieAnchors);

      const extraPasses = 1 + 2 * loopCount;
      const matchingCorridor =
        corridors.get(manager.id) ?? corridors.get(`${manager.id}-${entry.plan.face}`);
      if (matchingCorridor) {
        matchingCorridor.cables.push({
          cableId: entry.cableId,
          odMm: entry.meta.physics.odMm,
          passes: extraPasses,
        });
      }
    }
  }

  const { bundleTies, tiePointsByLegKey } = computeBundleTies(
    layout,
    rawSegments.map((raw) => ({
      legKey: raw.leg.legKey,
      cableId: raw.leg.cableId,
      category: raw.leg.category,
      face: raw.leg.face,
      odMm: raw.leg.odMm,
      straightSegments: raw.straightSegments,
      svgPathD: raw.svgPathD,
      ...(raw.leg.verticalCorridor !== undefined
        ? { verticalCorridor: raw.leg.verticalCorridor }
        : {}),
      ...(raw.leg.startCorridor !== undefined ? { startCorridor: raw.leg.startCorridor } : {}),
      ...(raw.leg.endCorridor !== undefined ? { endCorridor: raw.leg.endCorridor } : {}),
    })),
    extraSlackTies,
  );

  const channelUsages: ChannelUsage[] = [];
  for (const acc of corridors.values()) {
    if (acc.kind === "vertical") {
      const v = acc.meta as VerticalCorridor;
      channelUsages.push({
        channelId: v.id,
        face: v.face,
        side: v.side,
        capacityAreaMm2: v.capacityAreaMm2,
        cables: acc.cables,
        location: { xMm: v.centerX, yMm: layout.totalHeightMm / 2, face: v.face },
      });
    } else {
      const h = acc.meta as HorizontalCorridor;
      channelUsages.push({
        channelId: h.id,
        face: h.face,
        uStart: h.uStart,
        capacityAreaMm2: h.capacityAreaMm2,
        cables: acc.cables,
        location: { xMm: layout.rack.widthMm / 2, yMm: h.centerY, face: h.face },
      });
    }
  }
  for (const { entry, cables } of entryCablesById.values()) {
    channelUsages.push({
      channelId: entry.id,
      face: entry.face,
      side: entry.side,
      ...(entry.spec.uStart !== undefined ? { uStart: entry.spec.uStart } : {}),
      capacityAreaMm2: entry.areaMm2,
      cables,
      location: {
        xMm: entry.centerX,
        yMm: entry.centerY,
        face: entry.face === "both" ? "front" : entry.face,
      },
    });
  }

  const segments: RoutedSegment[] = [];
  const emittedSlackForCable = new Set<string>();
  for (const raw of rawSegments) {
    const summary = summaryByCableId.get(raw.leg.cableId);
    const slackLoop = !emittedSlackForCable.has(raw.leg.cableId)
      ? slackLoopByCableId.get(raw.leg.cableId)
      : undefined;
    if (slackLoop) {
      emittedSlackForCable.add(raw.leg.cableId);
    }
    const legTies = tiePointsByLegKey.get(raw.leg.legKey);
    segments.push({
      cableId: raw.leg.cableId,
      category: raw.leg.category,
      face: raw.leg.face,
      ...(raw.routedSide !== undefined ? { side: raw.routedSide } : {}),
      color: raw.leg.color,
      odMm: raw.leg.odMm,
      svgPathD: raw.svgPathD,
      portalMarkers: raw.leg.portalMarkers,
      ...(raw.leg.label !== undefined ? { label: raw.leg.label } : {}),
      pathLengthMm: raw.pathLengthMm,
      ...(summary !== undefined
        ? {
            routedLengthMm: summary.routedLengthMm,
            serviceLoopMm: summary.serviceLoopMm,
            purchasedLengthMm: summary.purchasedLengthMm,
            excessSlackMm: summary.excessSlackMm,
            lengthMode: summary.lengthMode,
          }
        : {}),
      ...(raw.externalExit !== undefined ? { externalExit: raw.externalExit } : {}),
      ...(slackLoop !== undefined ? { slackLoop } : {}),
      ...(legTies && legTies.length > 0 ? { tiePoints: legTies } : {}),
    });
  }

  const fillOutput = computeChannelFills(channelUsages);
  diagnostics.push(...fillOutput.diagnostics);

  return {
    segments,
    diagnostics,
    channelFills: fillOutput.channelFills,
    cableSummaries,
    bundleTies,
  };
}
