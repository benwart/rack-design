import { describe, expect, it } from "vitest";
import { isValidColor, isValidId, parseRackYaml, validateImageHref } from "../../src/dsl/index.js";

const VALID_RACK_YAML = `
name: Homelab Core Rack
uTotal: 12
widthMm: 800
depthMm: 1000
devices:
  - id: sw-core
    name: Core 24P PoE Switch
    slug: generic-switch-24p-poe
    uStart: 12
    uHeight: 1
    face: front
    color: "#1e293b"
    imageHref: ./assets/switch-front.png
  - id: srv-01
    name: App Server 01
    slug: generic-server-1u
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
    rearImageHref: images/srv-rear.webp
    ports:
      - portId: custom-1
        face: rear
        connector: rj45
        category: data
        dxMm: 40
        dyMm: 22
        exitDir: down
hardware:
  - id: brush-11
    kind: brush-passthrough
    face: both
    uStart: 11
    uHeight: 1
    areaMm2: 1800
    label: Top Brush
  - id: pdu-right
    kind: pdu-0u
    face: rear
    side: right
  - id: cma-6
    kind: rails-cma
    face: rear
    uStart: 6
    uHeight: 1
  - id: led-top
    kind: lighting
    face: front
    side: top
cables:
  - id: c-uplink-1
    type: cat6a-shielded
    from: sw-core:eth1
    to:
      deviceId: srv-01
      portId: custom-1
    color: "#0f766e"
    viaPassthroughId: brush-11
    onCma: true
    label: Uplink 1
  - id: c-pwr-1
    type: power-ac
    from: pdu-right:out1
    to: srv-01:psu1
    color: red
    gaugeAwg: 14
`;

describe("DSL validators", () => {
  it("validates IDs against /^[a-zA-Z0-9_-]{1,64}$/", () => {
    expect(isValidId("sw-core_01")).toBe(true);
    expect(isValidId("A".repeat(64))).toBe(true);
    expect(isValidId("")).toBe(false);
    expect(isValidId("A".repeat(65))).toBe(false);
    expect(isValidId("bad id")).toBe(false);
    expect(isValidId("bad:id")).toBe(false);
    expect(isValidId("<script>")).toBe(false);
  });

  it("validates strict hex and safe named CSS colors while rejecting injection", () => {
    expect(isValidColor("#fff")).toBe(true);
    expect(isValidColor("#2563eb")).toBe(true);
    expect(isValidColor("red")).toBe(true);
    expect(isValidColor("SteelBlue")).toBe(true);
    expect(isValidColor("url(javascript:alert(1))")).toBe(false);
    expect(isValidColor("expression(alert(1))")).toBe(false);
    expect(isValidColor("#12345")).toBe(false);
    expect(isValidColor("#123456;fill:url(#x)")).toBe(false);
    expect(isValidColor("rgb(255,0,0)")).toBe(false);
  });

  it("validates BYO image hrefs with strict raster allowlist and XSS blocks", () => {
    expect(validateImageHref("./assets/switch.png").ok).toBe(true);
    expect(validateImageHref("images/rack/pdu.webp").ok).toBe(true);
    expect(validateImageHref("photo.JPG").ok).toBe(true);
    expect(validateImageHref("photo.jpeg").ok).toBe(true);

    // Opt-in https://
    expect(validateImageHref("https://example.com/rack/switch.png", false).ok).toBe(false);
    expect(validateImageHref("https://example.com/rack/switch.png", true).ok).toBe(true);
    expect(validateImageHref("https://example.com/rack/evil.svg", true).ok).toBe(false);

    // Hard-blocked vectors
    const blocked = [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1).png",
      "vbscript:msgbox(1)",
      "file:///etc/passwd.png",
      "data:text/html,<script>alert(1)</script>",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:image/png;base64,iVBORw0KGgo=",
      "//evil.example/a.png",
      "http://example.com/a.png",
      "./assets/evil.svg",
      "./assets/evil.svg?x=.png",
      "../secrets/key.png",
      "assets/../../etc/passwd.png",
      "assets\\switch.png",
    ];
    for (const href of blocked) {
      expect(validateImageHref(href, true).ok, `expected blocked: ${href}`).toBe(false);
    }
  });
});

