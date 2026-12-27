import { describe, expect, it } from "vitest";
import {
  CABLE_DEFAULTS,
  parseRackYaml,
  renderRack,
  resolvePorts,
  routeCables,
  U_HEIGHT_MM,
  uToTopYMm,
  validateRackDepth,
} from "../../src/index.js";
import type { DeviceMetadata, RackModelSpec, RackSpec } from "../../src/types.js";

function makeBaseRack(overrides: Partial<RackSpec> = {}): RackSpec {
  return {
    schemaVersion: "1.1.0",
    name: "Test Rack",
    uTotal: 12,
    widthMm: 600,
    devices: [],
    hardware: [],
    cables: [],
    ...overrides,
  };
}

describe("validateRackDepth", () => {
  describe("clean racks (0 diagnostics)", () => {
    it("produces zero diagnostics for generic-42u-solid-rack with standard devices and rear power cables", () => {
      const rack = makeBaseRack({
        model: "generic-42u-solid-rack",
        uTotal: 42,
        devices: [
          { id: "sw1", slug: "generic-switch-24p-poe", uStart: 40, uHeight: 1, face: "front" },
          { id: "srv1", slug: "generic-server-1u", uStart: 20, uHeight: 1, face: "front" },
          { id: "srv2", slug: "generic-server-2u", uStart: 10, uHeight: 2, face: "front" },
          { id: "pdu1", slug: "generic-pdu-1u", uStart: 1, uHeight: 1, face: "rear" },
        ],
        cables: [
          {
            id: "pwr-1",
            type: "power-ac",
            from: { deviceId: "pdu1", portId: "out1" },
            to: { deviceId: "srv1", portId: "psu1" },
          },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toEqual([]);
    });

    it("produces zero diagnostics for generic-open-cabinet with fitting devices, shelf items, and non-colliding opposite-face devices", () => {
      const rack = makeBaseRack({
        model: "generic-open-cabinet",
        uTotal: 18,
        devices: [
          { id: "sw1", slug: "generic-switch-24p-poe", uStart: 16, uHeight: 1, face: "front" },
          { id: "pdu1", slug: "generic-pdu-1u", uStart: 16, uHeight: 1, face: "rear" },
          { id: "rtr1", slug: "generic-router-1u", uStart: 14, uHeight: 1, face: "front" },
          {
            id: "shelf1",
            slug: "generic-1u-shelf",
            uStart: 10,
            uHeight: 1,
            face: "front",
            shelfItems: [{ id: "mini1", slug: "generic-mini-desktop", depthMm: 220 }],
          },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toEqual([]);
    });

    it("accepts exact usableDepthMm boundaries without diagnostics", () => {
      const rack = makeBaseRack({
        depthMm: 1000,
        usableDepthMm: 800,
        devices: [
          { id: "exact-dev", uStart: 10, uHeight: 1, face: "front", depthMm: 800 },
          {
            id: "exact-cable-dev",
            uStart: 8,
            uHeight: 1,
            face: "front",
            depthMm: 800 - CABLE_DEFAULTS["power-ac"].bootClearanceMm,
            ports: [{ portId: "psu1", face: "rear", connector: "c14", category: "power" }],
          },
          {
            id: "pdu1",
            uStart: 1,
            uHeight: 1,
            face: "rear",
            depthMm: 150,
            ports: [{ portId: "out1", face: "rear", connector: "c13", category: "power" }],
          },
          { id: "front-pair", uStart: 5, uHeight: 1, face: "front", depthMm: 500 },
          { id: "rear-pair", uStart: 5, uHeight: 1, face: "rear", depthMm: 300 },
          {
            id: "shelf1",
            slug: "generic-1u-shelf",
            uStart: 3,
            uHeight: 1,
            face: "front",
            shelfItems: [{ id: "exact-item", depthMm: 800 }],
          },
        ],
        cables: [
          {
            id: "c1",
            type: "power-ac",
            from: { deviceId: "pdu1", portId: "out1" },
            to: { deviceId: "exact-cable-dev", portId: "psu1" },
          },
        ],
      });

      expect(validateRackDepth(rack)).toEqual([]);
    });
  });

  describe("UNKNOWN_RACK_MODEL", () => {
    it("emits warning when rack.model is not found in resolver", () => {
      const rack = makeBaseRack({
        model: "nonexistent-rack-99u",
        devices: [
          { id: "sw1", slug: "generic-switch-24p-poe", uStart: 10, uHeight: 1, face: "front" },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({
        severity: "warning",
        code: "UNKNOWN_RACK_MODEL",
      });
      expect(diagnostics[0]?.message).toContain("nonexistent-rack-99u");
      expect(diagnostics[0]?.location).toBeUndefined();
    });

    it("resolves custom rack model via resolveRackModel option without warning", () => {
      const customModel: RackModelSpec = {
        slug: "custom-shallow-rack",
        name: "Custom Shallow Rack",
        uHeight: 12,
        widthMm: 600,
        depthMm: 600,
        usableDepthMm: 500,
        enclosure: {},
      };
      const rack = makeBaseRack({
        model: "custom-shallow-rack",
        devices: [{ id: "sw1", uStart: 10, uHeight: 1, face: "front", depthMm: 450 }],
      });

      const diagnostics = validateRackDepth(rack, {
        resolveRackModel: (slug) => (slug === customModel.slug ? customModel : undefined),
      });
      expect(diagnostics).toEqual([]);
    });
  });

  describe("DEVICE_DEPTH_EXCEEDS_RACK", () => {
    it("emits error with left-face location when built-in server exceeds generic-open-cabinet usableDepthMm", () => {
      const rack = makeBaseRack({
        model: "generic-open-cabinet",
        uTotal: 18,
        devices: [
          {
            id: "srv4u",
            slug: "generic-server-4u", // 760 mm > 720 mm usableDepthMm
            uStart: 5,
            uHeight: 4,
            face: "front",
            line: 14,
            column: 3,
          },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toHaveLength(1);
      const diag = diagnostics[0];
      expect(diag).toMatchObject({
        severity: "error",
        code: "DEVICE_DEPTH_EXCEEDS_RACK",
        line: 14,
        column: 3,
      });
      // depthMm=800, usableDepthMm=720 => slack=80, frontSetback=32, rearSetback=48
      const expectedY = Number((uToTopYMm(18, 5, 4) + (4 * U_HEIGHT_MM) / 2).toFixed(3));
      expect(diag?.location).toEqual({
        xMm: 48,
        yMm: expectedY,
        face: "left",
      });
    });

    it("emits error at front rail edge for overflowing rear-mounted device and supports resolveDeviceMetadata", () => {
      const customMeta: DeviceMetadata = {
        slug: "custom-deep-rear-unit",
        model: "Deep Rear Unit",
        uHeight: 2,
        isFullDepth: false,
        depthMm: 620,
        interfaces: [],
      };
      const rack = makeBaseRack({
        depthMm: 700,
        usableDepthMm: 600,
        devices: [
          { id: "rear1", slug: "custom-deep-rear-unit", uStart: 4, uHeight: 2, face: "rear" },
        ],
      });

      const diagnostics = validateRackDepth(rack, {
        resolveDeviceMetadata: (slug) => (slug === customMeta.slug ? customMeta : undefined),
      });
      expect(diagnostics).toHaveLength(1);
      // slack=100, frontSetback=40, frontRailX=660
      const expectedY = Number((uToTopYMm(12, 4, 2) + (2 * U_HEIGHT_MM) / 2).toFixed(3));
      expect(diagnostics[0]).toMatchObject({
        severity: "error",
        code: "DEVICE_DEPTH_EXCEEDS_RACK",
        location: { xMm: 660, yMm: expectedY, face: "left" },
      });
    });

    it("does not also emit CABLE_DEPTH_CLEARANCE_EXCEEDED when deviceDepthMm already exceeds usableDepthMm", () => {
      const rack = makeBaseRack({
        depthMm: 800,
        usableDepthMm: 700,
        devices: [
          {
            id: "srv1",
            uStart: 6,
            uHeight: 1,
            face: "front",
            depthMm: 750,
            ports: [{ portId: "psu1", face: "rear", connector: "c14", category: "power" }],
          },
          {
            id: "pdu1",
            uStart: 1,
            uHeight: 1,
            face: "rear",
            depthMm: 150,
            ports: [{ portId: "out1", face: "rear", connector: "c13", category: "power" }],
          },
        ],
        cables: [
          {
            id: "pwr1",
            type: "power-ac",
            from: { deviceId: "pdu1", portId: "out1" },
            to: { deviceId: "srv1", portId: "psu1" },
          },
        ],
      });

      const codes = validateRackDepth(rack).map((d) => d.code);
      expect(codes).toEqual(["DEVICE_DEPTH_EXCEEDS_RACK"]);
    });
  });

  describe("CABLE_DEPTH_CLEARANCE_EXCEEDED", () => {
    it("emits warning when front-mounted device plus rear cable boot clearance exceeds usableDepthMm", () => {
      const rack = makeBaseRack({
        depthMm: 1000,
        usableDepthMm: 850,
        devices: [
          {
            id: "srv1",
            uStart: 8,
            uHeight: 1,
            face: "front",
            depthMm: 830,
            ports: [
              { portId: "psu1", face: "rear", connector: "c14", category: "power" },
              { portId: "eth0", face: "rear", connector: "rj45", category: "data" },
            ],
          },
          {
            id: "pdu1",
            uStart: 1,
            uHeight: 1,
            face: "rear",
            depthMm: 150,
            ports: [{ portId: "out1", face: "rear", connector: "c13", category: "power" }],
          },
          {
            id: "sw1",
            uStart: 11,
            uHeight: 1,
            face: "rear",
            depthMm: 200,
            ports: [{ portId: "p1", face: "rear", connector: "rj45", category: "data" }],
          },
        ],
        cables: [
          {
            id: "cat1",
            type: "cat6", // bootClearanceMm = 20 (830 + 20 = 850, fits)
            from: { deviceId: "sw1", portId: "p1" },
            to: { deviceId: "srv1", portId: "eth0" },
          },
          {
            id: "pwr1",
            type: "power-ac", // bootClearanceMm = 35 (830 + 35 = 865 > 850, exceeds)
            from: { deviceId: "pdu1", portId: "out1" },
            to: { deviceId: "srv1", portId: "psu1" },
          },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toHaveLength(1);
      // depthMm=1000, usableDepthMm=850 => frontSetback=60, frontRailX=940, rear edge=940-830=110
      const expectedY = Number((uToTopYMm(12, 8, 1) + U_HEIGHT_MM / 2).toFixed(3));
      expect(diagnostics[0]).toMatchObject({
        severity: "warning",
        code: "CABLE_DEPTH_CLEARANCE_EXCEEDED",
        cableId: "pwr1",
        location: { xMm: 110, yMm: expectedY, face: "left" },
      });
    });

    it("does not emit warning when cables are only attached to the same face as the device", () => {
      const rack = makeBaseRack({
        depthMm: 1000,
        usableDepthMm: 850,
        devices: [
          {
            id: "sw1",
            uStart: 8,
            uHeight: 1,
            face: "front",
            depthMm: 840,
            ports: [{ portId: "p1", face: "front", connector: "rj45", category: "data" }],
          },
          {
            id: "sw2",
            uStart: 9,
            uHeight: 1,
            face: "front",
            depthMm: 200,
            ports: [{ portId: "p1", face: "front", connector: "rj45", category: "data" }],
          },
        ],
        cables: [
          {
            id: "c1",
            type: "cat6",
            from: { deviceId: "sw1", portId: "p1" },
            to: { deviceId: "sw2", portId: "p1" },
          },
        ],
      });

      expect(validateRackDepth(rack)).toEqual([]);
    });

    it("emits warning for rear-mounted device with front-face cable exceeding clearance", () => {
      const rack = makeBaseRack({
        depthMm: 800,
        usableDepthMm: 700,
        devices: [
          {
            id: "rear-sw",
            uStart: 6,
            uHeight: 1,
            face: "rear",
            depthMm: 675,
            ports: [{ portId: "sfp1", face: "front", connector: "sfp+", category: "data" }],
          },
          {
            id: "front-sw",
            uStart: 10,
            uHeight: 1,
            face: "front",
            depthMm: 200,
            ports: [{ portId: "sfp1", face: "front", connector: "sfp+", category: "data" }],
          },
        ],
        cables: [
          {
            id: "dac1",
            type: "dac-twinax", // bootClearanceMm = 40 -> 675 + 40 = 715 > 700
            from: { deviceId: "rear-sw", portId: "sfp1" },
            to: { deviceId: "front-sw", portId: "sfp1" },
          },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toHaveLength(1);
      // slack=100, frontSetback=40, rearLimitX=60, opposite edge=60+675=735
      const expectedY = Number((uToTopYMm(12, 6, 1) + U_HEIGHT_MM / 2).toFixed(3));
      expect(diagnostics[0]).toMatchObject({
        severity: "warning",
        code: "CABLE_DEPTH_CLEARANCE_EXCEEDED",
        cableId: "dac1",
        location: { xMm: 735, yMm: expectedY, face: "left" },
      });
    });
  });

  describe("DEVICE_DEPTH_COLLISION", () => {
    it("emits error when front and rear devices share at least one U and combined depth exceeds usableDepthMm", () => {
      const rack = makeBaseRack({
        depthMm: 1000,
        usableDepthMm: 850,
        devices: [
          { id: "front-srv", uStart: 6, uHeight: 2, face: "front", depthMm: 600 },
          {
            id: "rear-ups",
            uStart: 7,
            uHeight: 2,
            face: "rear",
            depthMm: 350,
            line: 22,
            column: 5,
          },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toHaveLength(1);
      const diag = diagnostics[0];
      expect(diag).toMatchObject({
        severity: "error",
        code: "DEVICE_DEPTH_COLLISION",
        line: 22,
        column: 5,
      });
      // Overlap is U7 only; front=[340, 940], rear=[90, 440], overlap X=[340, 440], midX=390
      const expectedY = Number((uToTopYMm(12, 7, 1) + U_HEIGHT_MM / 2).toFixed(3));
      expect(diag?.location).toEqual({
        xMm: 390,
        yMm: expectedY,
        face: "left",
      });
    });

    it("does not emit collision when opposite-face devices do not share a U", () => {
      const rack = makeBaseRack({
        depthMm: 1000,
        usableDepthMm: 850,
        devices: [
          { id: "front-srv", uStart: 6, uHeight: 2, face: "front", depthMm: 600 },
          { id: "rear-ups", uStart: 8, uHeight: 2, face: "rear", depthMm: 350 },
        ],
      });

      expect(validateRackDepth(rack)).toEqual([]);
    });

    it("does not double-flag full-depth shelf overlap already reported by slots.ts / shelves.ts", () => {
      const rack = makeBaseRack({
        depthMm: 1000,
        usableDepthMm: 850,
        devices: [
          { id: "shelf2u", slug: "generic-2u-shelf", uStart: 4, uHeight: 2, face: "front" },
          { id: "rear-sw", slug: "generic-switch-24p-poe", uStart: 4, uHeight: 1, face: "rear" },
        ],
      });

      // shelf2u (650mm, isFullDepth=true) + rear-sw (280mm) = 930 > 850,
      // but shelves.ts already flags SHELF_CLEARANCE_COLLISION for full-depth shelf overlaps.
      expect(validateRackDepth(rack)).toEqual([]);
    });
  });

  describe("SHELF_ITEM_DEPTH_EXCEEDS_RACK", () => {
    it("emits error when shelfItem inline depthMm exceeds usableDepthMm", () => {
      const rack = makeBaseRack({
        model: "generic-open-cabinet",
        uTotal: 18,
        devices: [
          {
            id: "shelf1",
            slug: "generic-1u-shelf",
            uStart: 8,
            uHeight: 1,
            face: "front",
            shelfItems: [
              {
                id: "deep-nas",
                name: "Deep Desktop NAS",
                depthMm: 780, // > 720 usableDepthMm
                line: 30,
                column: 7,
              },
            ],
          },
        ],
      });

      const diagnostics = validateRackDepth(rack);
      expect(diagnostics).toHaveLength(1);
      const expectedY = Number((uToTopYMm(18, 8, 1) + U_HEIGHT_MM / 2).toFixed(3));
      expect(diagnostics[0]).toMatchObject({
        severity: "error",
        code: "SHELF_ITEM_DEPTH_EXCEEDS_RACK",
        line: 30,
        column: 7,
        location: { xMm: 48, yMm: expectedY, face: "left" },
      });
    });

    it("emits error when shelfItem catalog depthMm exceeds usableDepthMm", () => {
      const rack = makeBaseRack({
        depthMm: 500,
        usableDepthMm: 350,
        devices: [
          {
            id: "shelf1",
            uStart: 4,
            uHeight: 1,
            face: "front",
            depthMm: 300,
            shelf: { mountStyle: "cantilever" },
            shelfItems: [{ id: "item1", slug: "custom-deep-item" }],
          },
        ],
      });

      const diagnostics = validateRackDepth(rack, {
        resolveShelfItem: (slug) =>
          slug === "custom-deep-item"
            ? {
                slug: "custom-deep-item",
                name: "Custom Deep Box",
                widthMm: 200,
                heightMm: 40,
                depthMm: 400,
                ports: [],
              }
            : undefined,
      });

      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]?.code).toBe("SHELF_ITEM_DEPTH_EXCEEDS_RACK");
      expect(diagnostics[0]?.severity).toBe("error");
    });
  });

  describe("routeCables and renderRack integration", () => {
    it("invokes validateRackDepth inside routeCables right after validateDeviceSlots", () => {
      const rack = makeBaseRack({
        model: "generic-open-cabinet",
        uTotal: 18,
        devices: [{ id: "srv4u", slug: "generic-server-4u", uStart: 2, uHeight: 4, face: "front" }],
      });

      const ports = resolvePorts(rack);
      const result = routeCables({
        rack,
        ports,
        hardware: rack.hardware,
        cables: rack.cables,
      });

      expect(result.diagnostics.some((d) => d.code === "DEVICE_DEPTH_EXCEEDS_RACK")).toBe(true);
    });

    it("surfaces depth diagnostics end-to-end through renderRack from YAML", () => {
      const yaml = `
schemaVersion: "1.1.0"
name: Shallow Rack Demo
model: generic-open-cabinet
devices:
  - id: srv1
    slug: generic-server-4u
    uStart: 1
    uHeight: 4
    face: front
`;
      const parsed = parseRackYaml(yaml);
      expect(parsed.ok).toBe(true);

      const rendered = renderRack(yaml);
      expect(rendered.ok).toBe(true);
      expect(rendered.diagnostics.some((d) => d.code === "DEVICE_DEPTH_EXCEEDS_RACK")).toBe(true);
    });
  });
});
