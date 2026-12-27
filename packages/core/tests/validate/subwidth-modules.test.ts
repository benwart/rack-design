import { describe, expect, it } from "vitest";
import {
  BUILTIN_MODULES,
  CLEAR_OPENING_MM,
  createDefaultRegistry,
  normalizeDriveBayArrays,
  PANEL_WIDTH_MM,
  parseRackYaml,
  RAIL_WIDTH_MM,
  renderRack,
  resolvePorts,
  sideChannelWidthMm,
} from "../../src/index.js";

describe("Sub-width devices & carrier tray built-in catalogs", () => {
  it("registers compact/half-width switches, carrier tray, datacenter devices, and built-in modules", () => {
    const registry = createDefaultRegistry();

    const compactSw = registry.getMetadata("generic-switch-16p-compact");
    expect(compactSw?.widthMm).toBe(325);
    expect(compactSw?.interfaces.length).toBe(18);

    const halfSw = registry.getMetadata("generic-switch-8p-halfwidth");
    expect(halfSw?.widthMm).toBe(210);
    expect(halfSw?.interfaces.length).toBe(8);

    const tray = registry.getMetadata("generic-1u-module-tray-4bay");
    expect(tray?.moduleBays?.length).toBe(4);
    expect(tray?.moduleBays?.[0]?.acceptedFormFactors).toContain("compact-kvm");
    expect(tray?.moduleBays?.[0]?.acceptedFormFactors).toContain("mini-module");

    expect(registry.getMetadata("generic-router-1u")).toBeDefined();
    expect(
      normalizeDriveBayArrays(registry.getMetadata("generic-jbod-4u")?.driveBays)[0]?.count,
    ).toBe(24);
    expect(registry.getMetadata("generic-ups-4u")?.uHeight).toBe(4);

    expect(BUILTIN_MODULES.length).toBeGreaterThanOrEqual(2);
    const miniKvm = registry.getModule("generic-mini-kvm");
    expect(miniKvm?.formFactor).toBe("compact-kvm");
    expect(miniKvm?.ports.map((p) => p.portId)).toEqual(["hdmi0", "usb0", "eth0"]);

    const miniCompute = registry.getModule("generic-mini-compute");
    expect(miniCompute?.formFactor).toBe("mini-module");
    expect(miniCompute?.ports.map((p) => p.portId)).toEqual(["eth0", "hdmi0", "usb0"]);
  });
});

