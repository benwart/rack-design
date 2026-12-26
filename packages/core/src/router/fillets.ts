import type { Diagnostic, ViewFace } from "../types.js";

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface FilletInput {
  readonly points: readonly Point2D[];
  readonly minBendRadiusMm: number;
  readonly cableId: string;
  readonly face: ViewFace;
  readonly startIsOutOfPlane?: boolean;
  readonly endIsOutOfPlane?: boolean;
  readonly line?: number;
  readonly column?: number;
}

export interface FilletResult {
  readonly svgPathD: string;
  readonly diagnostics: readonly Diagnostic[];
}

const EPSILON = 1e-6;

export function formatCoord(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Math.round(safe * 100) / 100;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  return String(normalized);
}

function segmentLength(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function isCollinear(a: Point2D, b: Point2D, c: Point2D): boolean {
  const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
  return Math.abs(cross) <= EPSILON;
}

export function simplifyOrthogonalPolyline(points: readonly Point2D[]): Point2D[] {
  const deduped: Point2D[] = [];
  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) {
      continue;
    }
    const prev = deduped[deduped.length - 1];
    if (prev && segmentLength(prev, pt) <= EPSILON) {
      continue;
    }
    deduped.push({ x: pt.x, y: pt.y });
  }

  if (deduped.length <= 2) {
    return deduped;
  }

  const simplified: Point2D[] = [deduped[0] as Point2D];
  for (let i = 1; i < deduped.length - 1; i++) {
    const prev = simplified[simplified.length - 1] as Point2D;
    const curr = deduped[i] as Point2D;
    const next = deduped[i + 1] as Point2D;
    if (!isCollinear(prev, curr, next)) {
      simplified.push(curr);
    }
  }
  simplified.push(deduped[deduped.length - 1] as Point2D);
  return simplified;
}

export function buildVerticalSCurvePath(start: Point2D, end: Point2D): string {
  if (Math.abs(end.x - start.x) <= EPSILON) {
    return `M ${formatCoord(start.x)} ${formatCoord(start.y)} L ${formatCoord(end.x)} ${formatCoord(end.y)}`;
  }
  const midY = (start.y + end.y) / 2;
  return `M ${formatCoord(start.x)} ${formatCoord(start.y)} C ${formatCoord(start.x)} ${formatCoord(midY)} ${formatCoord(end.x)} ${formatCoord(midY)} ${formatCoord(end.x)} ${formatCoord(end.y)}`;
}

