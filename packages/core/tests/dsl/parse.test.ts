import { describe, expect, it } from "vitest";
import {
  isValidColor,
  isValidId,
  MAX_SCHEMA_VERSION_LEN,
  parseRackYaml,
  parseSemver,
  type SchemaParserEntry,
  SUPPORTED_DSL_SCHEMAS,
  validateImageHref,
  validateSchemaVersion,
} from "../../src/dsl/index.js";
import {
  MAX_CABLE_LENGTH_MM,
  MAX_SERVICE_LOOP_MM,
  parseCableLengthMm,
} from "../../src/dsl/validators.js";
import {
  CURRENT_SCHEMA_VERSION,
  LATEST_DSL_SCHEMA_VERSION,
  renderRack,
  SUPPORTED_DSL_VERSIONS,
  SUPPORTED_SCHEMA_MAJOR,
  SUPPORTED_SCHEMA_MINOR,
} from "../../src/index.js";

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

  it("supports all 9 cable-management kinds and all 15 cable types", () => {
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
  - { id: c13, type: power-dc, from: "d1:p13", to: "d2:p13" }
  - { id: c14, type: coax, from: "d1:p14", to: "d2:p14" }
  - { id: c15, type: serial-rs232, from: "d1:p15", to: "d2:p15" }
`;
    const result = parseRackYaml(yaml);
    expect(result.ok).toBe(true);
    expect(result.spec?.hardware).toHaveLength(9);
    expect(result.spec?.cables).toHaveLength(15);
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

describe("SemVer schemaVersion parsing, validation, and multi-version dispatch", () => {
  it("exports canonical schema version constants and SUPPORTED_DSL_VERSIONS", () => {
    expect(CURRENT_SCHEMA_VERSION).toBe("2.2.0");
    expect(LATEST_DSL_SCHEMA_VERSION).toBe("2.2.0");
    expect(SUPPORTED_SCHEMA_MAJOR).toBe(2);
    expect(SUPPORTED_SCHEMA_MINOR).toBe(2);
    expect(SUPPORTED_DSL_VERSIONS).toHaveLength(3);
    expect(SUPPORTED_DSL_VERSIONS[0]).toEqual({
      major: 2,
      version: "2.2.0",
      label: "v2.2.0 (latest)",
      latest: true,
      path: "/dsl-reference/",
    });
    expect(SUPPORTED_DSL_VERSIONS[1]).toEqual({
      major: 1,
      version: "1.1.0",
      label: "v1.1.0",
      latest: false,
      path: "/dsl/v1.1/",
    });
    expect(SUPPORTED_DSL_VERSIONS[2]).toEqual({
      major: 1,
      version: "1.0.0",
      label: "v1.0.0",
      latest: false,
      path: "/dsl/v1.0/",
    });
    expect(SUPPORTED_DSL_SCHEMAS.has(2)).toBe(true);
    expect(SUPPORTED_DSL_SCHEMAS.has(1)).toBe(false);
  });

  it("parses strict SemVer strings and normalizes short major.minor form", () => {
    expect(parseSemver("1.0.0")).toEqual({ major: 1, minor: 0, patch: 0, normalized: "1.0.0" });
    expect(parseSemver("1.0")).toEqual({ major: 1, minor: 0, patch: 0, normalized: "1.0.0" });
    expect(parseSemver("1.0.3")).toEqual({ major: 1, minor: 0, patch: 3, normalized: "1.0.3" });
    expect(parseSemver("1.2.0")).toEqual({ major: 1, minor: 2, patch: 0, normalized: "1.2.0" });
    expect(parseSemver("0.9.0")).toEqual({ major: 0, minor: 9, patch: 0, normalized: "0.9.0" });

    // Malformed, control chars, whitespace, leading zeros, and overlong inputs
    const invalid = [
      "",
      "v1",
      "v1.0.0",
      "abc",
      "1",
      "1.2.3.4",
      "-1.0.0",
      "1.-0.0",
      "01.0.0",
      "1.00.0",
      " 1.0.0",
      "1.0.0 ",
      "1.0.0-alpha",
      "1.0.0\n",
      "1.0.0\u0000",
      `${"1".repeat(MAX_SCHEMA_VERSION_LEN + 1)}`,
      "1.0.000000000000000000000000000000",
    ];
    for (const bad of invalid) {
      expect(
        parseSemver(bad),
        `expected parseSemver(${JSON.stringify(bad)}) to fail`,
      ).toBeUndefined();
    }
  });

  it("validates SemVer compatibility across matching, patch, newer minor, and unsupported major", () => {
    expect(validateSchemaVersion("2.0.0")).toEqual({
      ok: true,
      version: "2.0.0",
      parsed: { major: 2, minor: 0, patch: 0, normalized: "2.0.0" },
    });
    expect(validateSchemaVersion("2.0")).toEqual({
      ok: true,
      version: "2.0.0",
      parsed: { major: 2, minor: 0, patch: 0, normalized: "2.0.0" },
    });
    expect(validateSchemaVersion("2.0.3")).toEqual({
      ok: true,
      version: "2.0.3",
      parsed: { major: 2, minor: 0, patch: 3, normalized: "2.0.3" },
    });

    expect(validateSchemaVersion("2.1.0")).toEqual({
      ok: true,
      version: "2.1.0",
      parsed: { major: 2, minor: 1, patch: 0, normalized: "2.1.0" },
    });

    expect(validateSchemaVersion("2.2.0")).toEqual({
      ok: true,
      version: "2.2.0",
      parsed: { major: 2, minor: 2, patch: 0, normalized: "2.2.0" },
    });

    const newerMinor = validateSchemaVersion("2.3.0");
    expect(newerMinor.ok).toBe(true);
    if (newerMinor.ok) {
      expect(newerMinor.version).toBe("2.3.0");
      expect(newerMinor.warning?.code).toBe("NEWER_SCHEMA_MINOR");
    }

    for (const badMajor of ["1.0.0", "1.1.0", "3.0.0", "0.9.0"]) {
      const res = validateSchemaVersion(badMajor);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("UNSUPPORTED_SCHEMA_MAJOR");
        expect(res.message).toContain(badMajor);
        expect(res.message).toContain("2.x");
        if (badMajor.startsWith("1.")) {
          expect(res.message).toContain("2.2.0");
        }
      }
    }

    for (const badType of [
      true,
      false,
      null,
      undefined,
      {},
      [],
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      const res = validateSchemaVersion(badType);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("INVALID_SCHEMA_VERSION");
      }
    }
  });

  it("defaults silently to 2.2.0 when schemaVersion is omitted", () => {
    const res = parseRackYaml(`
name: Legacy Rack
uTotal: 6
widthMm: 600
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
`);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.spec?.schemaVersion).toBe("2.2.0");
  });

  it("rejects explicit 1.0.0 and 1.1.0 with UNSUPPORTED_SCHEMA_MAJOR and migration hint", () => {
    for (const oldVer of ["1.0.0", "1.1.0"]) {
      const res = parseRackYaml(
        `schemaVersion: "${oldVer}"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      );
      expect(res.ok).toBe(false);
      expect(
        res.diagnostics.some(
          (d) =>
            d.severity === "error" &&
            d.code === "UNSUPPORTED_SCHEMA_MAJOR" &&
            d.message.includes("2.2.0"),
        ),
      ).toBe(true);
    }
  });

  it("accepts schemaVersion, schema_version, and version aliases with normalization", () => {
    const cases: readonly { readonly yaml: string; readonly expected: string }[] = [
      {
        yaml: `schemaVersion: "2.0.0"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
        expected: "2.0.0",
      },
      {
        yaml: `schemaVersion: "2.0"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
        expected: "2.0.0",
      },
      {
        yaml: `schemaVersion: 2.0\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
        expected: "2.0.0",
      },
      {
        yaml: `schema_version: "2.0.3"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
        expected: "2.0.3",
      },
      {
        yaml: `version: "2.0"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
        expected: "2.0.0",
      },
    ];

    for (const testCase of cases) {
      const res = parseRackYaml(testCase.yaml);
      expect(res.ok, testCase.yaml).toBe(true);
      expect(res.diagnostics, testCase.yaml).toEqual([]);
      expect(res.spec?.schemaVersion).toBe(testCase.expected);
    }
  });

  it("emits INVALID_SCHEMA_VERSION and UNSUPPORTED_SCHEMA_MAJOR errors on invalid versions", () => {
    const malformedCases = [
      `schemaVersion: "v2"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      `schemaVersion: "abc"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      `schemaVersion: "1.2.3.4"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      `schemaVersion: -1.0\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      `schemaVersion: true\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      `schemaVersion:\n  - 2\n  - 0\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      `schemaVersion: "${"2".repeat(40)}"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
    ];

    for (const yaml of malformedCases) {
      const res = parseRackYaml(yaml);
      expect(res.ok, yaml).toBe(false);
      expect(
        res.diagnostics.some((d) => d.severity === "error" && d.code === "INVALID_SCHEMA_VERSION"),
      ).toBe(true);
    }

    for (const badMajor of ["1.1.0", "3.0.0", "0.1.0"]) {
      const res = parseRackYaml(
        `schemaVersion: "${badMajor}"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      );
      expect(res.ok).toBe(false);
      expect(
        res.diagnostics.some(
          (d) => d.severity === "error" && d.code === "UNSUPPORTED_SCHEMA_MAJOR",
        ),
      ).toBe(true);
    }
  });

  it("emits a non-blocking NEWER_SCHEMA_MINOR warning and still renders via renderRack", () => {
    const yaml = `
schemaVersion: "2.3.0"
name: Future Minor Rack
uTotal: 4
widthMm: 600
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 4
    uHeight: 1
`;
    const rendered = renderRack(yaml);
    expect(rendered.ok).toBe(true);
    expect(rendered.svg).toContain("<svg");
    expect(rendered.spec?.schemaVersion).toBe("2.3.0");
    expect(rendered.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(
      rendered.diagnostics.some((d) => d.severity === "warning" && d.code === "NEWER_SCHEMA_MINOR"),
    ).toBe(true);
  });

  it("dispatches to versioned schema parsers by major version", () => {
    const v2Entry = SUPPORTED_DSL_SCHEMAS.get(2);
    expect(v2Entry).toBeDefined();
    const customSchemas = new Map<number, SchemaParserEntry>([
      [2, v2Entry as SchemaParserEntry],
      [
        3,
        {
          major: 3,
          minor: 0,
          version: "3.0.0",
          parse: (_ctx, _rootMap, schemaVersion) => ({
            schemaVersion,
            name: "Parsed by v3",
            uTotal: 8,
            widthMm: 800,
            devices: [],
            hardware: [],
            cables: [],
          }),
        },
      ],
    ]);

    const resV2 = parseRackYaml(`schemaVersion: "2.0.0"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`, {
      schemas: customSchemas,
    });
    expect(resV2.ok).toBe(true);
    expect(resV2.spec?.schemaVersion).toBe("2.0.0");
    expect(resV2.spec?.uTotal).toBe(4);

    const resV3 = parseRackYaml(`schemaVersion: "3.0.0"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`, {
      schemas: customSchemas,
    });
    expect(resV3.ok).toBe(true);
    expect(resV3.spec?.schemaVersion).toBe("3.0.0");
    expect(resV3.spec?.name).toBe("Parsed by v3");
    expect(resV3.spec?.uTotal).toBe(8);

    const resV4 = parseRackYaml(`schemaVersion: "4.0.0"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`, {
      schemas: customSchemas,
    });
    expect(resV4.ok).toBe(false);
    expect(resV4.diagnostics[0]?.code).toBe("UNSUPPORTED_SCHEMA_MAJOR");
    expect(resV4.diagnostics[0]?.message).toContain("2.x, 3.x");
  });

  it("parses rotationDeg / rotation_deg and rejects invalid rotations with INVALID_PORT_ROTATION", () => {
    const valid = parseRackYaml(`
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 600
devices:
  - id: dev-1
    uStart: 4
    uHeight: 1
    ports:
      - id: p0
        face: front
        connector: hdmi
        rotationDeg: 0
      - id: p90
        face: front
        connector: hdmi
        rotationDeg: 90
      - id: p180
        face: front
        connector: rj45
        rotation_deg: 180
      - id: p270
        face: front
        connector: c13
        rotation_deg: 270
`);
    expect(valid.ok).toBe(true);
    expect(valid.diagnostics).toEqual([]);
    expect(valid.spec?.devices[0]?.ports?.map((p) => p.rotationDeg)).toEqual([0, 90, 180, 270]);

    for (const badRot of ["45", "-90", "360", '"90"']) {
      const bad = parseRackYaml(`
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
        connector: hdmi
        rotationDeg: ${badRot}
`);
      expect(bad.ok, `rotationDeg: ${badRot}`).toBe(false);
      expect(
        bad.diagnostics.some((d) => d.severity === "error" && d.code === "INVALID_PORT_ROTATION"),
      ).toBe(true);
    }
  });
});

describe("v1.1.0 rack models, enclosure, view, and device depth parsing", () => {
  it("resolves default uTotal from built-in rack models when uTotal/uHeight is omitted", () => {
    const solid = parseRackYaml(`
schemaVersion: "2.0.0"
model: generic-42u-solid-rack
devices: []
`);
    expect(solid.ok).toBe(true);
    expect(solid.diagnostics).toEqual([]);
    expect(solid.spec?.model).toBe("generic-42u-solid-rack");
    expect(solid.spec?.uTotal).toBe(42);
    expect(solid.spec?.widthMm).toBe(600);

    const openCab = parseRackYaml(`
schemaVersion: "2.0.0"
model: generic-open-cabinet
devices: []
`);
    expect(openCab.ok).toBe(true);
    expect(openCab.spec?.model).toBe("generic-open-cabinet");
    expect(openCab.spec?.uTotal).toBe(18);
  });

  it("parses uHeight alias, enclosure shorthands, 'none' -> 'open', full panel mappings, fans, and device depthMm", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Studio Enclosure Rack
model: generic-42u-solid-rack
uHeight: 24
widthMm: 800
depthMm: 1200
usableDepthMm: 1050
sideCableClearanceMm: 120
leftCableClearanceMm: 110
rightCableClearanceMm: 130
color: "#1e293b"
finish: powder-coated
view: 4-wide
enclosure:
  frontDoor: mesh
  rearDoor:
    material: perforated
    color: "#334155"
    opacity: 0.85
    lockable: true
    hingeSide: split
    label: Rear Split Door
    fans:
      count: 4
      diameterMm: 120
      placement: distributed
      airflow: exhaust
  leftPanel: none
  rightPanel:
    material: glass
    opacity: 0.4
  topPanel: solid
devices:
  - id: srv-1
    slug: generic-server-2u
    uStart: 10
    uHeight: 2
    depthMm: 740
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 22
    uHeight: 1
    depth_mm: 280
`;
    const res = parseRackYaml(yaml);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.spec?.uTotal).toBe(24);
    expect(res.spec?.widthMm).toBe(800);
    expect(res.spec?.depthMm).toBe(1200);
    expect(res.spec?.usableDepthMm).toBe(1050);
    expect(res.spec?.sideCableClearanceMm).toBe(120);
    expect(res.spec?.leftCableClearanceMm).toBe(110);
    expect(res.spec?.rightCableClearanceMm).toBe(130);
    expect(res.spec?.color).toBe("#1e293b");
    expect(res.spec?.finish).toBe("powder-coated");
    expect(res.spec?.view).toBe("4-wide");
    expect(res.spec?.enclosure?.frontDoor).toEqual({ material: "mesh" });
    expect(res.spec?.enclosure?.leftPanel).toEqual({ material: "open" });
    expect(res.spec?.enclosure?.rightPanel).toEqual({ material: "glass", opacity: 0.4 });
    expect(res.spec?.enclosure?.topPanel).toEqual({ material: "solid" });
    expect(res.spec?.enclosure?.rearDoor).toEqual({
      material: "perforated",
      color: "#334155",
      opacity: 0.85,
      lockable: true,
      hingeSide: "split",
      label: "Rear Split Door",
      fans: {
        count: 4,
        diameterMm: 120,
        placement: "distributed",
        airflow: "exhaust",
      },
    });
    expect(res.spec?.devices[0]?.depthMm).toBe(740);
    expect(res.spec?.devices[1]?.depthMm).toBe(280);
  });

  it("accepts all 7 ViewMode values including 4-wide and 2x2 and rejects invalid view modes", () => {
    for (const mode of ["front", "rear", "left", "right", "side-by-side", "4-wide", "2x2"]) {
      const res = parseRackYaml(`uTotal: 6\nview: ${mode}\ndevices: []\n`);
      expect(res.ok, mode).toBe(true);
      expect(res.spec?.view).toBe(mode);
    }

    const bad = parseRackYaml(`uTotal: 6\nview: isometric\ndevices: []\n`);
    expect(bad.ok).toBe(false);
    expect(bad.diagnostics.some((d) => d.code === "INVALID_VIEW_MODE")).toBe(true);
  });

  it("rejects usableDepthMm > depthMm with INVALID_USABLE_DEPTH", () => {
    const res = parseRackYaml(`
uTotal: 12
depthMm: 800
usableDepthMm: 900
devices: []
`);
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code === "INVALID_USABLE_DEPTH")).toBe(true);

    const modelRes = parseRackYaml(`
model: generic-open-cabinet
usableDepthMm: 850
devices: []
`);
    expect(modelRes.ok).toBe(false);
    expect(modelRes.diagnostics.some((d) => d.code === "INVALID_USABLE_DEPTH")).toBe(true);
  });

  it("rejects out-of-bounds rack depth, device depth, fan count/diameter, and unsafe enclosure labels", () => {
    const res = parseRackYaml(`
uTotal: 12
depthMm: 3000
enclosure:
  frontDoor:
    material: mesh
    label: "<script>bad</script>"
    fans:
      count: 20
      diameterMm: 300
devices:
  - id: d1
    uStart: 1
    uHeight: 1
    depthMm: 3000
`);
    expect(res.ok).toBe(false);
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has("INVALID_RACK_DEPTH")).toBe(true);
    expect(codes.has("INVALID_ENCLOSURE_LABEL")).toBe(true);
    expect(codes.has("INVALID_ENCLOSURE_FANS")).toBe(true);
    expect(codes.has("INVALID_DEVICE_DEPTH")).toBe(true);
  });

  it("parses new 25G-400G, DC power, and coax connectors, port direction, device power, and module bay kind/hotSwappable", () => {
    const yaml = `
uTotal: 12
widthMm: 800
devices:
  - id: sw-core
    uStart: 10
    uHeight: 1
    face: front
    power:
      maxPowerWatts: 750
      poeBudgetWatts: 400
      psuCount: 2
      psuRedundant: true
      psuHotSwap: true
      heatDissipationBtuHr: 2560
      upsBatteryBackup: false
    ports:
      - { portId: sfp28-1, connector: sfp28, direction: bidirectional }
      - { portId: qsfp-p, connector: "qsfp+", direction: bidirectional }
      - { portId: qsfp28-1, connector: qsfp28 }
      - { portId: qsfpdd-1, connector: qsfp-dd }
      - { portId: rps-in, face: rear, connector: usp-rps, category: power, direction: input }
      - { portId: dc-in, face: rear, connector: dc-barrel, category: power, direction: input }
      - { portId: term-out, face: rear, connector: dc-terminal, category: power, direction: output }
      - { portId: gps-in, face: rear, connector: sma, category: data, direction: input }
      - { portId: clk-out, face: rear, connector: bnc, category: data, direction: output }
    moduleBays:
      - { id: psu1, widthMm: 80, face: rear, bayKind: psu, hotSwappable: true }
      - { id: fan1, widthMm: 60, face: rear, bay_kind: fan, hot_swappable: true }
      - { id: bay1, widthMm: 100, face: front, bayKind: storage, hotSwappable: false }
      - { id: if1, widthMm: 100, face: front, bayKind: interface }
  - id: sw-snake
    uStart: 8
    uHeight: 1
    face: front
    power:
      max_power_watts: 120
      poe_budget_watts: 0
      psu_count: 1
      psu_redundant: false
      psu_hot_swap: false
      heat_dissipation_btu_hr: 0
      ups_battery_backup: true
`;
    const res = parseRackYaml(yaml);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);

    const core = res.spec?.devices[0];
    expect(core?.power).toEqual({
      maxPowerWatts: 750,
      poeBudgetWatts: 400,
      psuCount: 2,
      psuRedundant: true,
      psuHotSwap: true,
      heatDissipationBtuHr: 2560,
      upsBatteryBackup: false,
    });
    expect(core?.ports?.map((p) => p.connector)).toEqual([
      "sfp28",
      "qsfp+",
      "qsfp28",
      "qsfp-dd",
      "usp-rps",
      "dc-barrel",
      "dc-terminal",
      "sma",
      "bnc",
    ]);
    expect(core?.ports?.[0]?.direction).toBe("bidirectional");
    expect(core?.ports?.[4]?.direction).toBe("input");
    expect(core?.ports?.[6]?.direction).toBe("output");
    expect(core?.moduleBays?.[0]).toMatchObject({ id: "psu1", bayKind: "psu", hotSwappable: true });
    expect(core?.moduleBays?.[1]).toMatchObject({ id: "fan1", bayKind: "fan", hotSwappable: true });
    expect(core?.moduleBays?.[2]).toMatchObject({
      id: "bay1",
      bayKind: "storage",
      hotSwappable: false,
    });
    expect(core?.moduleBays?.[3]).toMatchObject({ id: "if1", bayKind: "interface" });

    const snake = res.spec?.devices[1];
    expect(snake?.power).toEqual({
      maxPowerWatts: 120,
      poeBudgetWatts: 0,
      psuCount: 1,
      psuRedundant: false,
      psuHotSwap: false,
      heatDissipationBtuHr: 0,
      upsBatteryBackup: true,
    });
  });

  it("rejects invalid device power specs, port direction, and module bay kind/hotSwappable", () => {
    const res = parseRackYaml(`
uTotal: 6
widthMm: 600
devices:
  - id: bad-1
    uStart: 1
    uHeight: 1
    power:
      maxPowerWatts: 0
      poeBudgetWatts: -5
      psuCount: 20
      psuRedundant: "yes"
      heatDissipationBtuHr: 600000
    ports:
      - { portId: p1, connector: rj45, direction: sideways }
    moduleBays:
      - { id: b1, widthMm: 80, bayKind: toaster, hotSwappable: "nope" }
  - id: bad-2
    uStart: 2
    uHeight: 1
    power: "not-a-map"
`);
    expect(res.ok).toBe(false);
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has("INVALID_POWER_SPEC")).toBe(true);
    expect(codes.has("INVALID_TYPE")).toBe(true);
    expect(codes.has("INVALID_PORT_DIRECTION")).toBe(true);
    expect(codes.has("INVALID_MODULE_BAY_KIND")).toBe(true);
  });

  it("parses db9 connectors, cable slug (with or without type), and unidirectional flag", () => {
    const res = parseRackYaml(`
uTotal: 6
widthMm: 600
devices:
  - id: host
    uStart: 6
    uHeight: 1
    ports:
      - { portId: usbc0, connector: usb-c, category: av }
      - { portId: hdmi0, connector: hdmi, category: av, direction: output }
  - id: ups
    uStart: 1
    uHeight: 2
    ports:
      - { portId: ser0, connector: db9, category: data }
      - { portId: hdmi1, connector: hdmi, category: av, direction: input }
cables:
  - id: c-slug-only
    slug: generic-usb-c-to-db9-serial-1.8m
    from: host:usbc0
    to: ups:ser0
  - id: c-slug-and-type
    slug: generic-hdmi-aoc-5m
    type: hdmi
    unidirectional: true
    from: host:hdmi0
    to: ups:hdmi1
  - id: c-type-only
    type: serial-rs232
    unidirectional: false
    from: host:usbc0
    to: ups:ser0
`);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.spec?.devices[1]?.ports?.[0]?.connector).toBe("db9");
    expect(res.spec?.cables[0]).toMatchObject({
      id: "c-slug-only",
      slug: "generic-usb-c-to-db9-serial-1.8m",
    });
    expect(res.spec?.cables[0]?.type).toBeUndefined();
    expect(res.spec?.cables[1]).toMatchObject({
      id: "c-slug-and-type",
      slug: "generic-hdmi-aoc-5m",
      type: "hdmi",
      unidirectional: true,
    });
    expect(res.spec?.cables[2]).toMatchObject({
      id: "c-type-only",
      type: "serial-rs232",
      unidirectional: false,
    });
  });

  it("rejects invalid cable slug and cable missing both type and slug", () => {
    const res = parseRackYaml(`
uTotal: 6
widthMm: 600
devices:
  - id: d1
    uStart: 1
    uHeight: 1
cables:
  - id: c-bad-slug
    slug: "../etc/passwd"
    from: d1:p1
    to: d1:p2
  - id: c-no-type-or-slug
    from: d1:p1
    to: d1:p2
`);
    expect(res.ok).toBe(false);
    const codes = res.diagnostics.map((d) => d.code);
    expect(codes).toContain("INVALID_SLUG");
    expect(codes).toContain("MISSING_FIELD");
  });

  it("parses 0U port-bearing PDUs, AC connectors, outlet metadata, and UPS/PDU power specs", () => {
    const res = parseRackYaml(`
schemaVersion: "2.0.0"
uTotal: 12
widthMm: 800
devices:
  - id: ups-1
    name: Main UPS
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
    power:
      maxPowerWatts: 1800
      upsBatteryBackup: true
      upsCapacityVa: 2200
      upsBatteryWh: 720
      upsRuntimeFullLoadMin: 8
      upsRuntimeHalfLoadMin: 22
      nominalVoltageV: 120
      maxInputAmps: 20
    ports:
      - portId: in1
        face: rear
        connector: nema-5-20
        category: power
        direction: input
      - portId: out1
        face: rear
        connector: nema-l5-30
        category: power
        direction: output
        outletBank: Bank A
        switched: true
        batteryBacked: true
        surgeProtected: true
      - portId: aux1
        face: rear
        connector: c8
        category: power
hardware:
  - id: pdu-right
    kind: pdu-0u
    slug: generic-pdu-0u-24p
    face: rear
    side: right
    heightMm: 1485
    widthMm: 55
    depthMm: 56
    imageHref: assets/pdu.png
    power:
      maxPowerWatts: 2880
      nominalVoltageV: 120
      maxInputAmps: 24
    ports:
      - portId: out1
        face: rear
        connector: nema-5-15
        category: power
        outletBank: Bank A
        switched: true
        dxMm: 27.5
        dyMm: 120
`);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.spec?.devices[0]?.power).toEqual({
      maxPowerWatts: 1800,
      upsBatteryBackup: true,
      upsCapacityVa: 2200,
      upsBatteryWh: 720,
      upsRuntimeFullLoadMin: 8,
      upsRuntimeHalfLoadMin: 22,
      nominalVoltageV: 120,
      maxInputAmps: 20,
    });
    expect(res.spec?.devices[0]?.ports?.[1]).toMatchObject({
      portId: "out1",
      connector: "nema-l5-30",
      outletBank: "Bank A",
      switched: true,
      batteryBacked: true,
      surgeProtected: true,
    });
    expect(res.spec?.devices[0]?.ports?.[2]?.connector).toBe("c8");
    expect(res.spec?.hardware[0]).toMatchObject({
      id: "pdu-right",
      kind: "pdu-0u",
      slug: "generic-pdu-0u-24p",
      heightMm: 1485,
      widthMm: 55,
      depthMm: 56,
      imageHref: "assets/pdu.png",
      power: { maxPowerWatts: 2880, nominalVoltageV: 120, maxInputAmps: 24 },
    });
    expect(res.spec?.hardware[0]?.ports).toHaveLength(1);
  });

  it("rejects 0U PDU device ID collision, unsafe outletBank, unsafe imageHref, and oversized hardware ports", () => {
    const collision = parseRackYaml(`
uTotal: 12
widthMm: 800
devices:
  - id: pdu-dup
    uStart: 1
    uHeight: 1
hardware:
  - id: pdu-dup
    kind: pdu-0u
    imageHref: javascript:alert(1)
    ports:
      - portId: out1
        face: rear
        outletBank: "<script>"
`);
    expect(collision.ok).toBe(false);
    const codes = collision.diagnostics.map((d) => d.code);
    expect(codes).toContain("DUPLICATE_ID");
    expect(codes).toContain("INVALID_IMAGE_HREF");
    expect(codes).toContain("INVALID_OUTLET_BANK");
  });

  it("parses M.2, combo, multi-array driveBays with bounds and shelf-item driveBays/power", () => {
    const res = parseRackYaml(`
uTotal: 12
widthMm: 800
devices:
  - id: nas-1
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
    driveBays:
      - formFactor: "3.5"
        acceptedFormFactors: ["3.5", "2.5"]
        count: 4
        rows: 1
        cols: 4
        face: front
        hotSwap: true
        dxMm: 20
        dyMm: 10
        widthMm: 360
        heightMm: 60
      - formFactor: m.2
        count: 2
        face: rear
        hotSwap: false
        supportedInterfaces: [nvme]
        slots:
          - bay: 1
            drive: generic-ssd-m2-nvme
  - id: shelf-1
    slug: generic-shelf-1u
    uStart: 2
    uHeight: 1
    face: front
    shelfItems:
      - id: mini-nas
        manufacturer: Custom
        name: Mini NVMe NAS
        widthMm: 180
        heightMm: 40
        power:
          maxPowerWatts: 65
        driveBays:
          formFactor: m.2
          count: 4
          supportedInterfaces: [nvme]
          slots:
            - bay: 1
              drive: generic-ssd-m2-nvme
`);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    const nasBays = res.spec?.devices[0]?.driveBays;
    expect(Array.isArray(nasBays)).toBe(true);
    if (Array.isArray(nasBays)) {
      expect(nasBays).toHaveLength(2);
      expect(nasBays[0]).toMatchObject({
        formFactor: "3.5",
        acceptedFormFactors: ["3.5", "2.5"],
        hotSwap: true,
        dxMm: 20,
        dyMm: 10,
        widthMm: 360,
        heightMm: 60,
      });
      expect(nasBays[1]).toMatchObject({
        formFactor: "m.2",
        count: 2,
        face: "rear",
        hotSwap: false,
      });
    }
    const shelfItem = res.spec?.devices[1]?.shelfItems?.[0];
    expect(shelfItem?.manufacturer).toBe("Custom");
    expect(shelfItem?.power).toEqual({ maxPowerWatts: 65 });
    expect(shelfItem?.driveBays).toMatchObject({ formFactor: "m.2", count: 4 });
  });

  it("rejects empty driveBays sequence and sequences exceeding MAX_DRIVE_BAY_ARRAYS", () => {
    const empty = parseRackYaml(`
uTotal: 6
widthMm: 600
devices:
  - id: srv-1
    uStart: 1
    uHeight: 1
    driveBays: []
`);
    expect(empty.ok).toBe(false);
    expect(empty.diagnostics.some((d) => d.code === "INVALID_DRIVE_BAYS")).toBe(true);

    const tooMany = parseRackYaml(`
uTotal: 6
widthMm: 600
devices:
  - id: srv-1
    uStart: 1
    uHeight: 1
    driveBays:
${Array.from({ length: 9 }, () => '      - formFactor: "2.5"\n        count: 1').join("\n")}
`);
    expect(tooMany.ok).toBe(false);
    expect(tooMany.diagnostics.some((d) => d.code === "MAX_DRIVE_BAY_ARRAYS_EXCEEDED")).toBe(true);
  });

  it("parses Pro-AV ports, categories, cable lengths, service loops, lacing-bar/slack-spool, and external endpoints", () => {
    const res = parseRackYaml(`
schemaVersion: "2.0.0"
name: Church AV Rack
uTotal: 12
widthMm: 800
cableLengthUnit: imperial
autoSnapStandardLength: true
serviceLoopPolicy:
  factoryMm: 100
  fieldMm: 400
devices:
  - id: mixer
    uStart: 6
    uHeight: 3
    face: front
    ports:
      - portId: mic1
        face: rear
        connector: xlr-3
        category: audio
        direction: input
        signalLevel: mic
        balanced: true
        phantomPower48v: true
      - portId: sdi1
        face: rear
        connector: bnc
        category: video
        direction: input
        impedanceOhms: 75
        sdiStandard: 12g-sdi
        avProtocol: sdi
      - portId: dmx1
        face: rear
        connector: xlr-5
        category: lighting
        direction: output
        impedanceOhms: 120
        signalLevel: dmx
        avProtocol: dmx
        dmxUniverse: 1
      - portId: aes50
        face: rear
        connector: ethercon
        category: data
        avProtocol: aes50
      - portId: pwr
        face: rear
        connector: powercon-true1
        category: power
hardware:
  - id: lbar-1
    kind: lacing-bar
    face: rear
    uStart: 5
  - id: spool-1
    kind: slack-spool
    face: rear
    side: left
cables:
  - id: c-stage
    type: cat6a-shielded
    from: mixer:aes50
    to:
      external: true
      label: Stage Box A
      exit: bottom
      connector: ethercon
    length: 50m
    termination: field
    serviceLoop: 1ft
    slackHardwareId: spool-1
  - id: c-sdi
    type: sdi-12g
    from: mixer:sdi1
    to:
      external: true
      label: PTZ Cam 1
      exit: top
      connector: bnc
    lengthFt: 100
    lengthSpec: custom
`);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.spec?.cableLengthUnit).toBe("imperial");
    expect(res.spec?.autoSnapStandardLength).toBe(true);
    expect(res.spec?.serviceLoopPolicy).toEqual({ factoryMm: 100, fieldMm: 400 });
    expect(res.spec?.hardware.map((h) => h.kind)).toEqual(["lacing-bar", "slack-spool"]);
    expect(res.spec?.devices[0]?.ports?.[0]).toMatchObject({
      connector: "xlr-3",
      category: "audio",
      signalLevel: "mic",
      balanced: true,
      phantomPower48v: true,
    });
    expect(res.spec?.devices[0]?.ports?.[2]).toMatchObject({
      connector: "xlr-5",
      category: "lighting",
      dmxUniverse: 1,
    });
    expect(res.spec?.cables[0]).toMatchObject({
      id: "c-stage",
      lengthMm: 50_000,
      termination: "field",
      serviceLoopMm: 304.8,
      slackHardwareId: "spool-1",
      to: { external: true, label: "Stage Box A", exit: "bottom", connector: "ethercon" },
    });
    expect(res.spec?.cables[1]).toMatchObject({
      id: "c-sdi",
      lengthMm: 30_480,
      lengthMode: "custom",
    });
  });

  it("rejects conflicting cable lengths, both-external endpoints, conflicting lengthMode/lengthSpec, and oversized lengths", () => {
    const res = parseRackYaml(`
uTotal: 6
widthMm: 600
devices:
  - id: d1
    uStart: 1
    uHeight: 1
cables:
  - id: c-conflict
    type: cat6
    from: d1:p1
    to: d1:p2
    length: 2m
    lengthMm: 2000
  - id: c-both-ext
    type: sdi-12g
    from:
      external: true
      label: Cam A
    to:
      external: true
      label: Cam B
  - id: c-mode-conflict
    type: cat6
    from: d1:p1
    to: d1:p2
    lengthMode: standard
    lengthSpec: custom
  - id: c-too-long
    type: fiber-os2
    from: d1:p1
    to: d1:p2
    length: 5000m
  - id: c-bad-loop
    type: cat6
    from: d1:p1
    to: d1:p2
    serviceLoop: 10m
  - id: c-xss-ext
    type: cat6
    from: d1:p1
    to:
      external: true
      label: "<script>alert(1)</script>"
`);
    expect(res.ok).toBe(false);
    const codes = res.diagnostics.map((d) => d.code);
    expect(codes).toContain("CONFLICTING_CABLE_LENGTH");
    expect(codes).toContain("BOTH_ENDPOINTS_EXTERNAL");
    expect(codes).toContain("CONFLICTING_LENGTH_MODE");
    expect(codes).toContain("INVALID_CABLE_LENGTH");
    expect(codes).toContain("INVALID_SERVICE_LOOP");
    expect(codes).toContain("INVALID_EXTERNAL_LABEL");
  });

  it("parses cable length strings safely in parseCableLengthMm() and rejects invalid or oversized inputs", () => {
    expect(parseCableLengthMm("6in")).toBeCloseTo(152.4, 2);
    expect(parseCableLengthMm("0.5ft")).toBeCloseTo(152.4, 2);
    expect(parseCableLengthMm("3ft")).toBeCloseTo(914.4, 2);
    expect(parseCableLengthMm("1.5m")).toBe(1500);
    expect(parseCableLengthMm("1500mm")).toBe(1500);
    expect(parseCableLengthMm("25cm")).toBe(250);
    expect(parseCableLengthMm("0m")).toBeUndefined();
    expect(parseCableLengthMm("-1m")).toBeUndefined();
    expect(parseCableLengthMm("abc")).toBeUndefined();
    expect(parseCableLengthMm(`${MAX_CABLE_LENGTH_MM + 1}mm`)).toBeUndefined();
    expect(parseCableLengthMm("6m", MAX_SERVICE_LOOP_MM)).toBeUndefined();
    expect(parseCableLengthMm(`${"1".repeat(100)}m`)).toBeUndefined();
  });
});