describe("parseRackYaml()", () => {
  it("parses a complete valid 800mm rack spec with devices, hardware, and typed cables", () => {
    const result = parseRackYaml(VALID_RACK_YAML);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.spec).toBeDefined();
    expect(result.spec?.name).toBe("Homelab Core Rack");
    expect(result.spec?.uTotal).toBe(12);
    expect(result.spec?.widthMm).toBe(800);
    expect(result.spec?.devices).toHaveLength(2);
    expect(result.spec?.devices[0]?.imageHref).toBe("./assets/switch-front.png");
    expect(result.spec?.devices[1]?.ports).toHaveLength(1);
    expect(result.spec?.hardware).toHaveLength(4);
    expect(result.spec?.cables).toHaveLength(2);
    expect(result.spec?.cables[0]?.from).toEqual({ deviceId: "sw-core", portId: "eth1" });
    expect(result.spec?.cables[0]?.to).toEqual({ deviceId: "srv-01", portId: "custom-1" });
    expect(result.spec?.cables[0]?.onCma).toBe(true);
  });

  it("supports all 9 cable-management kinds and all 12 cable types", () => {
    const yaml = `
uTotal: 42
widthMm: 600
devices:
  - id: d1
    uStart: 1
    uHeight: 1
    face: front
  - id: d2
    uStart: 2
    uHeight: 1
    face: rear
hardware:
  - { id: h1, kind: brush-passthrough, uStart: 3, uHeight: 1 }
  - { id: h2, kind: finger-duct, uStart: 4, uHeight: 1 }
  - { id: h3, kind: d-ring, uStart: 5, uHeight: 1 }
  - { id: h4, kind: vertical-duct, side: left }
  - { id: h5, kind: pdu-0u, side: right }
  - { id: h6, kind: velcro, uStart: 6 }
  - { id: h7, kind: zip-tie, uStart: 7 }
  - { id: h8, kind: rails-cma, uStart: 2, uHeight: 1 }
  - { id: h9, kind: lighting, side: top }
cables:
  - { id: c1, type: cat6, from: "d1:p1", to: "d2:p1" }
  - { id: c2, type: cat6a-utp, from: "d1:p2", to: "d2:p2" }
  - { id: c3, type: cat6a-shielded, from: "d1:p3", to: "d2:p3" }
  - { id: c4, type: cat6-slim, from: "d1:p4", to: "d2:p4" }
  - { id: c5, type: fiber-om3-om4, from: "d1:p5", to: "d2:p5" }
  - { id: c6, type: fiber-os2, from: "d1:p6", to: "d2:p6" }
  - { id: c7, type: hdmi, from: "d1:p7", to: "d2:p7" }
  - { id: c8, type: vga, from: "d1:p8", to: "d2:p8" }
  - { id: c9, type: usb, from: "d1:p9", to: "d2:p9" }
  - { id: c10, type: sata-sas, from: "d1:p10", to: "d2:p10" }
  - { id: c11, type: dac-twinax, from: "d1:p11", to: "d2:p11" }
  - { id: c12, type: power-ac, from: "d1:p12", to: "d2:p12" }
`;
    const result = parseRackYaml(yaml);
    expect(result.ok).toBe(true);
    expect(result.spec?.hardware).toHaveLength(9);
    expect(result.spec?.cables).toHaveLength(12);
  });

  it("emits exact line and column diagnostics for YAML syntax errors", () => {
    const broken = "uTotal: 12\ndevices:\n  - id: [unclosed\n";
    const result = parseRackYaml(broken);
    expect(result.ok).toBe(false);
    expect(result.spec).toBeUndefined();
    expect(result.diagnostics.length).toBeGreaterThan(0);
    const diag = result.diagnostics[0];
    expect(diag?.severity).toBe("error");
    expect(diag?.line).toBeGreaterThanOrEqual(3);
    expect(diag?.column).toBeGreaterThanOrEqual(1);
  });

  it("rejects input exceeding 256 KB", () => {
    const huge = `uTotal: 12\nname: "${"a".repeat(256 * 1024 + 10)}"\n`;
    const result = parseRackYaml(huge);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((d) => d.code === "YAML_SIZE_LIMIT")).toBe(true);
  });

  it("blocks YAML alias bomb exceeding maxAliasCount (25)", () => {
    const aliases = Array.from({ length: 30 }, (_, i) => `  - *a${i % 2}`).join("\n");
    const bomb = `
uTotal: 42
anchors:
  a0: &a0 { id: d0, uStart: 1, uHeight: 1, face: front }
  a1: &a1 { id: d1, uStart: 2, uHeight: 1, face: front }
devices:
${aliases}
`;
    const result = parseRackYaml(bomb);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((d) => d.severity === "error")).toBe(true);
  });

  it("rejects __proto__, constructor, and prototype keys with line/col diagnostics", () => {
    const evil = `
uTotal: 12
__proto__:
  polluted: true
devices:
  - id: sw1
    uStart: 1
    uHeight: 1
    constructor: bad
    prototype: worse
`;
    const result = parseRackYaml(evil);
    expect(result.ok).toBe(false);
    const protoDiags = result.diagnostics.filter((d) => d.code === "FORBIDDEN_KEY");
    expect(protoDiags.length).toBeGreaterThanOrEqual(3);
    expect(protoDiags[0]?.line).toBe(3);
  });

  it("enforces max 200 devices and max 1000 cables caps", () => {
    const tooManyDevices = [
      "uTotal: 42",
      "devices:",
      ...Array.from({ length: 201 }, (_, i) => `  - { id: d${i}, uStart: 1, uHeight: 1 }`),
    ].join("\n");
    const devRes = parseRackYaml(tooManyDevices);
    expect(devRes.ok).toBe(false);
    expect(devRes.diagnostics.some((d) => d.code === "MAX_DEVICES_EXCEEDED")).toBe(true);

    const tooManyCables = [
      "uTotal: 42",
      "devices:",
      "  - { id: d1, uStart: 1, uHeight: 1 }",
      "cables:",
      ...Array.from(
        { length: 1001 },
        (_, i) => `  - { id: c${i}, type: cat6, from: "d1:p1", to: "d1:p2" }`,
      ),
    ].join("\n");
    const cabRes = parseRackYaml(tooManyCables);
    expect(cabRes.ok).toBe(false);
    expect(cabRes.diagnostics.some((d) => d.code === "MAX_CABLES_EXCEEDED")).toBe(true);
  });

  it("rejects unsafe imageHref, invalid colors, invalid IDs, and out-of-bounds U positions", () => {
    const bad = `
uTotal: 10
widthMm: 700
devices:
  - id: "bad id!"
    uStart: 10
    uHeight: 2
    color: "url(javascript:alert(1))"
    imageHref: "javascript:alert(1)"
    rearImageHref: "../escape.png"
cables:
  - id: c1
    type: unknown-wire
    from: "a:1"
    to: "b:2"
    color: "expression(1)"
`;
    const result = parseRackYaml(bad);
    expect(result.ok).toBe(false);
    const codes = new Set(result.diagnostics.map((d) => d.code));
    expect(codes.has("INVALID_WIDTH")).toBe(true);
    expect(codes.has("INVALID_ID")).toBe(true);
    expect(codes.has("OUT_OF_BOUNDS_U")).toBe(true);
    expect(codes.has("INVALID_COLOR")).toBe(true);
    expect(codes.has("INVALID_IMAGE_HREF")).toBe(true);
    expect(codes.has("INVALID_CABLE_TYPE")).toBe(true);
    for (const d of result.diagnostics) {
      expect(d.line).toBeGreaterThanOrEqual(1);
    }
  });

  it('parses valid 2.5" and 3.5" driveBays specs including slot overrides and numeric formFactor scalars', () => {
    const yaml = `
name: Storage Rack
uTotal: 6
widthMm: 800
devices:
  - id: srv-1u
    name: App Server 01 (1U)
    slug: generic-server-1u
    uStart: 5
    uHeight: 1
    face: front
    driveBays:
      formFactor: "2.5"
      count: 10
      rows: 1
      cols: 10
      orientation: horizontal
      face: front
      media: nvme
      slots:
        - bay: 1
          populated: true
          media: nvme
          capacity: 3.84TB
          label: OS-0
        - bay: 9
          populated: false
        - bay: 10
          media: empty
  - id: srv-2u
    name: Storage Node 01 (2U)
    slug: generic-server-2u
    uStart: 2
    uHeight: 2
    face: front
    drive_bays:
      form_factor: 3.5
      count: 12
      rows: 3
      cols: 4
      media: hdd
      slots:
        - bay: 1
          capacity: 18TB
        - bay: 12
          populated: false
`;
    const result = parseRackYaml(yaml);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);

    const srv1 = result.spec?.devices[0];
    expect(srv1?.driveBays).toEqual({
      formFactor: "2.5",
      count: 10,
      rows: 1,
      cols: 10,
      orientation: "horizontal",
      face: "front",
      media: "nvme",
      slots: [
        { bay: 1, populated: true, media: "nvme", capacity: "3.84TB", label: "OS-0" },
        { bay: 9, populated: false },
        { bay: 10, media: "empty" },
      ],
    });

    const srv2 = result.spec?.devices[1];
    expect(srv2?.driveBays).toEqual({
      formFactor: "3.5",
      count: 12,
      rows: 3,
      cols: 4,
      media: "hdd",
      slots: [
        { bay: 1, capacity: "18TB" },
        { bay: 12, populated: false },
      ],
    });
  });

  it("rejects invalid driveBays counts, grid dimensions, enums, slot bounds, XSS labels, and prototype pollution keys", () => {
    const badCountsAndEnums = `
uTotal: 6
widthMm: 800
devices:
  - id: srv-bad-1
    uStart: 1
    uHeight: 1
    driveBays:
      formFactor: "5.25"
      count: 65
      rows: 2
      cols: 2
      orientation: diagonal
      face: side
      media: tape
      slots:
        - bay: 0
          label: "<script>alert(1)</script>"
          capacity: "10TB<img src=x>"
        - bay: 1
        - bay: 1
  - id: srv-bad-2
    uStart: 2
    uHeight: 1
    driveBays:
      formFactor: "2.5"
      count: 0
      rows: 0
      cols: -1
`;
    const res = parseRackYaml(badCountsAndEnums);
    expect(res.ok).toBe(false);
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has("INVALID_DRIVE_FORM_FACTOR")).toBe(true);
    expect(codes.has("INVALID_DRIVE_BAY_COUNT")).toBe(true);
    expect(codes.has("INVALID_DRIVE_BAY_GRID")).toBe(true);
    expect(codes.has("INVALID_DRIVE_BAY_ORIENTATION")).toBe(true);
    expect(codes.has("INVALID_FACE")).toBe(true);
    expect(codes.has("INVALID_DRIVE_MEDIA")).toBe(true);
    expect(codes.has("INVALID_DRIVE_BAY_SLOT")).toBe(true);
    expect(codes.has("DUPLICATE_DRIVE_BAY_SLOT")).toBe(true);
    expect(codes.has("INVALID_DRIVE_BAY_TEXT")).toBe(true);

    const protoPollute = `
uTotal: 4
widthMm: 800
devices:
  - id: srv-proto
    uStart: 1
    uHeight: 1
    driveBays:
      formFactor: "2.5"
      count: 4
      __proto__:
        polluted: true
      slots:
        - bay: 1
          constructor: bad
          prototype: bad
`;
    const protoRes = parseRackYaml(protoPollute);
    expect(protoRes.ok).toBe(false);
    expect(protoRes.diagnostics.some((d) => d.code === "FORBIDDEN_KEY")).toBe(true);
  });
});
