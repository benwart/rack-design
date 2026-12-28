import { describe, expect, it } from "vitest";
import {
  CABLE_DEFAULTS,
  CABLE_TYPES,
  CONNECTOR_COMPATIBLE_CABLES,
  isConnectorCompatibleWithCable,
  parseRackYaml,
  renderRack,
  resolvePorts,
  validateCableCompatibility,
} from "../../src/index.js";
import type { CableSpec, ResolvedPort } from "../../src/types.js";

function makePort(
  overrides: Partial<ResolvedPort> & { deviceId: string; portId: string },
): ResolvedPort {
  return {
    key: `${overrides.deviceId}:${overrides.portId}`,
    face: "front",
    xMm: 100,
    yMm: 22,
    exitDir: "out",
    ...overrides,
  };
}

describe("standards & cable defaults", () => {
  it("defines non-empty supportedConnectors aligned with CONNECTOR_COMPATIBLE_CABLES for every cable type", () => {
    for (const type of CABLE_TYPES) {
      const def = CABLE_DEFAULTS[type];
      expect(def.supportedConnectors.length).toBeGreaterThan(0);
      for (const conn of def.supportedConnectors) {
        expect(isConnectorCompatibleWithCable(conn, type)).toBe(true);
        expect(CONNECTOR_COMPATIBLE_CABLES[conn]).toContain(type);
      }
    }
  });
});

describe("DSL parsing & security validation for port specs, cable overrides, and adapters", () => {
  it("parses port performance specs, supportedCables, cable overrides, and shorthand/object adapters", () => {
    const yaml = `
name: Spec & Adapter Parse Test
uTotal: 6
widthMm: 800
devices:
  - id: host-1
    uStart: 6
    uHeight: 1
    face: front
    ports:
      - portId: usbc1
        face: front
        connector: usb-c
        category: av
        supportedCables: [usb]
        maxSpeedGbps: 10
        maxPowerWatts: 100
      - portId: nic1
        face: front
        connector: rj45
        category: data
        max_speed_gbps: 10
        poe_watts: 30
  - id: disp-1
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: hdmi1
        face: front
        connector: hdmi
        category: av
        maxBandwidthGbps: 48
      - portId: sfp1
        face: front
        connector: "sfp+"
        category: data
        maxSpeedGbps: 10
cables:
  - id: c-av
    type: hdmi
    from: host-1:usbc1
    to: disp-1:hdmi1
    bandwidthGbps: 18
    fromAdapter: usb-c-to-hdmi
  - id: c-net
    type: cat6a-utp
    from: host-1:nic1
    to: disp-1:sfp1
    speed_gbps: 10
    poe_watts: 15
    to_adapter:
      from: "sfp+"
      to: rj45
      label: 10GBASE-T Transceiver
      maxSpeedGbps: 10
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok).toBe(true);
    expect(parsed.diagnostics).toEqual([]);
    const spec = parsed.spec;
    expect(spec).toBeDefined();
    if (!spec) {
      return;
    }

    const ports = resolvePorts(spec);
    const usbc1 = ports.get("host-1:usbc1");
    expect(usbc1?.supportedCables).toEqual(["usb"]);
    expect(usbc1?.maxSpeedGbps).toBe(10);
    expect(usbc1?.maxPowerWatts).toBe(100);

    const nic1 = ports.get("host-1:nic1");
    expect(nic1?.maxSpeedGbps).toBe(10);
    expect(nic1?.poeWatts).toBe(30);

    const hdmi1 = ports.get("disp-1:hdmi1");
    expect(hdmi1?.maxBandwidthGbps).toBe(48);

    const cAv = spec.cables[0];
    expect(cAv?.bandwidthGbps).toBe(18);
    expect(cAv?.fromAdapter).toEqual({ from: "usb-c", to: "hdmi" });

    const cNet = spec.cables[1];
    expect(cNet?.speedGbps).toBe(10);
    expect(cNet?.poeWatts).toBe(15);
    expect(cNet?.toAdapter).toEqual({
      from: "sfp+",
      to: "rj45",
      label: "10GBASE-T Transceiver",
      maxSpeedGbps: 10,
    });
  });

  it("parses multi-hyphen connector adapter shorthands like c14-to-nema-5-15 and hdmi-to-vga", () => {
    const yaml = `
uTotal: 4
widthMm: 600
devices:
  - id: d1
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: p1
        connector: c14
        category: power
      - portId: p2
        connector: hdmi
        category: av
  - id: d2
    uStart: 2
    uHeight: 1
    face: front
    ports:
      - portId: p1
        connector: nema-5-15
        category: power
      - portId: p2
        connector: vga
        category: av
cables:
  - id: c-pwr
    type: power-ac
    from: d1:p1
    to: d2:p1
    fromAdapter: c14-to-nema-5-15
  - id: c-vid
    type: vga
    from: d1:p2
    to: d2:p2
    fromAdapter: hdmi-to-vga
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok).toBe(true);
    expect(parsed.spec?.cables[0]?.fromAdapter).toEqual({ from: "c14", to: "nema-5-15" });
    expect(parsed.spec?.cables[1]?.fromAdapter).toEqual({ from: "hdmi", to: "vga" });
  });

  it("rejects negative/zero/overflow performance specs, invalid adapter strings, XSS labels, and prototype pollution", () => {
    const badPerf = parseRackYaml(`
uTotal: 4
widthMm: 600
devices:
  - id: d1
    uStart: 4
    uHeight: 1
    ports:
      - portId: p1
        connector: rj45
        maxSpeedGbps: -10
        poeWatts: 0
        maxPowerWatts: 9999999
        supportedCables: [not-a-cable]
cables:
  - id: c1
    type: cat6
    from: d1:p1
    to: d1:p1
    speedGbps: -1
    fromAdapter: invalid-adapter
    toAdapter:
      from: rj45
      to: hdmi
      label: "<script>alert(1)</script>"
`);
    expect(badPerf.ok).toBe(false);
    const codes = new Set(badPerf.diagnostics.map((d) => d.code));
    expect(codes.has("INVALID_PERF_SPEC")).toBe(true);
    expect(codes.has("INVALID_CABLE_TYPE")).toBe(true);
    expect(codes.has("INVALID_ADAPTER")).toBe(true);
    expect(codes.has("INVALID_ADAPTER_LABEL")).toBe(true);

    const protoPollute = parseRackYaml(`
uTotal: 4
widthMm: 600
devices:
  - id: d1
    uStart: 4
    uHeight: 1
    ports:
      - portId: p1
        connector: rj45
cables:
  - id: c1
    type: cat6
    from: d1:p1
    to: d1:p1
    fromAdapter:
      __proto__:
        polluted: true
      from: rj45
      to: rj45
`);
    expect(protoPollute.ok).toBe(false);
    expect(protoPollute.diagnostics.some((d) => d.code === "FORBIDDEN_KEY")).toBe(true);
  });
});

