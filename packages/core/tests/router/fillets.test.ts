import { describe, expect, it } from "vitest";
import { filletPolyline, simplifyOrthogonalPolyline } from "../../src/router/fillets.js";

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
});
