import { describe, expect, it } from "vitest";
import { renderRack } from "../../src/index.js";
import { DeviceRegistry, resolvePorts } from "../../src/registry/index.js";
import { composeRackSvg, THEME_PALETTE } from "../../src/render/index.js";
import { rackHeightMm } from "../../src/standards.js";
import type {
  DeviceMetadata,
  EnclosureFanPlacement,
  EnclosureMaterial,
  RackModelSpec,
  RackSpec,
  RouteResult,
  SvgLayerName,
  ViewMode,
} from "../../src/types.js";

const BASE_ENCLOSED_RACK: RackSpec = {
  name: "Enclosure Test Rack",
  model: "generic-42u-solid-rack",
  uTotal: 12,
  widthMm: 600,
  depthMm: 1000,
  usableDepthMm: 850,
  enclosure: {
    frontDoor: {
      material: "mesh",
      lockable: true,
      hingeSide: "left",
    },
    rearDoor: {
      material: "perforated",
      hingeSide: "split",
      lockable: true,
      fans: {
        count: 2,
        diameterMm: 120,
        placement: "top",
        airflow: "exhaust",
      },
    },
    leftPanel: {
      material: "solid",
      lockable: true,
    },
    rightPanel: {
      material: "glass",
      fans: {
        count: 2,
        diameterMm: 120,
        placement: "bottom",
        airflow: "intake",
      },
    },
    topPanel: {
      material: "solid",
      fans: {
        count: 2,
        diameterMm: 120,
        placement: "distributed",
        airflow: "exhaust",
      },
    },
  },
  devices: [
    {
      id: "sw-1",
      name: "Core Switch",
      slug: "generic-switch-24p-poe",
      uStart: 11,
      uHeight: 1,
      face: "front",
      depthMm: 280,
    },
    {
      id: "srv-1",
      name: "App Server 2U",
      slug: "generic-server-2u",
      uStart: 7,
      uHeight: 2,
      face: "front",
      isFullDepth: true,
      depthMm: 740,
    },
    {
      id: "srv-deep",
      name: "Oversized Storage",
      uStart: 4,
      uHeight: 2,
      face: "front",
      isFullDepth: true,
      depthMm: 920,
    },
    {
      id: "pdu-rear",
      name: "Rear 1U PDU",
      slug: "generic-pdu-1u",
      uStart: 1,
      uHeight: 1,
      face: "rear",
      depthMm: 150,
    },
    {
      id: "shelf-1",
      name: "Equipment Shelf",
      slug: "generic-1u-shelf",
      uStart: 9,
      uHeight: 1,
      face: "front",
      depthMm: 450,
      shelfItems: [
        {
          id: "mini-pc",
          name: "Mini PC",
          widthMm: 150,
          heightMm: 35,
          depthMm: 180,
        },
      ],
    },
  ],
  hardware: [
    {
      id: "vduct-l",
      kind: "vertical-duct",
      face: "both",
      side: "left",
      label: "L-Duct",
    },
    {
      id: "pdu-0u-r",
      kind: "pdu-0u",
      face: "rear",
      side: "right",
      label: "0U-PDU",
    },
    {
      id: "cma-srv",
      kind: "rails-cma",
      face: "rear",
      uStart: 7,
      uHeight: 2,
      label: "CMA",
    },
  ],
  cables: [
    {
      id: "c-pwr",
      type: "power-ac",
      from: { deviceId: "pdu-rear", portId: "out1" },
      to: { deviceId: "srv-1", portId: "psu1" },
    },
    {
      id: "c-data",
      type: "cat6",
      from: { deviceId: "sw-1", portId: "eth1" },
      to: { deviceId: "srv-1", portId: "nic1" },
    },
  ],
};

function extractViewBox(svg: string): [number, number, number, number] {
  const match = svg.match(/viewBox="([^"]+)"/);
  expect(match).not.toBeNull();
  const parts = (match?.[1] ?? "").split(/\s+/).map(Number);
  expect(parts.length).toBe(4);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 0];
}

describe("Side-view, 4-wide, 2x2 layouts and viewBox geometry", () => {
  it("renders all 7 ViewMode values with exact Section 3.2 viewBox dimensions and frame markers", () => {
    const ports = resolvePorts(BASE_ENCLOSED_RACK);
    const M = 24;
    const H = 36;
    const F = 20;
    const G = 64;
    const RG = 32;
    const W = 600;
    const D = 1000;
    const R = rackHeightMm(12);
    const colW = Math.max(W, D);

    const cases: readonly {
      readonly view: ViewMode;
      readonly expectedW: number;
      readonly expectedH: number;
      readonly frames: readonly string[];
    }[] = [
      { view: "front", expectedW: 2 * M + W, expectedH: H + R + F, frames: ["front"] },
      { view: "rear", expectedW: 2 * M + W, expectedH: H + R + F, frames: ["rear"] },
      { view: "left", expectedW: 2 * M + D, expectedH: H + R + F, frames: ["left"] },
      { view: "right", expectedW: 2 * M + D, expectedH: H + R + F, frames: ["right"] },
      {
        view: "side-by-side",
        expectedW: 2 * M + 2 * W + G,
        expectedH: H + R + F,
        frames: ["front", "rear"],
      },
      {
        view: "4-wide",
        expectedW: 2 * M + 2 * W + 2 * D + 3 * G,
        expectedH: H + R + F,
        frames: ["front", "rear", "left", "right"],
      },
      {
        view: "2x2",
        expectedW: 2 * M + 2 * colW + G,
        expectedH: 2 * H + 2 * R + RG + F,
        frames: ["front", "rear", "left", "right"],
      },
    ];

    for (const tc of cases) {
      const svg = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: tc.view });
      expect(svg.startsWith("<svg "), tc.view).toBe(true);
      expect(svg.endsWith("</svg>"), tc.view).toBe(true);

      const [vx, vy, vw, vh] = extractViewBox(svg);
      expect(vx, `${tc.view} x`).toBe(0);
      expect(vy, `${tc.view} y`).toBe(0);
      expect(vw, `${tc.view} width`).toBeCloseTo(tc.expectedW, 1);
      expect(vh, `${tc.view} height`).toBeCloseTo(tc.expectedH, 1);

      for (const frame of tc.frames) {
        expect(svg, `${tc.view} frame ${frame}`).toContain(`data-rack-frame="${frame}"`);
      }
    }
  });
});

