import { describe, expect, it } from "vitest";
import {
  composeRackSvg,
  routeCables,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../../src/index.js";
import type { CableManagementItem, RackSpec, ResolvedPort, ViewFace } from "../../src/types.js";

function makeSolidRack(overrides: Partial<RackSpec> = {}): RackSpec {
  return {
    name: "Cabinet Entry Test Rack",
    model: "generic-42u-solid-rack",
    uTotal: 12,
    widthMm: 800,
    depthMm: 1000,
    devices: [],
    hardware: [],
    cables: [],
    ...overrides,
  };
}

function makePort(
  rack: RackSpec,
  deviceId: string,
  portId: string,
  uStart: number,
  face: ViewFace,
  dxFromPanelLeft: number,
): ResolvedPort {
  const xMm = sideChannelWidthMm(rack.widthMm) + dxFromPanelLeft;
  const yMm = uToTopYMm(rack.uTotal, uStart, 1) + U_HEIGHT_MM / 2;
  return {
    key: `${deviceId}:${portId}`,
    deviceId,
    portId,
    face,
    xMm,
    yMm,
    exitDir: "out",
  };
}

function makePortsMap(ports: readonly ResolvedPort[]): ReadonlyMap<string, ResolvedPort> {
  return new Map(ports.map((p) => [p.key, p]));
}

describe("Cabinet Cable Ingress & Egress (router/entries.ts)", () => {
  it("separates power (right) and data (left) on default generic-42u-solid-rack top/bottom entries", () => {
    const rack = makeSolidRack();
    const ports = makePortsMap([
      makePort(rack, "sw1", "eth1", 10, "rear", 120),
      makePort(rack, "pdu1", "inlet", 2, "rear", 340),
    ]);

    const res = routeCables({
      rack,
      ports,
      hardware: [],
      cables: [
        {
          id: "c-data-top",
          type: "cat6",
          from: { deviceId: "sw1", portId: "eth1" },
          to: { external: true, label: "MDF Uplink", exit: "top", connector: "rj45" },
        },
        {
          id: "c-pwr-bottom",
          type: "power-ac",
          from: { external: true, label: "20A Branch Feed", exit: "bottom", connector: "c13" },
          to: { deviceId: "pdu1", portId: "inlet" },
        },
      ],
    });

    const dataSeg = res.segments.find((s) => s.cableId === "c-data-top");
    const pwrSeg = res.segments.find((s) => s.cableId === "c-pwr-bottom");

    expect(dataSeg?.externalExit?.entryId).toBe("entry-top-data");
    expect(dataSeg?.externalExit?.flow).toBe("egress");
    expect(dataSeg?.side).toBe("left");

    expect(pwrSeg?.externalExit?.entryId).toBe("entry-bottom-power");
    expect(pwrSeg?.externalExit?.flow).toBe("ingress");
    expect(pwrSeg?.side).toBe("right");
    expect(res.diagnostics).toEqual([]);
  });

  it("spreads sibling external cables on the same edge into distinct entry X and non-overlapping badges", () => {
    const rack = makeSolidRack();
    const ports = makePortsMap([
      makePort(rack, "mix", "aes50-a", 8, "rear", 140),
      makePort(rack, "io", "d5", 11, "rear", 180),
      makePort(rack, "io", "d6", 11, "rear", 210),
    ]);

    const res = routeCables({
      rack,
      ports,
      hardware: [],
      cables: [
        {
          id: "c-stage-a",
          type: "cat6a-shielded",
          from: { deviceId: "mix", portId: "aes50-a" },
          to: { external: true, label: "Stage Box A", exit: "bottom", connector: "ethercon" },
        },
        {
          id: "c-foh",
          type: "cat6a-shielded",
          from: { deviceId: "io", portId: "d5" },
          to: { external: true, label: "FOH Console", exit: "bottom", connector: "ethercon" },
        },
        {
          id: "c-broadcast",
          type: "cat6a-shielded",
          from: { deviceId: "io", portId: "d6" },
          to: { external: true, label: "Broadcast Truck", exit: "bottom", connector: "ethercon" },
        },
      ],
    });

    const exits = res.segments.map((s) => s.externalExit).filter((e) => e !== undefined);
    expect(exits).toHaveLength(3);

    const entryXs = new Set(exits.map((e) => e.xMm));
    expect(entryXs.size).toBe(3);

    const badgeXs = exits.map((e) => e.badgeXMm as number).sort((a, b) => a - b);
    expect(badgeXs.every((x) => Number.isFinite(x))).toBe(true);
    expect((badgeXs[1] as number) - (badgeXs[0] as number)).toBeGreaterThanOrEqual(40);
    expect((badgeXs[2] as number) - (badgeXs[1] as number)).toBeGreaterThanOrEqual(40);
  });

  it("emits UNKNOWN_CABLE_ENTRY, POWER_DATA_ENTRY_MISMATCH, ENCLOSURE_ENTRY_BLOCKED, and CHANNEL_FILL_EXCEEDED", () => {
    const rack = makeSolidRack({
      enclosure: {
        topPanel: { material: "solid" },
        leftPanel: { material: "solid" },
        rightPanel: { material: "solid" },
        cableEntries: [
          {
            id: "tiny-data-top",
            edge: "top",
            side: "left",
            kind: "brush",
            purpose: "data",
            face: "both",
            areaMm2: 60,
          },
        ],
      },
    });
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 10, "rear", 120),
      makePort(rack, "sw1", "p2", 10, "rear", 140),
      makePort(rack, "sw1", "p3", 10, "rear", 160),
      makePort(rack, "pdu1", "in1", 2, "rear", 340),
    ]);

    const res = routeCables({
      rack,
      ports,
      hardware: [],
      cables: [
        {
          id: "c-unknown-entry",
          type: "cat6",
          from: { deviceId: "sw1", portId: "p1" },
          to: { external: true, label: "Bad Entry", entryId: "does-not-exist", exit: "top" },
        },
        {
          id: "c-pwr-in-data",
          type: "power-ac",
          from: { external: true, label: "Power Misrouted", entryId: "tiny-data-top" },
          to: { deviceId: "pdu1", portId: "in1" },
        },
        {
          id: "c-blocked-left",
          type: "cat6",
          from: { deviceId: "sw1", portId: "p2" },
          to: { external: true, label: "Blocked Side Exit", exit: "left" },
        },
        {
          id: "c-fill-extra",
          type: "cat6a-shielded",
          from: { deviceId: "sw1", portId: "p3" },
          to: { external: true, label: "Overfill Cable", entryId: "tiny-data-top" },
        },
      ],
    });

    expect(
      res.diagnostics.some(
        (d) =>
          d.code === "UNKNOWN_CABLE_ENTRY" &&
          d.severity === "error" &&
          d.cableId === "c-unknown-entry",
      ),
    ).toBe(true);
    expect(
      res.diagnostics.some(
        (d) =>
          d.code === "POWER_DATA_ENTRY_MISMATCH" &&
          d.severity === "warning" &&
          d.cableId === "c-pwr-in-data",
      ),
    ).toBe(true);
    expect(
      res.diagnostics.some(
        (d) =>
          d.code === "ENCLOSURE_ENTRY_BLOCKED" &&
          d.severity === "warning" &&
          d.cableId === "c-blocked-left",
      ),
    ).toBe(true);
    expect(
      res.diagnostics.some(
        (d) => d.code === "CHANNEL_FILL_EXCEEDED" && d.message.includes("tiny-data-top"),
      ),
    ).toBe(true);
  });

  it("respects explicit directionHint override and routes front port through portal to rear-only entry", () => {
    const rack = makeSolidRack();
    const hardware: CableManagementItem[] = [
      { id: "brush-6", kind: "brush-passthrough", face: "both", uStart: 6, uHeight: 1 },
    ];
    const ports = makePortsMap([makePort(rack, "ups1", "inlet", 4, "front", 320)]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-front-to-rear-entry",
          type: "power-ac",
          from: { deviceId: "ups1", portId: "inlet" },
          to: {
            external: true,
            label: "Wall Power Feed",
            entryId: "entry-bottom-power",
            directionHint: "ingress",
            connector: "c13",
          },
        },
      ],
    });

    expect(res.segments).toHaveLength(2);
    const frontLeg = res.segments.find((s) => s.face === "front");
    const rearLeg = res.segments.find((s) => s.face === "rear");
    expect(frontLeg?.portalMarkers.length).toBe(1);
    expect(rearLeg?.portalMarkers.length).toBe(1);
    expect(rearLeg?.externalExit?.entryId).toBe("entry-bottom-power");
    expect(rearLeg?.externalExit?.flow).toBe("ingress");
  });

  it("aligns externalExit coordinates with exact routed svgPathD terminals on front and rear views with monotonic non-crossing badges", () => {
    const rack = makeSolidRack({ widthMm: 800, uTotal: 12 });
    const ports = makePortsMap([
      // Internal cables sharing the same rear-left corridor to push vOffset tracks apart
      makePort(rack, "sw1", "p1", 11, "rear", 80),
      makePort(rack, "sw2", "p1", 2, "rear", 80),
      makePort(rack, "sw1", "p2", 11, "rear", 100),
      makePort(rack, "sw2", "p2", 2, "rear", 100),
      // Rear external cables (bottom & top)
      makePort(rack, "mix", "aes50-a", 8, "rear", 140),
      makePort(rack, "io", "d5", 11, "rear", 180),
      makePort(rack, "rtr", "sdi-in-2", 10, "rear", 160),
      makePort(rack, "dmx", "dmx-1", 3, "rear", 120),
      // Front external cables (top)
      makePort(rack, "fsw", "eth1", 10, "front", 100),
      makePort(rack, "fsw", "eth2", 9, "front", 140),
    ]);

    const cables: RackSpec["cables"] = [
      {
        id: "c-int-1",
        type: "cat6",
        from: { deviceId: "sw1", portId: "p1" },
        to: { deviceId: "sw2", portId: "p1" },
      },
      {
        id: "c-int-2",
        type: "cat6",
        from: { deviceId: "sw1", portId: "p2" },
        to: { deviceId: "sw2", portId: "p2" },
      },
      {
        id: "c-rear-bot-a",
        type: "cat6a-shielded",
        from: { deviceId: "mix", portId: "aes50-a" },
        to: { external: true, label: "Stage Box A", exit: "bottom", connector: "ethercon" },
      },
      {
        id: "c-rear-bot-b",
        type: "cat6a-shielded",
        from: { deviceId: "io", portId: "d5" },
        to: { external: true, label: "FOH Console", exit: "bottom", connector: "ethercon" },
      },
      {
        id: "c-rear-top-a",
        type: "sdi-12g",
        from: { deviceId: "rtr", portId: "sdi-in-2" },
        to: { external: true, label: "PTZ Cam 1", exit: "top", connector: "bnc" },
      },
      {
        id: "c-rear-top-b",
        type: "dmx",
        from: { external: true, label: "Sanctuary Truss U1", exit: "top", connector: "xlr-5" },
        to: { deviceId: "dmx", portId: "dmx-1" },
      },
      {
        id: "c-front-top-a",
        type: "cat6",
        from: { deviceId: "fsw", portId: "eth1" },
        to: { external: true, label: "Core Uplink A", exit: "top", connector: "rj45" },
      },
      {
        id: "c-front-top-b",
        type: "cat6",
        from: { deviceId: "fsw", portId: "eth2" },
        to: { external: true, label: "Core Uplink B", exit: "top", connector: "rj45" },
      },
    ];
    const rackWithCables: RackSpec = {
      ...rack,
      devices: [
        { id: "sw1", uStart: 11, uHeight: 1, face: "rear" },
        { id: "sw2", uStart: 2, uHeight: 1, face: "rear" },
        { id: "mix", uStart: 8, uHeight: 1, face: "rear" },
        { id: "io", uStart: 11, uHeight: 1, face: "rear" },
        { id: "rtr", uStart: 10, uHeight: 1, face: "rear" },
        { id: "dmx", uStart: 3, uHeight: 1, face: "rear" },
        { id: "fsw", uStart: 9, uHeight: 2, face: "front" },
      ],
      cables,
    };

    const res = routeCables({
      rack: rackWithCables,
      ports,
      hardware: [],
      cables,
    });

    const parsePathEndpoints = (d: string): { start: [number, number]; end: [number, number] } => {
      const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      return {
        start: [nums[0] as number, nums[1] as number],
        end: [nums[nums.length - 2] as number, nums[nums.length - 1] as number],
      };
    };

    const extSegments = res.segments.filter((s) => s.externalExit !== undefined);
    expect(extSegments).toHaveLength(6);

    for (const seg of extSegments) {
      const ext = seg.externalExit;
      expect(ext).toBeDefined();
      if (!ext) continue;
      const { start, end } = parsePathEndpoints(seg.svgPathD);
      const isIngress = seg.cableId === "c-rear-top-b";
      const terminal = isIngress ? start : end;
      expect(ext.xMm).toBeCloseTo(terminal[0], 1);
      expect(ext.yMm).toBeCloseTo(terminal[1], 1);
    }

    // Group by (face, edge) and confirm badgeXMm is strictly monotonic with actual terminal xMm
    for (const [face, edge] of [
      ["rear", "bottom"],
      ["rear", "top"],
      ["front", "top"],
    ] as const) {
      const group = extSegments
        .filter((s) => s.face === face && s.externalExit?.edge === edge)
        .flatMap((s) => (s.externalExit ? [s.externalExit] : []))
        .sort((a, b) => a.xMm - b.xMm);
      expect(group).toHaveLength(2);
      const firstBadgeX = group[0]?.badgeXMm;
      const secondBadgeX = group[1]?.badgeXMm;
      expect(firstBadgeX).toBeDefined();
      expect(secondBadgeX).toBeDefined();
      expect((secondBadgeX as number) > (firstBadgeX as number)).toBe(true);
    }

    // Verify rendered SVG callouts are compact and leader lines terminate on pill facing edge
    for (const view of ["side-by-side", "left"] as const) {
      const svg = composeRackSvg(rackWithCables, ports, { view, routeResult: res });
      const badgeGroups = [...svg.matchAll(/<g class="rack-external-exit"[^>]*>([\s\S]*?)<\/g>/g)];
      expect(badgeGroups.length).toBeGreaterThanOrEqual(4);
      for (const match of badgeGroups) {
        const inner = match[1] ?? "";
        const rectHeightMatch = inner.match(/<rect[^>]*height="([0-9.]+)"/);
        const fontSizeMatch = inner.match(/<text[^>]*font-size="([0-9.]+)"/);
        expect(Number(rectHeightMatch?.[1])).toBeLessThanOrEqual(9.5);
        expect(Number(fontSizeMatch?.[1])).toBeLessThanOrEqual(6);

        const lineMatch = inner.match(
          /<line[^>]*x1="(-?[0-9.]+)"[^>]*y1="(-?[0-9.]+)"[^>]*x2="(-?[0-9.]+)"[^>]*y2="(-?[0-9.]+)"/,
        );
        const textYMatch = inner.match(/<text[^>]*y="(-?[0-9.]+)"/);
        expect(lineMatch).not.toBeNull();
        // Leader line y2 must stop at pill edge, not pill center text y
        expect(Math.abs(Number(lineMatch?.[4]) - Number(textYMatch?.[1]))).toBeGreaterThanOrEqual(
          4,
        );
      }
    }
  });
});
