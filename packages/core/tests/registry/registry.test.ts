import { describe, expect, it } from "vitest";
import { createDefaultRegistry, DeviceRegistry, resolvePorts } from "../../src/registry/index.js";
import { PANEL_WIDTH_MM, sideChannelWidthMm, U_HEIGHT_MM, uToTopYMm } from "../../src/standards.js";
import type { DeviceMetadata, PortOverlay, RackSpec } from "../../src/types.js";

describe("DeviceRegistry", () => {
  it("preloads at least 6 clean-room NetBox-compatible devices with port overlays", () => {
    const registry = createDefaultRegistry();
    const slugs = registry.listSlugs();
    expect(slugs.length).toBeGreaterThanOrEqual(6);

    for (const slug of slugs) {
      const meta = registry.getMetadata(slug);
      const overlay = registry.getOverlay(slug);
      expect(meta, `missing metadata for ${slug}`).toBeDefined();
      expect(overlay, `missing overlay for ${slug}`).toBeDefined();
      expect(
        (overlay?.ports.length ?? 0) +
          (meta?.moduleBays?.length ?? 0) +
          (meta?.shelf !== undefined ? 1 : 0),
        `${slug} must expose ports, moduleBays, or shelf`,
      ).toBeGreaterThan(0);
    }
  });

  it("supports registering custom NetBox metadata and port overlays", () => {
    const registry = new DeviceRegistry({ includeBuiltins: false });
    expect(registry.listSlugs()).toEqual([]);

    const meta: DeviceMetadata = {
      slug: "custom-firewall-1u",
      manufacturer: "Acme",
      model: "FW-100",
      uHeight: 1,
      isFullDepth: false,
      interfaces: [
        { name: "wan0", connector: "rj45", category: "data", face: "front" },
        { name: "lan0", connector: "rj45", category: "data", face: "front" },
      ],
    };
    const overlay: PortOverlay = {
      slug: "custom-firewall-1u",
      uHeight: 1,
      ports: [
        { portId: "wan0", face: "front", connector: "rj45", category: "data", dxMm: 50, dyMm: 22 },
        { portId: "lan0", face: "front", connector: "rj45", category: "data", nx: 0.5, ny: 0.5 },
      ],
    };
    registry.registerMetadata(meta);
    registry.registerOverlay(overlay);

    expect(registry.getMetadata("custom-firewall-1u")).toEqual(meta);
    expect(registry.getOverlay("custom-firewall-1u")).toEqual(overlay);
    expect(registry.listSlugs()).toEqual(["custom-firewall-1u"]);
  });
});

describe("resolvePorts()", () => {
  it("resolves dxMm/dyMm and normalized nx/ny into canonical EIA-310 world coordinates", () => {
    const registry = createDefaultRegistry();
    const rack: RackSpec = {
      uTotal: 12,
      widthMm: 800,
      devices: [
        {
          id: "fw1",
          uStart: 12,
          uHeight: 1,
          face: "front",
          ports: [
            {
              portId: "abs-1",
              face: "front",
              connector: "rj45",
              category: "data",
              dxMm: 40,
              dyMm: 20,
              exitDir: "down",
            },
            {
              portId: "norm-1",
              face: "rear",
              connector: "c14",
              category: "power",
              nx: 0.5,
              ny: 0.5,
              exitDir: "out",
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack, registry);
    const panelLeft = sideChannelWidthMm(800);
    const topY = uToTopYMm(12, 12, 1);

    const absPort = ports.get("fw1:abs-1");
    expect(absPort).toBeDefined();
    expect(absPort?.xMm).toBeCloseTo(panelLeft + 40, 4);
    expect(absPort?.yMm).toBeCloseTo(topY + 20, 4);
    expect(absPort?.exitDir).toBe("down");
    expect(absPort?.face).toBe("front");

    const normPort = ports.get("fw1:norm-1");
    expect(normPort).toBeDefined();
    expect(normPort?.xMm).toBeCloseTo(panelLeft + PANEL_WIDTH_MM * 0.5, 4);
    expect(normPort?.yMm).toBeCloseTo(topY + U_HEIGHT_MM * 0.5, 4);
    expect(normPort?.face).toBe("rear");
    expect(normPort?.category).toBe("power");
  });

  it("resolves built-in device overlays and lets inline device ports override them", () => {
    const rack: RackSpec = {
      uTotal: 24,
      widthMm: 600,
      devices: [
        {
          id: "sw1",
          slug: "generic-switch-24p-poe",
          uStart: 24,
          uHeight: 1,
          face: "front",
          ports: [
            {
              portId: "eth1",
              face: "front",
              connector: "rj45",
              category: "data",
              dxMm: 99,
              dyMm: 11,
            },
          ],
        },
        {
          id: "srv1",
          slug: "generic-server-1u",
          uStart: 10,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const panelLeft = sideChannelWidthMm(600);

    // Inline override takes precedence for eth1
    const overridden = ports.get("sw1:eth1");
    expect(overridden?.xMm).toBeCloseTo(panelLeft + 99, 4);
    expect(overridden?.yMm).toBeCloseTo(11, 4);

    // Other switch ports resolved from built-in overlay
    expect(ports.get("sw1:eth24")).toBeDefined();
    expect(ports.get("sw1:sfp1")).toBeDefined();
    expect(ports.get("sw1:psu1")?.face).toBe("rear");

    // Server has both front and rear ports
    expect(ports.get("srv1:nic1")?.face).toBe("rear");
    expect(ports.get("srv1:psu1")?.face).toBe("rear");
    expect(ports.get("srv1:usb-front")?.face).toBe("front");
  });

  it("auto-distributes ports from NetBox DeviceMetadata when no overlay exists", () => {
    const registry = new DeviceRegistry({ includeBuiltins: false });
    registry.registerMetadata({
      slug: "meta-only-box",
      model: "MetaBox",
      uHeight: 1,
      isFullDepth: false,
      interfaces: [
        { name: "p1", connector: "rj45", category: "data", face: "front" },
        { name: "p2", connector: "rj45", category: "data", face: "front" },
      ],
      powerPorts: [{ name: "ac1", connector: "c14", category: "power", face: "rear" }],
    });

    const rack: RackSpec = {
      uTotal: 6,
      widthMm: 600,
      devices: [{ id: "box1", slug: "meta-only-box", uStart: 3, uHeight: 1, face: "front" }],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack, registry);
    const p1 = ports.get("box1:p1");
    const p2 = ports.get("box1:p2");
    const ac1 = ports.get("box1:ac1");
    expect(p1).toBeDefined();
    expect(p2).toBeDefined();
    expect(ac1).toBeDefined();
    expect(p1?.xMm).toBeLessThan(p2?.xMm ?? 0);
    expect(ac1?.face).toBe("rear");
  });
});
