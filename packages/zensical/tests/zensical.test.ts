import {
  type DslVersionDescriptor,
  PANEL_WIDTH_MM,
  SUPPORTED_DSL_VERSIONS,
  U_HEIGHT_MM,
} from "@rack-design/core";
import { describe, expect, it } from "vitest";
import {
  applyFadedLabels,
  applyLayerVisibilityToSvg,
  buildPortOverlay,
  formatOverlayJson,
  formatOverlayYaml,
  isSafeRelativeDocsPath,
  LAYER_TOGGLES,
  normalizeScheme,
  normalizeYamlText,
  parseInitialView,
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

  it("exposes all 7 view modes and all 10 interactive layer toggles including Panels and Doors", () => {
    expect(VIEW_MODES).toEqual([
      { mode: "front", label: "Front" },
      { mode: "rear", label: "Rear" },
      { mode: "left", label: "Left" },
      { mode: "right", label: "Right" },
      { mode: "side-by-side", label: "Side-by-Side" },
      { mode: "4-wide", label: "4-Wide" },
      { mode: "2x2", label: "2x2" },
    ]);
    expect(LAYER_TOGGLES.map((l) => l.layer)).toEqual([
      "labels",
      "cables-data",
      "cables-power",
      "cables-av",
      "cable-management",
      "rails-cma",
      "accessories",
      "enclosure-panels",
      "enclosure-doors",
      "diagnostics",
    ]);
    expect(LAYER_TOGGLES.find((l) => l.layer === "labels")?.label).toBe("Labels");
    expect(LAYER_TOGGLES.find((l) => l.layer === "labels")?.colorVar).toBe("--rack-cat-labels");
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-data")?.colorVar).toBe("--rack-cat-data");
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-power")?.colorVar).toBe(
      "--rack-cat-power",
    );
    expect(LAYER_TOGGLES.find((l) => l.layer === "cables-av")?.colorVar).toBe("--rack-cat-av");
    expect(LAYER_TOGGLES.find((l) => l.layer === "enclosure-panels")).toEqual({
      layer: "enclosure-panels",
      label: "Panels",
      colorVar: "--rack-cat-panels",
    });
    expect(LAYER_TOGGLES.find((l) => l.layer === "enclosure-doors")).toEqual({
      layer: "enclosure-doors",
      label: "Doors",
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

    // Default single source of truth from core (v1.1.0 latest + v1.0.0)
    expect(
      resolveActiveDslVersion("/dsl-reference/", "1.1.0", SUPPORTED_DSL_VERSIONS)?.version,
    ).toBe("1.1.0");
    expect(resolveActiveDslVersion("/dsl-reference/", null, SUPPORTED_DSL_VERSIONS)?.version).toBe(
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
    ).toBe("1.1.0");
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
});
