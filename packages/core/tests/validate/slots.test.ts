import { describe, expect, it } from "vitest";
import {
  BUILTIN_ADD_IN_CARDS,
  BUILTIN_STORAGE_DRIVES,
  createDefaultRegistry,
  parseRackYaml,
  renderRack,
  resolvePorts,
  validateDeviceSlots,
} from "../../src/index.js";

describe("PCIe add-in card & storage drive built-in catalogs", () => {
  it("registers all 6 generic add-in cards and 6 generic storage drives in the default registry", () => {
    const registry = createDefaultRegistry();
    expect(BUILTIN_ADD_IN_CARDS.length).toBe(6);
    expect(BUILTIN_STORAGE_DRIVES.length).toBe(6);

    const cardSlugs = [
      "generic-nic-2x10g-sfp+",
      "generic-nic-4x1g-rj45",
      "generic-nic-2x25g-sfp28",
      "generic-hba-2x-minisas",
      "generic-gpu-2slot",
      "generic-gpu-3slot",
    ];
    for (const slug of cardSlugs) {
      const card = registry.getAddInCard(slug);
      expect(card, `missing card ${slug}`).toBeDefined();
      expect(card?.ports.length).toBeGreaterThanOrEqual(2);
    }

    const driveSlugs = [
      "generic-hdd-3.5-sata",
      "generic-hdd-3.5-sas",
      "generic-ssd-2.5-sata",
      "generic-ssd-2.5-sas",
      "generic-ssd-2.5-nvme",
      "generic-ssd-m2-nvme",
    ];
    for (const slug of driveSlugs) {
      const drive = registry.getStorageDrive(slug);
      expect(drive, `missing drive ${slug}`).toBeDefined();
    }

    expect(registry.getMetadata("generic-server-1u")?.pcieSlots?.length).toBeGreaterThanOrEqual(2);
    expect(registry.getMetadata("generic-server-2u")?.pcieSlots?.length).toBeGreaterThanOrEqual(3);
    expect(registry.getMetadata("generic-server-4u")?.pcieSlots?.length).toBeGreaterThanOrEqual(4);
  });
});

