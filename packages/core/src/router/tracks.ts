export interface TrackInterval {
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly odMm: number;
  readonly destSortKey?: number;
}

export interface TrackAssignmentOptions {
  readonly visualGapMm?: number;
  readonly pinched?: boolean;
}

export interface TrackAssignment {
  readonly trackIndex: number;
  readonly offsetMm: number;
}

export const DEFAULT_VISUAL_GAP_MM = 2.0;

interface NormalizedInterval {
  readonly id: string;
  readonly lo: number;
  readonly hi: number;
  readonly odMm: number;
  readonly destSortKey: number;
}

function compareIntervals(a: NormalizedInterval, b: NormalizedInterval): number {
  if (a.lo !== b.lo) return a.lo - b.lo;
  if (a.hi !== b.hi) return a.hi - b.hi;
  if (a.destSortKey !== b.destSortKey) return a.destSortKey - b.destSortKey;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function overlaps(a: NormalizedInterval, b: NormalizedInterval): boolean {
  return a.lo <= b.hi && b.lo <= a.hi;
}

export function assignCorridorTracks(
  intervals: readonly TrackInterval[],
  options: TrackAssignmentOptions = {},
): ReadonlyMap<string, TrackAssignment> {
  if (intervals.length === 0) {
    return new Map();
  }

  const normalized: NormalizedInterval[] = intervals
    .map((item) => ({
      id: item.id,
      lo: Math.min(item.start, item.end),
      hi: Math.max(item.start, item.end),
      odMm: Number.isFinite(item.odMm) && item.odMm > 0 ? item.odMm : 1,
      destSortKey: item.destSortKey ?? 0,
    }))
    .sort(compareIntervals);

  const tracks: NormalizedInterval[][] = [];
  const itemTrack = new Map<string, number>();

  for (const interval of normalized) {
    let assignedTrack = -1;
    for (let t = 0; t < tracks.length; t++) {
      const existing = tracks[t] as NormalizedInterval[];
      const hasConflict = existing.some((other) => overlaps(other, interval));
      if (!hasConflict) {
        existing.push(interval);
        assignedTrack = t;
        break;
      }
    }
    if (assignedTrack === -1) {
      assignedTrack = tracks.length;
      tracks.push([interval]);
    }
    itemTrack.set(interval.id, assignedTrack);
  }

  const trackMaxOd = tracks.map((track) =>
    track.reduce((maxOd, item) => Math.max(maxOd, item.odMm), 0),
  );

  const visualGap = options.pinched ? 0 : (options.visualGapMm ?? DEFAULT_VISUAL_GAP_MM);
  const rawCenters: number[] = [0];
  for (let t = 1; t < trackMaxOd.length; t++) {
    const prevCenter = rawCenters[t - 1] as number;
    const prevOd = trackMaxOd[t - 1] as number;
    const currOd = trackMaxOd[t] as number;
    rawCenters.push(prevCenter + (prevOd + currOd) / 2 + visualGap);
  }

  const mid = (rawCenters[rawCenters.length - 1] as number) / 2;
  const centeredOffsets = rawCenters.map((c) => {
    const val = c - mid;
    return Object.is(val, -0) ? 0 : val;
  });

  const result = new Map<string, TrackAssignment>();
  for (const [id, trackIndex] of itemTrack.entries()) {
    result.set(id, {
      trackIndex,
      offsetMm: centeredOffsets[trackIndex] as number,
    });
  }
  return result;
}