describe("Issues #13, #14, #15 DSL parsing (M.2 cards, 32-port caps, Pro-AV connectors/protocols/cables)", () => {
  it("parses M.2 formFactor slots/cards without height, requires height for pcie, and rejects invalid formFactor", () => {
    const valid = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-1
    uStart: 1
    uHeight: 1
    pcieSlots:
      - id: m2-1
        formFactor: m.2
      - id: m2-2
        form_factor: m.2
      - id: pcie-1
        formFactor: pcie
        height: low-profile
    cards:
      - slot: m2-1
        name: Capture M.2
        form_factor: m.2
`);
    expect(valid.ok).toBe(true);
    expect(valid.spec?.devices[0]?.pcieSlots?.[0]?.formFactor).toBe("m.2");
    expect(valid.spec?.devices[0]?.pcieSlots?.[0]?.height).toBeUndefined();
    expect(valid.spec?.devices[0]?.pcieSlots?.[1]?.formFactor).toBe("m.2");
    expect(valid.spec?.devices[0]?.cards?.[0]?.formFactor).toBe("m.2");

    const invalid = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-1
    uStart: 1
    uHeight: 1
    pcieSlots:
      - id: pcie-no-height
        formFactor: pcie
      - id: bad-ff
        formFactor: mxm
        height: low-profile
    cards:
      - slot: bad-ff
        formFactor: agp
`);
    expect(invalid.ok).toBe(false);
    const codes = invalid.diagnostics.map((d) => d.code);
    expect(codes).toContain("MISSING_FIELD");
    expect(codes.filter((c) => c === "INVALID_CARD_FORM_FACTOR")).toHaveLength(2);
  });

  it("parses mini-pcie formFactor slots/cards without height or slotWidth and supports front-face placement (#16)", () => {
    const valid = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-mpcie
    uStart: 1
    uHeight: 1
    pcieSlots:
      - id: mpcie-1
        formFactor: mini-pcie
        face: front
      - id: mpcie-2
        form_factor: mini-pcie
        face: rear
    cards:
      - slot: mpcie-1
        name: DeckLink Micro Recorder
        formFactor: mini-pcie
        lanes: 1
        pcieGen: 1
        ports:
          - portId: sdi-in
            face: front
            connector: micro-bnc
            category: video
          - portId: hdmi-in
            face: front
            connector: hdmi
            category: video
      - slot: mpcie-2
        name: DeckLink SDI Micro
        form_factor: mini-pcie
`);
    expect(valid.ok).toBe(true);
    expect(valid.spec?.devices[0]?.pcieSlots?.[0]?.formFactor).toBe("mini-pcie");
    expect(valid.spec?.devices[0]?.pcieSlots?.[0]?.face).toBe("front");
    expect(valid.spec?.devices[0]?.pcieSlots?.[0]?.height).toBeUndefined();
    expect(valid.spec?.devices[0]?.pcieSlots?.[1]?.formFactor).toBe("mini-pcie");
    expect(valid.spec?.devices[0]?.cards?.[0]?.formFactor).toBe("mini-pcie");
    expect(valid.spec?.devices[0]?.cards?.[0]?.height).toBeUndefined();
    expect(valid.spec?.devices[0]?.cards?.[0]?.slotWidth).toBeUndefined();
    expect(valid.spec?.devices[0]?.cards?.[1]?.formFactor).toBe("mini-pcie");

    const invalid = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: srv-bad
    uStart: 1
    uHeight: 1
    pcieSlots:
      - id: bad-1
        formFactor: cardbus
`);
    expect(invalid.ok).toBe(false);
    const ffDiag = invalid.diagnostics.find((d) => d.code === "INVALID_CARD_FORM_FACTOR");
    expect(ffDiag?.message).toContain("'mini-pcie'");
  });

  it("allows up to 32 ports on modules and shelf items and rejects 33", () => {
    const ports32 = Array.from(
      { length: 32 },
      (_, i) =>
        `          - portId: p${i + 1}\n            face: front\n            connector: micro-bnc`,
    ).join("\n");
    const ports33 = `${ports32}\n          - portId: p33\n            face: front\n            connector: micro-bnc`;

    const okRes = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: chassis-1
    uStart: 3
    uHeight: 1
    moduleBays:
      - id: bay-1
        widthMm: 200
    modules:
      - bay: bay-1
        ports:
${ports32}
  - id: shelf-1
    uStart: 1
    uHeight: 1
    shelf: {}
    shelfItems:
      - id: item-1
        widthMm: 200
        heightMm: 40
        ports:
${ports32}
`);
    expect(okRes.ok).toBe(true);
    expect(okRes.spec?.devices[0]?.modules?.[0]?.ports).toHaveLength(32);
    expect(okRes.spec?.devices[1]?.shelfItems?.[0]?.ports).toHaveLength(32);

    const overflowRes = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: chassis-1
    uStart: 3
    uHeight: 1
    moduleBays:
      - id: bay-1
        widthMm: 200
    modules:
      - bay: bay-1
        ports:
${ports33}
  - id: shelf-1
    uStart: 1
    uHeight: 1
    shelf: {}
    shelfItems:
      - id: item-1
        widthMm: 200
        heightMm: 40
        ports:
${ports33}
`);
    expect(overflowRes.ok).toBe(false);
    const codes = overflowRes.diagnostics.map((d) => d.code);
    expect(codes).toContain("MAX_MODULE_PORTS_EXCEEDED");
    expect(codes).toContain("MAX_SHELF_ITEM_PORTS_EXCEEDED");
  });

  it("parses xlr-4, micro-bnc, din-1-0-2-3, trs-3-5 connectors, smpte-2110/madi protocols, and serial-rs422/gpi-tally-db25 cables", () => {
    const res = parseRackYaml(`
uTotal: 4
widthMm: 800
devices:
  - id: av-1
    uStart: 3
    uHeight: 1
    ports:
      - portId: dc
        face: rear
        connector: xlr-4
        category: power
      - portId: mbnc
        face: rear
        connector: micro-bnc
        category: video
        avProtocol: smpte-2110
      - portId: din
        face: rear
        connector: din-1-0-2-3
        category: audio
        avProtocol: madi
      - portId: mini
        face: front
        connector: trs-3-5
        category: audio
      - portId: ctrl
        face: rear
        connector: db9
        category: data
      - portId: gpi
        face: rear
        connector: db25
        category: data
  - id: av-2
    uStart: 1
    uHeight: 1
    ports:
      - portId: ctrl
        face: rear
        connector: rj45
        category: data
      - portId: gpi
        face: rear
        connector: db25
        category: data
cables:
  - id: c-422
    type: serial-rs422
    from: av-1:ctrl
    to: av-2:ctrl
  - id: c-gpi
    type: gpi-tally-db25
    from: av-1:gpi
    to: av-2:gpi
`);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.spec?.devices[0]?.ports?.map((p) => p.connector)).toEqual([
      "xlr-4",
      "micro-bnc",
      "din-1-0-2-3",
      "trs-3-5",
      "db9",
      "db25",
    ]);
    expect(res.spec?.devices[0]?.ports?.[1]?.avProtocol).toBe("smpte-2110");
    expect(res.spec?.devices[0]?.ports?.[2]?.avProtocol).toBe("madi");
    expect(res.spec?.cables.map((c) => c.type)).toEqual(["serial-rs422", "gpi-tally-db25"]);
  });

  it("rejects devices[].ports exceeding MAX_DEVICE_PORTS", () => {
    const portLines = Array.from(
      { length: 129 },
      (_, i) => `      - id: p${i}\n        face: front`,
    ).join("\n");
    const res = parseRackYaml(`
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 600
devices:
  - id: dev-1
    uStart: 1
    uHeight: 1
    ports:
${portLines}
`);
    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code === "MAX_DEVICE_PORTS_EXCEEDED")).toBe(true);
  });

  it("parses schemaVersion 2.1.0 enclosure.cableEntries, external.entryId/directionHint, and cable.inRackSlack/inRackSlackMm", () => {
    const res = parseRackYaml(`
schemaVersion: "2.1.0"
name: v2.1.0 Cabinet Entries & Slack
uTotal: 12
widthMm: 800
enclosure:
  topPanel: solid
  cableEntries:
    - id: roof-data
      edge: top
      kind: brush
      side: left
      face: both
      widthMm: 64
      areaMm2: 3200
      purpose: data
      label: Roof Data Brush
    - id: floor-pwr
      edge: bottom
      kind: conduit
      side: right
      face: rear
      uStart: 1
      purpose: power
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
cables:
  - id: c-ext-1
    type: cat6
    from: sw-1:eth1
    to:
      external: true
      label: MDF Trunk
      entryId: roof-data
      directionHint: egress
      connector: rj45
    length: 30m
    lengthMode: custom
    inRackSlack: 800mm
  - id: c-ext-2
    type: cat6
    from:
      external: true
      label: IDF Feed
      entry_id: roof-data
      direction_hint: ingress
    to: sw-1:eth2
    inRackSlackMm: 1200
`);
    expect(res.ok).toBe(true);
    expect(res.diagnostics).toEqual([]);
    expect(res.spec?.schemaVersion).toBe("2.1.0");
    expect(res.spec?.enclosure?.cableEntries).toHaveLength(2);
    expect(res.spec?.enclosure?.cableEntries?.[0]).toEqual({
      id: "roof-data",
      edge: "top",
      kind: "brush",
      side: "left",
      face: "both",
      widthMm: 64,
      areaMm2: 3200,
      purpose: "data",
      label: "Roof Data Brush",
    });
    expect(res.spec?.cables[0]?.inRackSlackMm).toBe(800);
    expect(res.spec?.cables[1]?.inRackSlackMm).toBe(1200);
    const toEp = res.spec?.cables[0]?.to;
    expect(toEp && "external" in toEp ? toEp.entryId : undefined).toBe("roof-data");
    expect(toEp && "external" in toEp ? toEp.directionHint : undefined).toBe("egress");
    const fromEp = res.spec?.cables[1]?.from;
    expect(fromEp && "external" in fromEp ? fromEp.entryId : undefined).toBe("roof-data");
    expect(fromEp && "external" in fromEp ? fromEp.directionHint : undefined).toBe("ingress");
  });

  it("rejects invalid or oversized enclosure.cableEntries, directionHint, and inRackSlackMm", () => {
    const tooManyEntries = Array.from(
      { length: 17 },
      (_, i) => `    - id: e-${i}\n      edge: top`,
    ).join("\n");
    const overCap = parseRackYaml(`
schemaVersion: "2.1.0"
uTotal: 8
widthMm: 800
enclosure:
  cableEntries:
${tooManyEntries}
devices: []
`);
    expect(overCap.ok).toBe(false);
    expect(overCap.diagnostics.some((d) => d.code === "MAX_CABINET_ENTRIES_EXCEEDED")).toBe(true);

    const invalidFields = parseRackYaml(`
schemaVersion: "2.1.0"
uTotal: 8
widthMm: 800
enclosure:
  cableEntries:
    - id: e1
      edge: diagonal
      kind: pipe
      purpose: video
      side: middle
      widthMm: -5
      areaMm2: 0
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
cables:
  - id: c-bad-slack
    type: cat6
    from: sw-1:eth1
    to:
      external: true
      label: Bad Ext
      directionHint: sideways
    inRackSlackMm: 50000
  - id: c-conflict-slack
    type: cat6
    from: sw-1:eth2
    to:
      external: true
      label: Conflict Ext
    inRackSlack: 500mm
    inRackSlackMm: 500
`);
    expect(invalidFields.ok).toBe(false);
    expect(invalidFields.diagnostics.some((d) => d.code === "INVALID_CABINET_ENTRY_EDGE")).toBe(
      true,
    );
    expect(invalidFields.diagnostics.some((d) => d.code === "INVALID_CABINET_ENTRY_KIND")).toBe(
      true,
    );
    expect(invalidFields.diagnostics.some((d) => d.code === "INVALID_CABINET_ENTRY_PURPOSE")).toBe(
      true,
    );
    expect(invalidFields.diagnostics.some((d) => d.code === "INVALID_CABINET_ENTRY_SIDE")).toBe(
      true,
    );
    expect(invalidFields.diagnostics.some((d) => d.code === "INVALID_CABINET_ENTRY_WIDTH")).toBe(
      true,
    );
    expect(invalidFields.diagnostics.some((d) => d.code === "INVALID_CABINET_ENTRY_AREA")).toBe(
      true,
    );
    expect(
      invalidFields.diagnostics.some((d) => d.code === "INVALID_EXTERNAL_DIRECTION_HINT"),
    ).toBe(true);
    expect(invalidFields.diagnostics.some((d) => d.code === "INVALID_IN_RACK_SLACK")).toBe(true);
    expect(invalidFields.diagnostics.some((d) => d.code === "CONFLICTING_IN_RACK_SLACK")).toBe(
      true,
    );
  });

  it("parses v2.2.0 port gender on device, module, card, shelf, PDU, and external endpoints and rejects invalid values", () => {
    const valid = parseRackYaml(`
schemaVersion: "2.2.0"
uTotal: 6
widthMm: 800
devices:
  - id: mixer
    uStart: 5
    uHeight: 2
    face: front
    ports:
      - portId: xlr-in
        face: rear
        connector: xlr-3
        gender: female
        dxMm: 80
        dyMm: 22
      - portId: db9-ctrl
        face: rear
        connector: db9
        gender: female
        dxMm: 140
        dyMm: 22
    pcieSlots:
      - id: s1
        height: low-profile
        face: rear
    cards:
      - slot: s1
        height: low-profile
        ports:
          - portId: p1
            face: rear
            connector: sma
            gender: male
    moduleBays:
      - id: b1
        widthMm: 40
        face: front
    modules:
      - bay: b1
        ports:
          - portId: m1
            face: front
            connector: xlr-5
            gender: male
  - id: shelf-1
    uStart: 1
    uHeight: 2
    face: front
    shelf: {}
    shelfItems:
      - id: box-1
        widthMm: 120
        heightMm: 40
        ports:
          - portId: dc1
            face: rear
            connector: xlr-4
            gender: male
hardware:
  - id: pdu-r
    kind: pdu-0u
    side: right
    ports:
      - portId: p1
        face: rear
        connector: powercon-true1
        gender: female
        ny: 0.5
cables:
  - id: c1
    type: audio-xlr
    from: mixer:xlr-in
    to:
      external: true
      label: Stage Box
      connector: xlr-3
      gender: male
`);
    expect(valid.ok).toBe(true);
    expect(valid.diagnostics).toEqual([]);
    expect(valid.spec?.schemaVersion).toBe("2.2.0");
    expect(valid.spec?.devices[0]?.ports?.[0]?.gender).toBe("female");
    expect(valid.spec?.devices[0]?.ports?.[1]?.gender).toBe("female");
    expect(valid.spec?.devices[0]?.cards?.[0]?.ports?.[0]?.gender).toBe("male");
    expect(valid.spec?.devices[0]?.modules?.[0]?.ports?.[0]?.gender).toBe("male");
    expect(valid.spec?.devices[1]?.shelfItems?.[0]?.ports?.[0]?.gender).toBe("male");
    expect(valid.spec?.hardware[0]?.ports?.[0]?.gender).toBe("female");
    const extTo = valid.spec?.cables[0]?.to;
    expect(extTo && "external" in extTo ? extTo.gender : undefined).toBe("male");

    // 2.0.0 and 2.1.0 remain accepted with 0 diagnostics
    for (const ver of ["2.0.0", "2.1.0"]) {
      const compat = parseRackYaml(
        `schemaVersion: "${ver}"\nuTotal: 4\nwidthMm: 600\ndevices: []\n`,
      );
      expect(compat.ok).toBe(true);
      expect(compat.diagnostics).toEqual([]);
    }

    // Invalid port and external gender emit INVALID_PORT_GENDER
    const invalid = parseRackYaml(`
schemaVersion: "2.2.0"
uTotal: 4
widthMm: 600
devices:
  - id: d1
    uStart: 1
    uHeight: 1
    ports:
      - portId: p1
        face: rear
        connector: xlr-3
        gender: plug
cables:
  - id: c1
    type: audio-xlr
    from: d1:p1
    to:
      external: true
      label: Ext
      connector: xlr-3
      gender: socket
`);
    expect(invalid.ok).toBe(false);
    const genderErrors = invalid.diagnostics.filter((d) => d.code === "INVALID_PORT_GENDER");
    expect(genderErrors).toHaveLength(2);
  });
});