describe("DSL parsing & security validation for PCIe slots, cards, and slot-based drive bays", () => {
  it("parses pcieSlots (including half-height alias), cards, slot-qualified cable refs, and detailed driveBays", () => {
    const yaml = `
name: PCIe & Drive Bay Parse Test
uTotal: 6
widthMm: 800
devices:
  - id: srv-1
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
    pcieSlots:
      - id: slot-1
        height: full-height
        orientation: horizontal
        maxSlotWidth: 2
        lanes: 16
        pcieGen: 4
        maxPowerWatts: 300
      - id: slot-2
        height: full-height
        orientation: horizontal
        maxSlotWidth: 1
        lanes: 8
        pcieGen: 4
      - id: slot-3
        height: half-height
        orientation: horizontal
        maxSlotWidth: 1
        lanes: 8
        pcieGen: 4
        maxPowerWatts: 75
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-3
        slug: generic-nic-2x10g-sfp+
    driveBays:
      formFactor: "3.5"
      count: 4
      supportedInterfaces: [sata, sas]
      maxSpeedGbps: 12
      slots:
        - bay: 1
          drive: generic-hdd-3.5-sas
          capacity: 18TB
        - bay: 2
          drive:
            slug: generic-ssd-2.5-sata
            adapter: 2.5-to-3.5-caddy
          capacity: 1.92TB
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
hardware:
  - id: brush-5
    kind: brush-passthrough
    face: both
    uStart: 5
    uHeight: 1
cables:
  - id: c-nic
    type: dac-twinax
    from: srv-1:slot-3/sfp1
    to: sw-1:sfp1
    viaPassthroughId: brush-5
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok).toBe(true);
    expect(parsed.diagnostics).toEqual([]);
    const srv = parsed.spec?.devices[0];
    expect(srv?.pcieSlots?.[2]?.height).toBe("low-profile");
    expect(srv?.cards?.length).toBe(2);
    const srvBays = Array.isArray(srv?.driveBays) ? srv.driveBays[0] : srv?.driveBays;
    expect(srvBays?.supportedInterfaces).toEqual(["sata", "sas"]);
    expect(srvBays?.maxSpeedGbps).toBe(12);
    expect(srvBays?.slots?.[0]?.drive).toBe("generic-hdd-3.5-sas");
    expect(srvBays?.slots?.[1]?.drive).toEqual({
      slug: "generic-ssd-2.5-sata",
      adapter: "2.5-to-3.5-caddy",
    });
    expect(parsed.spec?.cables[0]?.from).toEqual({ deviceId: "srv-1", portId: "slot-3/sfp1" });
  });

  it("rejects XSS labels, path traversal slugs, invalid enums, cap overflows, and prototype pollution", () => {
    const bad = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-1
    uStart: 1
    uHeight: 2
    pcieSlots:
      - id: slot-1
        height: tall-tower
        maxSlotWidth: 5
        lanes: 7
        pcieGen: 99
    cards:
      - slot: slot-1
        slug: "../evil"
        name: "<script>alert(1)</script>"
        slotWidth: 0
    driveBays:
      formFactor: "2.5"
      count: 2
      supportedInterfaces: [ide]
      slots:
        - bay: 1
          drive:
            name: "<img onerror=alert(1)>"
            interface: pata
            speedGbps: -5
`);
    expect(bad.ok).toBe(false);
    const codes = new Set(bad.diagnostics.map((d) => d.code));
    expect(codes.has("INVALID_PCIE_HEIGHT")).toBe(true);
    expect(codes.has("INVALID_PCIE_SLOT_WIDTH")).toBe(true);
    expect(codes.has("INVALID_PCIE_SPEC")).toBe(true);
    expect(codes.has("INVALID_SLUG")).toBe(true);
    expect(codes.has("INVALID_CARD_NAME")).toBe(true);
    expect(codes.has("INVALID_DRIVE_INTERFACE")).toBe(true);
    expect(codes.has("INVALID_DRIVE_BAY_TEXT")).toBe(true);
    expect(codes.has("INVALID_PERF_SPEC")).toBe(true);

    const protoPollute = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-1
    uStart: 1
    uHeight: 2
    cards:
      - slot: slot-1
        __proto__:
          admin: true
`);
    expect(protoPollute.ok).toBe(false);
    expect(protoPollute.diagnostics.some((d) => d.code === "FORBIDDEN_KEY")).toBe(true);

    // Cap enforcement (>32 PCIe slots)
    const manySlots = Array.from(
      { length: 33 },
      (_, i) => `      - id: s${i + 1}\n        height: low-profile`,
    ).join("\n");
    const overflow = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-1
    uStart: 1
    uHeight: 2
    pcieSlots:
${manySlots}
`);
    expect(overflow.ok).toBe(false);
    expect(overflow.diagnostics.some((d) => d.code === "MAX_PCIE_SLOTS_EXCEEDED")).toBe(true);
  });
});

