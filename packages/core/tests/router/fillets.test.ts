import { describe, expect, it } from "vitest";
import {
  computeSCurveLengthMm,
  filletPolyline,
  simplifyOrthogonalPolyline,
} from "../../src/router/fillets.js";

describe("simplifyOrthogonalPolyline", () => {
  it("removes consecutive duplicate and collinear points", () => {
    const simplified = simplifyOrthogonalPolyline([
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ]);

    expect(simplified).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 80 },
    ]);
  });
});

describe("filletPolyline", () => {
  it("converts a 90-degree corner into an SVG elliptical arc with exact minBendRadiusMm", () => {
    const result = filletPolyline({
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      minBendRadiusMm: 24,
      cableId: "c-1",
      face: "front",
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.svgPathD).toBe("M 0 0 L 76 0 A 24 24 0 0 1 100 24 L 100 100");
    // 76 + (pi/2 * 24) + 76 = 189.70
    expect(result.pathLengthMm).toBeCloseTo(152 + (Math.PI / 2) * 24, 1);
  });

  it("computes vertical S-curve arc length accurately", () => {
    expect(computeSCurveLengthMm({ x: 100, y: 0 }, { x: 100, y: 88.9 })).toBeCloseTo(88.9, 2);
    const curved = computeSCurveLengthMm({ x: 100, y: 0 }, { x: 140, y: 88.9 });
    expect(curved).toBeGreaterThan(Math.hypot(40, 88.9));
    expect(curved).toBeLessThan(40 + 88.9);
  });

  it("sets sweep flag 0 for counter-clockwise turns in SVG Y-down coordinates", () => {
    const result = filletPolyline({
      points: [
        { x: 0, y: 100 },
        { x: 100, y: 100 },
        { x: 100, y: 0 },
      ],
      minBendRadiusMm: 20,
      cableId: "c-ccw",
      face: "rear",
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.svgPathD).toBe("M 0 100 L 80 100 A 20 20 0 0 0 100 80 L 100 0");
  });

  it("clamps rendered radius to L/2 and emits BEND_RADIUS_VIOLATION when L < R1 + R2", () => {
    // Middle vertical segment has length 30 mm, while target R1 + R2 = 24 + 24 = 48 mm.
    const result = filletPolyline({
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 30 },
        { x: 200, y: 30 },
      ],
      minBendRadiusMm: 24,
      cableId: "c-tight",
      face: "front",
    });

    expect(result.svgPathD).toBe(
      "M 0 0 L 85 0 A 15 15 0 0 1 100 15 L 100 15 A 15 15 0 0 0 115 30 L 200 30",
    );
    expect(result.diagnostics.length).toBeGreaterThanOrEqual(1);
    expect(result.diagnostics[0]).toMatchObject({
      severity: "warning",
      code: "BEND_RADIUS_VIOLATION",
      cableId: "c-tight",
      location: { xMm: 100, yMm: 0, face: "front" },
    });
  });

  it("handles straight two-point segments without arcs or NaN", () => {
    const result = filletPolyline({
      points: [
        { x: 10, y: 20 },
        { x: 10, y: 120 },
      ],
      minBendRadiusMm: 30,
      cableId: "c-straight",
      face: "front",
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.svgPathD).toBe("M 10 20 L 10 120");
    expect(result.svgPathD).not.toMatch(/NaN|Infinity/);
  });

  it("allocates unused shared-segment budget and skips false warnings on out-of-plane port stubs", () => {
    // Port exits out-of-plane 20mm to corridor, then travels 130mm horizontally, then 140mm vertically.
    // With R=64: stub corner uses 20mm, leaving 110mm >= 64mm for the corridor corner.
    const result = filletPolyline({
      points: [
        { x: 200, y: 20 },
        { x: 200, y: 40 },
        { x: 70, y: 40 },
        { x: 70, y: 180 },
      ],
      minBendRadiusMm: 64,
      cableId: "c-out-stub",
      face: "front",
      startIsOutOfPlane: true,
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.svgPathD).toContain("A 64 64");
  });

  it("still emits BEND_RADIUS_VIOLATION when an in-plane span is too tight even with out-of-plane port stubs", () => {
    const result = filletPolyline({
      points: [
        { x: 100, y: 40 },
        { x: 100, y: 20 },
        { x: 130, y: 20 },
        { x: 130, y: 40 },
      ],
      minBendRadiusMm: 75,
      cableId: "c-tight-in-plane",
      face: "rear",
      startIsOutOfPlane: true,
      endIsOutOfPlane: true,
    });

    expect(result.diagnostics.length).toBeGreaterThanOrEqual(1);
    expect(result.diagnostics[0]).toMatchObject({
      severity: "warning",
      code: "BEND_RADIUS_VIOLATION",
      cableId: "c-tight-in-plane",
    });
  });
});
