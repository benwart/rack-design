import { describe, expect, it } from "vitest";
import {
  getPortEffectiveDimensions,
  getPortStandard,
  PORT_CONNECTOR_TYPES,
  PORT_STANDARDS,
  PORT_STANDARDS_SCHEMA_VERSION,
} from "../src/port-standards.js";
import type { PortConnector } from "../src/types.js";

describe("PORT_STANDARDS and ports.json export", () => {
  it("defines all 50 PortConnector types with positive mm dimensions and cutout <= envelope", () => {
    expect(PORT_CONNECTOR_TYPES).toHaveLength(50);
    expect(Object.keys(PORT_STANDARDS)).toHaveLength(50);
    expect(PORT_STANDARDS_SCHEMA_VERSION).toBe("2.0.0");

    for (const connector of PORT_CONNECTOR_TYPES) {
      const spec = PORT_STANDARDS[connector];
      expect(spec.connector).toBe(connector);
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.standard.length).toBeGreaterThan(0);
      expect(spec.widthMm).toBeGreaterThan(0);
      expect(spec.heightMm).toBeGreaterThan(0);
      expect(spec.minPitchXMm).toBeGreaterThanOrEqual(spec.widthMm);
      expect(spec.minPitchYMm).toBeGreaterThanOrEqual(spec.heightMm);

      if (spec.cutoutDiameterMm !== undefined) {
        expect(spec.cutoutDiameterMm).toBeGreaterThan(0);
        expect(spec.cutoutDiameterMm).toBeLessThanOrEqual(Math.min(spec.widthMm, spec.heightMm));
      } else {
        expect(spec.cutoutWidthMm).toBeGreaterThan(0);
        expect(spec.cutoutHeightMm).toBeGreaterThan(0);
        expect(spec.cutoutWidthMm ?? 0).toBeLessThanOrEqual(spec.widthMm);
        expect(spec.cutoutHeightMm ?? 0).toBeLessThanOrEqual(spec.heightMm);
      }
    }
  });

  it("swaps effective width/height and minPitch for 90 and 270 deg rotations", () => {
    const hdmi0 = getPortEffectiveDimensions("hdmi", 0);
    const hdmi90 = getPortEffectiveDimensions("hdmi", 90);
    const hdmi180 = getPortEffectiveDimensions("hdmi", 180);
    const hdmi270 = getPortEffectiveDimensions("hdmi", 270);

    expect(hdmi0).toEqual({
      widthMm: 15.0,
      heightMm: 5.5,
      minPitchXMm: 16.5,
      minPitchYMm: 8.0,
    });
    expect(hdmi180).toEqual(hdmi0);
    expect(hdmi90).toEqual({
      widthMm: 5.5,
      heightMm: 15.0,
      minPitchXMm: 8.0,
      minPitchYMm: 16.5,
    });
    expect(hdmi270).toEqual(hdmi90);

    expect(getPortStandard(undefined)).toEqual(PORT_STANDARDS.other);
    expect(getPortStandard("__proto__" as PortConnector)).toEqual(PORT_STANDARDS.other);
    expect(getPortStandard("toString" as PortConnector)).toEqual(PORT_STANDARDS.other);
    expect(getPortEffectiveDimensions(undefined, 90)).toEqual({
      widthMm: PORT_STANDARDS.other.heightMm,
      heightMm: PORT_STANDARDS.other.widthMm,
      minPitchXMm: PORT_STANDARDS.other.minPitchYMm,
      minPitchYMm: PORT_STANDARDS.other.minPitchXMm,
    });
  });

  it("keeps packages/core/standards/ports.json in exact zero-drift parity with PORT_STANDARDS", async () => {
    const fsModuleId = "node:fs";
    const fsMod = (await import(fsModuleId)) as {
      readFileSync: (filePath: string, encoding: string) => string;
    };
    const raw = fsMod.readFileSync("packages/core/standards/ports.json", "utf8");
    const parsed = JSON.parse(raw) as {
      schemaVersion: string;
      unit: string;
      connectors: Record<string, unknown>;
    };

    expect(parsed.schemaVersion).toBe(PORT_STANDARDS_SCHEMA_VERSION);
    expect(parsed.unit).toBe("mm");
    expect(Object.keys(parsed.connectors)).toEqual([...PORT_CONNECTOR_TYPES].sort());
    for (const connector of PORT_CONNECTOR_TYPES) {
      expect(parsed.connectors[connector]).toEqual(PORT_STANDARDS[connector]);
    }
  });
});
