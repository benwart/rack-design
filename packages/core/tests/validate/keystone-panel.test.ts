import { describe, expect, it } from "vitest";
import {
  BUILTIN_MODULES,
  CLEAR_OPENING_MM,
  createDefaultRegistry,
  renderRack,
  resolvePorts,
  U_HEIGHT_MM,
  validateDeviceSlots,
} from "../../src/index.js";

const TITLE_PILL_BOTTOM_MM = 14.2;

describe("Built-in 24-bay blank keystone patch panels", () => {
  const panelSlugs = [
    "generic-keystone-patch-panel-24",
    "ubiquiti-uacc-rack-panel-patch-blank-24",
  ] as const;

  it.each(panelSlugs)(
    "registers %s with 24 dual-face bays fitting inside clear opening and clearing 1U title pill",
    (slug) => {
      const registry = createDefaultRegistry();
      const metadata = registry.getMetadata(slug);
      const overlay = registry.getOverlay(slug);

      expect(metadata).toBeDefined();
      expect(overlay).toBeDefined();
      expect(metadata?.uHeight).toBe(1);
      expect(metadata?.isFullDepth).toBe(false);
      expect(metadata?.interfaces).toEqual([]);
      expect(overlay?.ports).toEqual([]);

      const bays = metadata?.moduleBays ?? [];
      expect(bays).toHaveLength(24);

      for (let i = 0; i < bays.length; i++) {
        const bay = bays[i];
        const expectedDxMm = Number((13.4 + i * 17 + Math.floor(i / 6) * 6).toFixed(2));
        expect(bay?.id).toBe(`ks-${i + 1}`);
        expect(bay?.widthMm).toBe(15);
        expect(bay?.heightMm).toBe(22);
        expect(bay?.dyMm).toBe(17);
        expect(bay?.dxMm).toBe(expectedDxMm);
        expect(bay?.maxBaySpan).toBe(1);
        expect(bay?.acceptedFormFactors).toEqual(["keystone"]);
        expect(bay?.face).toBe("both");

        const rightEdge = (bay?.dxMm ?? 0) + (bay?.widthMm ?? 0);
        expect(rightEdge).toBeLessThanOrEqual(CLEAR_OPENING_MM);
        expect(bay?.dyMm ?? 0).toBeGreaterThan(TITLE_PILL_BOTTOM_MM);
        expect((bay?.dyMm ?? 0) + (bay?.heightMm ?? 0)).toBeLessThanOrEqual(U_HEIGHT_MM);

        if (i > 0) {
          const prev = bays[i - 1];
          const prevRight = (prev?.dxMm ?? 0) + (prev?.widthMm ?? 0);
          expect(bay?.dxMm ?? 0).toBeGreaterThan(prevRight);
        }
      }
    },
  );

  it("exposes UniFi manufacturer/model metadata on ubiquiti-uacc-rack-panel-patch-blank-24", () => {
    const registry = createDefaultRegistry();
    const generic = registry.getMetadata("generic-keystone-patch-panel-24");
    const unifi = registry.getMetadata("ubiquiti-uacc-rack-panel-patch-blank-24");

    expect(unifi?.manufacturer).toBe("Ubiquiti");
    expect(unifi?.model).toBe(
      "24-Port Blank Keystone Patch Panel (UACC-Rack-Panel-Patch-Blank-24)",
    );
    expect(unifi?.moduleBays).toEqual(generic?.moduleBays);
  });
});