describe("DSL parsing & security validation for sub-width devices and carrier trays", () => {
  it("parses widthMm, align, xOffsetMm, mountKit shorthand/object, moduleBays, and modules", () => {
    const yaml = `
name: Parse Subwidth & Modules
uTotal: 6
widthMm: 800
devices:
  - id: sw-compact
    name: Compact 16P Switch
    slug: generic-switch-16p-compact
    uStart: 6
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear
  - id: sw-half-l
    name: Half Switch L
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: left
    mountKit:
      name: Left Rack Ear Kit
      style: rack-ears
      earSide: left
      spansFullWidth: false
  - id: sw-half-r
    name: Half Switch R
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: right
    mountKit: rack-ears
  - id: tray-1
    name: 1U KVM Carrier Tray
    slug: generic-1u-module-tray-4bay
    uStart: 4
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        slug: generic-mini-kvm
        name: KVM Node 1
      - bay: bay-2
        slug: generic-mini-compute
        name: Edge Compute 1
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok).toBe(true);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.spec?.devices[0]?.mountKit?.style).toBe("extended-ear");
    expect(parsed.spec?.devices[1]?.mountKit?.earSide).toBe("left");
    expect(parsed.spec?.devices[3]?.modules?.length).toBe(2);
  });

  it("rejects out-of-range widths, unsafe strings, excessive bay/module counts, and prototype pollution", () => {
    const badWidth = parseRackYaml(`
uTotal: 4
devices:
  - id: d1
    uStart: 1
    uHeight: 1
    widthMm: 500
`);
    expect(badWidth.ok).toBe(false);
    expect(badWidth.diagnostics.some((d) => d.code === "INVALID_DEVICE_WIDTH")).toBe(true);

    const badMountKit = parseRackYaml(`
uTotal: 4
devices:
  - id: d1
    uStart: 1
    uHeight: 1
    widthMm: 200
    mountKit:
      name: "<script>alert(1)</script>"
      style: rack-ears
`);
    expect(badMountKit.ok).toBe(false);
    expect(badMountKit.diagnostics.some((d) => d.code === "INVALID_MOUNT_KIT")).toBe(true);

    const badModuleName = parseRackYaml(`
uTotal: 4
devices:
  - id: tray
    slug: generic-1u-module-tray-4bay
    uStart: 1
    uHeight: 1
    modules:
      - bay: bay-1
        name: "Bad <img src=x>"
`);
    expect(badModuleName.ok).toBe(false);
    expect(badModuleName.diagnostics.some((d) => d.code === "INVALID_MODULE_NAME")).toBe(true);

    const tooManyBaysYaml = `
uTotal: 4
devices:
  - id: tray
    uStart: 1
    uHeight: 1
    moduleBays:
${Array.from({ length: 49 }, (_, i) => `      - id: bay-${i + 1}\n        widthMm: 10`).join("\n")}
`;
    const tooManyBays = parseRackYaml(tooManyBaysYaml);
    expect(tooManyBays.ok).toBe(false);
    expect(tooManyBays.diagnostics.some((d) => d.code === "MAX_MODULE_BAYS_EXCEEDED")).toBe(true);

    const protoPollute = parseRackYaml(`
uTotal: 4
devices:
  - id: tray
    uStart: 1
    uHeight: 1
    modules:
      - bay: bay-1
        __proto__:
          polluted: true
`);
    expect(protoPollute.ok).toBe(false);
    expect(protoPollute.diagnostics.some((d) => d.code === "FORBIDDEN_KEY")).toBe(true);
  });
});

describe("Sub-width device validation, port resolution, and SVG rendering", () => {
  it("allows two 210mm half-width switches to share 1U with 0 errors and 0 warnings", () => {
    const result = renderRack(`
name: Shared-U Valid Rack
uTotal: 6
widthMm: 800
devices:
  - id: sw-compact
    name: Compact 16P Switch
    slug: generic-switch-16p-compact
    uStart: 6
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear
  - id: sw-left
    name: Half Switch A
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: left
    mountKit: rack-ears
  - id: sw-right
    name: Half Switch B
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: right
    mountKit: rack-ears
cables:
  - id: c-uplink-a
    type: cat6
    from: sw-compact:eth1
    to: sw-left:eth1
    label: Uplink A
  - id: c-uplink-b
    type: cat6
    from: sw-compact:eth8
    to: sw-right:eth8
    label: Uplink B
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.svg).toContain('data-subwidth="true"');
    expect(result.svg).toContain('data-width-mm="325"');
    expect(result.svg).toContain('data-width-mm="210"');
    expect(result.svg).toContain('data-mount-kit="rd-sw-compact"');
    expect(result.svg).toContain('data-mount-kit-style="extended-ear"');
    expect(result.svg).toContain('data-mount-kit="rd-sw-left"');
    expect(result.svg).toContain('data-mount-kit="rd-sw-right"');

    // Verify exact sub-width port coordinates relative to rendered bodyXMm
    const panelLeft = sideChannelWidthMm(800);
    const clearLeft = panelLeft + RAIL_WIDTH_MM;
    const leftPort = result.ports?.get("sw-left:eth1");
    const rightPort = result.ports?.get("sw-right:eth1");
    expect(leftPort?.xMm).toBeCloseTo(clearLeft + 22, 3);
    expect(rightPort?.xMm).toBeCloseTo(clearLeft + (CLEAR_OPENING_MM - 210) + 22, 3);
  });

  it("emits DEVICE_WIDTH_OVERFLOW, DEVICE_HORIZONTAL_COLLISION, and DEVICE_UNSUPPORTED_MOUNT", () => {
    const result = renderRack(`
name: Subwidth Errors
uTotal: 6
widthMm: 800
devices:
  - id: sw-overflow
    slug: generic-switch-16p-compact
    uStart: 6
    uHeight: 1
    face: front
    xOffsetMm: 200
    mountKit: rack-ears
  - id: sw-bare
    slug: generic-switch-8p-halfwidth
    uStart: 5
    uHeight: 1
    face: front
    align: left
  - id: sw-ext
    slug: generic-switch-16p-compact
    uStart: 4
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear
  - id: sw-collide-ext
    slug: generic-switch-8p-halfwidth
    uStart: 4
    uHeight: 1
    face: front
    align: right
    mountKit: rack-ears
  - id: sw-overlap-1
    slug: generic-switch-8p-halfwidth
    uStart: 3
    uHeight: 1
    face: front
    xOffsetMm: 0
    mountKit: rack-ears
  - id: sw-overlap-2
    slug: generic-switch-8p-halfwidth
    uStart: 3
    uHeight: 1
    face: front
    xOffsetMm: 150
    mountKit: rack-ears
`);
    expect(result.ok).toBe(true);
    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain("DEVICE_WIDTH_OVERFLOW");
    expect(codes).toContain("DEVICE_UNSUPPORTED_MOUNT");
    expect(codes.filter((c) => c === "DEVICE_HORIZONTAL_COLLISION").length).toBe(2);
    expect(result.diagnostics.find((d) => d.code === "DEVICE_UNSUPPORTED_MOUNT")?.severity).toBe(
      "warning",
    );
    expect(result.diagnostics.find((d) => d.code === "DEVICE_WIDTH_OVERFLOW")?.severity).toBe(
      "error",
    );
  });
});