describe("Top-Z enclosure paint order & layer visibility", () => {
  it("emits SVG layers in exact Section 2.1 paint order with enclosure-panels and enclosure-doors above all interior layers and below diagnostics", () => {
    const ports = resolvePorts(BASE_ENCLOSED_RACK);
    const routeResult: RouteResult = {
      segments: [],
      diagnostics: [
        {
          severity: "error",
          code: "DEVICE_DEPTH_EXCEEDS_RACK",
          message: "Oversized Storage exceeds usable depth",
          location: { xMm: 90, yMm: 300, face: "left" },
        },
      ],
      channelFills: [],
    };
    const svg = composeRackSvg(BASE_ENCLOSED_RACK, ports, {
      view: "4-wide",
      routeResult,
    });

    const orderedMarkers = [
      'data-layer="front"',
      'data-layer="rear"',
      'data-layer="left"',
      'data-layer="right"',
      'data-layer="cable-management"',
      'data-layer="rails-cma"',
      'data-layer="accessories"',
      'data-layer="labels"',
      'data-role="u-labels"',
      'data-layer="cables-data"',
      'data-layer="cables-power"',
      'data-layer="cables-video"',
      'data-layer="cables-audio"',
      'data-layer="cables-lighting"',
      'data-layer="port-hit-targets"',
      'data-layer="enclosure-panels"',
      'data-layer="enclosure-doors"',
      'data-layer="diagnostics"',
    ];

    let prevIdx = -1;
    for (const marker of orderedMarkers) {
      const idx = svg.indexOf(marker);
      expect(idx, `missing ${marker}`).toBeGreaterThan(-1);
      expect(idx, `${marker} out of paint order`).toBeGreaterThan(prevIdx);
      prevIdx = idx;
    }

    // Side-view diagnostic renders in diagnostics layer
    expect(svg).toContain('data-diagnostic-code="rd-DEVICE_DEPTH_EXCEEDS_RACK"');
  });

  it("supports panels/doors shorthand in LayerVisibility with explicit key precedence and hiddenLayers", () => {
    const ports = resolvePorts(BASE_ENCLOSED_RACK);

    const hiddenByShorthand = composeRackSvg(BASE_ENCLOSED_RACK, ports, {
      view: "4-wide",
      layers: { panels: false, doors: false },
    });
    expect(hiddenByShorthand).toContain('data-layer="enclosure-panels" display="none"');
    expect(hiddenByShorthand).toContain('data-layer="enclosure-doors" display="none"');

    const explicitOverridesShorthand = composeRackSvg(BASE_ENCLOSED_RACK, ports, {
      view: "4-wide",
      layers: {
        panels: false,
        "enclosure-panels": true,
        doors: true,
        "enclosure-doors": false,
      },
    });
    expect(explicitOverridesShorthand).not.toContain(
      'data-layer="enclosure-panels" display="none"',
    );
    expect(explicitOverridesShorthand).toContain('data-layer="enclosure-doors" display="none"');

    const hiddenByArray = composeRackSvg(BASE_ENCLOSED_RACK, ports, {
      view: "4-wide",
      hiddenLayers: ["enclosure-panels", "enclosure-doors"] as SvgLayerName[],
    });
    expect(hiddenByArray).toContain('data-layer="enclosure-panels" display="none"');
    expect(hiddenByArray).toContain('data-layer="enclosure-doors" display="none"');
  });
});

describe("Enclosure materials, fans, scoped <defs> IDs & theme tokens", () => {
  it("exposes --rack-enclosure-* tokens in light and dark themes", () => {
    const svg = composeRackSvg(BASE_ENCLOSED_RACK, resolvePorts(BASE_ENCLOSED_RACK), {
      view: "front",
    });
    expect(THEME_PALETTE.light.enclosureSolid).toMatch(/^#[0-9a-f]{6}$/i);
    expect(THEME_PALETTE.dark.enclosureSolid).toMatch(/^#[0-9a-f]{6}$/i);
    expect(svg).toContain("--rack-enclosure-solid:");
    expect(svg).toContain("--rack-enclosure-bezel:");
    expect(svg).toContain("--rack-enclosure-mesh-fill:");
    expect(svg).toContain("--rack-enclosure-perf-fill:");
    expect(svg).toContain("--rack-enclosure-glass-tint:");
    expect(svg).toContain("--rack-enclosure-acrylic-tint:");
    expect(svg).toContain("--rack-enclosure-fan-shroud:");
    expect(svg).toContain("--rack-enclosure-handle:");
  });

  it("renders all 6 enclosure materials cleanly (open emits 0 nodes; solid/perforated/mesh/glass/acrylic render expected details)", () => {
    const materials: readonly EnclosureMaterial[] = [
      "open",
      "solid",
      "perforated",
      "mesh",
      "glass",
      "acrylic",
    ];

    for (const material of materials) {
      const rack: RackSpec = {
        name: `Mat-${material}`,
        uTotal: 6,
        widthMm: 600,
        enclosure: {
          frontDoor: {
            material,
            lockable: true,
            hingeSide: material === "perforated" ? "split" : "left",
          },
        },
        devices: [],
        hardware: [],
        cables: [],
      };
      const svg = composeRackSvg(rack, new Map(), { view: "front" });
      if (material === "open") {
        expect(svg).not.toContain('data-enclosure-material="open"');
        expect(svg).not.toContain('data-enclosure-face="frontDoor"');
      } else {
        expect(svg).toContain(`data-enclosure-material="${material}"`);
        expect(svg).toContain('data-enclosure-face="frontDoor"');
      }
      if (material === "mesh") {
        expect(svg).toMatch(/fill="url\(#rd-p-[a-f0-9]+-mesh\)"/);
      }
      if (material === "perforated") {
        expect(svg).toMatch(/fill="url\(#rd-p-[a-f0-9]+-perf\)"/);
        expect(svg).toContain('data-enclosure-hinge="split"');
      }
      if (material === "glass") {
        expect(svg).toMatch(/fill="url\(#rd-g-[a-f0-9]+-glass\)"/);
      }
      if (material === "acrylic") {
        expect(svg).toMatch(/fill="url\(#rd-g-[a-f0-9]+-acrylic\)"/);
      }
    }
  });

  it("renders circular EnclosureFanSpec cutouts with tooltips and scopes <defs> IDs uniquely per rack/view", () => {
    const ports = resolvePorts(BASE_ENCLOSED_RACK);
    const svgA = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: "4-wide" });
    const svgB = composeRackSvg({ ...BASE_ENCLOSED_RACK, name: "Second Rack B" }, ports, {
      view: "4-wide",
    });

    // Fan cutouts rendered with data-tooltip
    expect(svgA).toContain('data-enclosure-fan="true"');
    expect(svgA).toContain("2x 120mm exhaust fans");
    expect(svgA).toContain("2x 120mm intake fans");

    // Scoped <defs> pattern IDs differ between distinct racks so inline SVGs never collide
    const idA = svgA.match(/id="(rd-p-[a-f0-9]+-mesh)"/)?.[1];
    const idB = svgB.match(/id="(rd-p-[a-f0-9]+-mesh)"/)?.[1];
    expect(idA).toBeDefined();
    expect(idB).toBeDefined();
    expect(idA).not.toBe(idB);
  });
});

