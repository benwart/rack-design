import { type ResolvedCableSpec, resolveCableSpec } from "../registry/cables.js";
import {
  CABLE_DEFAULTS,
  EXCESS_SLACK_WARN_MM,
  U_HEIGHT_MM,
  VELCRO_MAX_SPACING_MM,
} from "../standards.js";
import type {
  CableLengthMode,
  CableLengthSummary,
  CableSpec,
  CableTermination,
  CableTiePoint,
  Diagnostic,
  ExitDirection,
  ExternalEndpointSpec,
  ExternalExitEdge,
  ExternalExitMarker,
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
import { type ChannelCableRef, type ChannelUsage, computeChannelFills } from "./fill.js";
import {
  buildVerticalSCurvePath,
  computeSCurveLengthMm,
  filletPolyline,
  type Point2D,
} from "./fillets.js";
import {
  buildRackLayout,
  createSeamCorridor,
  type HorizontalCorridor,
  type RackLayout,
  type SlackManagerInfo,
  type VerticalCorridor,
  type VerticalSide,
} from "./geometry.js";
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
}

interface CableRouteMeta {
  readonly cable: CableSpec;
  readonly resolved: ResolvedCableSpec;
  readonly physics: ResolvedCablePhysics;
  readonly isExternal: boolean;
  readonly primaryFace: ViewFace;
  readonly primaryLocation: { readonly xMm: number; readonly yMm: number; readonly face: ViewFace };
  readonly faces: Set<ViewFace>;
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
  let sameHorizontal = startCorridor.id === endCorridor.id;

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

  const pts: Point2D[] = [leg.start.point, startStub];
  if (isInsideVerticalSideChannel(leg.start.point.x, leg.verticalCorridor.side, layout)) {
    pts.push({ x: vertX, y: startStub.y });
  } else {
    pts.push({ x: startStub.x, y: startY }, { x: vertX, y: startY });
  }

  if (isInsideVerticalSideChannel(leg.end.point.x, leg.verticalCorridor.side, layout)) {
    pts.push({ x: vertX, y: endStub.y });
  } else {
    pts.push({ x: vertX, y: endY }, { x: endStub.x, y: endY });
  }