describe("Carrier tray module bays, cableable ports, validation, and SVG rendering", () => {
  it("resolves module ports, routes cables to them cleanly, and renders bays without native <title>", () => {
    const result = renderRack(`
name: Carrier Tray Valid
uTotal: 6
widthMm: 800
devices:
  - id: sw-core
    name: Core 24P Switch
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
  - id: kvm-tray
    name: 1U 4-Bay KVM Carrier Tray
    slug: generic-1u-module-tray-4bay
    uStart: 5
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        slug: generic-mini-kvm
        name: KVM-01
      - bay: bay-2
        slug: generic-mini-kvm
        name: KVM-02
      - bay: bay-3
        slug: generic-mini-compute
        name: Edge-01
  - id: srv-1
    name: App Server
    slug: generic-server-1u
    uStart: 3
    uHeight: 1
    face: front
    isFullDepth: true
hardware:
  - id: brush-4
    kind: brush-passthrough
    face: both
    uStart: 4
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-kvm1-eth
    type: cat6
    from: kvm-tray:bay-1/eth0
    to: sw-core:eth1
    label: KVM1 Net
  - id: c-edge-eth
    type: cat6a-utp
    from: kvm-tray:bay-3/eth0
    to: sw-core:eth2
    label: Edge Net
  - id: c-kvm1-usb
    type: usb
    from: kvm-tray:bay-1/usb0
    to: srv-1:usb-front
    label: KVM1 USB
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);

    const hdmiPort = result.ports?.get("kvm-tray:bay-1/hdmi0");
    const usbPort = result.ports?.get("kvm-tray:bay-1/usb0");
    const ethPort = result.ports?.get("kvm-tray:bay-1/eth0");
    expect(hdmiPort?.connector).toBe("hdmi");
    expect(usbPort?.connector).toBe("usb-c");
    expect(ethPort?.connector).toBe("rj45");
    expect(hdmiPort?.xMm).toBeLessThan(usbPort?.xMm ?? 0);
    expect(usbPort?.xMm).toBeLessThan(ethPort?.xMm ?? 0);

    // SVG contains populated modules, empty bay-4, custom data-tooltip, and no native <title> inside module-bay-array
    const svg = result.svg ?? "";
    expect(svg).toContain('data-module="rd-kvm-tray_bay-1"');
    expect(svg).toContain('data-module="rd-kvm-tray_bay-2"');
    expect(svg).toContain('data-module="rd-kvm-tray_bay-3"');
    expect(svg).toContain('data-module-bay="rd-kvm-tray_bay-4"');
    expect(svg).toContain('data-populated="false"');
    expect(svg).toContain('data-populated="true"');

    const modArrayMatch = svg.match(/<g data-module-bay-array="[^"]+">.*?<\/g><\/g>/);
    expect(modArrayMatch?.[0] ?? "").not.toContain("<title>");
  });

  it("enforces cable connector compatibility on module ports", () => {
    const result = renderRack(`
name: Module Port Cable Mismatch
uTotal: 4
widthMm: 800
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 4
    uHeight: 1
    face: front
  - id: kvm-tray
    slug: generic-1u-module-tray-4bay
    uStart: 3
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        slug: generic-mini-kvm
cables:
  - id: c-bad
    type: cat6
    from: kvm-tray:bay-1/hdmi0
    to: sw-1:eth1
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics.some((d) => d.code === "PORT_CABLE_INCOMPATIBLE")).toBe(true);
  });

  it("emits MODULE_BAY_UNKNOWN, MODULE_FORM_FACTOR_INCOMPATIBLE, MODULE_SIZE_OVERFLOW, and MODULE_BAY_COLLISION", () => {
    const result = renderRack(`
name: Module Tray Errors
uTotal: 4
widthMm: 800
devices:
  - id: kvm-tray
    slug: generic-1u-module-tray-4bay
    uStart: 3
    uHeight: 1
    face: front
    modules:
      - bay: bay-99
        slug: generic-mini-kvm
      - bay: bay-1
        name: Incompatible Form Factor
        formFactor: blade-full
        widthMm: 90
      - bay: bay-2
        name: Oversized Module
        formFactor: compact-kvm
        widthMm: 140
      - bay: bay-3
        slug: generic-mini-kvm
      - bay: bay-3
        slug: generic-mini-compute
      - bay: bay-4
        name: Overflow Span
        formFactor: compact-kvm
        baySpan: 2
        widthMm: 100
`);
    expect(result.ok).toBe(true);
    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain("MODULE_BAY_UNKNOWN");
    expect(codes).toContain("MODULE_FORM_FACTOR_INCOMPATIBLE");
    expect(codes).toContain("MODULE_SIZE_OVERFLOW");
    expect(codes).toContain("MODULE_BAY_COLLISION");
    expect(codes.filter((c) => c === "MODULE_SIZE_OVERFLOW").length).toBeGreaterThanOrEqual(2);
  });
});

