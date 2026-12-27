import { resolveCableSpec } from "../registry/cables.js";
import { U_HEIGHT_MM } from "../standards.js";
import type {
  Diagnostic,
  ExitDirection,
  PortalMarker,
  RoutedSegment,
  RouteInput,
  RouteResult,
  ViewFace,
} from "../types.js";
import {
  validateCableCompatibility,
  validateDeviceSlots,
  validateRackDepth,
} from "../validate/index.js";
import {
  buildPortIndex,
  computePortExitStub,
  isInsideVerticalSideChannel,
  lookupPort,
  preferredVerticalSide,
  resolveCablePhysics,
  selectHorizontalCorridor,
  selectPortal,
  selectVerticalCorridor,
} from "./corridors.js";
import { type ChannelUsage, computeChannelFills } from "./fill.js";
import { buildVerticalSCurvePath, filletPolyline, type Point2D } from "./fillets.js";
import {
  buildRackLayout,
  createSeamCorridor,
  type HorizontalCorridor,
  type RackLayout,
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
}

interface CorridorAccumulator {
  readonly meta: HorizontalCorridor | VerticalCorridor;
  readonly kind: "horizontal" | "vertical";
  readonly intervals: TrackInterval[];
  readonly cables: { cableId: string; odMm: number }[];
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
  },
  layout: RackLayout,
  corridors: Map<string, CorridorAccumulator>,
): PlannedLeg {
  if (canRouteDirectVerticalSCurve(params.start, params.end, params.minBendRadiusMm, layout)) {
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
  ];
  const plannedLegs: PlannedLeg[] = [];
  const corridors = new Map<string, CorridorAccumulator>();
  const brushPortalUsedXs = new Map<string, number[]>();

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
  const channelUsages: ChannelUsage[] = [];

  for (const acc of corridors.values()) {
    const assigned = assignCorridorTracks(acc.intervals, { pinched: acc.meta.pinched });
    for (const [intervalId, track] of assigned.entries()) {
      trackOffsets.set(intervalId, track.offsetMm);
    }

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
  for (const leg of plannedLegs) {
    const routedSide = leg.verticalCorridor?.side ?? leg.portalSide;
    if (leg.directSCurve) {
      segments.push({
        cableId: leg.cableId,
        category: leg.category,
        face: leg.face,
        ...(routedSide !== undefined ? { side: routedSide } : {}),
        color: leg.color,
        odMm: leg.odMm,
        svgPathD: buildVerticalSCurvePath(leg.start.point, leg.end.point),
        portalMarkers: leg.portalMarkers,
        ...(leg.label !== undefined ? { label: leg.label } : {}),
      });
      continue;
    }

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
    segments.push({
      cableId: leg.cableId,
      category: leg.category,
      face: leg.face,
      ...(routedSide !== undefined ? { side: routedSide } : {}),
      color: leg.color,
      odMm: leg.odMm,
      svgPathD: filleted.svgPathD,
      portalMarkers: leg.portalMarkers,
      ...(leg.label !== undefined ? { label: leg.label } : {}),
    });
  }

  const fillOutput = computeChannelFills(channelUsages);
  diagnostics.push(...fillOutput.diagnostics);

  return {
    segments,
    diagnostics,
    channelFills: fillOutput.channelFills,
  };
}