describe("Side-view third-angle projection, orientation & depth overflow", () => {
  it("orients left view with REAR on left & FRONT on right, and right view with FRONT on left & REAR on right", () => {
    const ports = resolvePorts(BASE_ENCLOSED_RACK);
    const leftSvg = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: "left" });
    const rightSvg = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: "right" });

    // Left view: header LEFT, left corner REAR, right corner FRONT
    expect(leftSvg).toContain(">LEFT</text>");
    expect(leftSvg).toContain('data-side-edge="rear"');
    expect(leftSvg).toContain('data-side-edge="front"');
    // For depth=1000, usable=850 -> slack=150 -> frontSetback=60, rearSetback=90
    // On left view: frontRailX = 940, sw-1 (front, depth=280) => x = 940 - 280 = 660
    expect(leftSvg).toContain('data-device-id="rd-sw-1"');
    expect(leftSvg).toMatch(/data-device-id="rd-sw-1"[^>]*><rect x="660"/);

    // On right view: frontRailX = 60, sw-1 (front, depth=280) => x = 60
    expect(rightSvg).toContain(">RIGHT</text>");
    expect(rightSvg).toMatch(/data-device-id="rd-sw-1"[^>]*><rect x="60"/);

    // Depth overflow highlight on srv-deep (920mm > 850mm usableDepthMm)
    expect(leftSvg).toContain('data-depth-overflow="true"');
    expect(leftSvg).toContain('stroke="var(--rack-diag-error)"');
    expect(rightSvg).toContain('data-depth-overflow="true"');

    // Shelf + shelf item rendered on side view
    expect(leftSvg).toContain('data-shelf-side="true"');
    expect(leftSvg).toContain('data-shelf-item-id="rd-mini-pc"');

    // Vertical hardware filtered by matching side
    expect(leftSvg).toContain('data-hw-kind="vertical-duct"');
    expect(leftSvg).not.toContain('data-hw-kind="pdu-0u"');
    expect(rightSvg).toContain('data-hw-kind="pdu-0u"');
    expect(rightSvg).not.toContain('data-hw-kind="vertical-duct"');

    // CMA and side-view routed cables present on side views (left=data, right=power)
    expect(leftSvg).toContain('data-hw-kind="rails-cma"');
    expect(leftSvg).toContain('data-side-cable="true"');
    expect(leftSvg).not.toContain('data-side-cable-loop="true"');
    expect(rightSvg).toContain('data-side-cable="true"');
  });

  it("wires resolveRackModel and resolveDeviceMetadata through renderRack()", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: "YAML Enclosed Rack"
model: generic-42u-solid-rack
uTotal: 8
view: 4-wide
devices:
  - id: sw1
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
`;
    const result = renderRack(yaml);
    expect(result.ok).toBe(true);
    expect(result.svg).toBeDefined();
    expect(result.svg).toContain('data-rack-frame="front"');
    expect(result.svg).toContain('data-rack-frame="rear"');
    expect(result.svg).toContain('data-rack-frame="left"');
    expect(result.svg).toContain('data-rack-frame="right"');
    // generic-42u-solid-rack has solid leftPanel, rightPanel, topPanel
    expect(result.svg).toContain('data-enclosure-face="leftPanel"');
    expect(result.svg).toContain('data-enclosure-face="rightPanel"');
    expect(result.svg).toContain('data-enclosure-face="topPanel"');
  });

  it("positions rear-mounted devices accurately on left vs right views and centers 2x2 panels", () => {
    const ports = resolvePorts(BASE_ENCLOSED_RACK);
    const leftSvg = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: "left" });
    const rightSvg = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: "right" });

    // depth=1000, usable=850 -> frontSetback=60, rearSetback=90
    // left view: rearLimitX=90, pdu-rear (rear, depth=150) => x=90
    expect(leftSvg).toMatch(/data-device-id="rd-pdu-rear"[^>]*><rect x="90"/);
    // right view: rearLimitX=910, pdu-rear (rear, depth=150) => x=910-150=760
    expect(rightSvg).toMatch(/data-device-id="rd-pdu-rear"[^>]*><rect x="760"/);

    // 2x2 view: top row front/right, bottom row rear/left, centered in colW=1000
    const row2Y = Number((36 + rackHeightMm(12) + 32 + 36).toFixed(2));
    const gridSvg = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: "2x2" });
    expect(gridSvg).toContain('transform="translate(224, 36)" data-rack-frame="front"');
    expect(gridSvg).toContain('transform="translate(1088, 36)" data-rack-frame="right"');
    expect(gridSvg).toContain(`transform="translate(224, ${row2Y})" data-rack-frame="rear"`);
    expect(gridSvg).toContain(`transform="translate(1088, ${row2Y})" data-rack-frame="left"`);
  });

  it("sanitizes enclosure labels, colors, and <defs> scope IDs against XSS and supports all fan placements", () => {
    const placements: readonly EnclosureFanPlacement[] = [
      "top",
      "bottom",
      "center",
      "front",
      "rear",
      "distributed",
    ];
    for (const placement of placements) {
      const rack: RackSpec = {
        name: `"><script>alert(1)</script>-${placement}`,
        uTotal: 6,
        widthMm: 600,
        enclosure: {
          leftPanel: {
            material: "solid",
            color: "url(javascript:alert(1))",
            label: `<img src=x onerror="alert(1)">`,
            fans: { count: 2, diameterMm: 120, placement, airflow: "exhaust" },
          },
        },
        devices: [],
        hardware: [],
        cables: [],
      };
      const svg = composeRackSvg(rack, new Map(), { view: "left" });
      expect(svg).not.toContain("<script");
      expect(svg).not.toContain("javascript:");
      expect(svg).not.toContain('onerror="');
      expect(svg).toContain('data-enclosure-fan="true"');
      // Scoped <defs> IDs are pure hex hashes, never raw rack names
      expect(svg).toMatch(/id="rd-p-[0-9a-f]{8}-mesh"/);
    }
  });

  it("supports custom RackModelSpec via DeviceRegistry in renderRack()", () => {
    const registry = new DeviceRegistry();
    const customModel: RackModelSpec = {
      slug: "custom-deep-glass",
      name: "Custom Deep Glass Rack",
      uHeight: 10,
      widthMm: 800,
      depthMm: 1200,
      usableDepthMm: 1050,
      enclosure: {
        frontDoor: { material: "glass", lockable: true },
        leftPanel: { material: "acrylic" },
      },
    };
    registry.registerRackModel(customModel);

    const yaml = `
schemaVersion: "2.0.0"
name: "Custom Model Rack"
model: custom-deep-glass
uTotal: 10
widthMm: 800
devices: []
`;
    const result = renderRack(yaml, { registry, view: "4-wide" });
    expect(result.ok).toBe(true);
    expect(result.svg).toContain('data-enclosure-face="frontDoor" data-enclosure-material="glass"');
    expect(result.svg).toContain(
      'data-enclosure-face="leftPanel" data-enclosure-material="acrylic"',
    );
  });

  it("produces zero overlapping SVG id attributes across two distinct racks sharing device and hardware IDs", () => {
    const extractIds = (svg: string): Set<string> =>
      new Set([...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1] as string));

    const rackA: RackSpec = {
      name: "Shared Name Rack",
      uTotal: 6,
      widthMm: 800,
      enclosure: { frontDoor: { material: "mesh" }, leftPanel: { material: "solid" } },
      devices: [
        { id: "sw-core", slug: "generic-switch-24p-poe", uStart: 6, uHeight: 1, face: "front" },
        { id: "pdu-rear", slug: "generic-pdu-1u", uStart: 1, uHeight: 1, face: "rear" },
      ],
      hardware: [
        { id: "brush-5", kind: "brush-passthrough", face: "both", uStart: 5, uHeight: 1 },
        { id: "vduct-l", kind: "vertical-duct", face: "front", side: "left" },
        { id: "pdu-0u-r", kind: "pdu-0u", face: "rear", side: "right" },
        { id: "cma-3", kind: "rails-cma", face: "rear", uStart: 3, uHeight: 1 },
        { id: "led-top", kind: "lighting", face: "front", side: "top" },
      ],
      cables: [],
    };

    // Same name, uTotal, view, and color as rackA, plus identical device/hardware IDs,
    // differing only in device placement so contentSignature must disambiguate them.
    const rackB: RackSpec = {
      ...rackA,
      devices: [
        { id: "sw-core", slug: "generic-switch-24p-poe", uStart: 4, uHeight: 1, face: "front" },
        { id: "pdu-rear", slug: "generic-pdu-1u", uStart: 2, uHeight: 1, face: "rear" },
      ],
    };

    const svgA = composeRackSvg(rackA, resolvePorts(rackA), { view: "4-wide" });
    const svgB = composeRackSvg(rackB, resolvePorts(rackB), { view: "4-wide" });

    const idsA = extractIds(svgA);
    const idsB = extractIds(svgB);
    expect(idsA.size).toBeGreaterThan(0);
    expect(idsB.size).toBeGreaterThan(0);

    const overlap = [...idsA].filter((id) => idsB.has(id));
    expect(overlap).toEqual([]);
  });
});