describe("Graceful progressive fallback", () => {
  it("renders full-width devices identically when sub-width and module fields are omitted", () => {
    const result = renderRack(`
name: Legacy Full-Width Rack
uTotal: 4
widthMm: 600
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 4
    uHeight: 1
    face: front
  - id: patch-1
    slug: generic-patch-panel-24p
    uStart: 3
    uHeight: 1
    face: front
cables:
  - id: c1
    type: cat6
    from: patch-1:p1
    to: sw-1:eth1
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.svg).toContain(`width="${Number((PANEL_WIDTH_MM - 2).toFixed(2))}"`);
    expect(result.svg).not.toContain('data-subwidth="true"');
    expect(result.svg).not.toContain("data-mount-kit=");
    expect(result.svg).not.toContain("data-module-bay-array=");
  });

  it("resolves ports for custom metadata-only sub-width devices without an overlay", () => {
    const registry = createDefaultRegistry();
    registry.registerMetadata({
      slug: "custom-half-router",
      model: "Half Router",
      uHeight: 1,
      isFullDepth: false,
      widthMm: 200,
      interfaces: [
        { name: "wan0", connector: "rj45", category: "data", face: "front" },
        { name: "lan0", connector: "rj45", category: "data", face: "front" },
      ],
    });
    const parsed = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: r1
    slug: custom-half-router
    uStart: 4
    uHeight: 1
    face: front
    align: center
    mountKit: rack-ears
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.spec) {
      throw new Error("Expected parsed spec");
    }
    const ports = resolvePorts(parsed.spec, registry);
    const panelLeft = sideChannelWidthMm(800);
    const expectedBodyX = panelLeft + RAIL_WIDTH_MM + (CLEAR_OPENING_MM - 200) / 2;
    const wan0 = ports.get("r1:wan0");
    const lan0 = ports.get("r1:lan0");
    expect(wan0?.xMm).toBeGreaterThan(expectedBodyX);
    expect(lan0?.xMm).toBeLessThan(expectedBodyX + 200);
    expect(wan0?.xMm).toBeLessThan(lan0?.xMm ?? 0);
  });
});

describe("42U full-stack datacenter rack", () => {
  it("renders a 42U 800mm datacenter rack with UPS, JBOD, storage, compute, sub-width switch, and carrier tray with 0 diagnostics", () => {
    const result = renderRack(`
name: Production 42U Full-Stack Datacenter Rack (800mm)
uTotal: 42
widthMm: 800
depthMm: 1200
devices:
  - id: rtr-edge
    slug: generic-router-1u
    uStart: 42
    uHeight: 1
    face: front
    isFullDepth: true
  - id: patch-top
    slug: generic-patch-panel-24p
    uStart: 40
    uHeight: 1
    face: front
  - id: sw-core
    slug: generic-switch-48p
    uStart: 39
    uHeight: 1
    face: front
    isFullDepth: true
  - id: sw-oob
    slug: generic-switch-16p-compact
    uStart: 37
    uHeight: 1
    face: front
    align: left
    mountKit: extended-ear
  - id: kvm-tray
    slug: generic-1u-module-tray-4bay
    uStart: 36
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        slug: generic-mini-kvm
        name: KVM-GPU
      - bay: bay-2
        slug: generic-mini-kvm
        name: KVM-STR
      - bay: bay-3
        slug: generic-mini-compute
        name: Bastion
  - id: srv-gpu-01
    slug: generic-server-2u
    uStart: 31
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-gpu-2slot
      - slot: slot-3
        slug: generic-nic-2x10g-sfp+
  - id: srv-storage
    slug: generic-server-2u
    uStart: 14
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-hba-2x-minisas
      - slot: slot-3
        slug: generic-nic-2x10g-sfp+
  - id: jbod-01
    slug: generic-jbod-4u
    uStart: 9
    uHeight: 4
    face: front
    isFullDepth: true
  - id: pdu-rear-a
    slug: generic-pdu-1u
    uStart: 6
    uHeight: 1
    face: rear
  - id: ups-main
    slug: generic-ups-4u
    uStart: 1
    uHeight: 4
    face: front
    isFullDepth: true
hardware:
  - id: brush-38
    kind: brush-passthrough
    face: both
    uStart: 38
    uHeight: 1
    areaMm2: 2400
  - id: brush-20
    kind: brush-passthrough
    face: both
    uStart: 20
    uHeight: 1
    areaMm2: 2400
  - id: vduct-front-l
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 3600
cables:
  - id: c-edge-core
    type: dac-twinax
    from: rtr-edge:sfp1
    to: sw-core:sfp1
  - id: c-kvm1-net
    type: cat6
    from: kvm-tray:bay-1/eth0
    to: sw-oob:eth1
  - id: c-gpu-kvm
    type: hdmi
    from: srv-gpu-01:slot-1/hdmi1
    to: kvm-tray:bay-1/hdmi0
    viaPassthroughId: brush-38
  - id: c-jbod-sas1
    type: sata-sas
    from: srv-storage:slot-1/sas1
    to: jbod-01:sas1
  - id: c-ups-pdu-a
    type: power-ac
    from: ups-main:out1
    to: pdu-rear-a:inlet
    gaugeAwg: 12
`);
    expect(result.ok).toBe(true);
    expect(result.spec?.uTotal).toBe(42);
    expect(result.diagnostics).toEqual([]);
    expect(result.svg).toContain('data-module="rd-kvm-tray_bay-1"');
    expect(result.svg).toContain('data-mount-kit="rd-sw-oob"');
  });
});
