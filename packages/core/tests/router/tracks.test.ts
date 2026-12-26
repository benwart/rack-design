import { describe, expect, it } from "vitest";
import { assignCorridorTracks, DEFAULT_VISUAL_GAP_MM } from "../../src/router/tracks.js";

describe("assignCorridorTracks", () => {
  it("assigns overlapping intervals to distinct parallel tracks separated by (od_i + od_j)/2 + visualGap", () => {
    const assignments = assignCorridorTracks([
      { id: "c1", start: 0, end: 200, odMm: 6 },
      { id: "c2", start: 50, end: 250, odMm: 8 },
    ]);

    const a1 = assignments.get("c1");
    const a2 = assignments.get("c2");
    expect(a1).toBeDefined();
    expect(a2).toBeDefined();
    expect(a1?.trackIndex).not.toBe(a2?.trackIndex);

    const centerSpacing = Math.abs((a2?.offsetMm ?? 0) - (a1?.offsetMm ?? 0));
    expect(centerSpacing).toBeCloseTo((6 + 8) / 2 + DEFAULT_VISUAL_GAP_MM, 5);
  });

  it("reuses the same track for non-overlapping intervals in the same corridor", () => {
    const assignments = assignCorridorTracks([
      { id: "c1", start: 0, end: 100, odMm: 6 },
      { id: "c2", start: 150, end: 250, odMm: 6 },
    ]);

    expect(assignments.get("c1")?.trackIndex).toBe(0);
    expect(assignments.get("c2")?.trackIndex).toBe(0);
    expect(assignments.get("c1")?.offsetMm).toBe(0);
    expect(assignments.get("c2")?.offsetMm).toBe(0);
  });

  it("tightens bundle spacing to (od_i + od_j)/2 when pinched by velcro or zip-tie", () => {
    const normal = assignCorridorTracks(
      [
        { id: "c1", start: 0, end: 200, odMm: 6 },
        { id: "c2", start: 0, end: 200, odMm: 6 },
      ],
      { pinched: false },
    );
    const pinched = assignCorridorTracks(
      [
        { id: "c1", start: 0, end: 200, odMm: 6 },
        { id: "c2", start: 0, end: 200, odMm: 6 },
      ],
      { pinched: true },
    );

    const normalGap = Math.abs(
      (normal.get("c2")?.offsetMm ?? 0) - (normal.get("c1")?.offsetMm ?? 0),
    );
    const pinchedGap = Math.abs(
      (pinched.get("c2")?.offsetMm ?? 0) - (pinched.get("c1")?.offsetMm ?? 0),
    );

    expect(normalGap).toBeCloseTo(6 + DEFAULT_VISUAL_GAP_MM, 5);
    expect(pinchedGap).toBeCloseTo(6, 5);
    expect(pinchedGap).toBeLessThan(normalGap);
  });

  it("is deterministic regardless of input ordering", () => {
    const items = [
      { id: "c-b", start: 10, end: 120, odMm: 8 },
      { id: "c-a", start: 10, end: 120, odMm: 6 },
      { id: "c-c", start: 60, end: 180, odMm: 4.2 },
    ];
    const forward = assignCorridorTracks(items);
    const reversed = assignCorridorTracks([...items].reverse());

    expect([...forward.entries()].sort()).toEqual([...reversed.entries()].sort());
  });
});