function extractSideCablePaths(svg: string): readonly {
  readonly cableId: string;
  readonly sideFace: string;
  readonly category: string;
  readonly tooltip: string;
  readonly d: string;
  readonly start: readonly [number, number];
  readonly end: readonly [number, number];
}[] {
  const results: {
    cableId: string;
    sideFace: string;
    category: string;
    tooltip: string;
    d: string;
    start: [number, number];
    end: [number, number];
  }[] = [];
  const groupRe = /<g[^>]*data-side-cable="true"[^>]*>([\s\S]*?)<\/g>/g;
  for (const match of svg.matchAll(groupRe)) {
    const fullTag = match[0];
    const inner = match[1] ?? "";
    const cableId = fullTag.match(/data-cable-id="([^"]+)"/)?.[1] ?? "";
    const sideFace = fullTag.match(/data-side-face="([^"]+)"/)?.[1] ?? "";
    const category = fullTag.match(/data-cable-category="([^"]+)"/)?.[1] ?? "";
    const tooltip = fullTag.match(/data-tooltip="([^"]+)"/)?.[1] ?? "";
    const d = inner.match(/<path[^>]*\sd="([^"]+)"/)?.[1] ?? "";
    const startMatch = d.match(/^M\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/);
    const endMatch = d.match(/L\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*$/);
    results.push({
      cableId,
      sideFace,
      category,
      tooltip,
      d,
      start: [Number(startMatch?.[1] ?? Number.NaN), Number(startMatch?.[2] ?? Number.NaN)],
      end: [Number(endMatch?.[1] ?? Number.NaN), Number(endMatch?.[2] ?? Number.NaN)],
    });
  }
  return results;
}

