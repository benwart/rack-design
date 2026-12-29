import { describe, expect, it } from "vitest";
import {
  cableStrokeWidthMm,
  computeBundleTies,
  renderRack,
  TIE_WRAP_OVERHANG_MM,
} from "../../src/index.js";
import { buildRackLayout } from "../../src/router/geometry.js";
import type { RackSpec } from "../../src/types.js";

describe("Bundle-aware velcro/zip ties and rail/lacing-bar anchors", () => {
  it("groups parallel same-category cables into one shared strap spanning all wires at aligned stations", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Parallel Data Bundle 12U
uTotal: 12
widthMm: 800
devices:
  - id: sw-top
    uStart: 12
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
  - id: srv-bot
    uStart: 1
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
hardware:
  - id: velcro-left
    kind: velcro
    face: front
    side: left
cables:
  - id: c1
    type: cat6
    from: sw-top:eth1
    to: srv-bot:eth1
  - id: c2
    type: cat6
    from: sw-top:eth2
    to: srv-bot:eth2
  - id: c3
    type: cat6
    from: sw-top:eth3
    to: srv-bot:eth3
`;
    const res = renderRack(yaml, { view: "front" });
    expect(res.ok).toBe(true);
    const ties = res.routeResult?.bundleTies ?? [];
    expect(ties.length).toBeGreaterThanOrEqual(2);

    // Every tie at each shared station wraps all 3 parallel data cables in ONE strap
    for (const tie of ties) {
      expect(tie.kind).toBe("velcro");
      expect(tie.orientation).toBe("horizontal");
      expect(tie.categoryGroup).toBe("data");
      expect(tie.anchored).toBe(false);
      expect(tie.cableIds.slice().sort()).toEqual(["c1", "c2", "c3"]);
      // 3 x Cat6 (od=6mm, stroke=3.9mm) pinched at 6mm center pitch -> outer span = 12 + 3.9 + 3.0 = 18.9mm
      expect(tie.spanMm).toBeGreaterThanOrEqual(18);
    }

    // SVG renders deduplicated bundle ties above all cable layers
    const svg = res.svg ?? "";
    const tieMatches = svg.match(/class="rack-tie-point"/g) ?? [];
    expect(tieMatches.length).toBe(ties.length);
    const lastCableLayerIdx = Math.max(
      svg.indexOf('data-layer="cables-data"'),
      svg.indexOf('data-layer="cables-power"'),
      svg.indexOf('data-layer="cables-video"'),
      svg.indexOf('data-layer="cables-audio"'),
      svg.indexOf('data-layer="cables-lighting"'),
    );
    const tiesLayerIdx = svg.indexOf('data-layer="cable-ties"');
    const portHitIdx = svg.indexOf('data-layer="port-hit-targets"');
    expect(tiesLayerIdx).toBeGreaterThan(lastCableLayerIdx);
    expect(tiesLayerIdx).toBeLessThan(portHitIdx);

    // Verify metadata attributes and tooltip without native <title>
    expect(svg).toContain('data-tie-kind="velcro"');
    expect(svg).toContain('data-tie-orientation="horizontal"');
    expect(svg).toContain('data-tie-count="3"');
    expect(svg).toContain('data-tie-anchored="false"');
    expect(svg).toContain("Velcro strap - 3 data cables (");
    const tieGroupMatch = svg.match(
      /<g class="rack-cable-ties"[\s\S]*?<\/g><g data-layer="port-hit-targets"/,
    );
    expect(tieGroupMatch?.[0] ?? "").not.toContain("<title>");
  });

  it("emits zero floating ties when a cable's vertical span is consumed by corner bend fillets", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Short Bend-Only Span
uTotal: 8
widthMm: 800
devices:
  - id: sw-vid
    slug: generic-av-video-switcher-2u
    uStart: 7
    uHeight: 2
    face: front
    isFullDepth: true
  - id: rtr-vid
    slug: generic-av-video-router-1u
    uStart: 5
    uHeight: 1
    face: front
    isFullDepth: true
hardware:
  - id: velcro-rear-l
    kind: velcro
    face: rear
    side: left
cables:
  - id: c-sdi-1
    type: sdi-12g
    from: sw-vid:sdi-out-1
    to: rtr-vid:sdi-in-1
  - id: c-sdi-2
    type: sdi-12g
    from: sw-vid:sdi-out-2
    to: rtr-vid:sdi-in-2
`;
    const res = renderRack(yaml, { view: "rear" });
    expect(res.ok).toBe(true);
    // 12G-SDI has 70mm min bend radius across a ~85mm 2U drop -> entire vertical run is filleted arcs
    expect(res.routeResult?.bundleTies ?? []).toEqual([]);
    expect(res.svg ?? "").not.toContain('class="rack-tie-point"');
  });

  it("never straps power and data cables together and never bridges data across a power cable", () => {
    const rack: RackSpec = {
      name: "Category Separation Rack",
      uTotal: 12,
      widthMm: 800,
      devices: [],
      hardware: [{ id: "v-left", kind: "velcro", face: "front", side: "left" }],
      cables: [],
    };
    const layout = buildRackLayout(rack, rack.hardware);
    const vCorridor = layout.verticalCorridors.get("front:left");
    expect(vCorridor).toBeDefined();

    // Place data (x=70), power (x=76), data (x=82), power (x=88) — interleaved within 6mm
    const result = computeBundleTies(layout, [
      {
        legKey: "d1:0",
        cableId: "d1",
        category: "data",
        face: "front",
        odMm: 6,
        straightSegments: [{ x1: 70, y1: 20, x2: 70, y2: 500 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
      {
        legKey: "p1:0",
        cableId: "p1",
        category: "power",
        face: "front",
        odMm: 8,
        straightSegments: [{ x1: 76, y1: 20, x2: 76, y2: 500 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
      {
        legKey: "d2:0",
        cableId: "d2",
        category: "data",
        face: "front",
        odMm: 6,
        straightSegments: [{ x1: 82, y1: 20, x2: 82, y2: 500 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
      {
        legKey: "d3:0",
        cableId: "d3",
        category: "data",
        face: "front",
        odMm: 6,
        straightSegments: [{ x1: 88, y1: 20, x2: 88, y2: 500 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
      {
        legKey: "p2:0",
        cableId: "p2",
        category: "power",
        face: "front",
        odMm: 8,
        straightSegments: [{ x1: 96, y1: 20, x2: 96, y2: 500 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
      {
        legKey: "p3:0",
        cableId: "p3",
        category: "power",
        face: "front",
        odMm: 8,
        straightSegments: [{ x1: 104, y1: 20, x2: 104, y2: 500 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
    ]);

    expect(result.bundleTies.length).toBeGreaterThan(0);
    for (const tie of result.bundleTies) {
      // Never mix power and data
      if (tie.categoryGroup === "power") {
        expect(tie.cableIds.every((id) => id.startsWith("p"))).toBe(true);
      } else {
        expect(tie.cableIds.every((id) => id.startsWith("d"))).toBe(true);
      }
      // d1 is separated from d2/d3 by p1, so d1 must NEVER be bridged into [d2, d3]
      expect(tie.cableIds.includes("d1") && tie.cableIds.includes("d2")).toBe(false);
    }

    // [d2, d3] and [p2, p3] each form clean separate 2-cable bundles
    expect(
      result.bundleTies.some((t) => t.categoryGroup === "data" && t.cableIds.join(",") === "d2,d3"),
    ).toBe(true);
    expect(
      result.bundleTies.some(
        (t) => t.categoryGroup === "power" && t.cableIds.join(",") === "p2,p3",
      ),
    ).toBe(true);
  });

  it("omits floating single-cable ties in open channel space, anchors single wires only on tight rail/manager contact or lacing bars, and keeps bundle ties", () => {
    // 1. 600mm cabinet: lone mid-channel wire (centerX = 29.35mm, ~29mm from rail) must NOT get a floating tie
    const narrowYaml = `
schemaVersion: "2.0.0"
name: Narrow 600mm Single-Wire Open Channel
uTotal: 10
widthMm: 600
devices:
  - id: sw-top
    uStart: 10
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
  - id: sw-bot
    uStart: 1
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
hardware:
  - id: velcro-l
    kind: velcro
    face: front
    side: left
cables:
  - id: c-solo-mid
    type: cat6
    from: sw-top:eth1
    to: sw-bot:eth1
`;
    const narrowRes = renderRack(narrowYaml, { view: "front" });
    expect(narrowRes.ok).toBe(true);
    expect(narrowRes.routeResult?.bundleTies ?? []).toEqual([]);
    expect(narrowRes.svg ?? "").not.toContain('class="rack-tie-point"');

    // 2. 800mm cabinet: lone mid-channel wire is also omitted
    const wideYaml = narrowYaml.replace("widthMm: 600", "widthMm: 800");
    const wideRes = renderRack(wideYaml, { view: "front" });
    expect(wideRes.ok).toBe(true);
    expect(wideRes.routeResult?.bundleTies ?? []).toEqual([]);
    expect(wideRes.svg ?? "").not.toContain('class="rack-tie-point"');

    // 3. Direct rail contact (edge within tight physical contact of rail): gets grounded rail anchor bridging onto the rail
    const railRack: RackSpec = {
      name: "Tight Rail Anchor Test",
      uTotal: 10,
      widthMm: 600,
      devices: [],
      hardware: [{ id: "velcro-l", kind: "velcro", face: "front", side: "left" }],
      cables: [],
    };
    const railLayout = buildRackLayout(railRack, railRack.hardware);
    const vCorridor = railLayout.verticalCorridors.get("front:left");
    expect(vCorridor).toBeDefined();
    // Place single cable tightly hugging left rack rail (panelLeftX = 58.7, cable at x = 53.5 -> edge gap ~3.2mm)
    const railContactX = railLayout.panelLeftX - 5.2;
    const railAnchorRes = computeBundleTies(railLayout, [
      {
        legKey: "c-rail:0",
        cableId: "c-rail",
        category: "data",
        face: "front",
        odMm: 6,
        straightSegments: [{ x1: railContactX, y1: 20, x2: railContactX, y2: 420 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
    ]);
    expect(railAnchorRes.bundleTies.length).toBeGreaterThanOrEqual(1);
    for (const t of railAnchorRes.bundleTies) {
      expect(t.anchored).toBe(true);
      expect(t.anchorKind).toBe("rail");
      expect(t.cableIds).toEqual(["c-rail"]);
      // Strap visually bridges from cable onto the physical rack rail edge
      expect(t.xMm + t.spanMm / 2).toBeGreaterThanOrEqual(railLayout.panelLeftX);
    }

    // 4. Open channel cable 16mm away from rail gets ZERO floating ties
    const openChannelX = railLayout.panelLeftX - 18;
    const openChannelRes = computeBundleTies(railLayout, [
      {
        legKey: "c-open:0",
        cableId: "c-open",
        category: "data",
        face: "front",
        odMm: 6,
        straightSegments: [{ x1: openChannelX, y1: 20, x2: openChannelX, y2: 420 }],
        ...(vCorridor ? { verticalCorridor: vCorridor } : {}),
      },
    ]);
    expect(openChannelRes.bundleTies).toEqual([]);

    // 5. Lacing bar: single horizontal wire gets bar-anchored vertical tie; 2+ get bundled vertical tie
    const lacingRack: RackSpec = {
      name: "Lacing Bar Anchor Test",
      uTotal: 6,
      widthMm: 800,
      devices: [],
      hardware: [{ id: "lb-3", kind: "lacing-bar", face: "rear", uStart: 3, uHeight: 1 }],
      cables: [],
    };
    const lacingLayout = buildRackLayout(lacingRack, lacingRack.hardware);
    // U3 midpoint in a 6U rack: (6 - 3) * 44.45 + 22.225 = 155.575
    const yU3 = 3 * 44.45 + 22.225;
    const soloBarRes = computeBundleTies(lacingLayout, [
      {
        legKey: "h1:0",
        cableId: "h1",
        category: "audio",
        face: "rear",
        odMm: 6,
        straightSegments: [{ x1: 180, y1: yU3, x2: 600, y2: yU3 }],
      },
    ]);
    expect(soloBarRes.bundleTies.length).toBe(3);
    for (const t of soloBarRes.bundleTies) {
      expect(t.orientation).toBe("vertical");
      expect(t.anchored).toBe(true);
      expect(t.anchorKind).toBe("lacing-bar");
      expect(t.cableIds).toEqual(["h1"]);
    }

    const bundleBarRes = computeBundleTies(lacingLayout, [
      {
        legKey: "h1:0",
        cableId: "h1",
        category: "audio",
        face: "rear",
        odMm: 6,
        straightSegments: [{ x1: 180, y1: yU3 - 3, x2: 600, y2: yU3 - 3 }],
      },
      {
        legKey: "h2:0",
        cableId: "h2",
        category: "audio",
        face: "rear",
        odMm: 6,
        straightSegments: [{ x1: 180, y1: yU3 + 3, x2: 600, y2: yU3 + 3 }],
      },
    ]);
    expect(bundleBarRes.bundleTies.length).toBe(3);
    const expectedSpan = Number((6 + cableStrokeWidthMm(6) + 2 * TIE_WRAP_OVERHANG_MM).toFixed(2));
    for (const t of bundleBarRes.bundleTies) {
      expect(t.orientation).toBe("vertical");
      expect(t.anchored).toBe(false);
      expect(t.cableIds).toEqual(["h1", "h2"]);
      expect(t.spanMm).toBeCloseTo(expectedSpan, 1);
    }
  });

  it("hides data-layer=cable-ties when cable-management layer is hidden", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Hidden Cable Management Ties
uTotal: 10
widthMm: 600
devices:
  - id: sw-top
    uStart: 10
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
  - id: sw-bot
    uStart: 1
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
hardware:
  - id: velcro-l
    kind: velcro
    face: front
    side: left
cables:
  - id: c1
    type: cat6
    from: sw-top:eth1
    to: sw-bot:eth1
  - id: c2
    type: cat6
    from: sw-top:eth2
    to: sw-bot:eth2
`;
    const hiddenSvg =
      renderRack(yaml, { view: "front", hiddenLayers: ["cable-management"] }).svg ?? "";
    expect(hiddenSvg).toContain('data-layer="cable-ties" display="none"');
  });

  it("deduplicates overlapping lacing-bar bands and prevents duplicate tie amplification", () => {
    const overlappingBars = Array.from({ length: 20 }, (_, i) => ({
      id: `lb-${i}`,
      kind: "lacing-bar" as const,
      face: "both" as const,
      uStart: 1,
      uHeight: 6,
    }));
    const rack: RackSpec = {
      name: "Overlapping Lacing Bars",
      uTotal: 6,
      widthMm: 800,
      devices: [],
      hardware: overlappingBars,
      cables: [],
    };
    const layout = buildRackLayout(rack, rack.hardware);
    const yU3 = 3 * 44.45 + 22.225;
    const res = computeBundleTies(layout, [
      {
        legKey: "h1:0",
        cableId: "h1",
        category: "data",
        face: "rear",
        odMm: 6,
        straightSegments: [{ x1: 180, y1: yU3 - 3, x2: 600, y2: yU3 - 3 }],
      },
      {
        legKey: "h2:0",
        cableId: "h2",
        category: "data",
        face: "rear",
        odMm: 6,
        straightSegments: [{ x1: 180, y1: yU3 + 3, x2: 600, y2: yU3 + 3 }],
      },
    ]);

    // 20 overlapping lacing bars must produce exactly 3 station ties (same as 1 bar), not 60
    expect(res.bundleTies.length).toBe(3);
    expect(res.tiePointsByLegKey.get("h1:0")?.length).toBe(3);
    expect(res.tiePointsByLegKey.get("h2:0")?.length).toBe(3);
  });

  it("caps displayed cable IDs in tie tooltips and data-cable-ids for large bundles while preserving data-tie-count", async () => {
    const { renderCableTiePoint } = await import("../../src/render/cable-management.js");
    const cableIds = Array.from({ length: 12 }, (_, i) => `cable-${i + 1}`);
    const markup = renderCableTiePoint({
      kind: "velcro",
      orientation: "horizontal",
      xMm: 80,
      yMm: 120,
      spanMm: 42,
      face: "rear",
      categoryGroup: "data",
      cableIds,
      anchored: false,
    });

    expect(markup).toContain('data-tie-count="12"');
    expect(markup).toContain(
      "Velcro strap - 12 data cables (cable-1, cable-2, cable-3, cable-4, cable-5, cable-6, cable-7, cable-8, +4 more)",
    );
    expect(markup).not.toContain("cable-9");
    expect(markup).not.toContain("cable-12");
  });

  it("safely ignores non-finite segment coordinates and non-finite layout bounds", () => {
    const rack: RackSpec = {
      name: "Non-Finite Guard Test",
      uTotal: 6,
      widthMm: 800,
      devices: [],
      hardware: [
        { id: "v-l", kind: "velcro", face: "front", side: "left" },
        { id: "lb-3", kind: "lacing-bar", face: "rear", uStart: 3, uHeight: 1 },
      ],
      cables: [],
    };
    const layout = buildRackLayout(rack, rack.hardware);
    const nanLayout = { ...layout, panelLeftX: Number.NaN, panelRightX: Number.POSITIVE_INFINITY };

    const res = computeBundleTies(nanLayout, [
      {
        legKey: "bad:0",
        cableId: "bad",
        category: "data",
        face: "front",
        odMm: 6,
        straightSegments: [{ x1: Number.NaN, y1: 10, x2: Number.NaN, y2: 200 }],
      },
      {
        legKey: "bad-h:0",
        cableId: "bad-h",
        category: "data",
        face: "rear",
        odMm: 6,
        straightSegments: [{ x1: 100, y1: Number.NaN, x2: 500, y2: Number.NaN }],
      },
    ]);
    expect(res.bundleTies).toEqual([]);
  });
});
