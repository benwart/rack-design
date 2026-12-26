import { describe, expect, it } from "vitest";
import {
  composeRackSvg,
  createDefaultRegistry,
  type ModuleBaySpec,
  type ModuleSpec,
  moduleBayMatchesFace,
  RAIL_WIDTH_MM,
  type RackSpec,
  resolvePorts,
  routeCables,
  sideChannelWidthMm,
  validateDeviceSlots,
} from "../../src/index.js";

const KEYSTONE_RJ45_MODULE: ModuleSpec = {
  slug: "test-keystone-rj45",
  name: "Cat6 RJ45 Keystone",
  widthMm: 15,
  heightMm: 22,
  formFactor: "keystone",
  ports: [
    {
      portId: "front",
      face: "front",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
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
      nx: 0.5,
      ny: 0.5,
      exitDir: "out",
    },
  ],
};

const KEYSTONE_AUTO_LAYOUT_MODULE: ModuleSpec = {
  slug: "test-keystone-auto",
  name: "Auto-Layout Dual-Face Keystone",
  widthMm: 15,
  heightMm: 22,
  formFactor: "keystone",
  ports: [
    { portId: "front", face: "front", connector: "rj45", category: "data" },
    { portId: "rear", face: "rear", connector: "rj45", category: "data" },
  ],
};

const KEYSTONE_BLANK_MODULE: ModuleSpec = {
  slug: "test-keystone-blank",
  name: "Blank Keystone",
  widthMm: 15,
  heightMm: 22,
  formFactor: "keystone",
  ports: [],
};

const DUAL_FACE_BAYS: readonly ModuleBaySpec[] = [
  {
    id: "ks-1",
    widthMm: 15,
    heightMm: 22,
    dyMm: 17,
    dxMm: 13.4,
    maxBaySpan: 1,
    acceptedFormFactors: ["keystone"],
    face: "both",
  },
  {
    id: "ks-2",
    widthMm: 15,
    heightMm: 22,
    dyMm: 17,
    dxMm: 30.4,
    maxBaySpan: 1,
    acceptedFormFactors: ["keystone"],
    face: "both",
  },
];

function createTestRegistry() {
  const registry = createDefaultRegistry();
  registry.registerModule(KEYSTONE_RJ45_MODULE);
  registry.registerModule(KEYSTONE_AUTO_LAYOUT_MODULE);
  registry.registerModule(KEYSTONE_BLANK_MODULE);
  return registry;
}

