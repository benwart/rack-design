import { describe, expect, it } from "vitest";
import {
  getPortEffectiveDimensions,
  getPortStandard,
  PORT_CONNECTOR_TYPES,
  PORT_STANDARDS,
  PORT_STANDARDS_SCHEMA_VERSION,
  resolvePortGender,
} from "../src/port-standards.js";
import type { PortConnector } from "../src/types.js";

describe("PORT_STANDARDS and ports.json export", () => {
  it("defines all 50 PortConnector types with positive mm dimensions and cutout <= envelope", () => {
    expect(PORT_CONNECTOR_TYPES).toHaveLength(50);
    expect(Object.keys(PORT_STANDARDS)).toHaveLength(50);
    expect(PORT_STANDARDS_SCHEMA_VERSION).toBe("2.2.0");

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

  it("classifies all 50 connectors with supportsGender and defaultGender invariants", () => {
    const gendered = PORT_CONNECTOR_TYPES.filter((c) => PORT_STANDARDS[c].supportsGender === true);
    const singleGender = PORT_CONNECTOR_TYPES.filter(
      (c) => PORT_STANDARDS[c].supportsGender === false,
    );

    expect(gendered.sort()).toEqual([
      "db25",
      "db9",
      "powercon-true1",
      "sma",
      "smpte-311m",
      "vga",
      "xlr-3",
      "xlr-4",
      "xlr-5",
    ]);
    expect(singleGender).toHaveLength(41);

    for (const c of gendered) {
      expect(["male", "female"]).toContain(PORT_STANDARDS[c].defaultGender);
    }
    for (const c of singleGender) {
      expect(PORT_STANDARDS[c].defaultGender).toBeUndefined();
    }
  });

  it("resolves connector gender via explicit override, direction inference, and defaultGender", () => {
    // Explicit override always wins on gendered connectors
    expect(resolvePortGender({ connector: "xlr-3", direction: "input", gender: "male" })).toBe(
      "male",
    );
    expect(resolvePortGender({ connector: "xlr-3", direction: "output", gender: "female" })).toBe(
      "female",
    );
    expect(resolvePortGender({ connector: "db9", gender: "female" })).toBe("female");

    // AES14 XLR-3 audio direction inference
    expect(resolvePortGender({ connector: "xlr-3", direction: "input" })).toBe("female");
    expect(resolvePortGender({ connector: "xlr-3", direction: "output" })).toBe("male");
    expect(resolvePortGender({ connector: "xlr-3", direction: "bidirectional" })).toBe("female");
    expect(resolvePortGender({ connector: "xlr-3" })).toBe("female");

    // ANSI E1.11 DMX512-A XLR-5 (inverted from audio) vs audio/intercom XLR-5
    expect(
      resolvePortGender({ connector: "xlr-5", category: "lighting", direction: "output" }),
    ).toBe("female");
    expect(
      resolvePortGender({ connector: "xlr-5", category: "lighting", direction: "input" }),
    ).toBe("male");
    expect(resolvePortGender({ connector: "xlr-5", signalLevel: "dmx", direction: "output" })).toBe(
      "female",
    );
    expect(resolvePortGender({ connector: "xlr-5", avProtocol: "dmx", direction: "input" })).toBe(
      "male",
    );
    expect(resolvePortGender({ connector: "xlr-5", category: "audio", direction: "input" })).toBe(
      "female",
    );
    expect(resolvePortGender({ connector: "xlr-5", category: "audio", direction: "output" })).toBe(
      "male",
    );

    // Broadcast 12V DC XLR-4 & powerCON TRUE1
    expect(resolvePortGender({ connector: "xlr-4", direction: "input" })).toBe("male");
    expect(resolvePortGender({ connector: "xlr-4", direction: "output" })).toBe("female");
    expect(resolvePortGender({ connector: "xlr-4" })).toBe("male");
    expect(resolvePortGender({ connector: "powercon-true1", direction: "input" })).toBe("male");
    expect(resolvePortGender({ connector: "powercon-true1", direction: "output" })).toBe("female");
    expect(resolvePortGender({ connector: "powercon-true1" })).toBe("male");

    // D-sub, SMA, SMPTE-311M defaults
    expect(resolvePortGender({ connector: "db9" })).toBe("male");
    expect(resolvePortGender({ connector: "db25" })).toBe("female");
    expect(resolvePortGender({ connector: "vga" })).toBe("female");
    expect(resolvePortGender({ connector: "sma" })).toBe("female");
    expect(resolvePortGender({ connector: "smpte-311m" })).toBe("female");

    // Non-gendered connectors and prototype-pollution keys return undefined
    expect(resolvePortGender({ connector: "rj45" })).toBeUndefined();
    expect(resolvePortGender({ connector: "rj45", gender: "male" })).toBeUndefined();
    expect(resolvePortGender({ connector: "c13", direction: "output" })).toBeUndefined();
    expect(resolvePortGender({ connector: "__proto__" as PortConnector })).toBeUndefined();
    expect(resolvePortGender({ connector: "constructor" as PortConnector })).toBeUndefined();
    expect(resolvePortGender({})).toBeUndefined();
  });
});
