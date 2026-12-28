import { describe, expect, it } from "vitest";
import { routeCables, sideChannelWidthMm, U_HEIGHT_MM, uToTopYMm } from "../../src/index.js";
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
});