describe("validateCableCompatibility()", () => {
  it("emits PORT_CABLE_INCOMPATIBLE errors for power-ac into rj45 and hdmi into usb-c", () => {
    const rj45 = makePort({
      deviceId: "sw-1",
      portId: "eth1",
      connector: "rj45",
      category: "data",
    });
    const psu = makePort({
      deviceId: "pdu-1",
      portId: "out1",
      connector: "c13",
      category: "power",
    });
    const powerCable: CableSpec = {
      id: "c-bad-pwr",
      type: "power-ac",
      from: { deviceId: "pdu-1", portId: "out1" },
      to: { deviceId: "sw-1", portId: "eth1" },
    };
    const pwrDiags = validateCableCompatibility(powerCable, psu, rj45);
    expect(pwrDiags.length).toBe(1);
    expect(pwrDiags[0]?.severity).toBe("error");
    expect(pwrDiags[0]?.code).toBe("PORT_CABLE_INCOMPATIBLE");
    expect(pwrDiags[0]?.message).toContain("sw-1:eth1");
    expect(pwrDiags[0]?.message).toContain("rj45");
    expect(pwrDiags[0]?.message).toContain("power-ac");
    expect(pwrDiags[0]?.message).not.toContain("Use toAdapter");

    const usbc = makePort({
      deviceId: "srv-1",
      portId: "usbc1",
      connector: "usb-c",
      category: "av",
    });
    const hdmi = makePort({
      deviceId: "kvm-1",
      portId: "hdmi1",
      connector: "hdmi",
      category: "av",
    });
    const hdmiCable: CableSpec = {
      id: "c-bad-hdmi",
      type: "hdmi",
      from: { deviceId: "srv-1", portId: "usbc1" },
      to: { deviceId: "kvm-1", portId: "hdmi1" },
    };
    const avDiags = validateCableCompatibility(hdmiCable, usbc, hdmi);
    expect(avDiags.length).toBe(1);
    expect(avDiags[0]?.severity).toBe("error");
    expect(avDiags[0]?.code).toBe("PORT_CABLE_INCOMPATIBLE");
    expect(avDiags[0]?.message).toContain("srv-1:usbc1");
    expect(avDiags[0]?.message).toContain("usb-c");
    expect(avDiags[0]?.message).toContain("fromAdapter");
  });

  it("enforces explicit supportedCables on a port when present", () => {
    const strictPort = makePort({
      deviceId: "sw-1",
      portId: "eth1",
      connector: "rj45",
      category: "data",
      supportedCables: ["cat6a-shielded"],
    });
    const peer = makePort({
      deviceId: "sw-2",
      portId: "eth1",
      connector: "rj45",
      category: "data",
    });
    const cat6Cable: CableSpec = {
      id: "c-cat6",
      type: "cat6",
      from: { deviceId: "sw-1", portId: "eth1" },
      to: { deviceId: "sw-2", portId: "eth1" },
    };
    const diags = validateCableCompatibility(cat6Cable, strictPort, peer);
    expect(diags.some((d) => d.code === "PORT_CABLE_INCOMPATIBLE")).toBe(true);

    const shieldedCable: CableSpec = { ...cat6Cable, type: "cat6a-shielded" };
    expect(validateCableCompatibility(shieldedCable, strictPort, peer)).toEqual([]);
  });

  it("allows console port with usb cable despite data vs av category", () => {
    const consolePort = makePort({
      deviceId: "sw-1",
      portId: "console",
      connector: "console",
      category: "data",
    });
    const usbPort = makePort({
      deviceId: "srv-1",
      portId: "usb-front",
      connector: "usb-a",
      category: "av",
    });
    const usbCable: CableSpec = {
      id: "c-console",
      type: "usb",
      from: { deviceId: "srv-1", portId: "usb-front" },
      to: { deviceId: "sw-1", portId: "console" },
    };
    expect(validateCableCompatibility(usbCable, usbPort, consolePort)).toEqual([]);
  });

  it("clears PORT_CABLE_INCOMPATIBLE with a valid adapter and emits ADAPTER_INCOMPATIBLE for mismatched adapters", () => {
    const usbc = makePort({
      deviceId: "srv-1",
      portId: "usbc1",
      connector: "usb-c",
      category: "av",
    });
    const hdmi = makePort({
      deviceId: "kvm-1",
      portId: "hdmi1",
      connector: "hdmi",
      category: "av",
    });

    const validAdapted: CableSpec = {
      id: "c-adapted",
      type: "hdmi",
      from: { deviceId: "srv-1", portId: "usbc1" },
      to: { deviceId: "kvm-1", portId: "hdmi1" },
      fromAdapter: { from: "usb-c", to: "hdmi" },
    };
    expect(validateCableCompatibility(validAdapted, usbc, hdmi)).toEqual([]);

    const wrongFrom: CableSpec = {
      ...validAdapted,
      fromAdapter: { from: "usb-a", to: "hdmi" },
    };
    const wrongFromDiags = validateCableCompatibility(wrongFrom, usbc, hdmi);
    expect(
      wrongFromDiags.some((d) => d.code === "ADAPTER_INCOMPATIBLE" && d.severity === "error"),
    ).toBe(true);

    const wrongTo: CableSpec = {
      ...validAdapted,
      fromAdapter: { from: "usb-c", to: "vga" },
    };
    const wrongToDiags = validateCableCompatibility(wrongTo, usbc, hdmi);
    expect(
      wrongToDiags.some((d) => d.code === "ADAPTER_INCOMPATIBLE" && d.severity === "error"),
    ).toBe(true);
  });

  it("emits CABLE_SPEED_MISMATCH, CABLE_POWER_MISMATCH, and ADAPTER_PERFORMANCE_LIMIT warnings", () => {
    const nicA = makePort({
      deviceId: "sw-1",
      portId: "eth1",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 10,
      poeWatts: 30,
    });
    const nicB = makePort({
      deviceId: "srv-1",
      portId: "nic1",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 10,
    });

    // Cat6 (1 Gbps default) between two 10G ports -> CABLE_SPEED_MISMATCH
    const slowCable: CableSpec = {
      id: "c-slow",
      type: "cat6",
      from: { deviceId: "sw-1", portId: "eth1" },
      to: { deviceId: "srv-1", portId: "nic1" },
    };
    const speedDiags = validateCableCompatibility(slowCable, nicA, nicB);
    expect(
      speedDiags.some((d) => d.code === "CABLE_SPEED_MISMATCH" && d.severity === "warning"),
    ).toBe(true);

    // Explicit PoE 60W exceeds sw-1:eth1 30W budget and cat6-slim 30W budget -> CABLE_POWER_MISMATCH
    const poeCable: CableSpec = {
      id: "c-poe",
      type: "cat6-slim",
      from: { deviceId: "sw-1", portId: "eth1" },
      to: { deviceId: "srv-1", portId: "nic1" },
      poeWatts: 60,
    };
    const poeDiags = validateCableCompatibility(poeCable, nicA, nicB);
    expect(poeDiags.filter((d) => d.code === "CABLE_POWER_MISMATCH").length).toBeGreaterThanOrEqual(
      2,
    );

    // Adapter capping 10G SFP+ to 1G -> ADAPTER_PERFORMANCE_LIMIT
    const sfpPort = makePort({
      deviceId: "sw-1",
      portId: "sfp1",
      connector: "sfp+",
      category: "data",
      maxSpeedGbps: 10,
    });
    const adaptedSfp: CableSpec = {
      id: "c-sfp-adp",
      type: "cat6a-utp",
      from: { deviceId: "sw-1", portId: "sfp1" },
      to: { deviceId: "srv-1", portId: "nic1" },
      fromAdapter: { from: "sfp+", to: "rj45", maxSpeedGbps: 1 },
    };
    const adpDiags = validateCableCompatibility(adaptedSfp, sfpPort, nicB);
    expect(
      adpDiags.some((d) => d.code === "ADAPTER_PERFORMANCE_LIMIT" && d.severity === "warning"),
    ).toBe(true);
    // Ensure diagnostic message uses Unicode arrow, never ASCII ->
    for (const diag of adpDiags) {
      expect(diag.message).not.toContain("->");
      expect(diag.message).toContain("\u2192");
    }
  });

  it("validates 25G-400G optical/DAC, DC power, and coax connectors and rejects cross-mismatches", () => {
    const highSpeedConnectors = ["sfp28", "qsfp+", "qsfp28", "qsfp-dd"] as const;
    for (const conn of highSpeedConnectors) {
      const pA = makePort({ deviceId: "sw-a", portId: "p1", connector: conn, category: "data" });
      const pB = makePort({ deviceId: "sw-b", portId: "p1", connector: conn, category: "data" });
      for (const cableType of ["fiber-om3-om4", "fiber-os2", "dac-twinax"] as const) {
        const cable: CableSpec = {
          id: `c-${conn}-${cableType}`,
          type: cableType,
          from: { deviceId: "sw-a", portId: "p1" },
          to: { deviceId: "sw-b", portId: "p1" },
          speedGbps: 400,
        };
        expect(validateCableCompatibility(cable, pA, pB)).toEqual([]);
      }
      const badCat6: CableSpec = {
        id: `c-bad-${conn}`,
        type: "cat6",
        from: { deviceId: "sw-a", portId: "p1" },
        to: { deviceId: "sw-b", portId: "p1" },
      };
      expect(
        validateCableCompatibility(badCat6, pA, pB).some(
          (d) => d.code === "PORT_CABLE_INCOMPATIBLE",
        ),
      ).toBe(true);
    }

    for (const dcConn of ["usp-rps", "dc-barrel", "dc-terminal"] as const) {
      const src = makePort({
        deviceId: "rps",
        portId: "out1",
        connector: dcConn,
        category: "power",
      });
      const dst = makePort({ deviceId: "sw", portId: "in1", connector: dcConn, category: "power" });
      const dcCable: CableSpec = {
        id: `c-dc-${dcConn}`,
        type: "power-dc",
        from: { deviceId: "rps", portId: "out1" },
        to: { deviceId: "sw", portId: "in1" },
      };
      expect(validateCableCompatibility(dcCable, src, dst)).toEqual([]);

      const acIntoDc: CableSpec = { ...dcCable, id: `c-ac-into-${dcConn}`, type: "power-ac" };
      expect(
        validateCableCompatibility(acIntoDc, src, dst).some(
          (d) => d.code === "PORT_CABLE_INCOMPATIBLE",
        ),
      ).toBe(true);
    }

    for (const coaxConn of ["sma", "bnc"] as const) {
      const src = makePort({
        deviceId: "gps",
        portId: "rf1",
        connector: coaxConn,
        category: "data",
      });
      const dst = makePort({
        deviceId: "ntp",
        portId: "rf1",
        connector: coaxConn,
        category: "data",
      });
      const coaxCable: CableSpec = {
        id: `c-coax-${coaxConn}`,
        type: "coax",
        from: { deviceId: "gps", portId: "rf1" },
        to: { deviceId: "ntp", portId: "rf1" },
      };
      expect(validateCableCompatibility(coaxCable, src, dst)).toEqual([]);

      const dcIntoCoax: CableSpec = { ...coaxCable, id: `c-dc-into-${coaxConn}`, type: "power-dc" };
      expect(
        validateCableCompatibility(dcIntoCoax, src, dst).some(
          (d) => d.code === "PORT_CABLE_INCOMPATIBLE",
        ),
      ).toBe(true);
    }
  });
});

