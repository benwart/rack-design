import { describe, expect, it } from "vitest";
import type { CableType } from "../src/index.js";
import {
  CABINET_WIDTH_NARROW_MM,
  CABINET_WIDTH_WIDE_MM,
  CABLE_DEFAULTS,
  CABLE_TYPES,
  CLEAR_OPENING_MM,
  CMA_DYNAMIC_BEND_MULTIPLIER,
  cableCrossSectionAreaMm2,
  EXCESS_SLACK_WARN_MM,
  M2_2280_LENGTH_MM,
  M2_2280_WIDTH_MM,
  M2_SLOT_PITCH_MM,
  MINI_PCIE_LENGTH_MM,
  MINI_PCIE_SLOT_PITCH_MM,
  MINI_PCIE_WIDTH_MM,
  MOUNTING_PITCH_MM,
  PANEL_WIDTH_MM,
  rackHeightMm,
  SIDE_CHANNEL_WIDTH_MM,
  STANDARD_AV_LENGTHS_MM,
  STANDARD_COPPER_LENGTHS_MM,
  STANDARD_DAC_LENGTHS_MM,
  STANDARD_FIBER_LENGTHS_MM,
  STANDARD_IN_CABINET_LENGTHS_M,
  STANDARD_POWER_LENGTHS_MM,
  sideChannelWidthMm,
  TIA_569_FILL_WARN_RATIO,
  U_HEIGHT_MM,
  uToTopYMm,
  VELCRO_MAX_SPACING_MM,
  VERTICAL_HOLE_PITCH_MM,
} from "../src/index.js";

describe("EIA-310 / IEC 60297 constants", () => {
  it("exposes exact canonical millimeter constants", () => {
    expect(U_HEIGHT_MM).toBe(44.45);
    expect(PANEL_WIDTH_MM).toBe(482.6);
    expect(MOUNTING_PITCH_MM).toBe(465.1);
    expect(CLEAR_OPENING_MM).toBe(450.85);
    expect(VERTICAL_HOLE_PITCH_MM).toEqual([15.875, 15.875, 12.7]);
    expect(
      VERTICAL_HOLE_PITCH_MM[0] + VERTICAL_HOLE_PITCH_MM[1] + VERTICAL_HOLE_PITCH_MM[2],
    ).toBeCloseTo(U_HEIGHT_MM, 5);
    expect(CABINET_WIDTH_NARROW_MM).toBe(600);
    expect(CABINET_WIDTH_WIDE_MM).toBe(800);
    expect(TIA_569_FILL_WARN_RATIO).toBe(0.4);
    expect(CMA_DYNAMIC_BEND_MULTIPLIER).toBe(8);
    expect(M2_2280_WIDTH_MM).toBe(22.0);
    expect(M2_2280_LENGTH_MM).toBe(80.0);
    expect(M2_SLOT_PITCH_MM).toBe(24.0);
    expect(MINI_PCIE_WIDTH_MM).toBe(30.0);
    expect(MINI_PCIE_LENGTH_MM).toBe(50.8);
    expect(MINI_PCIE_SLOT_PITCH_MM).toBe(32.0);
  });

  it("computes side channel widths for 600mm and 800mm cabinets", () => {
    expect(SIDE_CHANNEL_WIDTH_MM[600]).toBeCloseTo(58.7, 5);
    expect(SIDE_CHANNEL_WIDTH_MM[800]).toBeCloseTo(158.7, 5);
    expect(sideChannelWidthMm(600)).toBeCloseTo(58.7, 5);
    expect(sideChannelWidthMm(800)).toBeCloseTo(158.7, 5);
  });

  it("computes total rack height in millimeters and rejects invalid U totals", () => {
    expect(rackHeightMm(1)).toBeCloseTo(44.45, 5);
    expect(rackHeightMm(42)).toBeCloseTo(42 * 44.45, 5);
    expect(() => rackHeightMm(0)).toThrow(RangeError);
    expect(() => rackHeightMm(-4)).toThrow(RangeError);
    expect(() => rackHeightMm(12.5)).toThrow(RangeError);
  });
});