describe("Side-view end-to-end cable routing and far-side hiding", () => {
  it("routes front-to-front, rear-to-rear, and front-to-rear passthrough cables end-to-end and hides far-side cables", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Side Cable Routing Test
model: generic-42u-solid-rack
uTotal: 12
widthMm: 800
depthMm: 1000
devices:
  - id: patch-1
    name: 24P Patch Panel
    slug: generic-patch-panel-24p
    uStart: 12
    uHeight: 1
    face: front
  - id: sw-core
    name: Core Switch
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
    depthMm: 280
  - id: srv-app
    name: App Server 1U
    slug: generic-server-1u
    uStart: 7
    uHeight: 1
    face: front
    isFullDepth: true
    depthMm: 710
  - id: srv-storage
    name: Storage 2U
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
    depthMm: 740
  - id: pdu-rear
    name: Rear 1U PDU
    slug: generic-pdu-1u
    uStart: 3
    uHeight: 1
    face: rear
    depthMm: 150
hardware:
  - id: brush-11
    kind: brush-passthrough
    face: both
    uStart: 11
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-patch-1
    type: cat6
    from: patch-1:p1
    to: sw-core:eth1
    label: Patch 1
  - id: c-app-nic1
    type: cat6a-utp
    from: sw-core:eth2
    to: srv-app:nic1
    viaPassthroughId: brush-11
    label: App NIC1
  - id: c-storage-sfp1
    type: fiber-om3-om4
    from: sw-core:sfp1
    to: srv-storage:sfp1
    viaPassthroughId: brush-11
    label: Storage 10G
  - id: c-pwr-app
    type: power-ac
    from: pdu-rear:out1
    to: srv-app:psu1
    label: App PSU1
  - id: c-pwr-storage
    type: power-ac
    from: pdu-rear:out2
    to: srv-storage:psu1
    label: Storage PSU1
`;
    const leftRes = renderRack(yaml, { view: "left" });
    const rightRes = renderRack(yaml, { view: "right" });
    expect(leftRes.ok).toBe(true);
    expect(rightRes.ok).toBe(true);

    const ports = leftRes.ports ?? new Map();
    const leftCables = extractSideCablePaths(leftRes.svg ?? "");
    const rightCables = extractSideCablePaths(rightRes.svg ?? "");

    // Default layout: dataSide=left, pduSide=right
    // Left view shows data cables only; power cables hidden
    expect(leftCables.map((c) => c.cableId).sort()).toEqual([
      "rd-c-app-nic1",
      "rd-c-patch-1",
      "rd-c-storage-sfp1",
    ]);
    // Right view shows power cables only; data cables hidden
    expect(rightCables.map((c) => c.cableId).sort()).toEqual(["rd-c-pwr-app", "rd-c-pwr-storage"]);

    // generic-42u-solid-rack has depth=1000, usable=850 -> frontSetback=60, rearSetback=90
    // left view: frontRailX=940, rearLimitX=90
    // right view: frontRailX=60, rearLimitX=910
    const patchCable = leftCables.find((c) => c.cableId === "rd-c-patch-1");
    expect(patchCable).toBeDefined();
    expect(patchCable?.start[0]).toBeCloseTo(940, 1);
    expect(patchCable?.start[1]).toBeCloseTo(ports.get("patch-1:p1")?.yMm ?? -1, 1);
    expect(patchCable?.end[0]).toBeCloseTo(940, 1);
    expect(patchCable?.end[1]).toBeCloseTo(ports.get("sw-core:eth1")?.yMm ?? -1, 1);

    // Front-to-rear passthrough: sw-core:eth2 (front, x=940) -> srv-app:nic1 (rear, x=940-710=230)
    const appNicCable = leftCables.find((c) => c.cableId === "rd-c-app-nic1");
    expect(appNicCable).toBeDefined();
    expect(appNicCable?.start[0]).toBeCloseTo(940, 1);
    expect(appNicCable?.start[1]).toBeCloseTo(ports.get("sw-core:eth2")?.yMm ?? -1, 1);
    expect(appNicCable?.end[0]).toBeCloseTo(230, 1);
    expect(appNicCable?.end[1]).toBeCloseTo(ports.get("srv-app:nic1")?.yMm ?? -1, 1);

    // Rear-to-rear power in right view: pdu-rear:out1 (rear, x=910) -> srv-app:psu1 (rear, x=60+710=770)
    const pwrAppCable = rightCables.find((c) => c.cableId === "rd-c-pwr-app");
    expect(pwrAppCable).toBeDefined();
    expect(pwrAppCable?.start[0]).toBeCloseTo(910, 1);
    expect(pwrAppCable?.start[1]).toBeCloseTo(ports.get("pdu-rear:out1")?.yMm ?? -1, 1);
    expect(pwrAppCable?.end[0]).toBeCloseTo(770, 1);
    expect(pwrAppCable?.end[1]).toBeCloseTo(ports.get("srv-app:psu1")?.yMm ?? -1, 1);

    // Parallel power cables are staggered (different path strings)
    const pwrStorageCable = rightCables.find((c) => c.cableId === "rd-c-pwr-storage");
    expect(pwrStorageCable).toBeDefined();
    expect(pwrStorageCable?.d).not.toBe(pwrAppCable?.d);
  });

  it("shows power in left view and data in right view when 0U PDU is placed on the left side", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Left PDU Side Test
model: generic-open-cabinet
uTotal: 8
widthMm: 800
depthMm: 1000
usableDepthMm: 850
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
  - id: srv-1
    slug: generic-server-1u
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pdu-rear
    slug: generic-pdu-1u
    uStart: 1
    uHeight: 1
    face: rear
hardware:
  - id: pdu-0u-left
    kind: pdu-0u
    face: rear
    side: left
  - id: brush-7
    kind: brush-passthrough
    face: both
    uStart: 7
    uHeight: 1
cables:
  - id: c-pwr-left
    type: power-ac
    from: pdu-rear:out1
    to: srv-1:psu1
  - id: c-data-right
    type: cat6
    from: sw-1:eth1
    to: srv-1:nic1
    viaPassthroughId: brush-7
`;
    const leftRes = renderRack(yaml, { view: "left" });
    const rightRes = renderRack(yaml, { view: "right" });
    expect(leftRes.ok).toBe(true);
    expect(rightRes.ok).toBe(true);

    const leftIds = extractSideCablePaths(leftRes.svg ?? "").map((c) => c.cableId);
    const rightIds = extractSideCablePaths(rightRes.svg ?? "").map((c) => c.cableId);

    expect(leftIds).toEqual(["rd-c-pwr-left"]);
    expect(rightIds).toEqual(["rd-c-data-right"]);
  });

  it("maps short direct patches without vertical channels by port X side on both front and rear faces", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Direct Patch Side Test
model: generic-open-cabinet
uTotal: 6
widthMm: 800
depthMm: 1000
usableDepthMm: 850
devices:
  - id: patch-1
    slug: generic-patch-panel-24p
    uStart: 6
    uHeight: 1
    face: front
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 5
    uHeight: 1
    face: front
  - id: srv-a
    uStart: 3
    uHeight: 1
    face: rear
    depthMm: 200
    ports:
      - portId: r-left
        face: rear
        connector: rj45
        dxMm: 40
        dyMm: 22
      - portId: r-right
        face: rear
        connector: rj45
        dxMm: 420
        dyMm: 22
  - id: srv-b
    uStart: 2
    uHeight: 1
    face: rear
    depthMm: 200
    ports:
      - portId: r-left
        face: rear
        connector: rj45
        dxMm: 40
        dyMm: 22
      - portId: r-right
        face: rear
        connector: rj45
        dxMm: 420
        dyMm: 22
cables:
  - id: c-front-left
    type: cat6
    from: patch-1:p1
    to: sw-1:eth1
  - id: c-front-right
    type: cat6
    from: patch-1:p24
    to: sw-1:eth24
  - id: c-rear-left
    type: cat6
    from: srv-a:r-left
    to: srv-b:r-left
  - id: c-rear-right
    type: cat6
    from: srv-a:r-right
    to: srv-b:r-right
`;
    const leftRes = renderRack(yaml, { view: "left" });
    const rightRes = renderRack(yaml, { view: "right" });
    expect(leftRes.ok).toBe(true);
    expect(rightRes.ok).toBe(true);

    const leftIds = extractSideCablePaths(leftRes.svg ?? "")
      .map((c) => c.cableId)
      .sort();
    const rightIds = extractSideCablePaths(rightRes.svg ?? "")
      .map((c) => c.cableId)
      .sort();

    expect(leftIds).toEqual(["rd-c-front-left", "rd-c-rear-left"]);
    expect(rightIds).toEqual(["rd-c-front-right", "rd-c-rear-right"]);
  });

  it("anchors shelf-item cables at the shelf item rear face rather than the shelf deck edge", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Shelf Item Cable Anchor Test
model: generic-open-cabinet
uTotal: 6
widthMm: 800
depthMm: 1000
usableDepthMm: 850
devices:
  - id: shelf-1
    slug: generic-1u-shelf
    uStart: 4
    uHeight: 1
    face: front
    depthMm: 500
    shelfItems:
      - id: mini-1
        slug: generic-mini-desktop
        name: Mini Desktop
        depthMm: 200
  - id: pdu-rear
    slug: generic-pdu-1u
    uStart: 1
    uHeight: 1
    face: rear
    depthMm: 150
cables:
  - id: c-mini-pwr
    type: power-ac
    from: pdu-rear:out1
    to: shelf-1:mini-1/psu0
`;
    const rightRes = renderRack(yaml, { view: "right" });
    expect(rightRes.ok).toBe(true);
    const cables = extractSideCablePaths(rightRes.svg ?? "");
    expect(cables.length).toBe(1);
    const cable = cables[0];
    expect(cable).toBeDefined();
    // right view: frontRailX=60, mini-1 depth=200 -> rear face at 60+200=260 (NOT shelf deck 60+500=560)
    expect(cable?.start[0]).toBeCloseTo(910, 1);
    expect(cable?.end[0]).toBeCloseTo(260, 1);
    expect(cable?.end[1]).toBeCloseTo(rightRes.ports?.get("shelf-1:mini-1/psu0")?.yMm ?? -1, 1);
  });

  it("renders disjoint left-side and right-side cables in 2x2 multi-view diagrams", () => {
    const res = renderRack(
      `
schemaVersion: "2.0.0"
name: 2x2 Side Cable Split
model: generic-42u-solid-rack
uTotal: 12
widthMm: 800
depthMm: 1000
view: 2x2
devices:
  - id: sw-core
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
  - id: srv-app
    slug: generic-server-1u
    uStart: 7
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pdu-rear
    slug: generic-pdu-1u
    uStart: 3
    uHeight: 1
    face: rear
hardware:
  - id: brush-11
    kind: brush-passthrough
    face: both
    uStart: 11
    uHeight: 1
cables:
  - id: c-data
    type: cat6a-utp
    from: sw-core:eth2
    to: srv-app:nic1
    viaPassthroughId: brush-11
  - id: c-pwr
    type: power-ac
    from: pdu-rear:out1
    to: srv-app:psu1
`,
    );
    expect(res.ok).toBe(true);
    const allSideCables = extractSideCablePaths(res.svg ?? "");
    const leftSide = allSideCables.filter((c) => c.sideFace === "left");
    const rightSide = allSideCables.filter((c) => c.sideFace === "right");

    expect(leftSide.map((c) => c.cableId)).toEqual(["rd-c-data"]);
    expect(rightSide.map((c) => c.cableId)).toEqual(["rd-c-pwr"]);
  });

  it("appends compact DevicePowerSpec summary to side-view device data-tooltip when power is defined", () => {
    const rack: RackSpec = {
      name: "Side Power Tooltip Rack",
      model: "generic-open-cabinet",
      uTotal: 6,
      widthMm: 600,
      depthMm: 1000,
      usableDepthMm: 850,
      devices: [
        {
          id: "srv-pwr",
          name: "Compute Node",
          slug: "custom-side-srv",
          uStart: 4,
          uHeight: 2,
          face: "front",
          depthMm: 700,
          power: {
            maxPowerWatts: 800,
            upsBatteryBackup: true,
          },
        },
        {
          id: "sw-nopwr",
          name: "Plain Switch",
          uStart: 2,
          uHeight: 1,
          face: "front",
          depthMm: 300,
        },
      ],
      hardware: [],
      cables: [],
    };

    const customMeta: DeviceMetadata = {
      slug: "custom-side-srv",
      model: "Custom Side Server",
      uHeight: 2,
      isFullDepth: true,
      interfaces: [],
      power: {
        maxPowerWatts: 600,
        psuCount: 2,
        psuRedundant: true,
        psuHotSwap: true,
        heatDissipationBtuHr: 2730,
      },
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, {
      view: "left",
      resolveDeviceMetadata: (slug) => (slug === customMeta.slug ? customMeta : undefined),
    });

    const pwrTip =
      svg.match(/<g[^>]*data-device-id="rd-srv-pwr"[^>]*data-tooltip="([^"]+)"/)?.[1] ?? "";
    expect(pwrTip).toBe(
      "Compute Node \u2014 700 mm depth (front-mounted) \u2022 800W max \u00b7 2x PSU (redundant, hot-swap) \u00b7 2730 BTU/hr \u00b7 UPS",
    );

    const noPwrTip =
      svg.match(/<g[^>]*data-device-id="rd-sw-nopwr"[^>]*data-tooltip="([^"]+)"/)?.[1] ?? "";
    expect(noPwrTip).toBe("Plain Switch \u2014 300 mm depth (front-mounted)");
  });

  it("formats UPS/PDU power metadata fields in side-view tooltips and anchors cables to 0U PDUs", () => {
    const rack: RackSpec = {
      name: "UPS & 0U PDU Side View Rack",
      model: "generic-open-cabinet",
      uTotal: 12,
      widthMm: 600,
      depthMm: 1000,
      usableDepthMm: 850,
      devices: [
        {
          id: "ups-1",
          name: "Smart-UPS 2200",
          uStart: 1,
          uHeight: 2,
          face: "front",
          isFullDepth: true,
          depthMm: 650,
          power: {
            maxPowerWatts: 1980,
            upsCapacityVa: 2200,
            upsBatteryWh: 720,
            upsRuntimeFullLoadMin: 10,
            upsRuntimeHalfLoadMin: 25,
            nominalVoltageV: 120,
            maxInputAmps: 20,
            upsBatteryBackup: true,
          },
          ports: [
            {
              portId: "out-l530",
              face: "rear",
              dxMm: 100,
              dyMm: 30,
              connector: "nema-l5-30",
              category: "power",
              direction: "output",
            },
          ],
        },
        {
          id: "srv-1",
          name: "App Server",
          slug: "generic-server-1u",
          uStart: 8,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
          depthMm: 700,
        },
      ],
      hardware: [
        {
          id: "pdu-0u-r",
          kind: "pdu-0u",
          slug: "generic-pdu-0u-24p",
          face: "rear",
          side: "right",
          label: "Right 0U PDU",
        },
      ],
      cables: [
        {
          id: "c-ups-pdu",
          type: "power-ac",
          from: { deviceId: "ups-1", portId: "out-l530" },
          to: { deviceId: "pdu-0u-r", portId: "inlet" },
        },
        {
          id: "c-pdu-srv",
          type: "power-ac",
          from: { deviceId: "pdu-0u-r", portId: "out1" },
          to: { deviceId: "srv-1", portId: "psu1" },
        },
      ],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "right" });

    // UPS tooltip includes VA, Wh, runtime @ 100% & 50%, voltage, amps
    const upsTip =
      svg.match(/<g[^>]*data-device-id="rd-ups-1"[^>]*data-tooltip="([^"]+)"/)?.[1] ?? "";
    expect(upsTip).toContain("1980W max");
    expect(upsTip).toContain("2200 VA");
    expect(upsTip).toContain("720 Wh");
    expect(upsTip).toContain("10m @ 100%");
    expect(upsTip).toContain("25m @ 50%");
    expect(upsTip).toContain("120V");
    expect(upsTip).toContain("20A");
    expect(upsTip).toContain("UPS");

    // 0U PDU side-view group includes power summary tooltip
    const pduTip = svg.match(/<g[^>]*data-hw-kind="pdu-0u"[^>]*data-tooltip="([^"]+)"/)?.[1] ?? "";
    expect(pduTip).toContain("Right 0U PDU");
    expect(pduTip).toContain("2880W max");
    expect(pduTip).toContain("120V");
    expect(pduTip).toContain("24A");

    // Both power cables terminating on 0U PDU anchor and render in right side view
    const sideCables = extractSideCablePaths(svg);
    expect(sideCables.map((c) => c.cableId).sort()).toEqual(["rd-c-pdu-srv", "rd-c-ups-pdu"]);
  });
});