describe("Dual-face module bay support", () => {
  it("matches faces correctly with moduleBayMatchesFace", () => {
    expect(moduleBayMatchesFace("both", "front")).toBe(true);
    expect(moduleBayMatchesFace("both", "rear")).toBe(true);
    expect(moduleBayMatchesFace("front", "front")).toBe(true);
    expect(moduleBayMatchesFace("front", "rear")).toBe(false);
    expect(moduleBayMatchesFace("rear", "rear")).toBe(true);
    expect(moduleBayMatchesFace("rear", "front")).toBe(false);
  });

  it("resolves front and rear ports centered on narrow 15x22mm dual-face bays without mirroring X", () => {
    const registry = createTestRegistry();
    const rack: RackSpec = {
      name: "Dual-Face Port Resolution",
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "pp-1",
          name: "Keystone Panel",
          uStart: 4,
          uHeight: 1,
          face: "front",
          isFullDepth: false,
          moduleBays: DUAL_FACE_BAYS,
          modules: [
            { bay: "ks-1", slug: "test-keystone-rj45" },
            { bay: "ks-2", slug: "test-keystone-auto" },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack, registry);
    const ks1Front = ports.get("pp-1:ks-1/front");
    const ks1Rear = ports.get("pp-1:ks-1/rear");
    expect(ks1Front).toBeDefined();
    expect(ks1Rear).toBeDefined();
    expect(ks1Front?.face).toBe("front");
    expect(ks1Rear?.face).toBe("rear");
    // Non-mirrored X: front and rear ports share exact centered X and Y inside ks-1
    expect(ks1Front?.xMm).toBe(ks1Rear?.xMm);
    expect(ks1Front?.yMm).toBe(ks1Rear?.yMm);

    // Auto-layout module (no dxMm/nx) groups by portFace so 1 front + 1 rear both center horizontally
    const ks2Front = ports.get("pp-1:ks-2/front");
    const ks2Rear = ports.get("pp-1:ks-2/rear");
    expect(ks2Front?.face).toBe("front");
    expect(ks2Rear?.face).toBe("rear");
    expect(ks2Front?.xMm).toBe(ks2Rear?.xMm);
    expect(ks2Front?.xMm).toBeCloseTo((ks1Front?.xMm ?? 0) + 17, 2);
  });

  it("clamps port coordinates safely to center on sub-8mm narrow bays", () => {
    const registry = createTestRegistry();
    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "pp-narrow",
          uStart: 4,
          uHeight: 1,
          face: "front",
          moduleBays: [
            {
              id: "b1",
              widthMm: 6,
              heightMm: 6,
              dxMm: 20,
              dyMm: 10,
              face: "both",
            },
          ],
          modules: [
            {
              bay: "b1",
              widthMm: 6,
              heightMm: 6,
              ports: [
                { portId: "front", face: "front", nx: 0.5, ny: 0.5 },
                { portId: "rear", face: "rear", nx: 0.5, ny: 0.5 },
              ],
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack, registry);
    const front = ports.get("pp-narrow:b1/front");
    const rear = ports.get("pp-narrow:b1/rear");
    expect(front).toBeDefined();
    expect(rear).toBeDefined();
    expect(front?.xMm).toBe(rear?.xMm);
    expect(front?.yMm).toBe(rear?.yMm);
    expect(front?.xMm).toBeCloseTo(sideChannelWidthMm(600) + RAIL_WIDTH_MM + 20 + 3, 3);
  });

  it("preserves single-face bay behavior by forcing module ports onto the bay face", () => {
    const registry = createTestRegistry();
    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "pp-rear-only",
          uStart: 4,
          uHeight: 1,
          face: "rear",
          moduleBays: [
            {
              id: "b1",
              widthMm: 15,
              heightMm: 22,
              dxMm: 13.4,
              dyMm: 17,
              face: "rear",
            },
          ],
          modules: [{ bay: "b1", slug: "test-keystone-rj45" }],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack, registry);
    expect(ports.get("pp-rear-only:b1/front")?.face).toBe("rear");
    expect(ports.get("pp-rear-only:b1/rear")?.face).toBe("rear");
  });

  it("renders shallow dual-face device and its empty/blank/populated bays on both front and rear SVG views", () => {
    const registry = createTestRegistry();
    const rack: RackSpec = {
      name: "Empty and Populated Dual-Face Panel",
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "pp-empty",
          name: "Empty Keystone Panel",
          uStart: 4,
          uHeight: 1,
          face: "front",
          isFullDepth: false,
          moduleBays: DUAL_FACE_BAYS,
        },
        {
          id: "pp-mixed",
          name: "Mixed Keystone Panel",
          uStart: 3,
          uHeight: 1,
          face: "front",
          isFullDepth: false,
          moduleBays: DUAL_FACE_BAYS,
          modules: [
            { bay: "ks-1", slug: "test-keystone-blank" },
            { bay: "ks-2", slug: "test-keystone-rj45" },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack, registry);
    const svg = composeRackSvg(rack, ports, {
      view: "side-by-side",
      resolveModule: (slug) => registry.getModule(slug),
    });

    // Empty shallow dual-face device must render module bay arrays on both front and rear
    expect(svg).toContain('data-module-bay-array="rd-pp-empty_front"');
    expect(svg).toContain('data-module-bay-array="rd-pp-empty_rear"');
    // Mixed panel must render blank + populated modules on both front and rear
    expect(svg).toContain('data-module-bay-array="rd-pp-mixed_front"');
    expect(svg).toContain('data-module-bay-array="rd-pp-mixed_rear"');
    // Blank and populated modules appear on both faces
    expect(svg.match(/data-module="rd-pp-mixed_ks-1"/g)?.length).toBe(2);
    expect(svg.match(/data-module="rd-pp-mixed_ks-2"/g)?.length).toBe(2);
  });

  it("routes cables independently to ks-1/front on front and ks-1/rear on rear", () => {
    const registry = createTestRegistry();
    const rack: RackSpec = {
      name: "Dual-Face Cable Routing",
      uTotal: 6,
      widthMm: 600,
      devices: [
        {
          id: "pp-1",
          name: "Keystone Panel",
          uStart: 5,
          uHeight: 1,
          face: "front",
          isFullDepth: false,
          moduleBays: DUAL_FACE_BAYS,
          modules: [{ bay: "ks-1", slug: "test-keystone-rj45" }],
        },
        {
          id: "sw-front",
          name: "Front Switch",
          uStart: 4,
          uHeight: 1,
          face: "front",
          ports: [{ portId: "p1", face: "front", connector: "rj45", category: "data", dxMm: 60 }],
        },
        {
          id: "srv-rear",
          name: "Rear Server",
          uStart: 2,
          uHeight: 1,
          face: "rear",
          ports: [{ portId: "eth0", face: "rear", connector: "rj45", category: "data", dxMm: 60 }],
        },
      ],
      hardware: [],
      cables: [
        {
          id: "c-front",
          type: "cat6",
          from: { deviceId: "pp-1", portId: "ks-1/front" },
          to: { deviceId: "sw-front", portId: "p1" },
        },
        {
          id: "c-rear",
          type: "cat6",
          from: { deviceId: "pp-1", portId: "ks-1/rear" },
          to: { deviceId: "srv-rear", portId: "eth0" },
        },
      ],
    };

    const ports = resolvePorts(rack, registry);
    const routeResult = routeCables({
      rack,
      ports,
      hardware: rack.hardware,
      cables: rack.cables,
    });

    expect(routeResult.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const frontSeg = routeResult.segments.find((s) => s.cableId === "c-front");
    const rearSeg = routeResult.segments.find((s) => s.cableId === "c-rear");
    expect(frontSeg?.face).toBe("front");
    expect(rearSeg?.face).toBe("rear");
  });

  it("narrows DiagnosticLocation.face to a valid ViewFace for dual-face bay diagnostics and supports contiguous baySpan", () => {
    const registry = createTestRegistry();
    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "pp-diag",
          uStart: 4,
          uHeight: 1,
          face: "front",
          moduleBays: [
            {
              id: "ks-1",
              widthMm: 15,
              heightMm: 22,
              dxMm: 13.4,
              dyMm: 17,
              maxBaySpan: 2,
              acceptedFormFactors: ["keystone"],
              face: "both",
            },
            {
              id: "ks-2",
              widthMm: 15,
              heightMm: 22,
              dxMm: 30.4,
              dyMm: 17,
              maxBaySpan: 2,
              acceptedFormFactors: ["keystone"],
              face: "both",
            },
          ],
          modules: [
            // Contiguous 2-bay span across both dual-face bays
            {
              bay: "ks-1",
              baySpan: 2,
              widthMm: 30,
              heightMm: 22,
              formFactor: "keystone",
            },
            // Collides with ks-2 and has incompatible form factor
            {
              bay: "ks-2",
              widthMm: 15,
              heightMm: 22,
              formFactor: "mini-module",
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const diags = validateDeviceSlots(rack, registry);
    const incompat = diags.find((d) => d.code === "MODULE_FORM_FACTOR_INCOMPATIBLE");
    const collision = diags.find((d) => d.code === "MODULE_BAY_COLLISION");
    const overflow = diags.find((d) => d.code === "MODULE_SIZE_OVERFLOW");

    expect(overflow).toBeUndefined();
    expect(incompat?.location?.face).toBe("front");
    expect(collision?.location?.face).toBe("front");
  });
});