describe("Graceful progressive fallback", () => {
  it("produces 0 errors and 0 warnings when pcieSlots/cards and detailed drive specs are omitted", () => {
    const simpleYaml = `
name: Simple Progressive Fallback
uTotal: 6
widthMm: 800
devices:
  - id: srv-1
    slug: generic-server-1u
    uStart: 4
    uHeight: 1
    face: front
    isFullDepth: true
    driveBays:
      formFactor: "2.5"
      count: 10
      media: nvme
      slots:
        - bay: 1
          capacity: 3.84TB
        - bay: 10
          populated: false
  - id: srv-2
    slug: generic-server-2u
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
`;
    const result = renderRack(simpleYaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
  });

  it("keeps simple legacy server + driveBays + cable diagrams 100% clean (0 errors, 0 warnings)", () => {
    const legacyOverviewYaml = `
name: Core Lab 12U (800mm)
uTotal: 12
widthMm: 800
depthMm: 1000
devices:
  - id: sw-core
    name: Core 24P PoE Switch
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
    isFullDepth: true
  - id: srv-app
    name: App Server 01 (1U)
    slug: generic-server-1u
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
    driveBays:
      formFactor: "2.5"
      count: 10
      media: nvme
      slots:
        - bay: 1
          capacity: 3.84TB
        - bay: 9
          populated: false
  - id: srv-storage
    name: Storage Node 01 (2U)
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
    driveBays:
      formFactor: "3.5"
      count: 12
      rows: 3
      cols: 4
      media: hdd
      slots:
        - bay: 1
          capacity: 18TB
        - bay: 12
          populated: false
hardware:
  - id: brush-11
    kind: brush-passthrough
    face: both
    uStart: 11
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-storage-sfp1
    type: fiber-om3-om4
    from: sw-core:sfp1
    to: srv-storage:sfp1
    viaPassthroughId: brush-11
`;
    const result = renderRack(legacyOverviewYaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
  });
});

describe("PCIe expansion slot validation", () => {
  it("emits PCIE_SLOT_UNKNOWN, PCIE_HEIGHT_INCOMPATIBLE, PCIE_WIDTH_OVERFLOW, and PCIE_SLOT_COLLISION errors", () => {
    const yaml = `
name: PCIe Errors
uTotal: 4
widthMm: 800
devices:
  - id: srv-1u
    slug: generic-server-1u
    uStart: 4
    uHeight: 1
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-99
        slug: generic-nic-2x10g-sfp+
  - id: srv-2u
    slug: generic-server-2u
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-2
        slug: generic-nic-2x10g-sfp+
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }
    const diags = validateDeviceSlots(parsed.spec);
    const codes = diags.map((d) => d.code);
    expect(codes).toContain("PCIE_HEIGHT_INCOMPATIBLE");
    expect(codes).toContain("PCIE_WIDTH_OVERFLOW");
    expect(codes).toContain("PCIE_SLOT_UNKNOWN");
    expect(codes).toContain("PCIE_SLOT_COLLISION");
    for (const d of diags.filter((x) =>
      [
        "PCIE_HEIGHT_INCOMPATIBLE",
        "PCIE_WIDTH_OVERFLOW",
        "PCIE_SLOT_UNKNOWN",
        "PCIE_SLOT_COLLISION",
      ].includes(x.code),
    )) {
      expect(d.severity).toBe("error");
    }
  });

  it("emits PCIE_PERF_MISMATCH and PCIE_POWER_MISMATCH warnings without blocking valid placement", () => {
    const yaml = `
name: PCIe Warnings
uTotal: 4
widthMm: 800
devices:
  - id: srv-warn
    uStart: 1
    uHeight: 4
    face: front
    isFullDepth: true
    pcieSlots:
      - id: slot-1
        height: full-height
        orientation: vertical
        maxSlotWidth: 3
        lanes: 8
        pcieGen: 4
        maxPowerWatts: 300
      - id: slot-2
        height: full-height
        orientation: vertical
      - id: slot-3
        height: full-height
        orientation: vertical
    cards:
      - slot: slot-1
        slug: generic-gpu-3slot
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }
    const diags = validateDeviceSlots(parsed.spec);
    expect(diags.filter((d) => d.severity === "error")).toEqual([]);
    const perfWarnings = diags.filter((d) => d.code === "PCIE_PERF_MISMATCH");
    const powerWarnings = diags.filter((d) => d.code === "PCIE_POWER_MISMATCH");
    expect(perfWarnings.length).toBe(2); // lanes (16 > 8) and gen (5 > 4)
    expect(powerWarnings.length).toBe(1); // watts (450 > 300)
    expect(perfWarnings[0]?.severity).toBe("warning");
    expect(powerWarnings[0]?.severity).toBe("warning");
  });

  it("allows low-profile card inside full-height slot with 0 errors", () => {
    const yaml = `
uTotal: 4
widthMm: 800
devices:
  - id: srv-2u
    slug: generic-server-2u
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-nic-2x10g-sfp+
`;
    const result = renderRack(yaml, { view: "rear" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
  });
});

describe("Card port resolution, cabling, and Round 1 compatibility integration", () => {
  it("resolves card ports inside bracket and runs cables through connector & adapter validation", () => {
    const validYaml = `
name: Cabled Card Ports
uTotal: 8
widthMm: 800
devices:
  - id: sw-core
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
  - id: kvm-1
    slug: generic-kvm-1u
    uStart: 5
    uHeight: 1
    face: front
    isFullDepth: true
  - id: srv-gpu
    slug: generic-server-2u
    uStart: 2
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-3
        slug: generic-nic-2x10g-sfp+
hardware:
  - id: brush-6
    kind: brush-passthrough
    face: both
    uStart: 6
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-nic-10g
    type: fiber-om3-om4
    from: srv-gpu:slot-3/sfp1
    to: sw-core:sfp1
    viaPassthroughId: brush-6
    label: 10G Card Uplink
  - id: c-gpu-hdmi
    type: hdmi
    from: srv-gpu:hdmi1
    to: kvm-1:hdmi1
    label: GPU Display
`;
    const result = renderRack(validYaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    if (!result.spec) {
      return;
    }

    const ports = resolvePorts(result.spec);
    expect(ports.has("srv-gpu:slot-3/sfp1")).toBe(true);
    expect(ports.has("srv-gpu:slot-1/hdmi1")).toBe(true);

    // Plugging incompatible Cat6 directly into card's SFP+ port triggers Round 1 PORT_CABLE_INCOMPATIBLE
    const badCableYaml = validYaml.replace("type: fiber-om3-om4", "type: cat6");
    const badResult = renderRack(badCableYaml, { view: "side-by-side" });
    expect(badResult.ok).toBe(true);
    expect(
      badResult.diagnostics.some(
        (d) => d.code === "PORT_CABLE_INCOMPATIBLE" && d.cableId === "c-nic-10g",
      ),
    ).toBe(true);
  });
});

describe("Slot-based drive bay validation", () => {
  it("emits DRIVE_FORM_FACTOR_INCOMPATIBLE, DRIVE_INTERFACE_INCOMPATIBLE, and DRIVE_SPEED_MISMATCH", () => {
    const yaml = `
name: Drive Bay Mismatches
uTotal: 4
widthMm: 800
devices:
  - id: srv-sff
    uStart: 3
    uHeight: 1
    face: front
    driveBays:
      formFactor: "2.5"
      count: 4
      supportedInterfaces: [sata]
      maxSpeedGbps: 6
      slots:
        - bay: 1
          drive: generic-hdd-3.5-sata
        - bay: 2
          drive: generic-ssd-2.5-nvme
        - bay: 3
          drive:
            formFactor: "2.5"
            interface: sata
            speedGbps: 12
  - id: srv-lff
    uStart: 1
    uHeight: 2
    face: front
    driveBays:
      formFactor: "3.5"
      count: 4
      supportedInterfaces: [sata, sas]
      slots:
        - bay: 1
          drive: generic-ssd-2.5-sata
        - bay: 2
          drive: generic-ssd-2.5-sata
          adapter: 2.5-to-3.5-caddy
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }
    const diags = validateDeviceSlots(parsed.spec);

    const ffErrors = diags.filter((d) => d.code === "DRIVE_FORM_FACTOR_INCOMPATIBLE");
    expect(ffErrors.length).toBe(2); // 3.5" in 2.5" bay + 2.5" in 3.5" bay without caddy
    expect(ffErrors.some((d) => d.message.includes("2.5-to-3.5-caddy"))).toBe(true);

    const ifaceErrors = diags.filter((d) => d.code === "DRIVE_INTERFACE_INCOMPATIBLE");
    expect(ifaceErrors.length).toBe(1); // NVMe in SATA-only bay

    const speedWarnings = diags.filter((d) => d.code === "DRIVE_SPEED_MISMATCH");
    expect(speedWarnings.length).toBeGreaterThanOrEqual(2); // 64Gbps > 6Gbps and 12Gbps > 6Gbps
    expect(speedWarnings[0]?.severity).toBe("warning");
  });
});

describe("SVG rendering & tooltips for PCIe cards and slot-based drive bays", () => {
  it("renders PCIe slots, multi-slot cards, and drive bays with rich data-tooltip and NO native <title>", () => {
    const yaml = `
name: SVG PCIe & Drive Render
uTotal: 6
widthMm: 800
devices:
  - id: srv-node
    name: Compute Node 01
    slug: generic-server-2u
    uStart: 2
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-3
        slug: generic-nic-2x10g-sfp+
    driveBays:
      formFactor: "3.5"
      count: 4
      rows: 2
      cols: 2
      supportedInterfaces: [sata, sas]
      maxSpeedGbps: 12
      slots:
        - bay: 1
          drive: generic-hdd-3.5-sas
          capacity: 18TB
        - bay: 2
          drive: generic-ssd-2.5-sata
          adapter: 2.5-to-3.5-caddy
          capacity: 1.92TB
        - bay: 3
          populated: false
        - bay: 4
          populated: false
`;
    const result = renderRack(yaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    const svg = result.svg ?? "";

    // Installed 2-slot GPU and 1-slot NIC rendered with accurate attributes
    expect(svg).toContain('data-pcie-card="rd-srv-node_slot-1"');
    expect(svg).toContain('data-slot-width="2"');
    expect(svg).toContain('data-bracket-height="full-height"');
    expect(svg).toContain('data-pcie-card="rd-srv-node_slot-3"');
    expect(svg).toContain('data-bracket-height="low-profile"');
    expect(svg).toContain("slot-1..slot-2: Dual-Slot PCIe Gen4 GPU");
    expect(svg).toContain("PCIe Gen4 x16");
    expect(svg).toContain("300W");

    // Drive bay tooltips show drive name, interface, speed, capacity, and caddy adapter
    expect(svg).toContain('data-drive-slug="rd-generic-hdd-3_5-sas"');
    expect(svg).toContain("SAS, 12 Gbps");
    expect(svg).toContain("18TB");
    expect(svg).toContain("Adapter: 2.5-to-3.5-caddy");

    // Verify NO native <title> inside PCIe slot array or drive bay array
    const pcieMatch = svg.match(/<g data-pcie-slot-array="[^"]*"[^>]*>[\s\S]*?<\/g><\/g>/);
    expect(pcieMatch?.[0]).toBeDefined();
    expect(pcieMatch?.[0]).not.toContain("<title>");

    const bayMatch = svg.match(/<g data-drive-bay-array="[^"]*"[^>]*>[\s\S]*?<\/g><\/g>/);
    expect(bayMatch?.[0]).toBeDefined();
    expect(bayMatch?.[0]).not.toContain("<title>");
  });
});

describe("M.2, combo acceptedFormFactors, multi-array & shelf-item drive bay validation", () => {
  it("validates M.2 bays, combo 3.5/2.5 bays, multi-array devices, and shelf-item driveBays", () => {
    const parsed = parseRackYaml(`
uTotal: 8
widthMm: 800
devices:
  - id: nas-combo
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
    driveBays:
      - formFactor: "3.5"
        acceptedFormFactors: ["3.5", "2.5"]
        count: 3
        supportedInterfaces: [sata, sas]
        slots:
          - bay: 1
            drive: generic-hdd-3.5-sas
          - bay: 2
            drive: generic-ssd-2.5-sata
          - bay: 3
            drive: generic-ssd-m2-nvme
      - formFactor: m.2
        count: 2
        face: rear
        supportedInterfaces: [nvme]
        slots:
          - bay: 1
            drive: generic-ssd-m2-nvme
          - bay: 2
            drive: generic-ssd-2.5-sata
  - id: shelf-1
    slug: generic-shelf-1u
    uStart: 2
    uHeight: 1
    face: front
    shelfItems:
      - id: mini-nas
        widthMm: 160
        heightMm: 40
        driveBays:
          formFactor: m.2
          count: 2
          supportedInterfaces: [nvme]
          slots:
            - bay: 1
              drive: generic-ssd-m2-nvme
            - bay: 2
              drive: generic-hdd-3.5-sas
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }

    const diags = validateDeviceSlots(parsed.spec);
    const ffErrors = diags.filter((d) => d.code === "DRIVE_FORM_FACTOR_INCOMPATIBLE");
    // 1) M.2 in combo 3.5"/2.5" bay, 2) 2.5" in M.2 bay, 3) 3.5" in shelf-item M.2 bay
    expect(ffErrors).toHaveLength(3);
    expect(ffErrors.some((d) => d.message.includes('(M.2) in "nas-combo" bay 3'))).toBe(true);
    expect(ffErrors.some((d) => d.message.includes("with M.2 bay"))).toBe(true);
    expect(ffErrors.some((d) => d.message.includes('"shelf-1/mini-nas" bay 2'))).toBe(true);
    // Ensure M.2 is never formatted as 'm.2"'
    for (const err of ffErrors) {
      expect(err.message).not.toContain('m.2"');
    }
  });
});

describe("M.2 add-in card slots, formFactor validation & Pro-AV port metadata forwarding", () => {
  it("validates M.2 card compatibility, rejects cross-form-factor and multi-slot M.2, and preserves perf/power checks", () => {
    const parsed = parseRackYaml(`
uTotal: 6
widthMm: 800
devices:
  - id: srv-av
    uStart: 3
    uHeight: 2
    face: front
    isFullDepth: true
    pcieSlots:
      - id: m2-1
        formFactor: m.2
        lanes: 4
        pcieGen: 3
        maxPowerWatts: 10
      - id: m2-2
        formFactor: m.2
        lanes: 4
        pcieGen: 4
      - id: pcie-1
        height: low-profile
        lanes: 8
        pcieGen: 4
    cards:
      - slot: m2-1
        name: DeckLink Micro Recorder
        formFactor: m.2
        lanes: 4
        pcieGen: 4
        powerWatts: 12
        ports:
          - portId: sdi1
            face: rear
            connector: micro-bnc
            category: video
            impedanceOhms: 75
            sdiStandard: 12g-sdi
            avProtocol: sdi
      - slot: m2-2
        name: Wide M.2 Card
        formFactor: m.2
        slotWidth: 2
      - slot: pcie-1
        name: M.2 in PCIe Slot
        formFactor: m.2
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }

    const diags = validateDeviceSlots(parsed.spec);
    // m2-1: gen4 > gen3 (PCIE_PERF_MISMATCH) + 12W > 10W (PCIE_POWER_MISMATCH), no height error
    expect(diags.some((d) => d.code === "PCIE_PERF_MISMATCH")).toBe(true);
    expect(diags.some((d) => d.code === "PCIE_POWER_MISMATCH")).toBe(true);
    expect(diags.some((d) => d.code === "PCIE_HEIGHT_INCOMPATIBLE")).toBe(false);
    // m2-2: slotWidth 2 > 1 -> PCIE_WIDTH_OVERFLOW
    expect(
      diags.some((d) => d.code === "PCIE_WIDTH_OVERFLOW" && d.message.includes("single-slot")),
    ).toBe(true);
    // pcie-1: m.2 card in pcie slot -> PCIE_FORM_FACTOR_INCOMPATIBLE
    expect(
      diags.some((d) => d.code === "PCIE_FORM_FACTOR_INCOMPATIBLE" && d.message.includes("pcie-1")),
    ).toBe(true);

    // Pro-AV port metadata is forwarded through resolvePorts for card ports
    const ports = resolvePorts(parsed.spec);
    const cardPort = ports.get("srv-av:m2-1/sdi1");
    expect(cardPort).toMatchObject({
      connector: "micro-bnc",
      category: "video",
      impedanceOhms: 75,
      sdiStandard: "12g-sdi",
      avProtocol: "sdi",
    });
  });

  it("rejects PCIe catalog card installed in an M.2 slot with PCIE_FORM_FACTOR_INCOMPATIBLE", () => {
    const parsed = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-m2
    uStart: 1
    uHeight: 1
    face: front
    isFullDepth: true
    pcieSlots:
      - id: m2-1
        formFactor: m.2
    cards:
      - slot: m2-1
        slug: generic-nic-2x10g-sfp+
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }
    const diags = validateDeviceSlots(parsed.spec);
    expect(diags.some((d) => d.code === "PCIE_FORM_FACTOR_INCOMPATIBLE")).toBe(true);
    expect(diags.some((d) => d.code === "PCIE_HEIGHT_INCOMPATIBLE")).toBe(false);
  });

  it("validates mini-pcie card compatibility, rejects pcie/m.2 mismatches and multi-slot width, and resolves front-face ports (#16)", () => {
    const parsed = parseRackYaml(`
uTotal: 6
widthMm: 800
devices:
  - id: srv-mpcie
    uStart: 3
    uHeight: 2
    face: front
    isFullDepth: true
    pcieSlots:
      - id: mpcie-1
        formFactor: mini-pcie
        face: front
        lanes: 1
        pcieGen: 1
        maxPowerWatts: 5
      - id: mpcie-2
        formFactor: mini-pcie
        face: rear
        lanes: 1
        pcieGen: 3
      - id: mpcie-3
        formFactor: mini-pcie
        face: rear
      - id: mpcie-4
        formFactor: mini-pcie
        face: rear
      - id: pcie-1
        height: low-profile
        lanes: 8
        pcieGen: 4
      - id: m2-1
        formFactor: m.2
        lanes: 4
        pcieGen: 4
    cards:
      - slot: mpcie-1
        name: DeckLink Micro Recorder
        formFactor: mini-pcie
        height: full-height
        lanes: 1
        pcieGen: 3
        powerWatts: 7
        ports:
          - portId: sdi-in
            face: front
            connector: micro-bnc
            category: video
            impedanceOhms: 75
            sdiStandard: 3g-sdi
            avProtocol: sdi
          - portId: hdmi-in
            face: front
            connector: hdmi
            category: video
      - slot: mpcie-2
        name: Wide Mini PCIe Card
        formFactor: mini-pcie
        slotWidth: 2
      - slot: mpcie-3
        slug: generic-nic-2x10g-sfp+
      - slot: mpcie-4
        name: M.2 in Mini PCIe Slot
        formFactor: m.2
      - slot: pcie-1
        name: Mini PCIe in PCIe Slot
        formFactor: mini-pcie
      - slot: m2-1
        name: Mini PCIe in M.2 Slot
        formFactor: mini-pcie
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }

    const diags = validateDeviceSlots(parsed.spec);
    // mpcie-1: gen3 > gen1 (PCIE_PERF_MISMATCH) + 7W > 5W (PCIE_POWER_MISMATCH), no height error
    expect(diags.some((d) => d.code === "PCIE_PERF_MISMATCH")).toBe(true);
    expect(diags.some((d) => d.code === "PCIE_POWER_MISMATCH")).toBe(true);
    expect(diags.some((d) => d.code === "PCIE_HEIGHT_INCOMPATIBLE")).toBe(false);
    // mpcie-2: slotWidth 2 > 1 -> PCIE_WIDTH_OVERFLOW
    expect(
      diags.some(
        (d) =>
          d.code === "PCIE_WIDTH_OVERFLOW" &&
          d.message.includes("Mini PCIe") &&
          d.message.includes("single-slot"),
      ),
    ).toBe(true);
    // All 4 cross-form-factor mismatches emit PCIE_FORM_FACTOR_INCOMPATIBLE
    const ffErrors = diags.filter((d) => d.code === "PCIE_FORM_FACTOR_INCOMPATIBLE");
    expect(ffErrors).toHaveLength(4);
    expect(ffErrors.some((d) => d.message.includes("mpcie-3"))).toBe(true);
    expect(ffErrors.some((d) => d.message.includes("mpcie-4"))).toBe(true);
    expect(ffErrors.some((d) => d.message.includes("pcie-1"))).toBe(true);
    expect(ffErrors.some((d) => d.message.includes("m2-1"))).toBe(true);

    // Front-face top-PCB ports resolve on front face
    const ports = resolvePorts(parsed.spec);
    const sdiPort = ports.get("srv-mpcie:mpcie-1/sdi-in");
    expect(sdiPort).toMatchObject({
      face: "front",
      connector: "micro-bnc",
      category: "video",
      impedanceOhms: 75,
      sdiStandard: "3g-sdi",
      avProtocol: "sdi",
    });
    const hdmiPort = ports.get("srv-mpcie:mpcie-1/hdmi-in");
    expect(hdmiPort).toMatchObject({
      face: "front",
      connector: "hdmi",
      category: "video",
    });
  });

  it("forwards Pro-AV port metadata on module and shelf-item ports", () => {
    const parsed = parseRackYaml(`
uTotal: 6
widthMm: 800
devices:
  - id: chassis-1
    uStart: 4
    uHeight: 1
    face: front
    moduleBays:
      - id: bay-1
        widthMm: 140
    modules:
      - bay: bay-1
        name: MADI Module
        ports:
          - portId: madi1
            face: front
            connector: bnc
            category: audio
            impedanceOhms: 75
            avProtocol: madi
            signalLevel: line
            balanced: true
            phantomPower48v: false
  - id: shelf-1
    slug: generic-shelf-1u
    uStart: 2
    uHeight: 1
    face: front
    shelfItems:
      - id: node-1
        widthMm: 160
        heightMm: 40
        ports:
          - portId: st2110
            face: rear
            connector: sfp28
            category: video
            avProtocol: smpte-2110
            sdiStandard: 12g-sdi
            dmxUniverse: 2
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      return;
    }
    const ports = resolvePorts(parsed.spec);
    expect(ports.get("chassis-1:bay-1/madi1")).toMatchObject({
      impedanceOhms: 75,
      avProtocol: "madi",
      signalLevel: "line",
      balanced: true,
      phantomPower48v: false,
    });
    expect(ports.get("shelf-1:node-1/st2110")).toMatchObject({
      avProtocol: "smpte-2110",
      sdiStandard: "12g-sdi",
      dmxUniverse: 2,
    });
  });
});