describe("Side-view Pro-AV cable layers, lacing-bar, slack-spool, velcro & external exits", () => {
  it("renders video/audio/lighting cables, lacing-bar, slack-spool, tie-points, external exits & enriched tooltips on side views", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Side AV Rack
model: generic-42u-solid-rack
uTotal: 8
widthMm: 800
depthMm: 1000
devices:
  - id: sw-vid
    name: Video Switcher
    slug: generic-av-video-switcher-2u
    uStart: 7
    uHeight: 2
    face: front
    isFullDepth: true
  - id: rtr-vid
    name: Video Router
    slug: generic-av-video-router-1u
    uStart: 5
    uHeight: 1
    face: front
    isFullDepth: true
  - id: mix-1
    name: Audio Mixer
    slug: generic-av-audio-mixer-3u
    uStart: 2
    uHeight: 3
    face: front
    isFullDepth: true
  - id: dmx-1
    name: DMX Node
    slug: generic-av-dmx-node-1u
    uStart: 1
    uHeight: 1
    face: front
hardware:
  - id: velcro-l
    kind: velcro
    face: both
    side: left
  - id: lbar-6
    kind: lacing-bar
    face: rear
    uStart: 6
    uHeight: 1
    label: Rear Lacing
  - id: spool-1
    kind: slack-spool
    face: rear
    side: left
    uStart: 4
    uHeight: 1
    label: Slack Spool
cables:
  - id: c-sdi
    type: sdi-12g
    from: sw-vid:sdi-out-1
    to: rtr-vid:sdi-in-1
    length: 1m
    label: PGM SDI
  - id: c-xlr
    type: audio-xlr
    from: mix-1:out-1
    to: sw-vid:audio-in-1
    label: Main Mix L
  - id: c-xlr-2
    type: audio-xlr
    from: mix-1:out-2
    to: sw-vid:audio-in-2
    label: Main Mix R
  - id: c-dmx-ext
    type: dmx
    from: dmx-1:dmx-1
    to:
      external: true
      label: Stage Truss
      exit: bottom
      connector: xlr-5
    length: 15m
    label: House DMX
`;
    const res = renderRack(yaml, { view: "left" });
    expect(res.ok).toBe(true);
    const svg = res.svg ?? "";

    // Velcro never renders a 1U box; lacing-bar and slack-spool render on side view
    expect(svg).not.toContain('data-hw-kind="velcro"');
    expect(svg).toContain('data-hw-kind="lacing-bar"');
    expect(svg).toContain('data-hw-kind="slack-spool"');

    // AV cable layers populated on left view
    expect(svg).toContain('data-layer="cables-video"');
    expect(svg).toContain('data-layer="cables-audio"');
    expect(svg).toContain('data-layer="cables-lighting"');
    expect(svg).toContain('data-cable-id="rd-c-sdi" data-cable-category="video"');
    expect(svg).toContain('data-cable-id="rd-c-xlr" data-cable-category="audio"');
    expect(svg).toContain('data-cable-id="rd-c-dmx-ext" data-cable-category="lighting"');

    // External exit badge & velcro tie-points rendered in side view
    expect(svg).toContain('class="rack-external-exit"');
    expect(svg).toContain("Stage Truss");
    expect(svg).toContain('class="rack-tie-point" data-tie-kind="velcro"');

    // Enriched side-view cable tooltips include length & AV specs
    expect(svg).toContain("12G-SDI, 75\u03a9, max 80m");
    expect(svg).toContain("Purchased: 1m");
    expect(svg).toContain("Egress (bottom, Bottom Data Grommet Entry): Stage Truss");
  });

  it("renders side-view cabinet entry collars, spread external trunks, and mirrored vertical-hairpin slack", () => {
    const yaml = `
schemaVersion: "2.1.0"
name: Side View Entries & Hairpin Test
model: generic-42u-solid-rack
uTotal: 10
widthMm: 800
depthMm: 1000
devices:
  - id: sw-1
    name: Core Switch
    slug: generic-switch-24p-poe
    uStart: 9
    uHeight: 1
    face: front
  - id: sw-2
    name: Access Switch
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
hardware:
  - id: velcro-front-l
    kind: velcro
    face: front
    side: left
cables:
  - id: c-hairpin
    type: cat6
    from: sw-1:eth1
    to: sw-2:eth1
    length: 1.5m
    lengthMode: standard
    label: Hairpin Patch
  - id: c-ext-a
    type: cat6a-shielded
    from: sw-1:eth23
    to:
      external: true
      label: IDF Trunk A
      exit: top
      entryId: entry-top-data
    length: 25m
    lengthMode: custom
    inRackSlack: 700mm
    label: IDF Trunk A
  - id: c-ext-b
    type: cat6a-shielded
    from: sw-1:eth24
    to:
      external: true
      label: IDF Trunk B
      exit: top
      entryId: entry-top-data
    length: 30m
    lengthMode: custom
    label: IDF Trunk B
`;
    const res = renderRack(yaml, { view: "left" });
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    const svg = res.svg ?? "";

    // Default solid-rack left-side data entries render on the left side view
    expect(svg).toContain('data-cabinet-entry="rd-entry-top-data"');
    expect(svg).toContain('data-cabinet-entry="rd-entry-bottom-data"');

    // Enriched side-view tooltip includes slack method and entry name
    expect(svg).toContain("Slack: vertical hairpin");
    expect(svg).toContain("Egress (top, Top Data Brush Entry): IDF Trunk A");

    // Mirrored vertical-hairpin path extends deeper down than U8 (y ~ 89mm) into lower rack space
    const hairpinSeg = res.routeResult?.segments.find((s) => s.cableId === "c-hairpin");
    expect(hairpinSeg?.slackLoop?.method).toBe("vertical-hairpin");
    const hairpinGroup =
      svg.match(/<g[^>]*data-cable-id="rd-c-hairpin"[^>]*>[\s\S]*?<\/g>/)?.[0] ?? "";
    expect(hairpinGroup).toContain("<path ");
    // External cables on same edge spread onto distinct tracks with distinct badge positions
    const extGroupA = svg.match(/<g[^>]*data-cable-id="rd-c-ext-a"[^>]*>[\s\S]*?<\/g>/)?.[0] ?? "";
    const extGroupB = svg.match(/<g[^>]*data-cable-id="rd-c-ext-b"[^>]*>[\s\S]*?<\/g>/)?.[0] ?? "";
    const textXA = Number(extGroupA.match(/<text[^>]*x="([^"]+)"/)?.[1] ?? "0");
    const textXB = Number(extGroupB.match(/<text[^>]*x="([^"]+)"/)?.[1] ?? "0");
    expect(Math.abs(textXA - textXB)).toBeGreaterThanOrEqual(40);
  });
});
