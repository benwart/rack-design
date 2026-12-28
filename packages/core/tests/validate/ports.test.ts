import { describe, expect, it } from "vitest";
import { renderRack } from "../../src/index.js";
import { BUILTIN_DEVICES, createDefaultRegistry, resolvePorts } from "../../src/registry/index.js";
import type { RackSpec, ResolvedPort } from "../../src/types.js";
import { MAX_PORT_OVERLAP_DIAGNOSTICS, validatePorts } from "../../src/validate/ports.js";

describe("validatePorts (PORT_OVERLAP & PORT_OUT_OF_BOUNDS)", () => {
  it("emits PORT_OVERLAP error when two port centers coincide (< 1 mm)", () => {
    const yaml = `
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 600
devices:
  - id: dev-1
    uStart: 4
    uHeight: 1
    ports:
      - id: p1
        face: front
        connector: rj45
        dxMm: 100
        dyMm: 22
      - id: p2
        face: front
        connector: rj45
        dxMm: 100.4
        dyMm: 22
`;
    const res = renderRack(yaml);
    expect(res.ok).toBe(true);
    const overlaps = res.diagnostics.filter((d) => d.code === "PORT_OVERLAP");
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]?.severity).toBe("error");
    expect(overlaps[0]?.message).toContain("coincident");
  });

  it("emits PORT_OVERLAP warning when physical envelopes overlap (> 0.05 mm)", () => {
    const yaml = `
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 600
devices:
  - id: dev-1
    uStart: 4
    uHeight: 1
    ports:
      - id: p1
        face: front
        connector: rj45
        dxMm: 100
        dyMm: 22
      - id: p2
        face: front
        connector: rj45
        dxMm: 110
        dyMm: 22
`;
    const res = renderRack(yaml);
    expect(res.ok).toBe(true);
    const overlaps = res.diagnostics.filter((d) => d.code === "PORT_OVERLAP");
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]?.severity).toBe("warning");
  });

  it("emits PORT_OUT_OF_BOUNDS warning when a port extends past its host chassis or module", () => {
    const yaml = `
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 600
devices:
  - id: dev-1
    uStart: 4
    uHeight: 1
    ports:
      - id: edge-vga
        face: front
        connector: vga
        dxMm: 465
        dyMm: 22
`;
    const res = renderRack(yaml);
    expect(res.ok).toBe(true);
    const oob = res.diagnostics.filter((d) => d.code === "PORT_OUT_OF_BOUNDS");
    expect(oob).toHaveLength(1);
    expect(oob[0]?.severity).toBe("warning");
  });

  it("respects rotationDeg when checking bounds (HDMI rotated 90 deg fits in 15x22 keystone bay)", () => {
    const yaml = `
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 600
devices:
  - id: pp-1
    slug: generic-keystone-patch-panel-24
    uStart: 4
    uHeight: 1
    modules:
      - bay: ks-1
        slug: keystone-hdmi
`;
    const res = renderRack(yaml);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.ports?.get("pp-1:ks-1/front")?.rotationDeg).toBe(90);
  });

  it("auto-rotates wide connectors 90 deg on vertical PCIe brackets so they stay in bounds", () => {
    const yaml = `
schemaVersion: "2.0.0"
uTotal: 6
widthMm: 600
devices:
  - id: srv-4u
    slug: generic-server-4u
    uStart: 1
    uHeight: 4
    cards:
      - slot: slot-1
        name: Serial DB9 Card
        height: full-height
        slotWidth: 1
        ports:
          - id: ser1
            face: rear
            connector: db9
`;
    const res = renderRack(yaml);
    expect(res.ok).toBe(true);
    const port = res.ports?.get("srv-4u:slot-1/ser1");
    expect(port?.rotationDeg).toBe(90);
    expect(res.diagnostics.filter((d) => d.code === "PORT_OUT_OF_BOUNDS")).toEqual([]);
  });

  it("reports zero PORT_OVERLAP and zero PORT_OUT_OF_BOUNDS across all built-in devices and D-series panel", () => {
    const registry = createDefaultRegistry();
    for (const entry of BUILTIN_DEVICES) {
      const rack: RackSpec = {
        schemaVersion: "2.0.0",
        uTotal: Math.max(4, entry.metadata.uHeight + 1),
        widthMm: 600,
        devices: [
          {
            id: "dev-1",
            slug: entry.metadata.slug,
            uStart: 1,
            uHeight: entry.metadata.uHeight,
            face: "front",
          },
        ],
        hardware: [],
        cables: [],
      };
      const ports = resolvePorts(rack, registry);
      const diags = validatePorts(rack, { ports, registry });
      expect(diags, `builtin device ${entry.metadata.slug}`).toEqual([]);
    }

    const dSeriesYaml = `
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 600
devices:
  - id: dp-1
    slug: generic-dseries-panel-16
    uStart: 4
    uHeight: 1
    modules:
      - bays: "d-1..d-4"
        slug: dseries-xlr-3
      - bays: "d-5..d-8"
        slug: dseries-ethercon
      - bays: "d-9..d-10"
        slug: dseries-speakon
      - bays: "d-11..d-12"
        slug: dseries-powercon-20a
      - bays: "d-13..d-16"
        slug: dseries-blank
`;
    const dRes = renderRack(dSeriesYaml);
    expect(dRes.ok).toBe(true);
    expect(dRes.diagnostics).toEqual([]);
  });

  it("caps PORT_OVERLAP diagnostics and completes quickly on 250+ coincident ports", () => {
    const rack: RackSpec = {
      schemaVersion: "2.0.0",
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "dev-1",
          uStart: 1,
          uHeight: 1,
          face: "front",
        },
      ],
      hardware: [],
      cables: [],
    };
    const ports = new Map<string, ResolvedPort>();
    for (let i = 0; i < 300; i++) {
      const key = `dev-1:p${i}`;
      ports.set(key, {
        key,
        deviceId: "dev-1",
        portId: `p${i}`,
        face: "front",
        xMm: 200,
        yMm: 22,
        exitDir: "left",
        connector: "rj45",
        rotationDeg: 0,
      });
    }

    const start = Date.now();
    const diags = validatePorts(rack, { ports });
    const elapsedMs = Date.now() - start;

    const overlaps = diags.filter((d) => d.code === "PORT_OVERLAP");
    expect(overlaps.length).toBe(MAX_PORT_OVERLAP_DIAGNOSTICS);
    expect(elapsedMs).toBeLessThan(100);
  });
});
