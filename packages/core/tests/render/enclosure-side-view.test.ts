import { describe, expect, it } from "vitest";
import { renderRack } from "../../src/index.js";
import { DeviceRegistry, resolvePorts } from "../../src/registry/index.js";
import { composeRackSvg, THEME_PALETTE } from "../../src/render/index.js";
import { rackHeightMm } from "../../src/standards.js";
import type {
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
      'data-layer="cables-av"',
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

    // CMA and rear cable loops present on side views
    expect(leftSvg).toContain('data-hw-kind="rails-cma"');
    expect(leftSvg).toContain('data-side-cable-loop="true"');
  });

  it("wires resolveRackModel and resolveDeviceMetadata through renderRack()", () => {
    const yaml = `
schemaVersion: "1.1.0"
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

    // 2x2 view centers front (W=600) in colW=1000 -> offsetX = 24 + (1000-600)/2 = 224
    const gridSvg = composeRackSvg(BASE_ENCLOSED_RACK, ports, { view: "2x2" });
    expect(gridSvg).toContain('transform="translate(224, 36)" data-rack-frame="front"');
    expect(gridSvg).toContain('transform="translate(1288, 36)" data-rack-frame="rear"');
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
schemaVersion: "1.1.0"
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