describe("uToTopYMm()", () => {
  it("maps top U of a rack to y = 0 and bottom U1 to (uTotal - 1) * U_HEIGHT_MM", () => {
    expect(uToTopYMm(42, 42)).toBe(0);
    expect(uToTopYMm(42, 1)).toBeCloseTo(41 * 44.45, 5);
    expect(uToTopYMm(12, 12)).toBe(0);
    expect(uToTopYMm(12, 6)).toBeCloseTo(6 * 44.45, 5);
    expect(uToTopYMm(1, 1)).toBe(0);
  });

  it("accounts for multi-U devices anchored at bottom uStart", () => {
    expect(uToTopYMm(42, 41, 2)).toBe(0);
    expect(uToTopYMm(42, 1, 2)).toBeCloseTo(40 * 44.45, 5);
    expect(uToTopYMm(42, 1, 42)).toBe(0);
  });

  it("throws RangeError for out-of-bounds or non-integer U coordinates", () => {
    expect(() => uToTopYMm(0, 1)).toThrow(RangeError);
    expect(() => uToTopYMm(42, 0)).toThrow(RangeError);
    expect(() => uToTopYMm(42, 43)).toThrow(RangeError);
    expect(() => uToTopYMm(42, 42, 2)).toThrow(RangeError);
    expect(() => uToTopYMm(42, 1, 0)).toThrow(RangeError);
    expect(() => uToTopYMm(42, 1.5)).toThrow(RangeError);
    expect(() => uToTopYMm(42, 1, 1.5)).toThrow(RangeError);
    expect(() => uToTopYMm(Number.NaN, 1)).toThrow(RangeError);
  });
});