describe("Built-in keystone modules", () => {
  it("registers keystone-cat6-rj45, keystone-cat6a-rj45, and keystone-blank in BUILTIN_MODULES", () => {
    const registry = createDefaultRegistry();

    const cat6 = registry.getModule("keystone-cat6-rj45");
    expect(cat6).toBeDefined();
    expect(cat6?.widthMm).toBe(15);
    expect(cat6?.heightMm).toBe(22);
    expect(cat6?.formFactor).toBe("keystone");
    expect(cat6?.ports).toHaveLength(2);
    expect(cat6?.ports).toEqual([
      {
        portId: "front",
        face: "front",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 1,
        poeWatts: 90,
        nx: 0.5,
        ny: 0.5,
        exitDir: "out",
      },
      {
        portId: "rear",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 1,
        poeWatts: 90,
        nx: 0.5,
        ny: 0.5,
        exitDir: "out",
      },
    ]);

    const cat6a = registry.getModule("keystone-cat6a-rj45");
    expect(cat6a).toBeDefined();
    expect(cat6a?.widthMm).toBe(15);
    expect(cat6a?.heightMm).toBe(22);
    expect(cat6a?.formFactor).toBe("keystone");
    expect(cat6a?.ports).toHaveLength(2);
    expect(cat6a?.ports.every((p) => p.maxSpeedGbps === 10 && p.poeWatts === 90)).toBe(true);

    const blank = registry.getModule("keystone-blank");
    expect(blank).toBeDefined();
    expect(blank?.widthMm).toBe(15);
    expect(blank?.heightMm).toBe(22);
    expect(blank?.formFactor).toBe("keystone");
    expect(blank?.ports).toEqual([]);

    expect(BUILTIN_MODULES.map((m) => m.slug)).toEqual(
      expect.arrayContaining(["keystone-cat6-rj45", "keystone-cat6a-rj45", "keystone-blank"]),
    );
  });

  it("resolves ks-N/front and ks-N/rear RJ45 ports on both faces and 0 ports for keystone-blank", () => {
    const registry = createDefaultRegistry();
    const ports = resolvePorts(
      {
        name: "Keystone Module Port Resolution",
        uTotal: 4,
        widthMm: 600,
        devices: [
          {
            id: "pp-1",
            slug: "generic-keystone-patch-panel-24",
            uStart: 4,
            uHeight: 1,
            face: "front",
            modules: [
              { bay: "ks-1", slug: "keystone-cat6-rj45" },
              { bay: "ks-2", slug: "keystone-cat6a-rj45" },
              { bay: "ks-3", slug: "keystone-blank" },
            ],
          },
        ],
        hardware: [],
        cables: [],
      },
      registry,
    );

    const ks1Front = ports.get("pp-1:ks-1/front");
    const ks1Rear = ports.get("pp-1:ks-1/rear");
    expect(ks1Front?.face).toBe("front");
    expect(ks1Rear?.face).toBe("rear");
    expect(ks1Front?.connector).toBe("rj45");
    expect(ks1Rear?.connector).toBe("rj45");
    expect(ks1Front?.maxSpeedGbps).toBe(1);
    expect(ks1Rear?.maxSpeedGbps).toBe(1);
    expect(ks1Front?.poeWatts).toBe(90);
    expect(ks1Front?.xMm).toBe(ks1Rear?.xMm);
    expect(ks1Front?.yMm).toBe(ks1Rear?.yMm);

    const ks2Front = ports.get("pp-1:ks-2/front");
    const ks2Rear = ports.get("pp-1:ks-2/rear");
    expect(ks2Front?.face).toBe("front");
    expect(ks2Rear?.face).toBe("rear");
    expect(ks2Front?.maxSpeedGbps).toBe(10);
    expect(ks2Rear?.maxSpeedGbps).toBe(10);
    expect(ks2Front?.poeWatts).toBe(90);

    const ks3Ports = [...ports.keys()].filter((k) => k.startsWith("pp-1:ks-3/"));
    expect(ks3Ports).toEqual([]);
  });

  it("emits MODULE_FORM_FACTOR_INCOMPATIBLE when installing a non-keystone module in a keystone bay", () => {
    const registry = createDefaultRegistry();
    const diags = validateDeviceSlots(
      {
        name: "Keystone Form Factor Validation",
        uTotal: 4,
        widthMm: 600,
        devices: [
          {
            id: "pp-1",
            slug: "ubiquiti-uacc-rack-panel-patch-blank-24",
            uStart: 4,
            uHeight: 1,
            face: "front",
            modules: [
              {
                bay: "ks-1",
                name: "Wrong Form Factor",
                formFactor: "compact-kvm",
                widthMm: 15,
                heightMm: 22,
              },
            ],
          },
        ],
        hardware: [],
        cables: [],
      },
      registry,
    );

    expect(diags.some((d) => d.code === "MODULE_FORM_FACTOR_INCOMPATIBLE")).toBe(true);
  });

  it("renders front and rear SVG views cleanly with cables connected to ks-1/front and ks-1/rear", () => {
    const result = renderRack(
      `
name: Keystone Patch Panel End-to-End
uTotal: 6
widthMm: 600
devices:
  - id: pp-1
    name: 24-Bay Keystone Panel
    slug: generic-keystone-patch-panel-24
    uStart: 5
    uHeight: 1
    face: front
    modules:
      - bay: ks-1
        slug: keystone-cat6-rj45
      - bay: ks-2
        slug: keystone-cat6a-rj45
      - bay: ks-3
        slug: keystone-blank
  - id: sw-1
    name: Access Switch
    slug: generic-switch-24p-poe
    uStart: 3
    uHeight: 1
    face: front
  - id: srv-1
    name: App Server
    slug: generic-server-1u
    uStart: 1
    uHeight: 1
    face: front
    isFullDepth: true
cables:
  - id: c-front
    type: cat6
    from: pp-1:ks-1/front
    to: sw-1:eth1
    label: Patch Front
  - id: c-rear
    type: cat6
    from: pp-1:ks-1/rear
    to: srv-1:nic1
    label: Structured Rear
`,
      { view: "side-by-side" },
    );

    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.svg).toContain('data-module-bay-array="rd-pp-1_front"');
    expect(result.svg).toContain('data-module-bay-array="rd-pp-1_rear"');
    expect(result.svg?.match(/data-module="rd-pp-1_ks-1"/g)?.length).toBe(2);
    expect(result.svg?.match(/data-module="rd-pp-1_ks-2"/g)?.length).toBe(2);
    expect(result.svg?.match(/data-module="rd-pp-1_ks-3"/g)?.length).toBe(2);

    const frontSeg = result.routeResult?.segments.find((s) => s.cableId === "c-front");
    const rearSeg = result.routeResult?.segments.find((s) => s.cableId === "c-rear");
    expect(frontSeg?.face).toBe("front");
    expect(rearSeg?.face).toBe("rear");
  });
});

