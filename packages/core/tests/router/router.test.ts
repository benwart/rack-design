import { describe, expect, it } from "vitest";
import { createDefaultRegistry, resolvePorts } from "../../src/registry/index.js";
import { routeCables } from "../../src/router/index.js";
import {
  CABLE_DEFAULTS,
  CABLE_TYPES,
  PANEL_WIDTH_MM,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../../src/standards.js";
import type {
  CableManagementItem,
  CableSpec,
  RackSpec,
  ResolvedPort,
  RouteInput,
  RouterFn,
} from "../../src/types.js";

function makePort(
  rack: RackSpec,
  deviceId: string,
  portId: string,
  uStart: number,
  face: "front" | "rear",
  dxFromPanelLeftMm: number,
  exitDir: ResolvedPort["exitDir"] = "out",
): ResolvedPort {
  const side = sideChannelWidthMm(rack.widthMm);
  const yTop = uToTopYMm(rack.uTotal, uStart, 1);
  return {
    key: `${deviceId}:${portId}`,
    deviceId,
    portId,
    face,
    xMm: side + dxFromPanelLeftMm,
    yMm: yTop + U_HEIGHT_MM / 2,
    exitDir,
  };
}

function makePortsMap(ports: readonly ResolvedPort[]): ReadonlyMap<string, ResolvedPort> {
  return new Map(ports.map((p) => [p.key, p]));
}

function makeBaseRack(overrides: Partial<RackSpec> = {}): RackSpec {
  return {
    name: "Test Rack",
    uTotal: 24,
    widthMm: 600,
    devices: [],
    hardware: [],
    cables: [],
    ...overrides,
  };
}

function extractPathArcRadii(svgPathD: string): number[] {
  const radii: number[] = [];
  const regex = /A\s+([\d.+-]+)\s+([\d.+-]+)/g;
  for (const match of svgPathD.matchAll(regex)) {
    radii.push(Number(match[1]));
  }
  return radii;
}

describe("routeCables (2.5D rack cable channel router)", () => {
  it("conforms to RouterFn signature", () => {
    const fn: RouterFn = routeCables;
    expect(typeof fn).toBe("function");
  });

  it("routes same-plane front and rear cables cleanly with valid SVG paths", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "fd-u18", kind: "finger-duct", face: "front", uStart: 18, uHeight: 1 },
      { id: "fd-u12", kind: "finger-duct", face: "front", uStart: 12, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "eth1", 19, "front", 120),
      makePort(rack, "srv1", "nic1", 11, "front", 200),
      makePort(rack, "srv1", "psu1", 11, "rear", 400),
      makePort(rack, "pdu1", "out1", 4, "rear", PANEL_WIDTH_MM + 25),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-front",
        type: "cat6",
        from: { deviceId: "sw1", portId: "eth1" },
        to: { deviceId: "srv1", portId: "nic1" },
      },
      {
        id: "c-rear",
        type: "power-ac",
        from: { deviceId: "srv1", portId: "psu1" },
        to: { deviceId: "pdu1", portId: "out1" },
      },
    ];

    const result = routeCables({ rack, ports, hardware, cables });

    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.segments).toHaveLength(2);
    const frontSeg = result.segments.find((s) => s.cableId === "c-front");
    const rearSeg = result.segments.find((s) => s.cableId === "c-rear");
    expect(frontSeg?.face).toBe("front");
    expect(frontSeg?.category).toBe("data");
    expect(frontSeg?.portalMarkers).toEqual([]);
    expect(frontSeg?.svgPathD).toMatch(/^M\s/);
    expect(frontSeg?.svgPathD).toContain(" A ");

    expect(rearSeg?.face).toBe("rear");
    expect(rearSeg?.category).toBe("power");
    expect(rearSeg?.portalMarkers).toEqual([]);
    expect(rearSeg?.svgPathD).toMatch(/^M\s/);
  });

  it("routes cross-plane cables through a 1U brush-passthrough and emits matched front+rear PortalMarkers", () => {
    const rack = makeBaseRack({ widthMm: 600 });
    const hardware: CableManagementItem[] = [
      { id: "brush-u15", kind: "brush-passthrough", face: "both", uStart: 15, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "eth1", 18, "front", 150),
      makePort(rack, "srv1", "nic1", 10, "rear", 250),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-cross",
        type: "cat6a-utp",
        from: { deviceId: "sw1", portId: "eth1" },
        to: { deviceId: "srv1", portId: "nic1" },
      },
    ];

    const result = routeCables({ rack, ports, hardware, cables });

    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.segments).toHaveLength(2);

    const frontSeg = result.segments.find((s) => s.face === "front");
    const rearSeg = result.segments.find((s) => s.face === "rear");
    expect(frontSeg?.portalMarkers).toHaveLength(1);
    expect(rearSeg?.portalMarkers).toHaveLength(1);

    const frontMarker = frontSeg?.portalMarkers[0];
    const rearMarker = rearSeg?.portalMarkers[0];
    expect(frontMarker).toMatchObject({
      portalId: "brush-u15",
      cableId: "c-cross",
      face: "front",
      targetFace: "rear",
    });
    expect(rearMarker).toMatchObject({
      portalId: "brush-u15",
      cableId: "c-cross",
      face: "rear",
      targetFace: "front",
    });
    expect(frontMarker?.xMm).toBeCloseTo(rearMarker?.xMm ?? -1, 4);
    expect(frontMarker?.yMm).toBeCloseTo(rearMarker?.yMm ?? -1, 4);
  });

  it("allows cross-plane routing via 800mm side-channel rear cutout without a brush panel", () => {
    const rack = makeBaseRack({ widthMm: 800 });
    const ports = makePortsMap([
      makePort(rack, "sw1", "eth1", 18, "front", 100),
      makePort(rack, "srv1", "nic1", 10, "rear", 120),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-800-cross",
        type: "cat6",
        from: { deviceId: "sw1", portId: "eth1" },
        to: { deviceId: "srv1", portId: "nic1" },
      },
    ];

    const result = routeCables({ rack, ports, hardware: [], cables });

    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.segments).toHaveLength(2);
    expect(result.segments[0]?.portalMarkers).toHaveLength(1);
    expect(result.segments[1]?.portalMarkers).toHaveLength(1);
  });

  it("emits MISSING_PASSTHROUGH_PORTAL diagnostic when a 600mm cross-plane cable has no portal", () => {
    const rack = makeBaseRack({ widthMm: 600 });
    const ports = makePortsMap([
      makePort(rack, "sw1", "eth1", 18, "front", 150),
      makePort(rack, "srv1", "nic1", 10, "rear", 250),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-no-portal",
        type: "cat6",
        from: { deviceId: "sw1", portId: "eth1" },
        to: { deviceId: "srv1", portId: "nic1" },
        line: 12,
        column: 3,
      },
    ];

    const result = routeCables({ rack, ports, hardware: [], cables });

    expect(result.segments).toHaveLength(0);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        code: "MISSING_PASSTHROUGH_PORTAL",
        cableId: "c-no-portal",
        line: 12,
        column: 3,
      }),
    );
  });

  it("emits MISSING_PORT diagnostic for unresolved port references without crashing", () => {
    const rack = makeBaseRack();
    const ports = makePortsMap([makePort(rack, "sw1", "eth1", 18, "front", 100)]);
    const cables: CableSpec[] = [
      {
        id: "c-bad-port",
        type: "cat6",
        from: { deviceId: "sw1", portId: "eth1" },
        to: { deviceId: "missing-dev", portId: "eth99" },
      },
    ];

    const result = routeCables({ rack, ports, hardware: [], cables });

    expect(result.segments).toHaveLength(0);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        severity: "error",
        code: "MISSING_PORT",
        cableId: "c-bad-port",
      }),
    );
  });

  it("biases power cables toward the pdu-0u side and data/av cables toward the opposite vertical channel", () => {
    const rack = makeBaseRack({ widthMm: 800 });
    const hardware: CableManagementItem[] = [
      { id: "pdu-right", kind: "pdu-0u", face: "rear", side: "right" },
    ];
    const ports = makePortsMap([
      makePort(rack, "srv1", "psu1", 20, "rear", 240),
      makePort(rack, "srv2", "psu1", 6, "rear", 240),
      makePort(rack, "srv1", "nic1", 20, "rear", 240),
      makePort(rack, "srv2", "nic1", 6, "rear", 240),
      makePort(rack, "srv1", "hdmi1", 20, "rear", 240),
      makePort(rack, "srv2", "hdmi1", 6, "rear", 240),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-pwr",
        type: "power-ac",
        from: { deviceId: "srv1", portId: "psu1" },
        to: { deviceId: "srv2", portId: "psu1" },
      },
      {
        id: "c-data",
        type: "cat6",
        from: { deviceId: "srv1", portId: "nic1" },
        to: { deviceId: "srv2", portId: "nic1" },
      },
      {
        id: "c-av",
        type: "hdmi",
        from: { deviceId: "srv1", portId: "hdmi1" },
        to: { deviceId: "srv2", portId: "hdmi1" },
      },
    ];

    const result = routeCables({ rack, ports, hardware, cables });
    const rightChannelFill = result.channelFills.find(
      (f) => f.side === "right" && f.face === "rear",
    );
    const leftChannelFill = result.channelFills.find((f) => f.side === "left" && f.face === "rear");

    expect(rightChannelFill?.cableCount).toBe(1); // power-ac
    expect(leftChannelFill?.cableCount).toBe(2); // cat6 + hdmi
  });

  it("separates parallel cables into distinct lanes and tightens spacing at velcro/zip-tie pinch points", () => {
    const rack = makeBaseRack({ widthMm: 800 });
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 20, "front", 100),
      makePort(rack, "srv1", "p1", 6, "front", 100),
      makePort(rack, "sw1", "p2", 20, "front", 140),
      makePort(rack, "srv1", "p2", 6, "front", 140),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-1",
        type: "cat6",
        from: { deviceId: "sw1", portId: "p1" },
        to: { deviceId: "srv1", portId: "p1" },
      },
      {
        id: "c-2",
        type: "cat6",
        from: { deviceId: "sw1", portId: "p2" },
        to: { deviceId: "srv1", portId: "p2" },
      },
    ];

    const unpinched = routeCables({ rack, ports, hardware: [], cables });
    const pinched = routeCables({
      rack,
      ports,
      hardware: [{ id: "tie-left", kind: "velcro", face: "front", side: "left" }],
      cables,
    });

    const extractMinX = (d: string): number => {
      const xs: number[] = [];
      for (const m of d.matchAll(/[ML]\s+([\d.+-]+)\s+([\d.+-]+)/g)) {
        xs.push(Number(m[1]));
      }
      return Math.min(...xs);
    };

    const unpinchedX1 = extractMinX(unpinched.segments[0]?.svgPathD ?? "");
    const unpinchedX2 = extractMinX(unpinched.segments[1]?.svgPathD ?? "");
    const pinchedX1 = extractMinX(pinched.segments[0]?.svgPathD ?? "");
    const pinchedX2 = extractMinX(pinched.segments[1]?.svgPathD ?? "");

    const unpinchedDelta = Math.abs(unpinchedX1 - unpinchedX2);
    const pinchedDelta = Math.abs(pinchedX1 - pinchedX2);

    expect(unpinchedDelta).toBeGreaterThan(0);
    expect(pinchedDelta).toBeGreaterThan(0);
    expect(pinchedDelta).toBeLessThan(unpinchedDelta);
  });

  it("handles all 14 CableType defaults and applies dynamic bend radius when onCma or rails-cma is active", () => {
    const rack = makeBaseRack({ uTotal: 42, widthMm: 800 });
    const portsList: ResolvedPort[] = [];
    const cables: CableSpec[] = [];

    CABLE_TYPES.forEach((cableType, idx) => {
      const fromU = 40 - idx;
      const toU = 2 + idx;
      portsList.push(
        makePort(rack, `dev-a-${idx}`, "p1", fromU, "front", 120 + (idx % 4) * 40),
        makePort(rack, `dev-b-${idx}`, "p1", toU, "front", 200 + (idx % 4) * 40),
      );
      cables.push({
        id: `c-${cableType}`,
        type: cableType,
        from: { deviceId: `dev-a-${idx}`, portId: "p1" },
        to: { deviceId: `dev-b-${idx}`, portId: "p1" },
      });
    });

    const allResult = routeCables({
      rack,
      ports: makePortsMap(portsList),
      hardware: [],
      cables,
    });

    expect(allResult.segments).toHaveLength(CABLE_TYPES.length);
    for (const seg of allResult.segments) {
      expect(seg.svgPathD).not.toMatch(/NaN|Infinity/);
      const type = seg.cableId.replace(/^c-/, "") as keyof typeof CABLE_DEFAULTS;
      expect(seg.odMm).toBe(CABLE_DEFAULTS[type].odMm);
      expect(seg.color).toBe(CABLE_DEFAULTS[type].defaultColor);
    }

    // CMA test: cat6 (OD 6 mm, static R=24 mm, dynamic 8x = 48 mm)
    const cmaPorts = makePortsMap([
      makePort(rack, "srv", "p1", 30, "rear", 200),
      makePort(rack, "sw", "p1", 10, "rear", 200),
    ]);
    const staticRun = routeCables({
      rack,
      ports: cmaPorts,
      hardware: [],
      cables: [
        {
          id: "c-static",
          type: "cat6",
          from: { deviceId: "srv", portId: "p1" },
          to: { deviceId: "sw", portId: "p1" },
        },
      ],
    });
    const cmaFlagRun = routeCables({
      rack,
      ports: cmaPorts,
      hardware: [],
      cables: [
        {
          id: "c-cma",
          type: "cat6",
          onCma: true,
          from: { deviceId: "srv", portId: "p1" },
          to: { deviceId: "sw", portId: "p1" },
        },
      ],
    });
    const railsCmaRun = routeCables({
      rack,
      ports: cmaPorts,
      hardware: [{ id: "cma-u30", kind: "rails-cma", face: "rear", uStart: 30, uHeight: 1 }],
      cables: [
        {
          id: "c-rails",
          type: "cat6",
          from: { deviceId: "srv", portId: "p1" },
          to: { deviceId: "sw", portId: "p1" },
        },
      ],
    });

    const maxStaticR = Math.max(...extractPathArcRadii(staticRun.segments[0]?.svgPathD ?? ""));
    const maxCmaFlagR = Math.max(...extractPathArcRadii(cmaFlagRun.segments[0]?.svgPathD ?? ""));
    const maxRailsCmaR = Math.max(...extractPathArcRadii(railsCmaRun.segments[0]?.svgPathD ?? ""));

    expect(maxStaticR).toBe(24);
    expect(maxCmaFlagR).toBe(48);
    expect(maxRailsCmaR).toBe(48);
  });

  it("emits CHANNEL_FILL_EXCEEDED warning when a channel exceeds 40% TIA-569 fill", () => {
    const rack = makeBaseRack({ widthMm: 600 });
    const hardware: CableManagementItem[] = [
      { id: "vduct-left", kind: "vertical-duct", face: "front", side: "left", areaMm2: 500 },
    ];
    const portsList: ResolvedPort[] = [];
    const cables: CableSpec[] = [];
    // 6 cables of cat6a-utp (OD 8mm => 50.27 mm2 each => 301.6 mm2 / 500 mm2 = 60.3% > 40%)
    for (let i = 0; i < 6; i++) {
      portsList.push(
        makePort(rack, "sw", `p${i}`, 20, "front", 50 + i * 20),
        makePort(rack, "srv", `p${i}`, 5, "front", 50 + i * 20),
      );
      cables.push({
        id: `c-${i}`,
        type: "cat6a-utp",
        from: { deviceId: "sw", portId: `p${i}` },
        to: { deviceId: "srv", portId: `p${i}` },
      });
    }

    const result = routeCables({
      rack,
      ports: makePortsMap(portsList),
      hardware,
      cables,
    });

    const leftFill = result.channelFills.find((c) => c.channelId === "vduct-left");
    expect(leftFill?.exceedsWarning).toBe(true);
    expect(leftFill?.fillRatio).toBeGreaterThan(0.4);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        severity: "warning",
        code: "CHANNEL_FILL_EXCEEDED",
      }),
    );
  });

  it("produces strictly deterministic output with zero NaN or Infinity coordinates", () => {
    const rack = makeBaseRack({ widthMm: 800 });
    const hardware: CableManagementItem[] = [
      { id: "brush-1", kind: "brush-passthrough", face: "both", uStart: 12, uHeight: 1 },
      { id: "fd-1", kind: "finger-duct", face: "front", uStart: 18, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 19, "front", 100),
      makePort(rack, "srv1", "p1", 8, "rear", 200),
      makePort(rack, "sw1", "p2", 19, "front", 140),
      makePort(rack, "srv1", "p2", 8, "front", 260),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-1",
        type: "fiber-om3-om4",
        from: { deviceId: "sw1", portId: "p1" },
        to: { deviceId: "srv1", portId: "p1" },
      },
      {
        id: "c-2",
        type: "dac-twinax",
        from: { deviceId: "sw1", portId: "p2" },
        to: { deviceId: "srv1", portId: "p2" },
      },
    ];

    const input: RouteInput = { rack, ports, hardware, cables };
    const run1 = routeCables(input);
    const run2 = routeCables(input);

    expect(run1).toEqual(run2);
    for (const seg of run1.segments) {
      expect(seg.svgPathD).not.toMatch(/NaN|Infinity/);
      for (const m of seg.portalMarkers) {
        expect(Number.isFinite(m.xMm)).toBe(true);
        expect(Number.isFinite(m.yMm)).toBe(true);
      }
    }
  });

  it("honors explicit viaPassthroughId and reports MISSING_PASSTHROUGH_PORTAL when unknown", () => {
    const rack = makeBaseRack({ widthMm: 600 });
    const hardware: CableManagementItem[] = [
      { id: "brush-top", kind: "brush-passthrough", face: "both", uStart: 20, uHeight: 1 },
      { id: "brush-bot", kind: "brush-passthrough", face: "both", uStart: 5, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 19, "front", 150),
      makePort(rack, "srv1", "p1", 18, "rear", 150),
    ]);

    const explicit = routeCables({
      rack,
      ports,
      hardware,
      cables: [
        {
          id: "c-explicit",
          type: "cat6",
          viaPassthroughId: "brush-bot",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });
    expect(explicit.segments).toHaveLength(2);
    expect(explicit.segments[0]?.portalMarkers[0]?.portalId).toBe("brush-bot");

    const unknown = routeCables({
      rack,
      ports,
      hardware,
      cables: [
        {
          id: "c-unknown-portal",
          type: "cat6",
          viaPassthroughId: "brush-does-not-exist",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });
    expect(unknown.segments).toHaveLength(0);
    expect(unknown.diagnostics).toContainEqual(
      expect.objectContaining({
        code: "MISSING_PASSTHROUGH_PORTAL",
        cableId: "c-unknown-portal",
      }),
    );
  });

  it("flips power/data side bias when pdu-0u is mounted on the left", () => {
    const rack = makeBaseRack({ widthMm: 800 });
    const hardware: CableManagementItem[] = [
      { id: "pdu-left", kind: "pdu-0u", face: "rear", side: "left" },
    ];
    const ports = makePortsMap([
      makePort(rack, "srv1", "psu1", 20, "rear", 240),
      makePort(rack, "srv2", "psu1", 6, "rear", 240),
      makePort(rack, "srv1", "nic1", 20, "rear", 240),
      makePort(rack, "srv2", "nic1", 6, "rear", 240),
    ]);
    const result = routeCables({
      rack,
      ports,
      hardware,
      cables: [
        {
          id: "c-pwr",
          type: "power-ac",
          from: { deviceId: "srv1", portId: "psu1" },
          to: { deviceId: "srv2", portId: "psu1" },
        },
        {
          id: "c-data",
          type: "cat6",
          from: { deviceId: "srv1", portId: "nic1" },
          to: { deviceId: "srv2", portId: "nic1" },
        },
      ],
    });

    const leftFill = result.channelFills.find((f) => f.side === "left" && f.face === "rear");
    const rightFill = result.channelFills.find((f) => f.side === "right" && f.face === "rear");
    expect(leftFill?.cableCount).toBe(1);
    expect(rightFill?.cableCount).toBe(1);
  });

  it("respects connector bootClearanceMm on directional port exit stubs and routes same-U cables horizontally", () => {
    const rack = makeBaseRack({ widthMm: 800 });
    const hardware: CableManagementItem[] = [
      { id: "dring-u15", kind: "d-ring", face: "front", uStart: 15, uHeight: 1 },
    ];
    const p1 = makePort(rack, "sw1", "p1", 16, "front", 100, "down");
    const p2 = makePort(rack, "sw1", "p2", 16, "front", 320, "down");
    const result = routeCables({
      rack,
      ports: makePortsMap([p1, p2]),
      hardware,
      cables: [
        {
          id: "c-patch",
          type: "cat6",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "sw1", portId: "p2" },
        },
      ],
    });

    expect(result.segments).toHaveLength(1);
    expect(result.channelFills.find((f) => f.channelId === "dring-u15")?.cableCount).toBe(1);
    expect(result.channelFills.some((f) => f.side !== undefined)).toBe(false);
    expect(result.segments[0]?.svgPathD).toMatch(/^M\s/);
  });

  it("emits BEND_RADIUS_VIOLATION and clamps arcs for stiff cables in tight spans", () => {
    const rack = makeBaseRack({ widthMm: 600 });
    const ports = makePortsMap([
      makePort(rack, "kvm", "vga1", 12, "rear", 100),
      makePort(rack, "srv", "vga1", 12, "rear", 130),
    ]);
    const result = routeCables({
      rack,
      ports,
      hardware: [],
      cables: [
        {
          id: "c-vga-tight",
          type: "vga", // minBendRadiusMm = 75 mm, horizontal span = 30 mm
          from: { deviceId: "kvm", portId: "vga1" },
          to: { deviceId: "srv", portId: "vga1" },
        },
      ],
    });

    expect(result.segments).toHaveLength(1);
    expect(result.segments[0]?.svgPathD).not.toMatch(/NaN|Infinity/);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({
        severity: "warning",
        code: "BEND_RADIUS_VIOLATION",
        cableId: "c-vga-tight",
      }),
    );
  });

  it("routes short nearly-aligned vertical patches as smooth S-curves without bend-radius warnings", () => {
    const rack = makeBaseRack({ uTotal: 12, widthMm: 800 });
    const hardware: CableManagementItem[] = [
      { id: "duct-9", kind: "finger-duct", face: "front", uStart: 9, uHeight: 1 },
    ];
    const pFrom = makePort(rack, "patch-1", "p1", 12, "front", 42);
    const pTo = makePort(rack, "sw-1", "eth1", 10, "front", 56);
    const result = routeCables({
      rack,
      ports: makePortsMap([pFrom, pTo]),
      hardware,
      cables: [
        {
          id: "c-patch-1",
          type: "cat6",
          from: { deviceId: "patch-1", portId: "p1" },
          to: { deviceId: "sw-1", portId: "eth1" },
        },
      ],
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.segments).toHaveLength(1);
    const d = result.segments[0]?.svgPathD ?? "";
    expect(d).toContain(" C ");
    const startMatch = d.match(/^M\s+([\d.+-]+)\s+([\d.+-]+)/);
    const endMatch = d.match(/([\d.+-]+)\s+([\d.+-]+)$/);
    expect(Number(startMatch?.[1])).toBeCloseTo(pFrom.xMm, 2);
    expect(Number(startMatch?.[2])).toBeCloseTo(pFrom.yMm, 2);
    expect(Number(endMatch?.[1])).toBeCloseTo(pTo.xMm, 2);
    expect(Number(endMatch?.[2])).toBeCloseTo(pTo.yMm, 2);
  });

  it("routes adjacent-U wide-horizontal cables across the intermediate seam without bend-radius warnings", () => {
    const rack = makeBaseRack({ uTotal: 8, widthMm: 800 });
    const pFrom = makePort(rack, "pdu", "out1", 3, "rear", 64);
    const pTo = makePort(rack, "srv", "psu1", 2, "rear", 386);
    const result = routeCables({
      rack,
      ports: makePortsMap([pFrom, pTo]),
      hardware: [{ id: "pdu-0u", kind: "pdu-0u", face: "rear", side: "right" }],
      cables: [
        {
          id: "c-pwr",
          type: "power-ac",
          from: { deviceId: "pdu", portId: "out1" },
          to: { deviceId: "srv", portId: "psu1" },
        },
      ],
    });

    expect(result.diagnostics).toEqual([]);
    expect(result.segments).toHaveLength(1);
  });

  it("aligns brush-passthrough portal X to the port X so adjacent switch-to-brush cables route cleanly", () => {
    const rack = makeBaseRack({ uTotal: 12, widthMm: 800 });
    const hardware: CableManagementItem[] = [
      { id: "brush-11", kind: "brush-passthrough", face: "both", uStart: 11, uHeight: 1 },
      { id: "duct-9", kind: "finger-duct", face: "front", uStart: 9, uHeight: 1 },
    ];
    const pFrom = makePort(rack, "sw-core", "eth3", 10, "front", 88);
    const pTo = makePort(rack, "srv-app", "nic1", 6, "rear", 110);
    const result = routeCables({
      rack,
      ports: makePortsMap([pFrom, pTo]),
      hardware,
      cables: [
        {
          id: "c-app-nic1",
          type: "cat6a-shielded",
          from: { deviceId: "sw-core", portId: "eth3" },
          to: { deviceId: "srv-app", portId: "nic1" },
          viaPassthroughId: "brush-11",
          onCma: true,
        },
      ],
    });

    expect(result.diagnostics).toEqual([]);
    const frontSeg = result.segments.find((s) => s.face === "front");
    expect(frontSeg?.portalMarkers[0]?.xMm).toBeCloseTo(pFrom.xMm, 2);
  });

  it("packs multiple cables sharing a brush-passthrough tightly without overlapping 11mm portal grommets", () => {
    const rack = makeBaseRack({ uTotal: 12, widthMm: 800 });
    const hardware: CableManagementItem[] = [
      {
        id: "brush-8",
        kind: "brush-passthrough",
        face: "both",
        uStart: 8,
        uHeight: 1,
        areaMm2: 2400,
      },
    ];
    const p1 = makePort(rack, "sw-core", "eth1", 10, "front", 80);
    const p2 = makePort(rack, "sw-core", "eth2", 10, "front", 84);
    const p3 = makePort(rack, "sw-core", "eth3", 10, "front", 88);
    const r1 = makePort(rack, "srv-1", "nic1", 4, "rear", 80);
    const r2 = makePort(rack, "srv-1", "nic2", 4, "rear", 110);
    const r3 = makePort(rack, "srv-1", "nic3", 4, "rear", 140);

    const result = routeCables({
      rack,
      ports: makePortsMap([p1, p2, p3, r1, r2, r3]),
      hardware,
      cables: [
        {
          id: "c1",
          type: "cat6",
          from: { deviceId: "sw-core", portId: "eth1" },
          to: { deviceId: "srv-1", portId: "nic1" },
          viaPassthroughId: "brush-8",
        },
        {
          id: "c2",
          type: "cat6",
          from: { deviceId: "sw-core", portId: "eth2" },
          to: { deviceId: "srv-1", portId: "nic2" },
          viaPassthroughId: "brush-8",
        },
        {
          id: "c3",
          type: "cat6",
          from: { deviceId: "sw-core", portId: "eth3" },
          to: { deviceId: "srv-1", portId: "nic3" },
          viaPassthroughId: "brush-8",
        },
      ],
    });

    const frontXs = result.segments
      .filter((s) => s.face === "front")
      .map((s) => s.portalMarkers[0]?.xMm ?? 0)
      .sort((a, b) => a - b);
    expect(frontXs).toHaveLength(3);
    // Adjacent compact 11mm portal grommets have >= 14mm center-to-center spacing (zero overlap)
    expect((frontXs[1] ?? 0) - (frontXs[0] ?? 0)).toBeGreaterThanOrEqual(13.99);
    expect((frontXs[2] ?? 0) - (frontXs[1] ?? 0)).toBeGreaterThanOrEqual(13.99);
    // Tightly packed: total spread for 3 cables <= 36mm (not huge 80mm+ callout pills)
    expect((frontXs[2] ?? 0) - (frontXs[0] ?? 0)).toBeLessThanOrEqual(36);
  });

  it("routes AC power cables from a 0U port-bearing PDU to rear device PSUs with zero errors", () => {
    const registry = createDefaultRegistry();
    const rack: RackSpec = {
      uTotal: 24,
      widthMm: 800,
      devices: [
        {
          id: "srv-1",
          slug: "generic-server-1u",
          uStart: 12,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
        },
        {
          id: "srv-2",
          slug: "generic-server-1u",
          uStart: 8,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
        },
      ],
      hardware: [
        {
          id: "pdu-right",
          kind: "pdu-0u",
          slug: "generic-pdu-0u-24p",
          face: "rear",
          side: "right",
        },
      ],
      cables: [
        {
          id: "c-pwr-1",
          type: "power-ac",
          from: { deviceId: "pdu-right", portId: "out1" },
          to: { deviceId: "srv-1", portId: "psu1" },
        },
        {
          id: "c-pwr-2",
          type: "power-ac",
          from: { deviceId: "pdu-right", portId: "out2" },
          to: { deviceId: "srv-2", portId: "psu1" },
        },
      ],
    };

    const ports = resolvePorts(rack, registry);
    expect(ports.get("pdu-right:out1")).toBeDefined();
    expect(ports.get("pdu-right:out2")).toBeDefined();

    const result = routeCables({
      rack,
      ports,
      hardware: rack.hardware,
      cables: rack.cables,
      resolveDeviceMetadata: (slug) => registry.getMetadata(slug),
      resolveZeroUPdu: (slug) => registry.getZeroUPdu(slug),
    });

    expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(result.segments).toHaveLength(2);
    for (const seg of result.segments) {
      expect(seg.face).toBe("rear");
      expect(seg.svgPathD).not.toMatch(/NaN|Infinity/);
    }
  });

  it("snaps in-rack standard cables to commercial metric/imperial ladders and computes service loops", () => {
    const rack = makeBaseRack({ widthMm: 600, cableLengthUnit: "metric" });
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 10, "front", 120),
      makePort(rack, "pp1", "p1", 11, "front", 120),
    ]);
    const cables: CableSpec[] = [
      {
        id: "c-snap",
        type: "cat6",
        from: { deviceId: "sw1", portId: "p1" },
        to: { deviceId: "pp1", portId: "p1" },
      },
    ];

    const metricRes = routeCables({ rack, ports, hardware: [], cables });
    const metricSummary = metricRes.cableSummaries?.[0];
    expect(metricSummary).toBeDefined();
    expect(metricSummary?.routedLengthMm).toBeGreaterThan(0);
    expect(metricSummary?.serviceLoopMm).toBe(75);
    expect(metricSummary?.purchasedLengthMm).toBe(150);
    expect(metricSummary?.lengthMode).toBe("standard");

    const imperialRes = routeCables({
      rack: makeBaseRack({ widthMm: 600, cableLengthUnit: "imperial" }),
      ports,
      hardware: [],
      cables,
    });
    expect(imperialRes.cableSummaries?.[0]?.purchasedLengthMm).toBe(152);
  });

  it("emits CABLE_LENGTH_TOO_SHORT, SERVICE_LOOP_INSUFFICIENT, EXCESS_SLACK_UNMANAGED, SLACK_BEND_RADIUS_VIOLATION, ZIP_TIE_ON_SENSITIVE_CABLE, and MISSING_VELCRO_SUPPORT", () => {
    const rack = makeBaseRack({ widthMm: 600 });
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 20, "front", 120),
      makePort(rack, "srv1", "p1", 2, "front", 120),
      makePort(rack, "sw1", "p2", 12, "front", 140),
      makePort(rack, "srv1", "p2", 10, "front", 140),
    ]);

    // 1. Too short
    const shortRes = routeCables({
      rack,
      ports,
      hardware: [],
      cables: [
        {
          id: "c-short",
          type: "cat6",
          lengthMm: 100,
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });
    expect(
      shortRes.diagnostics.some(
        (d) => d.code === "CABLE_LENGTH_TOO_SHORT" && d.severity === "error",
      ),
    ).toBe(true);

    // 2. Service loop insufficient (long enough to reach, but less than 300mm field loop)
    const exactRouted = shortRes.cableSummaries?.[0]?.routedLengthMm ?? 900;
    const tightLoopRes = routeCables({
      rack,
      ports,
      hardware: [],
      cables: [
        {
          id: "c-tight-loop",
          type: "cat6",
          termination: "field",
          lengthMm: Math.ceil(exactRouted + 50),
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });
    expect(tightLoopRes.diagnostics.some((d) => d.code === "SERVICE_LOOP_INSUFFICIENT")).toBe(true);

    // 3. Excess slack unmanaged + missing velcro support (no slack manager or velcro on front)
    const unmanagedRes = routeCables({
      rack,
      ports,
      hardware: [],
      cables: [
        {
          id: "c-excess",
          type: "cat6",
          lengthMm: 5000,
          from: { deviceId: "sw1", portId: "p2" },
          to: { deviceId: "srv1", portId: "p2" },
        },
      ],
    });
    expect(unmanagedRes.diagnostics.some((d) => d.code === "EXCESS_SLACK_UNMANAGED")).toBe(true);
    expect(unmanagedRes.diagnostics.some((d) => d.code === "MISSING_VELCRO_SUPPORT")).toBe(true);

    // 4. Slack bend radius violation + zip-tie on sensitive cable + multi-pass fill
    const narrowSpoolAndZip = routeCables({
      rack,
      ports,
      hardware: [
        {
          id: "vduct-l",
          kind: "vertical-duct",
          face: "front",
          side: "left",
          widthMm: 40,
          areaMm2: 1200,
        },
        { id: "zt-1", kind: "zip-tie", face: "front", side: "left" },
      ],
      cables: [
        {
          id: "c-sdi-excess",
          type: "sdi-12g",
          lengthMm: 5000,
          slackHardwareId: "vduct-l",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });
    expect(
      narrowSpoolAndZip.diagnostics.some((d) => d.code === "SLACK_BEND_RADIUS_VIOLATION"),
    ).toBe(true);
    expect(narrowSpoolAndZip.diagnostics.some((d) => d.code === "ZIP_TIE_ON_SENSITIVE_CABLE")).toBe(
      true,
    );
    expect(narrowSpoolAndZip.segments[0]?.slackLoop?.hardwareId).toBe("vduct-l");
    const vductFill = narrowSpoolAndZip.channelFills.find((f) => f.channelId === "vduct-l");
    expect(vductFill?.cableCount).toBe(1);
    expect(vductFill?.usedAreaMm2).toBeGreaterThan(200);
  });

  it("routes external off-rack cables to the specified exit edge and emits externalExit metadata", () => {
    const rack = makeBaseRack({ widthMm: 800 });
    const ports = makePortsMap([
      makePort(rack, "mix", "aes50-a", 12, "rear", 200),
      makePort(rack, "sw", "sdi1", 18, "rear", 160),
    ]);

    const res = routeCables({
      rack,
      ports,
      hardware: [{ id: "velcro-r", kind: "velcro", face: "rear", side: "left" }],
      cables: [
        {
          id: "c-ext-bottom",
          type: "cat6a-shielded",
          from: { deviceId: "mix", portId: "aes50-a" },
          to: { external: true, label: "Stage Box A", exit: "bottom", connector: "ethercon" },
          lengthMm: 30_000,
        },
        {
          id: "c-ext-top",
          type: "sdi-12g",
          from: { external: true, label: "PTZ Cam 1", exit: "top", connector: "bnc" },
          to: { deviceId: "sw", portId: "sdi1" },
          lengthMm: 25_000,
        },
      ],
    });

    expect(res.segments).toHaveLength(2);
    const botSeg = res.segments.find((s) => s.cableId === "c-ext-bottom");
    const topSeg = res.segments.find((s) => s.cableId === "c-ext-top");
    expect(botSeg?.externalExit).toMatchObject({ edge: "bottom", label: "Stage Box A" });
    expect(topSeg?.externalExit).toMatchObject({ edge: "top", label: "PTZ Cam 1" });
    expect(topSeg?.externalExit?.yMm).toBe(0);
    expect(res.cableSummaries?.find((s) => s.cableId === "c-ext-bottom")?.isExternal).toBe(true);
    expect(res.cableSummaries?.find((s) => s.cableId === "c-ext-bottom")?.lengthMode).toBe(
      "custom",
    );
  });
});
