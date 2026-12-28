import {
  type DslVersionDescriptor,
  PANEL_WIDTH_MM,
  SUPPORTED_DSL_VERSIONS,
  U_HEIGHT_MM,
} from "@rack-design/core";
import { describe, expect, it } from "vitest";
import { CATEGORIES, CONNECTORS, ROTATIONS } from "../src/annotator.js";
import {
  applyFadedLabels,
  applyLayerVisibilityToSvg,
  buildPortOverlay,
  formatConnectorStandardHint,
  formatOverlayJson,
  formatOverlayYaml,
  isSafeRelativeDocsPath,
  LAYER_TOGGLES,
  normalizeScheme,
  normalizeYamlText,
  parseInitialView,
  renderDiagnosticAdmonitions,
  resolveActiveDslVersion,
  resolveDslVersionTarget,
  resolveFadedLabelKeys,
  resolveTooltipText,
  sanitizeSlug,
  stampPortGrid,
  stripInteractiveSvgTitles,
  VIEW_MODES,
} from "../src/index.js";

describe("@rack-design/zensical annotator helpers", () => {
  it("stamps a 2x4 grid in odd-even numbering with accurate EIA-310 mm coordinates", () => {
    const ports = stampPortGrid({
      first: { nx: 0.1, ny: 0.25 },
      last: { nx: 0.7, ny: 0.75 },
      rows: 2,
      cols: 4,
      uHeight: 1,
      prefix: "eth",
      startIndex: 1,
      numbering: "odd-even",
      face: "front",
      connector: "rj45",
      category: "data",
      exitDir: "out",
    });

    expect(ports).toHaveLength(8);
    // Top row: eth1, eth3, eth5, eth7
    expect(ports.slice(0, 4).map((p) => p.portId)).toEqual(["eth1", "eth3", "eth5", "eth7"]);
    // Bottom row: eth2, eth4, eth6, eth8
    expect(ports.slice(4, 8).map((p) => p.portId)).toEqual(["eth2", "eth4", "eth6", "eth8"]);

    expect(ports[0]?.dxMm).toBeCloseTo(0.1 * PANEL_WIDTH_MM, 1);
    expect(ports[0]?.dyMm).toBeCloseTo(0.25 * U_HEIGHT_MM, 1);
    expect(ports[7]?.dxMm).toBeCloseTo(0.7 * PANEL_WIDTH_MM, 1);
    expect(ports[7]?.dyMm).toBeCloseTo(0.75 * U_HEIGHT_MM, 1);
  });

  it("stamps a 2x3 grid in sequential row-major order and clamps out-of-range coordinates", () => {
    const ports = stampPortGrid({
      first: { nx: -0.5, ny: 0 },
      last: { nx: 1.5, ny: 1 },
      rows: 2,
      cols: 3,
      uHeight: 2,
      prefix: "p",
      startIndex: 1,
      numbering: "sequential",
      face: "rear",
      connector: "lc",
      category: "data",
      exitDir: "down",
    });

    expect(ports.map((p) => p.portId)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
    expect(ports[0]?.nx).toBe(0);
    expect(ports[5]?.nx).toBe(1);
    expect(ports[5]?.dyMm).toBeCloseTo(2 * U_HEIGHT_MM, 1);
  });

  it("sanitizes slugs and formats clean-room YAML and JSON overlays", () => {
    expect(sanitizeSlug("  My Switch 24P!! ")).toBe("my-switch-24p");
    expect(sanitizeSlug("   ")).toBe("custom-device");

    const ports = stampPortGrid({
      first: { nx: 0.2, ny: 0.5 },
      last: { nx: 0.4, ny: 0.5 },
      rows: 1,
      cols: 2,
      uHeight: 1,
      prefix: "sfp",
      startIndex: 1,
      numbering: "sequential",
      face: "front",
      connector: "sfp+",
      category: "data",
      exitDir: "out",
    });

    const overlay = buildPortOverlay("Core Switch", 1, ports);
    const yaml = formatOverlayYaml(overlay);
    expect(yaml).toContain("slug: core-switch");
    expect(yaml).toContain("uHeight: 1");
    expect(yaml).toContain("- portId: sfp1");
    expect(yaml).toContain("- portId: sfp2");

    const parsedJson = JSON.parse(formatOverlayJson(overlay)) as {
      slug: string;
      uHeight: number;
      ports: unknown[];
    };
    expect(parsedJson.slug).toBe("core-switch");
    expect(parsedJson.uHeight).toBe(1);
    expect(parsedJson.ports).toHaveLength(2);
  });

  it("exposes all 50 connectors (including Pro-AV + M.2/coax/broadcast additions) and all 5 cable categories in annotator", () => {
    expect(CONNECTORS).toHaveLength(50);
    expect(new Set(CONNECTORS).size).toBe(50);
    for (const required of [
      "sata",
      "mini-sas",
      "displayport",
      "smpte-311m",
      "opticalcon",
      "xlr-3",
      "xlr-4",
      "xlr-5",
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
      "micro-bnc",
      "din-1-0-2-3",
    ] as const) {
      expect(CONNECTORS).toContain(required);
    }
    expect(CATEGORIES).toEqual(["data", "power", "video", "audio", "lighting"]);
    expect(ROTATIONS).toEqual([0, 90, 180, 270]);
  });

  it("supports rotationDeg in stampPortGrid, YAML/JSON export, and formats PORT_STANDARDS dimensions", () => {
    const rotated = stampPortGrid({
      first: { nx: 0.25, ny: 0.5 },
      last: { nx: 0.75, ny: 0.5 },
      rows: 1,
      cols: 2,
      uHeight: 1,
      prefix: "hdmi",
      startIndex: 1,
      numbering: "sequential",
      face: "front",
      connector: "hdmi",
      category: "video",
      exitDir: "out",
      rotationDeg: 90,
    });
    expect(rotated[0]?.rotationDeg).toBe(90);
    expect(rotated[1]?.rotationDeg).toBe(90);

    const overlay = buildPortOverlay("Keystone HDMI", 1, rotated);
    const yaml = formatOverlayYaml(overlay);
    expect(yaml).toContain("rotationDeg: 90");
    const parsed = JSON.parse(formatOverlayJson(overlay)) as {
      ports: Array<{ rotationDeg?: number }>;
    };
    expect(parsed.ports[0]?.rotationDeg).toBe(90);

    // Default 0 deg omits rotationDeg from output
    const upright = stampPortGrid({
      first: { nx: 0.5, ny: 0.5 },
      last: { nx: 0.5, ny: 0.5 },
      rows: 1,
      cols: 1,
      uHeight: 1,
      prefix: "p",
      startIndex: 1,
      numbering: "sequential",
      face: "front",
      connector: "rj45",
      category: "data",
      exitDir: "out",
      rotationDeg: 0,
    });
    expect(upright[0]?.rotationDeg).toBeUndefined();
    expect(formatOverlayYaml(buildPortOverlay("Upright", 1, upright))).not.toContain("rotationDeg");

    expect(formatConnectorStandardHint("vga")).toContain("30.8 \u00d7 12.55 mm");
    expect(formatConnectorStandardHint("vga", 90)).toContain("12.55 \u00d7 30.8 mm @ 90\u00b0");
  });
});

describe("@rack-design/zensical renderer helpers", () => {
  it("normalizes color schemes, view modes, initial view precedence, and YAML whitespace", () => {
    expect(normalizeScheme("slate")).toBe("slate");
    expect(normalizeScheme("default")).toBe("default");
    expect(normalizeScheme(null)).toBe("default");

    for (const mode of [
      "front",
      "rear",
      "left",
      "right",
      "side-by-side",
      "4-wide",
      "2x2",
      "1x2",
      "1x4",
    ] as const) {
      expect(parseInitialView(mode)).toBe(mode);
    }
    expect(parseInitialView("unknown")).toBe("side-by-side");

    // Precedence: data-rack-view -> spec.view -> "side-by-side"
    expect(parseInitialView("front", "4-wide")).toBe("front");
    expect(parseInitialView("2x2", "left")).toBe("2x2");
    expect(parseInitialView(null, "4-wide")).toBe("4-wide");
    expect(parseInitialView(undefined, "2x2")).toBe("2x2");
    expect(parseInitialView("invalid", "right")).toBe("right");
    expect(parseInitialView(null, undefined)).toBe("side-by-side");

    expect(normalizeYamlText("  uTotal: 12\r\n  widthMm: 800\r\n")).toBe(
      "uTotal: 12\n  widthMm: 800",
    );
  });

  it("exposes all 9 view modes and all 12 interactive layer toggles grouped without AV", () => {
    expect(VIEW_MODES).toEqual([
      { mode: "front", label: "Front", group: "single", cols: 1, panes: 1 },
      { mode: "rear", label: "Rear", group: "single", cols: 1, panes: 1 },
      { mode: "left", label: "Left", group: "single", cols: 1, panes: 1 },
      { mode: "right", label: "Right", group: "single", cols: 1, panes: 1 },
      { mode: "side-by-side", label: "Side-by-Side", group: "multi", cols: 2, panes: 2 },
      { mode: "4-wide", label: "4-Wide", group: "multi", cols: 4, panes: 4 },
      { mode: "2x2", label: "2x2", group: "multi", cols: 2, panes: 4 },
      { mode: "1x2", label: "1x2 Stacked", group: "stacked", cols: 1, panes: 2 },
      { mode: "1x4", label: "1x4 Stacked", group: "stacked", cols: 1, panes: 4 },
    ]);
    expect(LAYER_TOGGLES.map((l) => l.layer)).toEqual([
      "cables-data",
      "cables-power",
      "cables-video",
      "cables-audio",
      "cables-lighting",
      "cable-management",
      "rails-cma",
      "accessories",
      "enclosure-panels",
      "enclosure-doors",
      "labels",
      "diagnostics",
    ]);
    expect(LAYER_TOGGLES.find((l) => l.layer === "labels")?.label).toBe("Labels");
    expect(LAYER_TOGGLES.find((l) => l.layer === "labels")?.colorVar).toBe("--rack-cat-labels");
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-data")?.colorVar).toBe("--rack-cat-data");
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-power")?.colorVar).toBe(
      "--rack-cat-power",
    );
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-av")).toBeUndefined();
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-video")).toEqual({
      layer: "cables-video",
      label: "Video",
      group: "cables",
      colorVar: "--rack-cat-video",
    });
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-audio")).toEqual({
      layer: "cables-audio",
      label: "Audio",
      group: "cables",
      colorVar: "--rack-cat-audio",
    });
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-lighting")).toEqual({
      layer: "cables-lighting",
      label: "Lighting",
      group: "cables",
      colorVar: "--rack-cat-lighting",
    });
    expect(LAYER_TOGGLES.find((l) => l.layer === "enclosure-panels")).toEqual({
      layer: "enclosure-panels",
      label: "Panels",
      group: "hardware",
      colorVar: "--rack-cat-panels",
    });
    expect(LAYER_TOGGLES.find((l) => l.layer === "enclosure-doors")).toEqual({
      layer: "enclosure-doors",
      label: "Doors",
      group: "hardware",
      colorVar: "--rack-cat-doors",
    });
    for (const toggle of LAYER_TOGGLES) {
      expect(toggle.colorVar).toMatch(/^--rack-/);
    }
  });

  it("toggles enclosure-panels, enclosure-doors, and cable-management layers live on mounted SVG", () => {
    const displays = new Map<string, string | null>([
      ['g[data-layer="enclosure-panels"]', null],
      ['g[data-layer="enclosure-doors"]', null],
      ['g[data-layer="cables-data"]', null],
      ['g[data-layer="cable-management"]', null],
      [".rack-hw-label", null],
    ]);

    const fakeSvg = {
      querySelectorAll: (selector: string) => {
        if (!displays.has(selector)) {
          return [];
        }
        return [
          {
            setAttribute: (name: string, value: string) => {
              if (name === "display") {
                displays.set(selector, value);
              }
            },
            removeAttribute: (name: string) => {
              if (name === "display") {
                displays.set(selector, null);
              }
            },
          },
        ];
      },
    };

    // Default: all layers visible (panels and doors shown)
    applyLayerVisibilityToSvg(fakeSvg, new Set());
    expect(displays.get('g[data-layer="enclosure-panels"]')).toBeNull();
    expect(displays.get('g[data-layer="enclosure-doors"]')).toBeNull();
    expect(displays.get(".rack-hw-label")).toBeNull();

    // Toggling Panels & Doors OFF hides their SVG layers cleanly
    applyLayerVisibilityToSvg(fakeSvg, new Set(["enclosure-panels", "enclosure-doors"]));
    expect(displays.get('g[data-layer="enclosure-panels"]')).toBe("none");
    expect(displays.get('g[data-layer="enclosure-doors"]')).toBe("none");
    expect(displays.get('g[data-layer="cables-data"]')).toBeNull();

    // Toggling Panels back ON restores display while keeping Doors hidden
    applyLayerVisibilityToSvg(fakeSvg, new Set(["enclosure-doors", "cable-management"]));
    expect(displays.get('g[data-layer="enclosure-panels"]')).toBeNull();
    expect(displays.get('g[data-layer="enclosure-doors"]')).toBe("none");
    expect(displays.get('g[data-layer="cable-management"]')).toBe("none");
    expect(displays.get(".rack-hw-label")).toBe("none");
  });

  it("normalizes tooltip text safely without empty strings", () => {
    expect(resolveTooltipText("  Switch \u2014 eth1 (RJ45, front)  ")).toBe(
      "Switch \u2014 eth1 (RJ45, front)",
    );
    expect(resolveTooltipText("   ")).toBeNull();
    expect(resolveTooltipText(null)).toBeNull();
    expect(resolveTooltipText(undefined)).toBeNull();
  });

  it("strips all <title> elements inside mounted SVG while preserving aria-label", () => {
    const remainingTitles = [
      { textContent: "Core Lab 12U (800mm)", isRoot: true },
      { textContent: "Switch \u2014 eth1 (RJ45, front)", isRoot: false },
    ];
    let ariaLabel: string | null = null;
    const fakeRoot = {
      getAttribute: (name: string) => (name === "aria-label" ? ariaLabel : null),
      setAttribute: (name: string, value: string) => {
        if (name === "aria-label") {
          ariaLabel = value;
        }
      },
      querySelectorAll: (selector: string) => {
        expect(selector).toBe("title");
        return remainingTitles.map((entry) => ({
          textContent: entry.textContent,
          parentNode: entry.isRoot ? fakeRoot : null,
          remove: () => {
            const idx = remainingTitles.indexOf(entry);
            if (idx >= 0) {
              remainingTitles.splice(idx, 1);
            }
          },
        }));
      },
    };
    const count = stripInteractiveSvgTitles(fakeRoot);
    expect(count).toBe(2);
    expect(remainingTitles).toHaveLength(0);
    expect(ariaLabel).toBe("Core Lab 12U (800mm)");
  });

  it("fades device and passthrough overlay labels on hardware, portal, and crossing-cable hover", () => {
    const makeEl = (attrs: Record<string, string>) => ({
      getAttribute: (name: string) => attrs[name] ?? null,
      closest: () => ({
        getAttribute: (name: string) => attrs[name] ?? null,
      }),
    });

    // Hovering passthrough hardware fades its own label
    expect([...resolveFadedLabelKeys(makeEl({ "data-hw-key": "rd-brush-5_front" }))]).toEqual([
      "rd-brush-5_front",
    ]);

    // Hovering a 11x11mm portal grommet fades its passthrough label
    expect([...resolveFadedLabelKeys(makeEl({ "data-label-target": "rd-brush-5_front" }))]).toEqual(
      ["rd-brush-5_front"],
    );

    // Hovering a cable crossing multiple passthrough U-slots fades all crossed passthrough labels
    const crossedKeys = resolveFadedLabelKeys(
      makeEl({ "data-crossed-labels": "rd-brush-5_front rd-fduct-4_front" }),
    );
    expect([...crossedKeys]).toEqual(["rd-brush-5_front", "rd-fduct-4_front"]);

    // applyFadedLabels toggles both is-faded and rack-label-faded
    const labelStates = new Map<string, Set<string>>([
      ["rd-sw-1_front", new Set()],
      ["rd-brush-5_front", new Set()],
      ["rd-fduct-4_front", new Set()],
    ]);
    const fakeSvg = {
      querySelectorAll: () =>
        [...labelStates.entries()].map(([key, classes]) => ({
          getAttribute: (name: string) => (name === "data-label-for" ? key : null),
          classList: {
            toggle: (token: string, force?: boolean) => {
              if (force) {
                classes.add(token);
                return true;
              }
              classes.delete(token);
              return false;
            },
          },
        })),
    };

    applyFadedLabels(fakeSvg, crossedKeys);
    expect(labelStates.get("rd-sw-1_front")?.size).toBe(0);
    expect(labelStates.get("rd-brush-5_front")?.has("is-faded")).toBe(true);
    expect(labelStates.get("rd-brush-5_front")?.has("rack-label-faded")).toBe(true);
    expect(labelStates.get("rd-fduct-4_front")?.has("is-faded")).toBe(true);
    expect(labelStates.get("rd-fduct-4_front")?.has("rack-label-faded")).toBe(true);

    // Clearing hover removes both fade classes
    applyFadedLabels(fakeSvg, new Set());
    expect(labelStates.get("rd-brush-5_front")?.size).toBe(0);
    expect(labelStates.get("rd-fduct-4_front")?.size).toBe(0);
  });

  it("validates safe relative docs paths and resolves DSL version picker navigation", () => {
    expect(isSafeRelativeDocsPath("/dsl-reference/")).toBe(true);
    expect(isSafeRelativeDocsPath("/dsl/v1/")).toBe(true);
    expect(isSafeRelativeDocsPath("/dsl/v1.0/")).toBe(true);
    expect(isSafeRelativeDocsPath("/rack-design/dsl-reference/")).toBe(true);
    expect(isSafeRelativeDocsPath("/rack-design/dsl/v1.0/")).toBe(true);

    // Block external, protocol-relative, traversal, and injection paths
    const unsafePaths = [
      "",
      "//evil.example/dsl/",
      "https://evil.example/dsl/",
      "javascript:alert(1)",
      "/dsl/../secret/",
      "/dsl//reference/",
      "/dsl-reference/?q=1",
      "/dsl-reference/#hash",
      "dsl-reference/",
    ];
    for (const bad of unsafePaths) {
      expect(isSafeRelativeDocsPath(bad), `expected ${JSON.stringify(bad)} to be rejected`).toBe(
        false,
      );
    }

    const multiVersions: readonly DslVersionDescriptor[] = [
      {
        major: 2,
        version: "2.0.0",
        label: "v2.0.0 (latest)",
        latest: true,
        path: "/dsl-reference/",
      },
      {
        major: 1,
        version: "1.0.0",
        label: "v1.0.0",
        latest: false,
        path: "/dsl/v1/",
      },
    ];

    // Default single source of truth from core (v2.2.0 latest + v1.1.0 + v1.0.0)
    expect(
      resolveActiveDslVersion("/dsl-reference/", "2.2.0", SUPPORTED_DSL_VERSIONS)?.version,
    ).toBe("2.2.0");
    expect(resolveActiveDslVersion("/dsl-reference/", null, SUPPORTED_DSL_VERSIONS)?.version).toBe(
      "2.2.0",
    );
    expect(resolveActiveDslVersion("/dsl/v1.1/", "1.1.0", SUPPORTED_DSL_VERSIONS)?.version).toBe(
      "1.1.0",
    );
    expect(resolveActiveDslVersion("/dsl/v1.0/", "1.0.0", SUPPORTED_DSL_VERSIONS)?.version).toBe(
      "1.0.0",
    );
    expect(
      resolveActiveDslVersion("/rack-design/dsl/v1.0/", null, SUPPORTED_DSL_VERSIONS)?.version,
    ).toBe("1.0.0");
    expect(
      resolveActiveDslVersion("/rack-design/dsl-reference/", null, SUPPORTED_DSL_VERSIONS)?.version,
    ).toBe("2.2.0");
    expect(
      resolveDslVersionTarget("/rack-design/dsl-reference/", "/dsl-reference/", "/dsl/v1.0/"),
    ).toBe("/rack-design/dsl/v1.0/");
    expect(resolveDslVersionTarget("/rack-design/dsl/v1.0/", "/dsl/v1.0/", "/dsl-reference/")).toBe(
      "/rack-design/dsl-reference/",
    );

    // Multi-version resolution by explicit attribute, pathname, or latest fallback
    expect(resolveActiveDslVersion("/dsl/v1/", null, multiVersions)?.version).toBe("1.0.0");
    expect(resolveActiveDslVersion("/rack-design/dsl/v1/", null, multiVersions)?.version).toBe(
      "1.0.0",
    );
    expect(resolveActiveDslVersion("/other/", null, multiVersions)?.version).toBe("2.0.0");
    expect(resolveActiveDslVersion("/dsl-reference/", "1.0.0", multiVersions)?.version).toBe(
      "1.0.0",
    );

    // Navigation target preserves root and subpath mounts (e.g. GitHub Pages /rack-design/)
    expect(resolveDslVersionTarget("/dsl-reference/", "/dsl-reference/", "/dsl/v1/")).toBe(
      "/dsl/v1/",
    );
    expect(
      resolveDslVersionTarget("/rack-design/dsl-reference/", "/dsl-reference/", "/dsl/v1/"),
    ).toBe("/rack-design/dsl/v1/");
    expect(resolveDslVersionTarget("/rack-design/dsl/v1/", "/dsl/v1/", "/dsl-reference/")).toBe(
      "/rack-design/dsl-reference/",
    );
    expect(
      resolveDslVersionTarget("/dsl-reference/", "/dsl-reference/", "https://evil.example/"),
    ).toBeNull();
  });

  it("renders GitHub-style diagnostic admonitions with icon, severity, monospace code on same header line, and XSS-safe textContent", () => {
    interface MockNode {
      readonly tagName: string;
      readonly namespaceURI: string | null;
      className: string;
      textContent: string | null;
      hidden: boolean;
      innerHTMLUsed: boolean;
      readonly attrs: Map<string, string>;
      readonly children: MockNode[];
      setAttribute(name: string, value: string): void;
      append(...nodes: MockNode[]): void;
      replaceChildren(...nodes: MockNode[]): void;
    }

    const createMockNode = (tagName: string, namespaceURI: string | null = null): MockNode => {
      const node: MockNode = {
        tagName,
        namespaceURI,
        className: "",
        textContent: null,
        hidden: false,
        innerHTMLUsed: false,
        attrs: new Map(),
        children: [],
        setAttribute(name: string, value: string) {
          this.attrs.set(name, value);
          if (name === "class") {
            this.className = value;
          }
        },
        append(...nodes: MockNode[]) {
          this.children.push(...nodes);
        },
        replaceChildren(...nodes: MockNode[]) {
          this.children.length = 0;
          this.children.push(...nodes);
        },
      };
      return node;
    };

    const doc = {
      createElement: (tag: string) => createMockNode(tag, null),
      createElementNS: (ns: string, tag: string) => createMockNode(tag, ns),
    };

    const container = createMockNode("div");

    // Empty diagnostics clears and hides the container
    renderDiagnosticAdmonitions(container, [], doc);
    expect(container.hidden).toBe(true);
    expect(container.children).toHaveLength(0);

    // Render error, warning, and info diagnostics including XSS payload strings
    const xssCode = '<img src=x onerror="alert(1)">';
    const xssMsg = '<script>alert("xss")</script> invalid cable';
    renderDiagnosticAdmonitions(
      container,
      [
        {
          severity: "error",
          code: "PORT_CABLE_INCOMPATIBLE",
          message: "power-ac cannot connect to rj45",
          line: 12,
          column: 5,
        },
        {
          severity: "warning",
          code: "CHANNEL_FILL_EXCEEDED",
          message: "Duct fill is 58% (> 40%)",
          line: 42,
        },
        {
          severity: "info",
          code: xssCode,
          message: xssMsg,
        },
      ],
      doc,
    );

    expect(container.hidden).toBe(false);
    expect(container.children).toHaveLength(1);
    const list = container.children[0];
    expect(list?.className).toBe("rd-diag-list");
    expect(list?.children).toHaveLength(3);

    const [errItem, warnItem, infoItem] = list?.children ?? [];
    expect(errItem).toBeDefined();
    expect(warnItem).toBeDefined();
    expect(infoItem).toBeDefined();
    if (!errItem || !warnItem || !infoItem) {
      return;
    }

    // Admonition root classes and data attributes
    expect(errItem.className).toBe("rd-diag-admonition rd-diag-error");
    expect(errItem.attrs.get("data-diag-severity")).toBe("error");
    expect(errItem.attrs.get("data-diag-code")).toBe("PORT_CABLE_INCOMPATIBLE");
    expect(warnItem.className).toBe("rd-diag-admonition rd-diag-warning");
    expect(warnItem.attrs.get("data-diag-severity")).toBe("warning");
    expect(infoItem.className).toBe("rd-diag-admonition rd-diag-info");
    expect(infoItem.attrs.get("data-diag-severity")).toBe("info");

    // Header line contains severity (with 16x16 inline SVG icon + label) and monospace code sibling
    const errHeader = errItem.children[0];
    expect(errHeader?.className).toBe("rd-diag-header");
    expect(errHeader?.children).toHaveLength(2);

    const errSeverity = errHeader?.children[0];
    expect(errSeverity?.className).toBe("rd-diag-severity");
    const errSvg = errSeverity?.children[0];
    expect(errSvg?.tagName).toBe("svg");
    expect(errSvg?.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(errSvg?.attrs.get("class")).toBe("rd-diag-icon");
    expect(errSvg?.attrs.get("viewBox")).toBe("0 0 16 16");
    expect(errSvg?.attrs.get("width")).toBe("16");
    expect(errSvg?.attrs.get("height")).toBe("16");
    expect(errSvg?.attrs.get("aria-hidden")).toBe("true");
    expect(errSvg?.children[0]?.tagName).toBe("path");

    const errLabel = errSeverity?.children[1];
    expect(errLabel?.className).toBe("rd-diag-severity-label");
    expect(errLabel?.textContent).toBe("Error");

    const errCode = errHeader?.children[1];
    expect(errCode?.tagName).toBe("code");
    expect(errCode?.className).toBe("rd-diag-code");
    expect(errCode?.textContent).toBe("PORT_CABLE_INCOMPATIBLE");

    // Warning and Info labels
    expect(warnItem.children[0]?.children[0]?.children[1]?.textContent).toBe("Warning");
    expect(infoItem.children[0]?.children[0]?.children[1]?.textContent).toBe("Info");

    // Message body formatting with line:col, line only, and no location
    const errMsg = errItem.children[1];
    expect(errMsg?.className).toBe("rd-diag-message");
    expect(errMsg?.textContent).toBe("power-ac cannot connect to rj45 (line 12:5)");

    const warnMsg = warnItem.children[1];
    expect(warnMsg?.textContent).toBe("Duct fill is 58% (> 40%) (line 42)");

    // Untrusted strings are preserved verbatim as textContent with zero child HTML nodes
    const infoCode = infoItem.children[0]?.children[1];
    const infoMsg = infoItem.children[1];
    expect(infoCode?.textContent).toBe(xssCode);
    expect(infoCode?.children).toHaveLength(0);
    expect(infoMsg?.textContent).toBe(xssMsg);
    expect(infoMsg?.children).toHaveLength(0);
  });
});