  pts.push(endStub, leg.end.point);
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

const SLACK_MANAGER_PRIORITY: Readonly<Record<SlackManagerInfo["kind"], number>> = {
  "slack-spool": 0,
  "lacing-bar": 1,
  "vertical-duct": 2,
  "finger-duct": 3,
  "d-ring": 4,
};

function selectSlackManager(
  cable: CableSpec,
  faces: ReadonlySet<ViewFace>,
  layout: RackLayout,
): SlackManagerInfo | undefined {
  if (cable.slackHardwareId !== undefined) {
    return layout.slackManagers.find((m) => m.id === cable.slackHardwareId);
  }
  const eligible = layout.slackManagers.filter((m) => m.face === "both" || faces.has(m.face));
  if (eligible.length === 0) {
    return undefined;
  }
  eligible.sort((a, b) => SLACK_MANAGER_PRIORITY[a.kind] - SLACK_MANAGER_PRIORITY[b.kind]);
  return eligible[0];
}

function hasVelcroOrSlackSupport(face: ViewFace, layout: RackLayout): boolean {
  return layout.rack.hardware.some((item) => {
    if (item.kind !== "velcro" && item.kind !== "lacing-bar" && item.kind !== "slack-spool") {
      return false;
    }
    return item.face === undefined || item.face === "both" || item.face === face;
  });
}

function computeExternalExitPoint(
  edge: ExternalExitEdge,
  rackPort: ResolvedPort,
  preferredSide: VerticalSide,
  layout: RackLayout,
): Point2D {
  const vCorridor = selectVerticalCorridor(layout, rackPort.face, preferredSide);
  const hCorridor = selectHorizontalCorridor(layout, rackPort.face, rackPort.yMm);
  switch (edge) {
    case "top":
      return { x: vCorridor.centerX, y: 0 };
    case "bottom":
      return { x: vCorridor.centerX, y: layout.totalHeightMm };
    case "left":
      return { x: 0, y: hCorridor.centerY };
    case "right":
      return { x: layout.rack.widthMm, y: hCorridor.centerY };
    case "rear":
      return { x: vCorridor.centerX, y: layout.totalHeightMm };
  }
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

function collectLegTiePoints(
  leg: PlannedLeg,
  trackOffsets: ReadonlyMap<string, number>,
): CableTiePoint[] {
  const points: CableTiePoint[] = [];
  if (leg.verticalCorridor?.pinchKind) {
    const vOffset = trackOffsets.get(`${leg.legKey}:v`) ?? 0;
    const xMm = Math.min(
      Math.max(leg.verticalCorridor.centerX + vOffset, leg.verticalCorridor.minX),
      leg.verticalCorridor.maxX,
    );
    const y1 = leg.startCorridor?.centerY ?? leg.start.point.y;
    const y2 = leg.endCorridor?.centerY ?? leg.end.point.y;
    const span = Math.abs(y2 - y1);
    const count = Math.max(1, Math.floor(span / VELCRO_MAX_SPACING_MM));
    const minY = Math.min(y1, y2);
    for (let i = 1; i <= count; i++) {
      const yMm = minY + (span * i) / (count + 1);
      points.push({
        kind: leg.verticalCorridor.pinchKind,
        xMm: Number(xMm.toFixed(2)),
        yMm: Number(yMm.toFixed(2)),
        face: leg.face,
      });
    }
  }
  if (leg.startCorridor?.pinchKind && !leg.verticalCorridor) {
    const hsOffset = trackOffsets.get(`${leg.legKey}:hs`) ?? 0;
    points.push({
      kind: leg.startCorridor.pinchKind,
      xMm: Number(((leg.start.point.x + leg.end.point.x) / 2).toFixed(2)),
      yMm: Number((leg.startCorridor.centerY + hsOffset).toFixed(2)),
      face: leg.face,
    });
  }
  return points;
}

export function routeCables(input: RouteInput): RouteResult {
  const layout = buildRackLayout(input.rack, input.hardware);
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

  const hasTopBrush = input.hardware.some(
    (h) =>
      h.kind === "brush-passthrough" && h.uStart !== undefined && h.uStart >= input.rack.uTotal - 1,
  );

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
      const preferredSide = preferredVerticalSide(physics.category, layout);
      const exitEdge: ExternalExitEdge = extSpec.exit ?? (hasTopBrush ? "top" : "bottom");
      const exitPoint = computeExternalExitPoint(exitEdge, rackPort, preferredSide, layout);
      const externalExit: ExternalExitMarker = {
        edge: exitEdge,
        xMm: exitPoint.x,
        yMm: exitPoint.y,
        label: extSpec.label,
      };

      cableMetaMap.set(cable.id, {
        cable,
        resolved,
        physics,
        isExternal: true,
        primaryFace: rackPort.face,
        primaryLocation: { xMm: rackPort.xMm, yMm: rackPort.yMm, face: rackPort.face },
        faces: new Set<ViewFace>([rackPort.face]),
      });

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
            preferredSide,
            portalMarkers: [],
            externalExit,
          },
          layout,
          corridors,
        ),
      );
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
    readonly svgPathD: string;
    readonly pathLengthMm: number;
    readonly tiePoints: readonly CableTiePoint[];
  }

  const rawSegments: RawSegment[] = [];
  const rawSegmentsByCableId = new Map<string, RawSegment[]>();

  for (const leg of plannedLegs) {
    const routedSide = leg.verticalCorridor?.side ?? leg.portalSide;
    const tiePoints = collectLegTiePoints(leg, trackOffsets);
    let svgPathD: string;
    let pathLengthMm: number;

    if (leg.directSCurve) {
      svgPathD = buildVerticalSCurvePath(leg.start.point, leg.end.point);
      pathLengthMm = computeSCurveLengthMm(leg.start.point, leg.end.point);
    } else {
      const polyline = buildLegPolyline(leg, layout, trackOffsets);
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
      diagnostics.push(...filleted.diagnostics);
      svgPathD = filleted.svgPathD;
      pathLengthMm = filleted.pathLengthMm;
    }

    const raw: RawSegment = {
      leg,
      ...(routedSide !== undefined ? { routedSide } : {}),
      svgPathD,
      pathLengthMm,
      tiePoints,
    };
    rawSegments.push(raw);
    const list = rawSegmentsByCableId.get(leg.cableId) ?? [];
    list.push(raw);
    rawSegmentsByCableId.set(leg.cableId, list);
  }

  const cableSummaries: CableLengthSummary[] = [];
  const summaryByCableId = new Map<string, CableLengthSummary>();
  const slackLoopByCableId = new Map<string, SlackLoopPlacement>();
  const lengthUnit = input.rack.cableLengthUnit ?? "metric";
  const autoSnap = input.rack.autoSnapStandardLength ?? true;
  const interPlaneDepthMm = Math.round(
    (input.rack.usableDepthMm ?? input.rack.depthMm ?? 600) * 0.5,
  );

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
    const excessSlackMm = Number(Math.max(0, purchasedLengthMm - requiredLengthMm).toFixed(2));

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

    // 3. EXCESS_SLACK_UNMANAGED & 4. SLACK_BEND_RADIUS_VIOLATION + multi-pass fill
    const needsSlackCheck =
      (isInlineExplicitLength && excessSlackMm > EXCESS_SLACK_WARN_MM) ||
      (meta.cable.slackHardwareId !== undefined && excessSlackMm > 0);
    if (needsSlackCheck) {
      const manager = selectSlackManager(meta.cable, meta.faces, layout);
      if (!manager) {
        if (isInlineExplicitLength && excessSlackMm > EXCESS_SLACK_WARN_MM) {
          diagnostics.push({
            severity: "warning",
            code: "EXCESS_SLACK_UNMANAGED",
            message: `Cable "${cableId}" has ${Math.round(excessSlackMm)} mm excess slack (> ${EXCESS_SLACK_WARN_MM} mm) with no eligible slack manager on ${meta.primaryFace} face.`,
            cableId,
            location: meta.primaryLocation,
            ...posFields,
          });
        }
      } else {
        if (manager.widthMm < 2 * meta.physics.minBendRadiusMm) {
          diagnostics.push({
            severity: "warning",
            code: "SLACK_BEND_RADIUS_VIOLATION",
            message: `Slack manager "${manager.id}" width (${Math.round(manager.widthMm)} mm) is narrower than 2x min bend radius (${Math.round(2 * meta.physics.minBendRadiusMm)} mm) for cable "${cableId}".`,
            cableId,
            location: {
              xMm: manager.xMm,
              yMm: manager.yMm,
              face: manager.face === "both" ? meta.primaryFace : manager.face,
            },
            ...posFields,
          });
        }

        const loopRadiusMm = Math.max(meta.physics.minBendRadiusMm, 25);
        const loopCount = Math.max(1, Math.ceil(excessSlackMm / (2 * Math.PI * loopRadiusMm)));
        const loopFace: ViewFace = manager.face === "both" ? meta.primaryFace : manager.face;
        slackLoopByCableId.set(cableId, {
          hardwareId: manager.id,
          face: loopFace,
          xMm: manager.xMm,
          yMm: manager.yMm,
          radiusMm: loopRadiusMm,
          loopCount,
          slackMm: excessSlackMm,
        });

        // Update multi-pass count on matching corridor for TIA-569 fill accounting
        const extraPasses = 1 + 2 * loopCount;
        const matchingCorridor =
          corridors.get(manager.id) ?? corridors.get(`${manager.id}-${loopFace}`);
        if (matchingCorridor) {
          matchingCorridor.cables.push({
            cableId,
            odMm: meta.physics.odMm,
            passes: extraPasses,
          });
        }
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
      (isInlineExplicitLength && excessSlackMm > EXCESS_SLACK_WARN_MM) ||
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
      ...(raw.leg.externalExit !== undefined ? { externalExit: raw.leg.externalExit } : {}),
      ...(slackLoop !== undefined ? { slackLoop } : {}),
      ...(raw.tiePoints.length > 0 ? { tiePoints: raw.tiePoints } : {}),
    });
  }

  const fillOutput = computeChannelFills(channelUsages);
  diagnostics.push(...fillOutput.diagnostics);

  return {
    segments,
    diagnostics,
    channelFills: fillOutput.channelFills,
    cableSummaries,
  };
}