describe("cableCrossSectionAreaMm2()", () => {
  it("calculates circular cross-sectional area pi/4 * od^2", () => {
    expect(cableCrossSectionAreaMm2(6)).toBeCloseTo(Math.PI * 9, 5);
    expect(() => cableCrossSectionAreaMm2(0)).toThrow(RangeError);
    expect(() => cableCrossSectionAreaMm2(-2)).toThrow(RangeError);
    expect(() => cableCrossSectionAreaMm2(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("CABLE_DEFAULTS", () => {
  const expectedTypes: readonly CableType[] = [
    "cat6",
    "cat6a-utp",
    "cat6a-shielded",
    "cat6-slim",
    "fiber-om3-om4",
    "fiber-os2",
    "hdmi",
    "vga",
    "usb",
    "sata-sas",
    "dac-twinax",
    "power-ac",
    "power-dc",
    "coax",
    "serial-rs232",
    "serial-rs422",
    "gpi-tally-db25",
    "sdi-3g",
    "sdi-12g",
    "displayport",
    "smpte-fiber",
    "sync-coax",
    "audio-xlr",
    "audio-aes-ebu",
    "audio-trs",
    "audio-unbalanced",
    "audio-speaker",
    "audio-snake-db25",
    "audio-install",
    "dmx",
  ];

  it("defines all 30 cable types with complete physical defaults and commercial length ladders", () => {
    expect(CABLE_TYPES).toHaveLength(30);
    expect(Object.keys(CABLE_DEFAULTS).sort()).toEqual([...expectedTypes].sort());

    for (const type of expectedTypes) {
      const def = CABLE_DEFAULTS[type];
      expect(def.type).toBe(type);
      expect(def.odMm).toBeGreaterThan(0);
      expect(def.odRangeMm[0]).toBeLessThanOrEqual(def.odMm);
      expect(def.odMm).toBeLessThanOrEqual(def.odRangeMm[1]);
      expect(def.bendMultiplier).toBeGreaterThanOrEqual(4);
      expect(def.dynamicBendMultiplier).toBeGreaterThanOrEqual(def.bendMultiplier);
      expect(def.minBendRadiusMm).toBeGreaterThan(0);
      expect(def.bootClearanceMm).toBeGreaterThan(0);
      expect(def.defaultColor).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(def.standardLengthsMm.metric.length).toBeGreaterThan(0);
      expect(def.standardLengthsMm.imperial.length).toBeGreaterThan(0);
      expect(def.minFactorySlackMm).toBeGreaterThan(0);
      expect(def.minFieldServiceLoopMm).toBeGreaterThanOrEqual(def.minFactorySlackMm);
      expect(typeof def.forbidsZipTie).toBe("boolean");
    }

    expect(STANDARD_IN_CABINET_LENGTHS_M).toEqual([0.15, 0.3, 0.5, 0.6, 1.0, 1.5, 1.8, 3.0]);
    expect(STANDARD_COPPER_LENGTHS_MM.metric[0]).toBe(150);
    expect(STANDARD_FIBER_LENGTHS_MM.metric[0]).toBe(500);
    expect(STANDARD_DAC_LENGTHS_MM.metric[0]).toBe(500);
    expect(STANDARD_POWER_LENGTHS_MM.metric[0]).toBe(300);
    expect(STANDARD_AV_LENGTHS_MM.metric[0]).toBe(150);
    expect(EXCESS_SLACK_WARN_MM).toBe(600);
    expect(VELCRO_MAX_SPACING_MM).toBe(450);
  });

  it("matches authoritative Section 5.2 bend-radius and category rules", () => {
    expect(CABLE_DEFAULTS.cat6.category).toBe("data");
    expect(CABLE_DEFAULTS.cat6.minBendRadiusMm).toBeGreaterThanOrEqual(24);
    expect(CABLE_DEFAULTS["cat6a-shielded"].minBendRadiusMm).toBeGreaterThanOrEqual(55);
    expect(CABLE_DEFAULTS["cat6-slim"].minBendRadiusMm).toBeGreaterThanOrEqual(15);
    expect(CABLE_DEFAULTS["fiber-om3-om4"].minBendRadiusMm).toBe(30);
    expect(CABLE_DEFAULTS["fiber-om3-om4"].maxSpeedGbps).toBe(400);
    expect(CABLE_DEFAULTS["fiber-om3-om4"].supportedConnectors).toEqual(
      expect.arrayContaining(["sfp28", "qsfp+", "qsfp28", "qsfp-dd"]),
    );
    expect(CABLE_DEFAULTS["fiber-os2"].minBendRadiusMm).toBe(30);
    expect(CABLE_DEFAULTS["fiber-os2"].maxSpeedGbps).toBe(400);
    expect(CABLE_DEFAULTS["fiber-os2"].supportedConnectors).toEqual(
      expect.arrayContaining(["sfp28", "qsfp+", "qsfp28", "qsfp-dd"]),
    );
    expect(CABLE_DEFAULTS.hdmi.category).toBe("video");
    expect(CABLE_DEFAULTS.vga.category).toBe("video");
    expect(CABLE_DEFAULTS.usb.category).toBe("data");
    expect(CABLE_DEFAULTS["dac-twinax"].bootClearanceMm).toBeGreaterThanOrEqual(35);
    expect(CABLE_DEFAULTS["dac-twinax"].maxSpeedGbps).toBe(400);
    expect(CABLE_DEFAULTS["dac-twinax"].supportedConnectors).toEqual(
      expect.arrayContaining(["sfp28", "qsfp+", "qsfp28", "qsfp-dd"]),
    );
    expect(CABLE_DEFAULTS["power-ac"].category).toBe("power");
    expect(CABLE_DEFAULTS["power-ac"].bendMultiplier).toBe(6);
    expect(CABLE_DEFAULTS["power-ac"].dynamicBendMultiplier).toBeGreaterThanOrEqual(8);
    expect(CABLE_DEFAULTS["power-dc"].category).toBe("power");
    expect(CABLE_DEFAULTS["power-dc"].maxPowerWatts).toBe(1500);
    expect(CABLE_DEFAULTS["power-dc"].supportedConnectors).toEqual([
      "usp-rps",
      "dc-barrel",
      "dc-terminal",
      "xlr-4",
    ]);
    expect(CABLE_DEFAULTS.coax.category).toBe("data");
    expect(CABLE_DEFAULTS.coax.impedanceOhms).toBe(50);
    expect(CABLE_DEFAULTS.coax.supportedConnectors).toEqual([
      "sma",
      "bnc",
      "micro-bnc",
      "din-1-0-2-3",
    ]);
    expect(CABLE_DEFAULTS["serial-rs232"].category).toBe("data");
    expect(CABLE_DEFAULTS["serial-rs232"].odMm).toBe(4.5);
    expect(CABLE_DEFAULTS["serial-rs232"].minBendRadiusMm).toBe(27);
    expect(CABLE_DEFAULTS["serial-rs232"].bootClearanceMm).toBe(20);
    expect(CABLE_DEFAULTS["serial-rs232"].supportedConnectors).toEqual([
      "usb-c",
      "usb-a",
      "console",
      "db9",
      "rj45",
    ]);
    expect(CABLE_DEFAULTS["serial-rs422"]).toMatchObject({
      category: "data",
      odMm: 5.0,
      minBendRadiusMm: 30,
      bootClearanceMm: 25,
      maxDistanceM: 1200,
      supportedConnectors: ["db9", "rj45"],
    });
    expect(CABLE_DEFAULTS["gpi-tally-db25"]).toMatchObject({
      category: "data",
      odMm: 7.5,
      minBendRadiusMm: 60,
      bootClearanceMm: 35,
      maxDistanceM: 100,
      supportedConnectors: ["db25"],
    });

    // Pro-AV & Church Production defaults
    expect(CABLE_DEFAULTS["sdi-12g"]).toMatchObject({
      category: "video",
      odMm: 7.0,
      minBendRadiusMm: 70,
      impedanceOhms: 75,
      sdiStandard: "12g-sdi",
      maxDistanceM: 80,
      forbidsZipTie: true,
    });
    expect(CABLE_DEFAULTS["audio-xlr"]).toMatchObject({
      category: "audio",
      balanced: true,
      maxDistanceM: 100,
      forbidsZipTie: false,
    });
    expect(CABLE_DEFAULTS.dmx).toMatchObject({
      category: "lighting",
      impedanceOhms: 120,
      maxDistanceM: 300,
      forbidsZipTie: false,
    });
  });
});