export function filletPolyline(input: FilletInput): FilletResult {
  const pts = simplifyOrthogonalPolyline(input.points);
  const diagnostics: Diagnostic[] = [];

  if (pts.length === 0) {
    return { svgPathD: "", diagnostics };
  }

  const first = pts[0] as Point2D;
  if (pts.length === 1) {
    return { svgPathD: `M ${formatCoord(first.x)} ${formatCoord(first.y)}`, diagnostics };
  }

  if (pts.length === 2) {
    const second = pts[1] as Point2D;
    return {
      svgPathD: `M ${formatCoord(first.x)} ${formatCoord(first.y)} L ${formatCoord(second.x)} ${formatCoord(second.y)}`,
      diagnostics,
    };
  }

  const targetRadius =
    Number.isFinite(input.minBendRadiusMm) && input.minBendRadiusMm > 0 ? input.minBendRadiusMm : 0;
  const startIsOutOfPlane = input.startIsOutOfPlane === true;
  const endIsOutOfPlane = input.endIsOutOfPlane === true;

  const segLengths: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    segLengths.push(segmentLength(pts[i] as Point2D, pts[i + 1] as Point2D));
  }

  const radii = new Array<number>(pts.length).fill(0);
  const clampedByInPlane = new Array<boolean>(pts.length).fill(false);

  for (let i = 1; i < pts.length - 1; i++) {
    const lenIn = segLengths[i - 1] as number;
    const lenOut = segLengths[i] as number;
    radii[i] = Math.min(targetRadius, lenIn, lenOut);

    const inLimit = i === 1 && startIsOutOfPlane ? Number.POSITIVE_INFINITY : lenIn;
    const outLimit = i === pts.length - 2 && endIsOutOfPlane ? Number.POSITIVE_INFINITY : lenOut;
    if (targetRadius > 0 && Math.min(inLimit, outLimit) < targetRadius - EPSILON) {
      clampedByInPlane[i] = true;
    }
  }

  // Allocate shared interior segment lengths between adjacent corners.
  for (let i = 1; i < pts.length - 2; i++) {
    const sharedLen = segLengths[i] as number;
    const rA = radii[i] as number;
    const rB = radii[i + 1] as number;
    if (rA + rB <= sharedLen + EPSILON) {
      continue;
    }
    const half = sharedLen / 2;
    if (rA <= half) {
      radii[i + 1] = Math.max(0, sharedLen - rA);
      if (targetRadius > 0 && (radii[i + 1] as number) < targetRadius - EPSILON) {
        clampedByInPlane[i + 1] = true;
      }
    } else if (rB <= half) {
      radii[i] = Math.max(0, sharedLen - rB);
      if (targetRadius > 0 && (radii[i] as number) < targetRadius - EPSILON) {
        clampedByInPlane[i] = true;
      }
    } else {
      radii[i] = half;
      radii[i + 1] = half;
      if (targetRadius > 0 && half < targetRadius - EPSILON) {
        clampedByInPlane[i] = true;
        clampedByInPlane[i + 1] = true;
      }
    }
  }

  const commands: string[] = [`M ${formatCoord(first.x)} ${formatCoord(first.y)}`];

  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1] as Point2D;
    const curr = pts[i] as Point2D;
    const next = pts[i + 1] as Point2D;

    const lenIn = segLengths[i - 1] as number;
    const lenOut = segLengths[i] as number;
    const actualRadius = radii[i] as number;

    if (targetRadius > 0 && clampedByInPlane[i] && actualRadius < targetRadius - EPSILON) {
      diagnostics.push({
        severity: "warning",
        code: "BEND_RADIUS_VIOLATION",
        message: `Cable "${input.cableId}" bend radius clamped from ${formatCoord(targetRadius)} mm to ${formatCoord(actualRadius)} mm at (${formatCoord(curr.x)}, ${formatCoord(curr.y)})`,
        cableId: input.cableId,
        location: { xMm: curr.x, yMm: curr.y, face: input.face },
        ...(input.line !== undefined ? { line: input.line } : {}),
        ...(input.column !== undefined ? { column: input.column } : {}),
      });
    }

    if (actualRadius <= EPSILON) {
      commands.push(`L ${formatCoord(curr.x)} ${formatCoord(curr.y)}`);
      continue;
    }

    const uxIn = (curr.x - prev.x) / lenIn;
    const uyIn = (curr.y - prev.y) / lenIn;
    const uxOut = (next.x - curr.x) / lenOut;
    const uyOut = (next.y - curr.y) / lenOut;

    const inX = curr.x - uxIn * actualRadius;
    const inY = curr.y - uyIn * actualRadius;
    const outX = curr.x + uxOut * actualRadius;
    const outY = curr.y + uyOut * actualRadius;

    const cross = uxIn * uyOut - uyIn * uxOut;
    const sweep = cross > 0 ? 1 : 0;

    commands.push(
      `L ${formatCoord(inX)} ${formatCoord(inY)}`,
      `A ${formatCoord(actualRadius)} ${formatCoord(actualRadius)} 0 0 ${sweep} ${formatCoord(outX)} ${formatCoord(outY)}`,
    );
  }

  const last = pts[pts.length - 1] as Point2D;
  commands.push(`L ${formatCoord(last.x)} ${formatCoord(last.y)}`);

  return {
    svgPathD: commands.join(" "),
    diagnostics,
  };
}
