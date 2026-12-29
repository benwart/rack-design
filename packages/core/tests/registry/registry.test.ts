import { describe, expect, it } from "vitest";
import {
  BUILTIN_CABLES,
  BUILTIN_DEVICES,
  BUILTIN_RACK_MODELS,
  BUILTIN_ZERO_U_PDUS,
  computePcieSlotGeometries,
  computeRackPowerSummary,
  computeShelfGeometry,
  computeZeroUPduGeometry,
  createDefaultRegistry,
  DeviceRegistry,
  normalizeDriveBayArrays,
  resolveCableSpec,
  resolveInstalledCards,
  resolvePorts,
  resolveRackConfiguration,
  resolveShelfItems,
  resolveZeroUPduPorts,
} from "../../src/registry/index.js";
import {
  CABLE_DEFAULTS,
  PANEL_WIDTH_MM,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../../src/standards.js";
import type {
  CableCatalogSpec,
  CableSpec,
  DeviceMetadata,
  PortOverlay,
  RackModelSpec,
  RackSpec,
} from "../../src/types.js";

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

  it("forwards port direction across device metadata, inline ports, modules, PCIe cards, and shelf items, and stores power metadata", () => {
    const registry = new DeviceRegistry({ includeBuiltins: false });
    registry.registerMetadata({
      slug: "meta-dir-box",
      model: "DirBox",
      uHeight: 2,
      isFullDepth: true,
      power: { maxPowerWatts: 650, psuCount: 2, psuRedundant: true, psuHotSwap: true },
      interfaces: [
        {
          name: "eth0",
          connector: "rj45",
          category: "data",
          face: "front",
          direction: "bidirectional",
        },
      ],
      powerPorts: [
        { name: "ac-in", connector: "c14", category: "power", face: "rear", direction: "input" },
      ],
    });

    const rack: RackSpec = {
      uTotal: 12,
      widthMm: 800,
      devices: [
        {
          id: "srv1",
          slug: "meta-dir-box",
          uStart: 10,
          uHeight: 2,
          face: "front",
          ports: [
            {
              portId: "rps-in",
              face: "rear",
              connector: "usp-rps",
              category: "power",
              direction: "input",
            },
          ],
          moduleBays: [
            { id: "psu1", widthMm: 80, face: "rear", bayKind: "psu", hotSwappable: true },
          ],
          modules: [
            {
              bay: "psu1",
              name: "750W PSU",
              ports: [
                {
                  portId: "inlet",
                  face: "rear",
                  connector: "c14",
                  category: "power",
                  direction: "input",
                },
              ],
            },
          ],
          pcieSlots: [{ id: "slot1", height: "low-profile", face: "rear" }],
          cards: [
            {
              slot: "slot1",
              name: "25G NIC",
              ports: [
                {
                  portId: "sfp1",
                  face: "rear",
                  connector: "sfp28",
                  category: "data",
                  direction: "bidirectional",
                },
              ],
            },
          ],
        },
        {
          id: "shelf1",
          uStart: 6,
          uHeight: 2,
          face: "front",
          shelf: { mountStyle: "cantilever" },
          shelfItems: [
            {
              id: "gps1",
              name: "GPS Clock",
              widthMm: 120,
              heightMm: 36,
              ports: [
                {
                  portId: "rf1",
                  face: "rear",
                  connector: "sma",
                  category: "data",
                  direction: "input",
                },
                {
                  portId: "pps1",
                  face: "front",
                  connector: "bnc",
                  category: "data",
                  direction: "output",
                },
              ],
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    expect(registry.getMetadata("meta-dir-box")?.power).toEqual({
      maxPowerWatts: 650,
      psuCount: 2,
      psuRedundant: true,
      psuHotSwap: true,
    });

    const ports = resolvePorts(rack, registry);
    expect(ports.get("srv1:eth0")?.direction).toBe("bidirectional");
    expect(ports.get("srv1:ac-in")?.direction).toBe("input");
    expect(ports.get("srv1:rps-in")?.direction).toBe("input");
    expect(ports.get("srv1:psu1/inlet")?.direction).toBe("input");
    expect(ports.get("srv1:slot1/sfp1")?.direction).toBe("bidirectional");
    expect(ports.get("shelf1:gps1/rf1")?.direction).toBe("input");
    expect(ports.get("shelf1:gps1/pps1")?.direction).toBe("output");
  });
});

describe("Built-in rack models, resolveRackConfiguration(), and device depth defaults", () => {
  it("preloads generic-42u-solid-rack and generic-open-cabinet in createDefaultRegistry()", () => {
    const registry = createDefaultRegistry();
    expect(registry.listRackModelSlugs()).toEqual([
      "generic-42u-solid-rack",
      "generic-open-cabinet",
    ]);
    expect(BUILTIN_RACK_MODELS).toHaveLength(2);

    const solid = registry.getRackModel("generic-42u-solid-rack");
    expect(solid).toMatchObject({
      uHeight: 42,
      widthMm: 600,
      depthMm: 1000,
      usableDepthMm: 850,
      sideCableClearanceMm: 58.7,
      finish: "matte-black",
      enclosure: {
        frontDoor: { material: "open" },
        rearDoor: { material: "open" },
        leftPanel: { material: "solid" },
        rightPanel: { material: "solid" },
        topPanel: { material: "solid" },
      },
    });

    const openCab = registry.getRackModel("generic-open-cabinet");
    expect(openCab).toMatchObject({
      uHeight: 18,
      widthMm: 600,
      depthMm: 800,
      usableDepthMm: 720,
      sideCableClearanceMm: 58.7,
      finish: "matte-black",
      enclosure: {
        frontDoor: { material: "open" },
        rearDoor: { material: "open" },
        leftPanel: { material: "open" },
        rightPanel: { material: "open" },
        topPanel: { material: "open" },
      },
    });
  });

  it("supports registering custom rack models in DeviceRegistry", () => {
    const registry = new DeviceRegistry({ includeBuiltins: false });
    expect(registry.listRackModelSlugs()).toEqual([]);

    const customModel: RackModelSpec = {
      slug: "custom-24u-mesh",
      name: "Custom 24U Mesh Cabinet",
      uHeight: 24,
      widthMm: 800,
      depthMm: 1200,
      usableDepthMm: 1050,
      finish: "white",
      enclosure: {
        frontDoor: { material: "mesh" },
        rearDoor: { material: "perforated" },
        leftPanel: { material: "solid" },
        rightPanel: { material: "solid" },
        topPanel: { material: "solid" },
      },
    };
    registry.registerRackModel(customModel);
    expect(registry.getRackModel("custom-24u-mesh")).toEqual(customModel);
    expect(registry.listRackModelSlugs()).toEqual(["custom-24u-mesh"]);
  });

  it("layers inline rack overrides and per-face enclosure merges over rack models", () => {
    const registry = createDefaultRegistry();
    const rack: RackSpec = {
      model: "generic-42u-solid-rack",
      uTotal: 42,
      widthMm: 600,
      enclosure: {
        frontDoor: { material: "glass", lockable: true },
        leftPanel: { material: "open" },
      },
      devices: [],
      hardware: [],
      cables: [],
    };

    const resolved = resolveRackConfiguration(rack, (slug) => registry.getRackModel(slug));
    expect(resolved.depthMm).toBe(1000);
    expect(resolved.usableDepthMm).toBe(850);
    expect(resolved.finish).toBe("matte-black");
    expect(resolved.enclosure.frontDoor).toEqual({ material: "glass", lockable: true });
    expect(resolved.enclosure.leftPanel).toEqual({ material: "open" });
    // Unspecified faces inherit from model
    expect(resolved.enclosure.rearDoor).toEqual({ material: "open" });
    expect(resolved.enclosure.rightPanel).toEqual({ material: "solid" });
    expect(resolved.enclosure.topPanel).toEqual({ material: "solid" });
  });

  it("falls back to 1000mm outer / 850mm usable depth when neither model nor depthMm is set", () => {
    const resolved = resolveRackConfiguration({
      uTotal: 12,
      widthMm: 600,
      devices: [],
      hardware: [],
      cables: [],
    });
    expect(resolved.depthMm).toBe(1000);
    expect(resolved.usableDepthMm).toBe(850);
    expect(resolved.leftCableClearanceMm).toBeCloseTo(sideChannelWidthMm(600), 4);
    expect(resolved.rightCableClearanceMm).toBeCloseTo(sideChannelWidthMm(600), 4);

    const customDepth = resolveRackConfiguration({
      uTotal: 12,
      widthMm: 800,
      depthMm: 1200,
      devices: [],
      hardware: [],
      cables: [],
    });
    expect(customDepth.depthMm).toBe(1200);
    expect(customDepth.usableDepthMm).toBe(1050);
  });

  it("provides realistic depthMm <= 760mm on every built-in device", () => {
    for (const entry of BUILTIN_DEVICES) {
      expect(entry.metadata.depthMm, `missing depthMm on ${entry.metadata.slug}`).toBeGreaterThan(
        0,
      );
      expect(entry.metadata.depthMm).toBeLessThanOrEqual(760);
    }
  });
});

describe("Built-in cable catalog, DeviceRegistry cables, and resolveCableSpec()", () => {
  it("preloads generic specialty and AV BUILTIN_CABLES in createDefaultRegistry()", () => {
    const registry = createDefaultRegistry();
    expect(BUILTIN_CABLES).toHaveLength(14);
    expect(registry.listCableSlugs()).toEqual([
      "ethercon-cat6a-1m",
      "ethercon-cat6a-2m",
      "generic-hdmi-aoc-5m",
      "generic-usb-c-to-console-serial-1.8m",
      "generic-usb-c-to-db9-serial-1.8m",
      "hdmi-2.1-1m",
      "hdmi-2.1-2m",
      "powercon-1m",
      "sdi-12g-0.5m",
      "sdi-12g-1m",
      "sdi-12g-2m",
      "xlr-3-0.5m",
      "xlr-3-1m",
      "xlr-3-2m",
    ]);

    for (const avSlug of [
      "generic-av-video-switcher-2u",
      "generic-av-video-router-1u",
      "generic-av-audio-mixer-3u",
      "generic-av-wireless-rx-1u",
      "generic-av-dmx-node-1u",
      "generic-av-power-conditioner-1u",
    ]) {
      expect(registry.getMetadata(avSlug), `missing AV device ${avSlug}`).toBeDefined();
      expect(registry.getOverlay(avSlug), `missing AV overlay ${avSlug}`).toBeDefined();
    }

    for (const ksSlug of ["keystone-bnc-sdi", "keystone-hdmi"]) {
      const mod = registry.getModule(ksSlug);
      expect(mod, `missing AV keystone ${ksSlug}`).toBeDefined();
      expect(mod?.formFactor).toBe("keystone");
    }
    expect(registry.getModule("keystone-hdmi")?.ports.every((p) => p.rotationDeg === 90)).toBe(
      true,
    );
    expect(registry.getModule("keystone-xlr-3")).toBeUndefined();
    expect(registry.getModule("keystone-ethercon")).toBeUndefined();

    expect(registry.getMetadata("generic-dseries-panel-16")?.moduleBays).toHaveLength(16);
    for (const dsSlug of [
      "dseries-xlr-3",
      "dseries-ethercon",
      "dseries-speakon",
      "dseries-powercon-20a",
      "dseries-blank",
    ]) {
      const mod = registry.getModule(dsSlug);
      expect(mod, `missing D-series module ${dsSlug}`).toBeDefined();
      expect(mod?.formFactor).toBe("d-series");
    }

    const sfp28Nic = registry.getAddInCard("generic-nic-2x25g-sfp28");
    expect(sfp28Nic?.ports.every((p) => p.connector === "sfp28")).toBe(true);

    const serialDb9 = registry.getCable("generic-usb-c-to-db9-serial-1.8m");
    expect(serialDb9).toMatchObject({
      manufacturer: "Generic",
      type: "serial-rs232",
      lengthM: 1.8,
      fromConnector: "usb-c",
      toConnector: "db9",
      unidirectional: false,
    });

    const hdmiAoc = registry.getCable("generic-hdmi-aoc-5m");
    expect(hdmiAoc).toMatchObject({
      manufacturer: "Generic",
      type: "hdmi",
      lengthM: 5,
      fromConnector: "hdmi",
      toConnector: "hdmi",
      odMm: 4.5,
      minBendRadiusMm: 45,
      unidirectional: true,
      maxBandwidthGbps: 48,
    });
  });

  it("supports registering and retrieving custom CableCatalogSpec entries", () => {
    const registry = new DeviceRegistry({ includeBuiltins: false });
    expect(registry.listCableSlugs()).toEqual([]);

    const custom: CableCatalogSpec = {
      slug: "acme-dac-25g-1m",
      name: "Acme 25G SFP28 DAC (1m)",
      manufacturer: "Acme",
      type: "dac-twinax",
      lengthM: 1,
      fromConnector: "sfp28",
      toConnector: "sfp28",
      odMm: 4.8,
      minBendRadiusMm: 28,
      maxSpeedGbps: 25,
    };
    registry.registerCable(custom);
    expect(registry.getCable("acme-dac-25g-1m")).toEqual(custom);
    expect(registry.listCableSlugs()).toEqual(["acme-dac-25g-1m"]);
  });

  it("enforces inline > catalog > defaults precedence in resolveCableSpec()", () => {
    const baseCable: CableSpec = {
      id: "c-aoc",
      slug: "generic-hdmi-aoc-5m",
      from: { deviceId: "d1", portId: "p1" },
      to: { deviceId: "d2", portId: "p2" },
    };

    // Catalog overrides CABLE_DEFAULTS.hdmi (odMm 6.5 -> 4.5, minBendRadiusMm 50 -> 45, unidirectional false -> true)
    const fromCatalog = resolveCableSpec(baseCable);
    expect(fromCatalog).toBeDefined();
    expect(fromCatalog?.type).toBe("hdmi");
    expect(fromCatalog?.odMm).toBe(4.5);
    expect(fromCatalog?.minBendRadiusMm).toBe(45);
    expect(fromCatalog?.unidirectional).toBe(true);
    expect(fromCatalog?.bootClearanceMm).toBe(CABLE_DEFAULTS.hdmi.bootClearanceMm);
    expect(fromCatalog?.maxBandwidthGbps).toBe(48);

    // Inline overrides win over catalog
    const withInline = resolveCableSpec({
      ...baseCable,
      odMm: 7.0,
      minBendRadiusMm: 60,
      unidirectional: false,
      color: "#112233",
    });
    expect(withInline?.odMm).toBe(7.0);
    expect(withInline?.minBendRadiusMm).toBe(60);
    expect(withInline?.unidirectional).toBe(false);
    expect(withInline?.color).toBe("#112233");

    // Unknown slug with no type returns undefined
    const unknownNoType = resolveCableSpec({
      ...baseCable,
      slug: "nonexistent-cable",
    });
    expect(unknownNoType).toBeUndefined();

    // Unknown slug with explicit type falls back to defaults
    const unknownWithType = resolveCableSpec({
      ...baseCable,
      slug: "nonexistent-cable",
      type: "hdmi",
    });
    expect(unknownWithType?.catalog).toBeUndefined();
    expect(unknownWithType?.type).toBe("hdmi");
    expect(unknownWithType?.odMm).toBe(CABLE_DEFAULTS.hdmi.odMm);
    expect(unknownWithType?.unidirectional).toBe(false);
  });
});

describe("0U PDUs, M.2 drives, driveBay normalization, shelf-item metadata & power rollup", () => {
  it("preloads generic-pdu-0u-24p and generic-ssd-m2-nvme in createDefaultRegistry()", () => {
    const registry = createDefaultRegistry();
    expect(BUILTIN_ZERO_U_PDUS).toHaveLength(2);
    expect(registry.listZeroUPduSlugs()).toEqual(["generic-pdu-0u-24p", "generic-pdu-0u-8p"]);
    const pdu8 = registry.getZeroUPdu("generic-pdu-0u-8p");
    expect(pdu8).toBeDefined();
    expect(pdu8?.heightMm).toBe(460);
    expect(pdu8?.ports).toHaveLength(9);
    const pdu = registry.getZeroUPdu("generic-pdu-0u-24p");
    expect(pdu).toBeDefined();
    expect(pdu?.ports).toHaveLength(25);
    expect(pdu?.power).toEqual({ maxPowerWatts: 2880, nominalVoltageV: 120, maxInputAmps: 24 });

    const m2 = registry.getStorageDrive("generic-ssd-m2-nvme");
    expect(m2).toMatchObject({
      formFactor: "m.2",
      media: "nvme",
      interface: "nvme",
      pcieGen: 4,
      pcieLanes: 4,
    });
  });

  it("computes clamped 0U PDU geometry and proportionally scales ports inside shorter racks", () => {
    const registry = createDefaultRegistry();
    const catalog = registry.getZeroUPdu("generic-pdu-0u-24p");
    const rack: RackSpec = {
      uTotal: 12,
      widthMm: 600,
      devices: [],
      hardware: [{ id: "pdu-r", kind: "pdu-0u", slug: "generic-pdu-0u-24p", side: "right" }],
      cables: [],
    };
    const hw = rack.hardware[0];
    if (!hw || !catalog) {
      throw new Error("Expected 0U PDU hardware and catalog");
    }

    const geom = computeZeroUPduGeometry(rack, hw, catalog);
    const channelW = sideChannelWidthMm(600);
    expect(geom.side).toBe("right");
    expect(geom.widthMm).toBeCloseTo(channelW - 4, 2);
    expect(geom.heightMm).toBeCloseTo(12 * U_HEIGHT_MM - 8, 2);
    expect(geom.sourceHeightMm).toBe(1485);

    const pduPorts = resolveZeroUPduPorts(rack, hw, catalog);
    expect(pduPorts).toHaveLength(25);
    for (const p of pduPorts) {
      expect(p.xMm).toBeGreaterThanOrEqual(geom.xMm);
      expect(p.xMm).toBeLessThanOrEqual(geom.xMm + geom.widthMm);
      expect(p.yMm).toBeGreaterThanOrEqual(geom.yMm);
      expect(p.yMm).toBeLessThanOrEqual(geom.yMm + geom.heightMm);
    }

    const allPorts = resolvePorts(rack, registry);
    const out1 = allPorts.get("pdu-r:out1");
    expect(out1).toMatchObject({
      deviceId: "pdu-r",
      portId: "out1",
      face: "rear",
      connector: "nema-5-15",
      outletBank: "Bank A",
      switched: true,
      exitDir: "left",
    });
  });

  it("normalizes driveBay arrays and merges shelf-item manufacturer, driveBays, and power", () => {
    expect(normalizeDriveBayArrays(undefined)).toEqual([]);
    const single = { formFactor: "2.5" as const, count: 2 };
    expect(normalizeDriveBayArrays(single)).toEqual([single]);
    expect(normalizeDriveBayArrays([single])).toEqual([single]);

    const registry = new DeviceRegistry({ includeBuiltins: true });
    registry.registerShelfItem({
      slug: "custom-mini-nas",
      manufacturer: "Acme",
      name: "Mini NAS",
      widthMm: 160,
      heightMm: 40,
      power: { maxPowerWatts: 45, nominalVoltageV: 120 },
      driveBays: { formFactor: "m.2", count: 2 },
      ports: [],
    });

    const rack: RackSpec = {
      uTotal: 6,
      widthMm: 600,
      devices: [
        {
          id: "shelf-1",
          slug: "generic-shelf-1u",
          uStart: 2,
          uHeight: 1,
          face: "front",
          shelfItems: [
            {
              id: "nas-a",
              slug: "custom-mini-nas",
              power: { maxPowerWatts: 55 },
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };
    const dev = rack.devices[0];
    if (!dev) {
      throw new Error("Expected shelf device");
    }
    const shelfGeom = computeShelfGeometry({
      rack,
      device: dev,
      shelf: {},
      panelLeftMm: sideChannelWidthMm(600),
    });
    const resolved = resolveShelfItems({
      device: dev,
      shelfGeom,
      resolveShelfItem: (slug) => registry.getShelfItem(slug),
    });
    expect(resolved[0]?.manufacturer).toBe("Acme");
    expect(resolved[0]?.power).toEqual({ maxPowerWatts: 55, nominalVoltageV: 120 });
    expect(resolved[0]?.driveBays).toEqual([{ formFactor: "m.2", count: 2 }]);
  });

  it("aggregates devices, shelf items, and 0U PDUs in computeRackPowerSummary()", () => {
    const rack: RackSpec = {
      uTotal: 12,
      widthMm: 800,
      devices: [
        {
          id: "sw-1",
          uStart: 10,
          uHeight: 1,
          face: "front",
          power: { maxPowerWatts: 400, poeBudgetWatts: 240, heatDissipationBtuHr: 1200 },
        },
        {
          id: "ups-1",
          uStart: 1,
          uHeight: 2,
          face: "front",
          power: { upsCapacityVa: 1500, upsBatteryWh: 500, maxPowerWatts: 50 },
        },
        {
          id: "shelf-1",
          uStart: 4,
          uHeight: 1,
          face: "front",
          shelfItems: [
            { id: "mini-1", power: { maxPowerWatts: 65, heatDissipationBtuHr: 220 } },
            { id: "mini-2", power: { maxPowerWatts: 35 } },
          ],
        },
      ],
      hardware: [{ id: "pdu-r", kind: "pdu-0u", slug: "generic-pdu-0u-24p", side: "right" }],
      cables: [],
    };

    const summary = computeRackPowerSummary(rack);
    expect(summary).toEqual({
      totalMaxPowerWatts: 400 + 50 + 65 + 35 + 2880,
      totalPoeBudgetWatts: 240,
      totalHeatDissipationBtuHr: 1420,
      totalUpsCapacityVa: 1500,
      totalUpsBatteryWh: 500,
      hasUpsBackup: true,
      deviceCount: 3,
      shelfItemCount: 2,
      zeroUPduCount: 1,
    });
  });

  it("computes 50.8 x 30.0 mm Mini PCIe slot and card geometry across 1U horizontal, 2U vertical, and explicit orientation (#16)", () => {
    const panelLeftMm = sideChannelWidthMm(800);

    // 1U chassis: auto-horizontal (50.8 x 30.0 mm), pitch 32.0 mm
    const geoms1U = computePcieSlotGeometries({
      slots: [
        { id: "mpcie-1", formFactor: "mini-pcie", face: "front" },
        { id: "mpcie-2", formFactor: "mini-pcie", face: "front" },
      ],
      panelLeftMm,
      deviceTopYMm: 0,
      deviceHeightMm: U_HEIGHT_MM,
    });
    expect(geoms1U).toHaveLength(2);
    expect(geoms1U[0]).toMatchObject({
      face: "front",
      orientation: "horizontal",
      widthMm: 50.8,
      heightMm: 30,
    });
    expect((geoms1U[1]?.cyMm ?? 0) - (geoms1U[0]?.cyMm ?? 0)).toBeCloseTo(32.0, 3);

    // 2U chassis: auto-vertical (30.0 x 50.8 mm) unless orientation: horizontal is explicit
    const geoms2U = computePcieSlotGeometries({
      slots: [
        { id: "mpcie-v1", formFactor: "mini-pcie", face: "rear" },
        { id: "mpcie-v2", formFactor: "mini-pcie", face: "rear" },
        { id: "mpcie-h1", formFactor: "mini-pcie", face: "front", orientation: "horizontal" },
      ],
      panelLeftMm,
      deviceTopYMm: 0,
      deviceHeightMm: 2 * U_HEIGHT_MM,
    });
    expect(geoms2U[0]).toMatchObject({
      face: "rear",
      orientation: "vertical",
      widthMm: 30,
      heightMm: 50.8,
    });
    expect((geoms2U[1]?.cxMm ?? 0) - (geoms2U[0]?.cxMm ?? 0)).toBeCloseTo(32.0, 3);
    expect(geoms2U[2]).toMatchObject({
      face: "front",
      orientation: "horizontal",
      widthMm: 50.8,
      heightMm: 30,
    });

    // Installed Mini PCIe card keeps 50.8 x 30.0 mm footprint with no default bracket height
    const installed = resolveInstalledCards({
      device: {
        id: "cap-2u",
        uStart: 1,
        uHeight: 2,
        face: "front",
        cards: [
          {
            slot: "mpcie-h1",
            name: "DeckLink Micro Recorder",
            formFactor: "mini-pcie",
          },
        ],
      },
      slotGeometries: geoms2U,
      resolveAddInCard: () => undefined,
    });
    expect(installed).toHaveLength(1);
    expect(installed[0]).toMatchObject({
      formFactor: "mini-pcie",
      widthMm: 50.8,
      heightMm: 30,
      slotWidth: 1,
    });
    expect(installed[0]?.height).toBeUndefined();
  });
});