describe("End-to-end keystone patch panel YAML with bay ranges", () => {
  const panelSlugs = [
    "ubiquiti-uacc-rack-panel-patch-blank-24",
    "generic-keystone-patch-panel-24",
  ] as const;

  it.each(panelSlugs)(
    "renders %s with schemaVersion 2.0.0, bay ranges, blank inserts, empty bays, and front+rear cables with 0 diagnostics",
    (panelSlug) => {
      const yaml = `
schemaVersion: "2.0.0"
name: Modular Keystone Patch Panel Integration (${panelSlug})
uTotal: 6
widthMm: 800
devices:
  - id: sw-1
    name: Core 24P Switch
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pp-1
    name: 24-Bay Blank Keystone Patch Panel
    slug: ${panelSlug}
    uStart: 5
    uHeight: 1
    face: front
    modules:
      - bays: "ks-1..ks-12"
        slug: keystone-cat6-rj45
      - bays: "ks-13..ks-16"
        slug: keystone-blank
  - id: srv-1
    name: App Server 01
    slug: generic-server-1u
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
cables:
  - id: c-front-1
    type: cat6
    from: pp-1:ks-1/front
    to: sw-1:eth1
    label: Front Patch 1
  - id: c-rear-1
    type: cat6
    from: pp-1:ks-1/rear
    to: srv-1:nic1
    label: Rear Structured 1
`;

      const result = renderRack(yaml, { view: "side-by-side" });
      expect(result.ok).toBe(true);
      expect(result.diagnostics).toEqual([]);
      expect(result.svg).toBeDefined();

      // Both front and rear module bay arrays are rendered
      expect(result.svg).toContain('data-module-bay-array="rd-pp-1_front"');
      expect(result.svg).toContain('data-module-bay-array="rd-pp-1_rear"');

      // Populated Cat6 keystones (ks-1..ks-12) and blanks (ks-13..ks-16) render on both faces
      for (let i = 1; i <= 16; i++) {
        const matches = result.svg?.match(new RegExp(`data-module="rd-pp-1_ks-${i}"`, "g"));
        expect(matches?.length, `ks-${i} should render on front and rear`).toBe(2);
      }

      // Empty bays (ks-17..ks-24) have no installed module elements
      for (let i = 17; i <= 24; i++) {
        expect(result.svg).not.toContain(`data-module="rd-pp-1_ks-${i}"`);
      }

      // Front and rear cables route cleanly on their respective faces
      const frontSeg = result.routeResult?.segments.find((s) => s.cableId === "c-front-1");
      const rearSeg = result.routeResult?.segments.find((s) => s.cableId === "c-rear-1");
      expect(frontSeg?.face).toBe("front");
      expect(rearSeg?.face).toBe("rear");
    },
  );

  it("keeps the docs/examples.md Modular Keystone Patch Panel showcase diagnostic-free", async () => {
    const fsModuleId = "node:fs";
    const fsMod = (await import(fsModuleId)) as {
      readFileSync: (filePath: string, encoding: string) => string;
    };
    const examplesMd = fsMod.readFileSync("docs/examples.md", "utf8");
    const blocks = [...examplesMd.matchAll(/```rack\n([\s\S]*?)```/g)]
      .map((m) => m[1])
      .filter((b): b is string => b !== undefined);
    const keystoneYaml = blocks.find((b) =>
      b.includes("slug: ubiquiti-uacc-rack-panel-patch-blank-24"),
    );

    expect(keystoneYaml).toBeDefined();
    if (!keystoneYaml) {
      return;
    }

    // Wave 2B bumps docs/examples.md to schemaVersion "2.0.0"
    const normalizedYaml = keystoneYaml.replace('schemaVersion: "1.1.0"', 'schemaVersion: "2.0.0"');
    const result = renderRack(normalizedYaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.svg).toContain('data-module-bay-array="rd-pp-keystone_front"');
    expect(result.svg).toContain('data-module-bay-array="rd-pp-keystone_rear"');
  });
});
