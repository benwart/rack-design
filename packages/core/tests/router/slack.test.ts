import { describe, expect, it } from "vitest";
import {
  MAX_VISIBLE_LACING_FOLDS,
  MAX_VISIBLE_SLACK_TURNS,
  PANEL_WIDTH_MM,
  routeCables,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../../src/index.js";
import type { CableManagementItem, RackSpec, ResolvedPort, ViewFace } from "../../src/types.js";

function makeBaseRack(overrides: Partial<RackSpec> = {}): RackSpec {
  return {
    name: "Slack Test Rack",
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

describe("Professional Slack Routing (router/slack.ts)", () => {
  it("never emits slackLoop for in-rack lengthMode: custom cables", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "v-l", kind: "velcro", face: "front", side: "left" },
      { id: "sp-1", kind: "slack-spool", face: "front", side: "left", uStart: 6, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 10, "front", 120),
      makePort(rack, "srv1", "p1", 9, "front", 120),
    ]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-custom",
          type: "cat6",
          lengthMm: 3000,
          lengthMode: "custom",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });

    expect(res.segments[0]?.slackLoop).toBeUndefined();
    expect(res.diagnostics.some((d) => d.code === "EXCESS_SLACK_UNMANAGED")).toBe(false);
  });

  it("reports excessSlackMm === 0 and emits zero slackLoop or EXCESS_SLACK_UNMANAGED on external building runs (35m, 45m)", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "lacing-1", kind: "lacing-bar", face: "rear", uStart: 1, uHeight: 1 },
      { id: "v-l", kind: "velcro", face: "rear", side: "left" },
    ];
    const ports = makePortsMap([
      makePort(rack, "rtr", "sdi-1", 10, "rear", 120),
      makePort(rack, "mix", "aes-1", 6, "rear", 160),
    ]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-ext-35m",
          type: "sdi-12g",
          lengthMm: 35_000,
          lengthMode: "custom",
          termination: "field",
          from: { deviceId: "rtr", portId: "sdi-1" },
          to: { external: true, label: "PTZ Cam 1", exit: "top", connector: "bnc" },
        },
        {
          id: "c-ext-45m",
          type: "cat6a-shielded",
          lengthMm: 45_000,
          lengthMode: "custom",
          termination: "field",
          from: { deviceId: "mix", portId: "aes-1" },
          to: { external: true, label: "Stage Box A", exit: "bottom", connector: "ethercon" },
        },
      ],
    });

    expect(res.diagnostics.some((d) => d.code === "EXCESS_SLACK_UNMANAGED")).toBe(false);
    for (const seg of res.segments) {
      expect(seg.slackLoop).toBeUndefined();
      expect(seg.excessSlackMm).toBe(0);
    }
    for (const summary of res.cableSummaries ?? []) {
      expect(summary.excessSlackMm).toBe(0);
    }
  });

  it("routes velcro-secured vertical-hairpin for external run with explicit inRackSlackMm: 800 without inflating to 35m", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "v-l", kind: "velcro", face: "rear", side: "left" },
    ];
    const ports = makePortsMap([makePort(rack, "rtr", "sdi-1", 10, "rear", 120)]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-ext-loop",
          type: "sdi-12g",
          lengthMm: 35_000,
          lengthMode: "custom",
          termination: "field",
          inRackSlackMm: 800,
          from: { deviceId: "rtr", portId: "sdi-1" },
          to: { external: true, label: "PTZ Cam 1", exit: "top", connector: "bnc" },
        },
      ],
    });

    const seg = res.segments[0];
    expect(seg?.excessSlackMm).toBe(800);
    expect(seg?.slackLoop?.method).toBe("vertical-hairpin");
    expect(seg?.slackLoop?.slackMm).toBe(800);
    expect(seg?.slackLoop?.svgPathD).toBeUndefined();
    expect(seg?.slackLoop?.visibleTurns).toBe(1);
    expect((res.bundleTies ?? []).some((t) => t.cableIds.includes("c-ext-loop"))).toBe(true);
  });

  it("routes vertical-hairpin by default for standard in-rack cables with excessSlackMm >= 250 and velcro support", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "v-l", kind: "velcro", face: "front", side: "left" },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 10, "front", 120),
      makePort(rack, "srv1", "p1", 8, "front", 120),
    ]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-std-hairpin",
          type: "cat6",
          lengthMm: 1500,
          lengthMode: "standard",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });

    const seg = res.segments[0];
    expect(seg?.slackLoop?.method).toBe("vertical-hairpin");
    expect(seg?.slackLoop?.svgPathD).toBeUndefined();
    expect(seg?.slackLoop?.visibleTurns).toBe(1);
    expect((res.bundleTies ?? []).some((t) => t.cableIds.includes("c-std-hairpin"))).toBe(true);
  });

  it("routes spool-racetrack with distinct slotIndex and non-identical paths for multiple cables on a shared slack-spool", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "sp-front", kind: "slack-spool", face: "front", side: "left", uStart: 6, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 10, "front", 100),
      makePort(rack, "srv1", "p1", 9, "front", 100),
      makePort(rack, "sw1", "p2", 10, "front", 130),
      makePort(rack, "srv1", "p2", 9, "front", 130),
    ]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-sp-b",
          type: "cat6",
          lengthMm: 2000,
          lengthMode: "standard",
          slackHardwareId: "sp-front",
          from: { deviceId: "sw1", portId: "p2" },
          to: { deviceId: "srv1", portId: "p2" },
        },
        {
          id: "c-sp-a",
          type: "cat6",
          lengthMm: 2000,
          lengthMode: "standard",
          slackHardwareId: "sp-front",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });

    const segA = res.segments.find((s) => s.cableId === "c-sp-a");
    const segB = res.segments.find((s) => s.cableId === "c-sp-b");
    expect(segA?.slackLoop?.method).toBe("spool-racetrack");
    expect(segB?.slackLoop?.method).toBe("spool-racetrack");
    expect(segA?.slackLoop?.slotIndex).toBe(0);
    expect(segB?.slackLoop?.slotIndex).toBe(1);
    expect(segA?.slackLoop?.svgPathD).toBeTruthy();
    expect(segB?.slackLoop?.svgPathD).toBeTruthy();
    expect(segA?.slackLoop?.svgPathD).not.toBe(segB?.slackLoop?.svgPathD);
    expect(segA?.slackLoop?.visibleTurns).toBeLessThanOrEqual(MAX_VISIBLE_SLACK_TURNS);
    expect((res.bundleTies ?? []).some((t) => t.cableIds.includes("c-sp-a"))).toBe(true);
  });

  it("routes lacing-fold with non-overlapping data-left and power-right slots inside lacing bar U with lacing-bar ties", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "lacing-rear", kind: "lacing-bar", face: "rear", uStart: 2, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 10, "rear", 100),
      makePort(rack, "srv1", "p1", 9, "rear", 100),
      makePort(rack, "pdu1", "out1", 4, "rear", 340),
      makePort(rack, "srv1", "psu1", 9, "rear", 340),
    ]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-data-fold",
          type: "cat6",
          lengthMm: 2000,
          lengthMode: "standard",
          slackHardwareId: "lacing-rear",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
        {
          id: "c-pwr-fold",
          type: "power-ac",
          lengthMm: 2000,
          lengthMode: "standard",
          slackHardwareId: "lacing-rear",
          from: { deviceId: "pdu1", portId: "out1" },
          to: { deviceId: "srv1", portId: "psu1" },
        },
      ],
    });

    const dataSeg = res.segments.find((s) => s.cableId === "c-data-fold");
    const pwrSeg = res.segments.find((s) => s.cableId === "c-pwr-fold");
    const panelMidX = sideChannelWidthMm(rack.widthMm) + PANEL_WIDTH_MM / 2;

    expect(dataSeg?.slackLoop?.method).toBe("lacing-fold");
    expect(pwrSeg?.slackLoop?.method).toBe("lacing-fold");
    expect(dataSeg?.slackLoop?.xMm).toBeLessThan(panelMidX);
    expect(pwrSeg?.slackLoop?.xMm).toBeGreaterThan(panelMidX);
    expect(dataSeg?.slackLoop?.visibleTurns).toBeLessThanOrEqual(MAX_VISIBLE_LACING_FOLDS);
    expect(pwrSeg?.slackLoop?.visibleTurns).toBeLessThanOrEqual(MAX_VISIBLE_LACING_FOLDS);

    const lacingTies = (res.bundleTies ?? []).filter((t) => t.anchorKind === "lacing-bar");
    expect(lacingTies.some((t) => t.cableIds.includes("c-data-fold"))).toBe(true);
    expect(lacingTies.some((t) => t.cableIds.includes("c-pwr-fold"))).toBe(true);
  });

  it("caps adversarial 500,000 mm slack length to bounded O(1) svgPathD (< 1 KB) and visibleTurns <= 3", () => {
    const rack = makeBaseRack();
    const hardware: CableManagementItem[] = [
      { id: "sp-front", kind: "slack-spool", face: "front", side: "left", uStart: 6, uHeight: 1 },
    ];
    const ports = makePortsMap([
      makePort(rack, "sw1", "p1", 10, "front", 100),
      makePort(rack, "srv1", "p1", 9, "front", 100),
    ]);

    const res = routeCables({
      rack: { ...rack, hardware },
      ports,
      hardware,
      cables: [
        {
          id: "c-dos-huge",
          type: "cat6",
          lengthMm: 500_000,
          lengthMode: "standard",
          slackHardwareId: "sp-front",
          from: { deviceId: "sw1", portId: "p1" },
          to: { deviceId: "srv1", portId: "p1" },
        },
      ],
    });

    const loop = res.segments[0]?.slackLoop;
    expect(loop?.method).toBe("spool-racetrack");
    expect(loop?.visibleTurns).toBeLessThanOrEqual(MAX_VISIBLE_SLACK_TURNS);
    expect(loop?.svgPathD).toBeTruthy();
    expect((loop?.svgPathD ?? "").length).toBeLessThan(1024);
    expect(loop?.svgPathD).not.toContain("NaN");
    expect(loop?.svgPathD).not.toContain("Infinity");
  });
});
