import { describe, expect, it } from "vitest";
import { computeChannelFills } from "../../src/router/fill.js";
import { cableCrossSectionAreaMm2 } from "../../src/standards.js";

describe("computeChannelFills", () => {
  it("sums circular cross-sectional areas and flags channels exceeding 40% TIA-569 fill", () => {
    // 10 cables of 8 mm OD => 10 * pi/4 * 64 = ~502.65 mm2; in a 1000 mm2 duct => 50.27% (> 40%)
    const cables = Array.from({ length: 10 }, (_, idx) => ({
      cableId: `c-${idx + 1}`,
      odMm: 8,
    }));

    const { channelFills, diagnostics } = computeChannelFills([
      {
        channelId: "vert-left",
        face: "front",
        side: "left",
        capacityAreaMm2: 1000,
        cables,
        location: { xMm: 30, yMm: 200, face: "front" },
      },
    ]);

    expect(channelFills).toHaveLength(1);
    const summary = channelFills[0];
    expect(summary?.cableCount).toBe(10);
    expect(summary?.usedAreaMm2).toBeCloseTo(10 * cableCrossSectionAreaMm2(8), 5);
    expect(summary?.fillRatio).toBeCloseTo((10 * cableCrossSectionAreaMm2(8)) / 1000, 5);
    expect(summary?.exceedsWarning).toBe(true);

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      severity: "warning",
      code: "CHANNEL_FILL_EXCEEDED",
      location: { xMm: 30, yMm: 200, face: "front" },
    });
  });

  it("does not emit a warning when fill ratio is at or below 40%", () => {
    const { channelFills, diagnostics } = computeChannelFills([
      {
        channelId: "duct-u10",
        face: "front",
        uStart: 10,
        capacityAreaMm2: 1800,
        cables: [
          { cableId: "c-1", odMm: 6 },
          { cableId: "c-2", odMm: 6 },
        ],
      },
    ]);

    expect(channelFills[0]?.exceedsWarning).toBe(false);
    expect(diagnostics).toEqual([]);
  });

  it("deduplicates repeated cable references in the same channel and sorts deterministically", () => {
    const { channelFills } = computeChannelFills([
      {
        channelId: "z-channel",
        face: "rear",
        capacityAreaMm2: 2000,
        cables: [
          { cableId: "c-1", odMm: 6 },
          { cableId: "c-1", odMm: 6 },
        ],
      },
      {
        channelId: "a-channel",
        face: "front",
        capacityAreaMm2: 2000,
        cables: [{ cableId: "c-2", odMm: 8 }],
      },
    ]);

    expect(channelFills.map((c) => c.channelId)).toEqual(["a-channel", "z-channel"]);
    expect(channelFills[1]?.cableCount).toBe(1);
  });

  it("accounts for multi-pass slack loops (passes = 1 + 2k) in area while preserving unique cableCount", () => {
    const singleArea = cableCrossSectionAreaMm2(8);
    const { channelFills, diagnostics } = computeChannelFills([
      {
        channelId: "slack-duct",
        face: "rear",
        capacityAreaMm2: 500,
        cables: [
          { cableId: "c-1", odMm: 8, passes: 1 },
          { cableId: "c-1", odMm: 8, passes: 5 },
        ],
      },
    ]);

    expect(channelFills[0]?.cableCount).toBe(1);
    expect(channelFills[0]?.usedAreaMm2).toBeCloseTo(5 * singleArea, 4);
    expect(channelFills[0]?.exceedsWarning).toBe(true);
    expect(diagnostics[0]?.code).toBe("CHANNEL_FILL_EXCEEDED");
  });
});