describe("renderRack() compatibility & adapter integration", () => {
  it("surfaces PORT_CABLE_INCOMPATIBLE errors in diagnostics and clears them when adapters are added", () => {
    const brokenYaml = `
name: Incompatible Plugs
uTotal: 6
widthMm: 800
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
  - id: kvm-1
    slug: generic-kvm-1u
    uStart: 4
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pdu-1
    slug: generic-pdu-1u
    uStart: 2
    uHeight: 1
    face: rear
cables:
  - id: c-pwr-eth
    type: power-ac
    from: pdu-1:out1
    to: sw-1:eth1
  - id: c-usb-hdmi
    type: hdmi
    from: kvm-1:usb1
    to: kvm-1:hdmi1
`;
    const broken = renderRack(brokenYaml, { view: "side-by-side" });
    expect(broken.ok).toBe(true);
    const incompat = broken.diagnostics.filter((d) => d.code === "PORT_CABLE_INCOMPATIBLE");
    expect(incompat.length).toBeGreaterThanOrEqual(2);
    expect(broken.svg).toContain('data-diagnostic-code="rd-PORT_CABLE_INCOMPATIBLE"');

    const fixedYaml = `
name: Adapted Plugs
uTotal: 6
widthMm: 800
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
  - id: patch-1
    slug: generic-patch-panel-24p
    uStart: 4
    uHeight: 1
    face: front
  - id: kvm-1
    slug: generic-kvm-1u
    uStart: 2
    uHeight: 1
    face: front
    isFullDepth: true
cables:
  - id: c-sfp-rj45
    type: cat6a-utp
    from: sw-1:sfp1
    to: patch-1:p1
    fromAdapter: "sfp+-to-rj45"
    label: 10G Copper Uplink
  - id: c-usb-hdmi
    type: hdmi
    from: kvm-1:usb1
    to: kvm-1:hdmi1
    fromAdapter: usb-a-to-hdmi
    label: KVM USB-to-HDMI
`;
    const fixed = renderRack(fixedYaml, { view: "side-by-side" });
    expect(fixed.ok).toBe(true);
    expect(fixed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(fixed.svg).toContain('class="rack-adapter-badge"');
    expect(fixed.svg).toContain('data-adapter-from="sfp+"');
    expect(fixed.svg).toContain('data-adapter-to="rj45"');
    expect(fixed.svg).toContain('data-adapter-from="usb-a"');
    expect(fixed.svg).toContain('data-adapter-to="hdmi"');
  });

  it("validates db9 + serial-rs232, USB/serial category exceptions, and rejects invalid pairs", () => {
    const usbcPort = makePort({
      deviceId: "host",
      portId: "usbc0",
      connector: "usb-c",
      category: "av",
    });
    const usbAPort = makePort({
      deviceId: "host",
      portId: "usba0",
      connector: "usb-a",
      category: "av",
    });
    const db9Port = makePort({
      deviceId: "ups",
      portId: "serial0",
      connector: "db9",
      category: "data",
    });
    const consolePort = makePort({
      deviceId: "sw",
      portId: "console",
      connector: "console",
      category: "data",
    });
    const rj45Port = makePort({
      deviceId: "sw",
      portId: "eth1",
      connector: "rj45",
      category: "data",
    });

    // serial-rs232 between usb-c (av) and db9 (data) -> valid via isSerialUsbException
    expect(
      validateCableCompatibility(
        {
          id: "c-usbc-db9",
          type: "serial-rs232",
          from: { deviceId: "host", portId: "usbc0" },
          to: { deviceId: "ups", portId: "serial0" },
        },
        usbcPort,
        db9Port,
      ),
    ).toEqual([]);

    // serial-rs232 between usb-a (av) and console / rj45 (data) -> valid
    expect(
      validateCableCompatibility(
        {
          id: "c-usba-console",
          type: "serial-rs232",
          from: { deviceId: "host", portId: "usba0" },
          to: { deviceId: "sw", portId: "console" },
        },
        usbAPort,
        consolePort,
      ),
    ).toEqual([]);
    expect(
      validateCableCompatibility(
        {
          id: "c-usbc-rj45",
          type: "serial-rs232",
          from: { deviceId: "host", portId: "usbc0" },
          to: { deviceId: "sw", portId: "eth1" },
        },
        usbcPort,
        rj45Port,
      ),
    ).toEqual([]);

    // usb cable into db9 (data) -> valid via isConsoleUsbException
    expect(
      validateCableCompatibility(
        {
          id: "c-usb-db9",
          type: "usb",
          from: { deviceId: "host", portId: "usba0" },
          to: { deviceId: "ups", portId: "serial0" },
        },
        usbAPort,
        db9Port,
      ),
    ).toEqual([]);

    // cat6 into db9 -> PORT_CABLE_INCOMPATIBLE
    const cat6IntoDb9 = validateCableCompatibility(
      {
        id: "c-bad-db9",
        type: "cat6",
        from: { deviceId: "sw", portId: "eth1" },
        to: { deviceId: "ups", portId: "serial0" },
      },
      rj45Port,
      db9Port,
    );
    expect(cat6IntoDb9.some((d) => d.code === "PORT_CABLE_INCOMPATIBLE")).toBe(true);
  });

  it("emits UNIDIRECTIONAL_CABLE_REVERSED when reversed and passes when output->input, bidirectional, or omitted", () => {
    const outPort = makePort({
      deviceId: "src",
      portId: "hdmi-out",
      connector: "hdmi",
      category: "av",
      direction: "output",
    });
    const inPort = makePort({
      deviceId: "dst",
      portId: "hdmi-in",
      connector: "hdmi",
      category: "av",
      direction: "input",
    });
    const bidirPort = makePort({
      deviceId: "sw",
      portId: "hdmi-bi",
      connector: "hdmi",
      category: "av",
      direction: "bidirectional",
    });
    const untypedDirPort = makePort({
      deviceId: "disp",
      portId: "hdmi-plain",
      connector: "hdmi",
      category: "av",
    });

    const aocCable: CableSpec = {
      id: "c-aoc",
      slug: "generic-hdmi-aoc-5m",
      from: { deviceId: "src", portId: "hdmi-out" },
      to: { deviceId: "dst", portId: "hdmi-in" },
    };

    // Correct direction: output -> input
    expect(validateCableCompatibility(aocCable, outPort, inPort)).toEqual([]);
    // Omitted or bidirectional direction: no false positives
    expect(validateCableCompatibility(aocCable, untypedDirPort, bidirPort)).toEqual([]);
    expect(validateCableCompatibility(aocCable, bidirPort, untypedDirPort)).toEqual([]);

    // Reversed: input -> output emits two UNIDIRECTIONAL_CABLE_REVERSED errors
    const reversed = validateCableCompatibility(
      {
        id: "c-aoc-rev",
        slug: "generic-hdmi-aoc-5m",
        from: { deviceId: "dst", portId: "hdmi-in" },
        to: { deviceId: "src", portId: "hdmi-out" },
      },
      inPort,
      outPort,
    );
    const revErrors = reversed.filter(
      (d) => d.code === "UNIDIRECTIONAL_CABLE_REVERSED" && d.severity === "error",
    );
    expect(revErrors).toHaveLength(2);
    expect(revErrors[0]?.message).toContain('source ("from") must be an output port');
    expect(revErrors[1]?.message).toContain('sink ("to") must be an input port');

    // Inline unidirectional: true on a regular cable also triggers validation
    const inlineUni = validateCableCompatibility(
      {
        id: "c-inline-uni",
        type: "hdmi",
        unidirectional: true,
        from: { deviceId: "dst", portId: "hdmi-in" },
        to: { deviceId: "disp", portId: "hdmi-plain" },
      },
      inPort,
      untypedDirPort,
    );
    expect(inlineUni.some((d) => d.code === "UNIDIRECTIONAL_CABLE_REVERSED")).toBe(true);
  });

  it("enforces catalog fromConnector/toConnector matching and handles UNKNOWN_CABLE_SLUG", () => {
    const usbcPort = makePort({
      deviceId: "host",
      portId: "usbc0",
      connector: "usb-c",
      category: "av",
    });
    const db9Port = makePort({
      deviceId: "ups",
      portId: "ser0",
      connector: "db9",
      category: "data",
    });
    const db9Port2 = makePort({
      deviceId: "pdu",
      portId: "ser1",
      connector: "db9",
      category: "data",
    });
    const otherPort = makePort({
      deviceId: "misc",
      portId: "p1",
      connector: "other",
    });

    // Bidirectional catalog cable works in either from/to order
    expect(
      validateCableCompatibility(
        {
          id: "c-serial-fwd",
          slug: "generic-usb-c-to-db9-serial-1.8m",
          from: { deviceId: "host", portId: "usbc0" },
          to: { deviceId: "ups", portId: "ser0" },
        },
        usbcPort,
        db9Port,
      ),
    ).toEqual([]);
    expect(
      validateCableCompatibility(
        {
          id: "c-serial-rev",
          slug: "generic-usb-c-to-db9-serial-1.8m",
          from: { deviceId: "ups", portId: "ser0" },
          to: { deviceId: "host", portId: "usbc0" },
        },
        db9Port,
        usbcPort,
      ),
    ).toEqual([]);

    // Wildcard for "other" connector
    expect(
      validateCableCompatibility(
        {
          id: "c-serial-wild",
          slug: "generic-usb-c-to-db9-serial-1.8m",
          from: { deviceId: "misc", portId: "p1" },
          to: { deviceId: "ups", portId: "ser0" },
        },
        otherPort,
        db9Port,
      ),
    ).toEqual([]);

    // Wrong connector pair for catalog (db9 <-> db9 for usb-c-to-db9 cable)
    const wrongPair = validateCableCompatibility(
      {
        id: "c-serial-wrong",
        slug: "generic-usb-c-to-db9-serial-1.8m",
        from: { deviceId: "ups", portId: "ser0" },
        to: { deviceId: "pdu", portId: "ser1" },
      },
      db9Port,
      db9Port2,
    );
    expect(wrongPair.some((d) => d.code === "PORT_CABLE_INCOMPATIBLE")).toBe(true);
    expect(wrongPair[0]?.message).toContain("generic-usb-c-to-db9-serial-1.8m");

    // End-to-end UNKNOWN_CABLE_SLUG: error when no type, warning + route when type is set
    const yaml = `
uTotal: 6
widthMm: 600
devices:
  - id: sw1
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
  - id: pp1
    slug: generic-patch-panel-24p
    uStart: 4
    uHeight: 1
    face: front
cables:
  - id: c-unknown-err
    slug: nonexistent-cable-1m
    from: sw1:eth1
    to: pp1:p1
  - id: c-unknown-warn
    slug: nonexistent-cable-2m
    type: cat6
    from: sw1:eth2
    to: pp1:p2
`;
    const rendered = renderRack(yaml);
    expect(rendered.ok).toBe(true);
    const errDiag = rendered.diagnostics.find(
      (d) => d.code === "UNKNOWN_CABLE_SLUG" && d.cableId === "c-unknown-err",
    );
    expect(errDiag?.severity).toBe("error");
    const warnDiag = rendered.diagnostics.find(
      (d) => d.code === "UNKNOWN_CABLE_SLUG" && d.cableId === "c-unknown-warn",
    );
    expect(warnDiag?.severity).toBe("warning");
    // Fallback cable routed; unresolved error cable skipped
    expect(rendered.routeResult?.segments.some((s) => s.cableId === "c-unknown-warn")).toBe(true);
    expect(rendered.routeResult?.segments.some((s) => s.cableId === "c-unknown-err")).toBe(false);
  });

  it("validates c8, nema-5-20, and nema-l5-30 with power-ac and rejects non-AC cables", () => {
    for (const conn of ["c8", "nema-5-20", "nema-l5-30"] as const) {
      const src = makePort({
        deviceId: "pdu-r",
        portId: "out1",
        connector: conn,
        category: "power",
      });
      const dst = makePort({
        deviceId: "dev-1",
        portId: "in1",
        connector: conn,
        category: "power",
      });

      expect(
        validateCableCompatibility(
          {
            id: `c-ac-${conn}`,
            type: "power-ac",
            from: { deviceId: "pdu-r", portId: "out1" },
            to: { deviceId: "dev-1", portId: "in1" },
          },
          src,
          dst,
        ),
      ).toEqual([]);

      const dcBad = validateCableCompatibility(
        {
          id: `c-dc-${conn}`,
          type: "power-dc",
          from: { deviceId: "pdu-r", portId: "out1" },
          to: { deviceId: "dev-1", portId: "in1" },
        },
        src,
        dst,
      );
      expect(dcBad.some((d) => d.code === "PORT_CABLE_INCOMPATIBLE")).toBe(true);
    }
  });

  it("maps all 50 PortConnector types and all 30 CableType entries consistently", () => {
    const connectors = Object.keys(CONNECTOR_COMPATIBLE_CABLES);
    expect(connectors).toHaveLength(50);
    for (const conn of [
      "displayport",
      "smpte-311m",
      "opticalcon",
      "xlr-3",
      "xlr-4",
      "xlr-5",
      "micro-bnc",
      "din-1-0-2-3",
      "trs",
      "trs-3-5",
      "ts",
      "rca",
      "speakon",
      "db25",
      "phoenix",
      "ethercon",
      "powercon-20a",
      "powercon-true1",
    ] as const) {
      expect(CONNECTOR_COMPATIBLE_CABLES[conn].length).toBeGreaterThan(0);
    }
    expect(CONNECTOR_COMPATIBLE_CABLES.bnc).toEqual(["coax", "sdi-3g", "sdi-12g", "sync-coax"]);
    expect(CONNECTOR_COMPATIBLE_CABLES["micro-bnc"]).toEqual([
      "coax",
      "sdi-3g",
      "sdi-12g",
      "sync-coax",
    ]);
    expect(CONNECTOR_COMPATIBLE_CABLES["din-1-0-2-3"]).toEqual([
      "coax",
      "sdi-3g",
      "sdi-12g",
      "sync-coax",
    ]);
    expect(CONNECTOR_COMPATIBLE_CABLES["xlr-4"]).toEqual(["power-dc"]);
    expect(CONNECTOR_COMPATIBLE_CABLES["trs-3-5"]).toEqual(["audio-trs", "audio-unbalanced"]);
    expect(CONNECTOR_COMPATIBLE_CABLES.db9).toEqual(["serial-rs232", "serial-rs422", "usb"]);
    expect(CONNECTOR_COMPATIBLE_CABLES["xlr-5"]).toEqual(["dmx", "audio-xlr"]);
    expect(CONNECTOR_COMPATIBLE_CABLES.db25).toEqual([
      "audio-snake-db25",
      "audio-aes-ebu",
      "gpi-tally-db25",
    ]);
  });

  it("validates all 8 Pro-AV signal and cable distance diagnostics", () => {
    // 1. SDI_STANDARD_MISMATCH
    const sdi12Port = makePort({
      deviceId: "sw",
      portId: "sdi1",
      connector: "bnc",
      category: "video",
      impedanceOhms: 75,
      sdiStandard: "12g-sdi",
    });
    const sdiDiag = validateCableCompatibility(
      {
        id: "c-sdi-under",
        type: "sdi-3g",
        from: { deviceId: "sw", portId: "sdi1" },
        to: { deviceId: "sw", portId: "sdi1" },
      },
      sdi12Port,
      sdi12Port,
    );
    expect(
      sdiDiag.some((d) => d.code === "SDI_STANDARD_MISMATCH" && d.severity === "warning"),
    ).toBe(true);

    // 2. IMPEDANCE_MISMATCH (50Ω coax on 75Ω SDI BNC, 75Ω SDI on 50Ω RF BNC, non-110Ω on AES/EBU)
    const rf50Port = makePort({
      deviceId: "rx",
      portId: "rf-a",
      connector: "bnc",
      category: "data",
      impedanceOhms: 50,
    });
    const coaxOnSdi = validateCableCompatibility(
      {
        id: "c-50-on-75",
        type: "coax",
        from: { deviceId: "sw", portId: "sdi1" },
        to: { deviceId: "sw", portId: "sdi1" },
      },
      sdi12Port,
      sdi12Port,
    );
    expect(coaxOnSdi.some((d) => d.code === "IMPEDANCE_MISMATCH")).toBe(true);

    const sdiOnRf = validateCableCompatibility(
      {
        id: "c-75-on-50",
        type: "sdi-3g",
        from: { deviceId: "rx", portId: "rf-a" },
        to: { deviceId: "rx", portId: "rf-a" },
      },
      rf50Port,
      rf50Port,
    );
    expect(sdiOnRf.some((d) => d.code === "IMPEDANCE_MISMATCH")).toBe(true);

    const aesEbuPort = makePort({
      deviceId: "mix",
      portId: "aes",
      connector: "xlr-3",
      category: "audio",
      impedanceOhms: 110,
      signalLevel: "aes-ebu",
      balanced: true,
    });
    const micOnAes = validateCableCompatibility(
      {
        id: "c-mic-on-aes",
        type: "audio-xlr",
        from: { deviceId: "mix", portId: "aes" },
        to: { deviceId: "mix", portId: "aes" },
      },
      aesEbuPort,
      aesEbuPort,
    );
    expect(micOnAes.some((d) => d.code === "IMPEDANCE_MISMATCH")).toBe(true);

    // 3. DMX_MIC_CABLE_MISMATCH
    const dmxPort = makePort({
      deviceId: "node",
      portId: "dmx1",
      connector: "xlr-5",
      category: "lighting",
      impedanceOhms: 120,
      signalLevel: "dmx",
      avProtocol: "dmx",
    });
    const micOnDmx = validateCableCompatibility(
      {
        id: "c-mic-on-dmx",
        type: "audio-xlr",
        from: { deviceId: "node", portId: "dmx1" },
        to: { deviceId: "node", portId: "dmx1" },
      },
      dmxPort,
      dmxPort,
    );
    expect(micOnDmx.some((d) => d.code === "DMX_MIC_CABLE_MISMATCH")).toBe(true);

    // 4. SIGNAL_LEVEL_MISMATCH (error)
    const spkPort = makePort({
      deviceId: "amp",
      portId: "spk1",
      connector: "speakon",
      category: "audio",
      signalLevel: "speaker",
    });
    const micPort = makePort({
      deviceId: "mix",
      portId: "in1",
      connector: "xlr-3",
      category: "audio",
      signalLevel: "mic",
      balanced: true,
      phantomPower48v: true,
    });
    const spkToMic = validateCableCompatibility(
      {
        id: "c-spk-mic",
        type: "audio-speaker",
        from: { deviceId: "amp", portId: "spk1" },
        to: { deviceId: "mix", portId: "in1" },
      },
      spkPort,
      micPort,
    );
    expect(spkToMic.some((d) => d.code === "SIGNAL_LEVEL_MISMATCH" && d.severity === "error")).toBe(
      true,
    );

    // 5. BALANCED_UNBALANCED_MISMATCH & 6. PHANTOM_POWER_HAZARD
    const tsPort = makePort({
      deviceId: "kb",
      portId: "out1",
      connector: "ts",
      category: "audio",
      signalLevel: "line",
      balanced: false,
    });
    const balToUnbal = validateCableCompatibility(
      {
        id: "c-bal-unbal",
        type: "audio-unbalanced",
        from: { deviceId: "mix", portId: "in1" },
        to: { deviceId: "kb", portId: "out1" },
      },
      micPort,
      tsPort,
    );
    expect(balToUnbal.some((d) => d.code === "BALANCED_UNBALANCED_MISMATCH")).toBe(true);
    expect(balToUnbal.some((d) => d.code === "PHANTOM_POWER_HAZARD")).toBe(true);

    // 7. AES50_UNSHIELDED_WARNING
    const aes50Port = makePort({
      deviceId: "mix",
      portId: "aes50-a",
      connector: "ethercon",
      category: "data",
      avProtocol: "aes50",
    });
    const unshieldedAes50 = validateCableCompatibility(
      {
        id: "c-aes50-utp",
        type: "cat6",
        from: { deviceId: "mix", portId: "aes50-a" },
        to: { deviceId: "mix", portId: "aes50-a" },
      },
      aes50Port,
      aes50Port,
    );
    expect(unshieldedAes50.some((d) => d.code === "AES50_UNSHIELDED_WARNING")).toBe(true);

    // 8. CABLE_DISTANCE_EXCEEDED (passive HDMI > 15m, bypassed by unidirectional AOC; sdi-12g > 80m)
    const hdmiPort = makePort({
      deviceId: "vid",
      portId: "h1",
      connector: "hdmi",
      category: "av",
    });
    const longPassiveHdmi = validateCableCompatibility(
      {
        id: "c-hdmi-20m",
        type: "hdmi",
        lengthMm: 20_000,
        from: { deviceId: "vid", portId: "h1" },
        to: { deviceId: "vid", portId: "h1" },
      },
      hdmiPort,
      hdmiPort,
    );
    expect(longPassiveHdmi.some((d) => d.code === "CABLE_DISTANCE_EXCEEDED")).toBe(true);

    const longAocHdmi = validateCableCompatibility(
      {
        id: "c-hdmi-aoc-30m",
        type: "hdmi",
        unidirectional: true,
        lengthMm: 30_000,
        from: { deviceId: "vid", portId: "h1" },
        to: { deviceId: "vid", portId: "h1" },
      },
      hdmiPort,
      hdmiPort,
    );
    expect(longAocHdmi.some((d) => d.code === "CABLE_DISTANCE_EXCEEDED")).toBe(false);

    const longSdi12g = validateCableCompatibility(
      {
        id: "c-sdi-100m",
        type: "sdi-12g",
        lengthMm: 100_000,
        from: { deviceId: "sw", portId: "sdi1" },
        to: { deviceId: "sw", portId: "sdi1" },
      },
      sdi12Port,
      sdi12Port,
    );
    expect(longSdi12g.some((d) => d.code === "CABLE_DISTANCE_EXCEEDED")).toBe(true);
  });

  it("supports new broadcast connectors, RS-422, GPI/Tally DB25, and XLR-5 audio intercom without false positives", () => {
    // xlr-4 DC power
    const xlr4Src = makePort({
      deviceId: "psu",
      portId: "dc1",
      connector: "xlr-4",
      category: "power",
    });
    const xlr4Dst = makePort({
      deviceId: "cam",
      portId: "pwr",
      connector: "xlr-4",
      category: "power",
    });
    expect(
      validateCableCompatibility(
        {
          id: "c-xlr4",
          type: "power-dc",
          from: { deviceId: "psu", portId: "dc1" },
          to: { deviceId: "cam", portId: "pwr" },
        },
        xlr4Src,
        xlr4Dst,
      ),
    ).toEqual([]);

    // micro-bnc and din-1-0-2-3 cross-category with sdi-12g / coax / sync-coax
    for (const conn of ["micro-bnc", "din-1-0-2-3"] as const) {
      const p1 = makePort({
        deviceId: "rtr",
        portId: "sdi1",
        connector: conn,
        category: "data",
        impedanceOhms: 75,
        sdiStandard: "12g-sdi",
      });
      const p2 = makePort({
        deviceId: "card",
        portId: "in1",
        connector: conn,
        category: "video",
        impedanceOhms: 75,
        sdiStandard: "12g-sdi",
      });
      expect(
        validateCableCompatibility(
          {
            id: `c-${conn}`,
            type: "sdi-12g",
            from: { deviceId: "rtr", portId: "sdi1" },
            to: { deviceId: "card", portId: "in1" },
          },
          p1,
          p2,
        ),
      ).toEqual([]);
    }

    // trs-3-5 does not trigger implicit balanced/unbalanced warning unless balanced flag is set
    const mini1 = makePort({
      deviceId: "rec",
      portId: "phones",
      connector: "trs-3-5",
      category: "audio",
    });
    const mini2 = makePort({
      deviceId: "mon",
      portId: "aux",
      connector: "trs-3-5",
      category: "audio",
    });
    expect(
      validateCableCompatibility(
        {
          id: "c-mini-unbal",
          type: "audio-unbalanced",
          from: { deviceId: "rec", portId: "phones" },
          to: { deviceId: "mon", portId: "aux" },
        },
        mini1,
        mini2,
      ),
    ).toEqual([]);

    // xlr-5 broadcast intercom (category: audio) produces 0 warnings/errors with audio-xlr
    const intercomA = makePort({
      deviceId: "ic",
      portId: "headset",
      connector: "xlr-5",
      category: "audio",
      signalLevel: "mic",
    });
    const intercomB = makePort({
      deviceId: "bp",
      portId: "in",
      connector: "xlr-5",
      category: "audio",
    });
    expect(
      validateCableCompatibility(
        {
          id: "c-intercom",
          type: "audio-xlr",
          from: { deviceId: "ic", portId: "headset" },
          to: { deviceId: "bp", portId: "in" },
        },
        intercomA,
        intercomB,
      ),
    ).toEqual([]);

    // untyped xlr-5 still warns DMX_MIC_CABLE_MISMATCH with audio-xlr
    const untypedXlr5 = makePort({
      deviceId: "lx",
      portId: "out",
      connector: "xlr-5",
    });
    expect(
      validateCableCompatibility(
        {
          id: "c-untyped-xlr5",
          type: "audio-xlr",
          from: { deviceId: "lx", portId: "out" },
          to: { deviceId: "lx", portId: "out" },
        },
        untypedXlr5,
        untypedXlr5,
      ).some((d) => d.code === "DMX_MIC_CABLE_MISMATCH"),
    ).toBe(true);

    // serial-rs422 on db9 and rj45
    const db9Port = makePort({
      deviceId: "deck",
      portId: "ctrl",
      connector: "db9",
      category: "data",
    });
    const rj45Port = makePort({
      deviceId: "ctrl",
      portId: "rs422",
      connector: "rj45",
      category: "data",
    });
    expect(
      validateCableCompatibility(
        {
          id: "c-rs422",
          type: "serial-rs422",
          from: { deviceId: "deck", portId: "ctrl" },
          to: { deviceId: "ctrl", portId: "rs422" },
        },
        db9Port,
        rj45Port,
      ),
    ).toEqual([]);

    // gpi-tally-db25 succeeds on data db25, fails on audio db25
    const gpiPort = makePort({
      deviceId: "sw",
      portId: "gpi",
      connector: "db25",
      category: "data",
    });
    const audioDb25Port = makePort({
      deviceId: "mix",
      portId: "snake",
      connector: "db25",
      category: "audio",
    });
    expect(
      validateCableCompatibility(
        {
          id: "c-gpi-ok",
          type: "gpi-tally-db25",
          from: { deviceId: "sw", portId: "gpi" },
          to: { deviceId: "sw", portId: "gpi" },
        },
        gpiPort,
        gpiPort,
      ),
    ).toEqual([]);
    expect(
      validateCableCompatibility(
        {
          id: "c-gpi-bad",
          type: "gpi-tally-db25",
          from: { deviceId: "sw", portId: "gpi" },
          to: { deviceId: "mix", portId: "snake" },
        },
        gpiPort,
        audioDb25Port,
      ).some((d) => d.code === "PORT_CABLE_INCOMPATIBLE"),
    ).toBe(true);
  });
});
