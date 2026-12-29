import { describe, expect, it } from "vitest";
import { parseRackYaml } from "../../src/dsl/index.js";
import {
  getPortEffectiveDimensions,
  PORT_CONNECTOR_TYPES,
  PORT_STANDARDS,
} from "../../src/port-standards.js";
import { BUILTIN_DEVICES, resolvePorts } from "../../src/registry/index.js";
import {
  composeRackSvg,
  escapeXml,
  findFreeHorizontalSpan,
  renderStandardPortSvg,
  resolveDriveBayGrid,
  sanitizeSvgId,
  stripControlChars,
  svgEl,
  THEME_PALETTE,
} from "../../src/render/index.js";
import { formatPortTooltip } from "../../src/render/port-icons.js";
import { routeCables } from "../../src/router/index.js";
import { CABLE_DEFAULTS, CABLE_TYPES } from "../../src/standards.js";
import type {
  CableCatalogSpec,
  DeviceMetadata,
  RackSpec,
  RouteResult,
  RouterFn,
  SvgLayerName,
} from "../../src/types.js";

const SAMPLE_RACK: RackSpec = {
  name: "Core Rack <A&B>",
  uTotal: 6,
  widthMm: 800,
  devices: [
    {
      id: "sw-1",
      name: 'Switch "Core" <script>alert(1)</script>',
      slug: "generic-switch-24p-poe",
      uStart: 6,
      uHeight: 1,
      face: "front",
      color: "#1e293b",
      imageHref: "./assets/switch.png",
    },
    {
      id: "srv-1",
      name: "App Server 1U",
      slug: "generic-server-1u",
      uStart: 3,
      uHeight: 1,
      face: "front",
      isFullDepth: true,
      rearImageHref: "images/server-rear.webp",
    },
    {
      id: "pdu-1",
      name: "Rear PDU",
      slug: "generic-pdu-1u",
      uStart: 1,
      uHeight: 1,
      face: "rear",
    },
  ],
  hardware: [
    {
      id: "brush-5",
      kind: "brush-passthrough",
      face: "both",
      uStart: 5,
      uHeight: 1,
      label: "Pass",
    },
    { id: "cma-3", kind: "rails-cma", face: "rear", uStart: 3, uHeight: 1, label: "CMA" },
    { id: "led-top", kind: "lighting", face: "front", side: "top", label: "LED" },
  ],
  cables: [
    {
      id: "c1",
      type: "cat6",
      from: { deviceId: "sw-1", portId: "eth1" },
      to: { deviceId: "srv-1", portId: "nic1" },
    },
    {
      id: "c2",
      type: "power-ac",
      from: { deviceId: "pdu-1", portId: "out1" },
      to: { deviceId: "srv-1", portId: "psu1" },
    },
    {
      id: "c3",
      type: "hdmi",
      from: { deviceId: "srv-1", portId: "vga-front" },
      to: { deviceId: "sw-1", portId: "console" },
    },
  ],
};

const FIXTURE_ROUTE_RESULT: RouteResult = {
  segments: [
    {
      cableId: "c1",
      category: "data",
      face: "front",
      color: "#2563eb",
      odMm: 6,
      svgPathD: "M 214 14 L 214 60 L 120 60",
      portalMarkers: [
        {
          portalId: "brush-5",
          cableId: "c1",
          face: "front",
          xMm: 220,
          yMm: 66,
          targetFace: "rear",
          label: "P1",
        },
      ],
      label: "Uplink 1",
    },
    {
      cableId: "c2",
      category: "power",
      face: "rear",
      color: "#dc2626",
      odMm: 8,
      svgPathD: "M 222 244 L 544 244 L 544 155",
      portalMarkers: [],
      label: "AC-1",
    },
    {
      cableId: "c3",
      category: "av",
      face: "front",
      color: "#9333ea",
      odMm: 6.5,
      svgPathD: "M 550 155 L 550 22",
      portalMarkers: [],
    },
  ],
  diagnostics: [
    {
      severity: "warning",
      code: "TIA_569_FILL",
      message: "Channel fill 45% exceeds 40% <warn>",
      cableId: "c1",
      location: { xMm: 60, yMm: 80, face: "front" },
    },
  ],
  channelFills: [],
};

describe("svg-escape utilities", () => {
  it("strips ASCII control characters and escapes XML entities", () => {
    expect(stripControlChars("ab\u0000\u0007\u0008\u000B\u000C\u001F\u007Fcd\n\t")).toBe(
      "abcd\n\t",
    );
    expect(escapeXml(`<tag a="1" b='2'>&text\u0000`)).toBe(
      "&lt;tag a=&quot;1&quot; b=&#39;2&#39;&gt;&amp;text",
    );
  });

  it("prefixes SVG IDs with rd- and strips unsafe characters", () => {
    expect(sanitizeSvgId("sw-1")).toBe("rd-sw-1");
    expect(sanitizeSvgId("bad<id> with spaces!")).toMatch(/^rd-[a-zA-Z0-9_-]{1,64}$/);
  });

  it("blocks script, foreignObject, and on* event handler attributes", () => {
    expect(() => svgEl("script", {}, "alert(1)")).toThrow();
    expect(() => svgEl("foreignObject", {}, "<div>x</div>")).toThrow();
    expect(() => svgEl("rect", { onclick: "alert(1)", width: 10 })).toThrow();
  });
});

describe("composeRackSvg()", () => {
  it("renders deterministic SVG with all 9 semantic data-layer groups and --rack-* CSS vars", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    const svg1 = composeRackSvg(SAMPLE_RACK, ports, {
      view: "side-by-side",
      routeResult: FIXTURE_ROUTE_RESULT,
    });
    const svg2 = composeRackSvg(SAMPLE_RACK, ports, {
      view: "side-by-side",
      routeResult: FIXTURE_ROUTE_RESULT,
    });

    expect(svg1).toBe(svg2);
    expect(svg1.startsWith("<svg ")).toBe(true);
    expect(svg1.endsWith("</svg>")).toBe(true);
    expect(svg1).toContain("--rack-bg");
    expect(svg1).toContain("--rack-cable-halo");
    expect(svg1).toContain("--rack-frame");

    const expectedLayers: readonly SvgLayerName[] = [
      "front",
      "rear",
      "labels",
      "cables-data",
      "cables-power",
      "cables-video",
      "cables-audio",
      "cables-lighting",
      "cable-management",
      "rails-cma",
      "accessories",
      "diagnostics",
    ];
    for (const layer of expectedLayers) {
      expect(svg1).toContain(`data-layer="${layer}"`);
    }

    // Two-stroke halo + portal marker + diagnostic badge
    expect(svg1).toContain("var(--rack-cable-halo");
    expect(svg1).toContain('data-portal-id="rd-brush-5"');
    expect(svg1).toContain('data-cable-id="rd-c1"');
    expect(svg1).toContain("TIA_569_FILL");
  });

  it("supports front, rear, and side-by-side views and layer visibility hiding", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    const frontSvg = composeRackSvg(SAMPLE_RACK, ports, {
      view: "front",
      routeResult: FIXTURE_ROUTE_RESULT,
      hiddenLayers: ["cables-power", "diagnostics"],
    });
    const rearSvg = composeRackSvg(SAMPLE_RACK, ports, {
      view: "rear",
      routeResult: FIXTURE_ROUTE_RESULT,
    });

    expect(frontSvg).toContain("FRONT");
    expect(rearSvg).toContain("REAR");
    expect(frontSvg).toContain('data-layer="cables-power" display="none"');
    expect(frontSvg).toContain('data-layer="diagnostics" display="none"');
    expect(frontSvg).toContain('href="./assets/switch.png"');
    expect(rearSvg).toContain('href="images/server-rear.webp"');

    // Legacy cables-av hidden layer aliases cleanly to cables-video
    const legacyHiddenSvg = composeRackSvg(SAMPLE_RACK, ports, {
      view: "front",
      hiddenLayers: ["cables-av"],
    });
    expect(legacyHiddenSvg).toContain('data-layer="cables-video" display="none"');
  });

  it("renders 1x2 and 1x4 full-width stacked column views at matching physical scale", () => {
    const rackWithDepth: RackSpec = {
      ...SAMPLE_RACK,
      widthMm: 600,
      depthMm: 800,
    };
    const ports = resolvePorts(rackWithDepth);
    const frontSvg = composeRackSvg(rackWithDepth, ports, { view: "front" });
    const stacked1x2 = composeRackSvg(rackWithDepth, ports, { view: "1x2" });
    const stacked1x4 = composeRackSvg(rackWithDepth, ports, { view: "1x4" });
    const grid2x2 = composeRackSvg(rackWithDepth, ports, { view: "2x2" });

    const parseViewBox = (svg: string): [number, number, number, number] => {
      const m = svg.match(/viewBox="0 0 ([0-9.]+) ([0-9.]+)"/);
      expect(m).not.toBeNull();
      return [0, 0, Number(m?.[1] ?? 0), Number(m?.[2] ?? 0)];
    };

    const [, , frontW, frontH] = parseViewBox(frontSvg);
    const [, , w1x2, h1x2] = parseViewBox(stacked1x2);
    const [, , w1x4, h1x4] = parseViewBox(stacked1x4);
    const [, , w2x2, h2x2] = parseViewBox(grid2x2);

    // 1x2 keeps exact same width as single Front view and stacks Front + Rear vertically
    expect(w1x2).toBe(frontW);
    expect(h1x2).toBe(h2x2);
    expect(stacked1x2).toContain(">FRONT</text>");
    expect(stacked1x2).toContain(">REAR</text>");
    expect(stacked1x2).not.toContain(">LEFT</text>");
    expect(stacked1x2).not.toContain(">RIGHT</text>");

    // 1x4 stacks all 4 faces in one column sized to max(widthMm, depthMm), keeping identical scale
    expect(w1x4).toBeLessThan(w2x2);
    expect(w1x4).toBe(2 * 24 + 800);
    expect(h1x4).toBeGreaterThan(h1x2);
    expect(h1x4).toBeGreaterThan(frontH * 3.5);
    expect(stacked1x4).toContain(">FRONT</text>");
    expect(stacked1x4).toContain(">REAR</text>");
    expect(stacked1x4).toContain(">LEFT</text>");
    expect(stacked1x4).toContain(">RIGHT</text>");
  });

  it("accepts an injected RouterFn without importing src/router", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    let called = false;
    const mockRouter: RouterFn = (input) => {
      called = true;
      expect(input.rack.uTotal).toBe(6);
      expect(input.ports.size).toBeGreaterThan(0);
      return FIXTURE_ROUTE_RESULT;
    };

    const svg = composeRackSvg(SAMPLE_RACK, ports, { view: "front", router: mockRouter });
    expect(called).toBe(true);
    expect(svg).toContain('data-cable-id="rd-c1"');
  });

  it("escapes XSS payloads and strips unsafe imageHref/color/path even if passed directly", () => {
    const evilRack: RackSpec = {
      name: `"><script>alert(1)</script>`,
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "evil-dev",
          name: `<foreignObject onload="alert(1)">bad</foreignObject>`,
          uStart: 4,
          uHeight: 1,
          face: "front",
          color: "url(javascript:alert(1))",
          imageHref: "javascript:alert(1)",
          rearImageHref: "data:image/svg+xml;base64,PHN2Zz4=",
        },
      ],
      hardware: [],
      cables: [],
    };
    const evilRoute: RouteResult = {
      segments: [
        {
          cableId: "c-xss",
          category: "data",
          face: "front",
          color: "expression(alert(1))",
          odMm: 6,
          svgPathD: 'M 0 0" onload="alert(1)',
          portalMarkers: [],
          label: "<script>evil()</script>",
        },
      ],
      diagnostics: [],
      channelFills: [],
    };

    const svg = composeRackSvg(evilRack, new Map(), {
      view: "side-by-side",
      routeResult: evilRoute,
    });

    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("<foreignObject");
    expect(svg).not.toContain("javascript:");
    expect(svg).not.toContain("data:image/svg+xml");
    expect(svg).not.toContain('onload="');
    expect(svg).not.toContain("expression(");
    expect(svg).not.toContain("<use ");
    expect(svg).not.toContain('data-cable-id="rd-c-xss"');
    expect(svg).toContain("&lt;foreignObject onload=&quot;alert(1)&quot;&gt;");
  });

  it("renders rails-cma with translucent fill-opacity so rear device ports remain visible", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    const svg = composeRackSvg(SAMPLE_RACK, ports, { view: "rear" });
    expect(svg).toMatch(/data-hw-kind="rails-cma"[^>]*><rect[^>]*fill-opacity="0\.\d+"/);
  });

  it("renders front-to-rear passthrough portals as compact port-sized grommets with custom hover tooltip and no native <title>", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    const svg = composeRackSvg(SAMPLE_RACK, ports, {
      view: "side-by-side",
      routeResult: FIXTURE_ROUTE_RESULT,
    });
    expect(svg).toContain('data-portal-id="rd-brush-5"');
    const portalMatch = svg.match(
      /<g class="rack-portal-marker" data-portal-id="rd-brush-5"[^>]*>[\s\S]*?<\/g>/,
    );
    expect(portalMatch).not.toBeNull();
    const portalSvg = portalMatch?.[0] ?? "";
    expect(portalSvg).toContain('width="11"');
    expect(portalSvg).toContain('height="11"');
    expect(portalSvg).toContain('fill="var(--rack-portal-bg)"');
    expect(portalSvg).toContain('stroke="var(--rack-portal-text)"');
    expect(portalSvg).toContain("Passthrough brush-5: c1 (P1) (front \u2192 rear)");
    expect(portalSvg).not.toContain("<title>");
  });

  it("renders distinct realistic vector port shapes centered at (xMm, yMm) per connector type", () => {
    const connectors = [
      "rj45",
      "console",
      "sfp+",
      "qsfp",
      "lc",
      "hdmi",
      "vga",
      "usb-a",
      "usb-c",
      "sata",
      "mini-sas",
      "c13",
      "c19",
      "nema-5-15",
    ] as const;

    const rack: RackSpec = {
      name: "Connector Shapes",
      uTotal: 2,
      widthMm: 800,
      devices: [
        {
          id: "test-dev",
          uStart: 1,
          uHeight: 2,
          face: "front",
          ports: connectors.map((connector, idx) => ({
            portId: `p-${idx}`,
            face: "front",
            connector,
            dxMm: 30 + idx * 30,
            dyMm: 44,
          })),
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "front" });

    for (const [idx, connector] of connectors.entries()) {
      const port = ports.get(`test-dev:p-${idx}`);
      expect(port).toBeDefined();
      expect(svg).toContain(`data-connector="${connector}"`);
      expect(svg).toContain(`data-port-cx="${Number((port?.xMm ?? 0).toFixed(2))}"`);
      expect(svg).toContain(`data-port-cy="${Number((port?.yMm ?? 0).toFixed(2))}"`);
    }

    // Specific realistic shape features
    // HDMI & VGA & C13 use polygon trapezoids
    expect(svg).toMatch(/data-connector="hdmi"[^>]*>.*<polygon /);
    expect(svg).toMatch(/data-connector="vga"[^>]*>.*<polygon /);
    expect(svg).toMatch(/data-connector="c13"[^>]*>.*<polygon /);
    // RJ45 uses notched modular jack path
    expect(svg).toMatch(/data-connector="rj45"[^>]*>.*<path /);
    // USB-C uses pill rx
    expect(svg).toMatch(/data-connector="usb-c"[^>]*>.*rx="1\.6"/);
    // NEMA-5-15 includes round ground hole circle
    expect(svg).toMatch(/data-connector="nema-5-15"[^>]*>.*<circle /);
    // LC duplex includes two inner square sockets
    const lcGroup = svg.match(/<g[^>]*data-connector="lc"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? "";
    expect((lcGroup.match(/<rect /g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it("emits port <title>, data-tooltip, connection info, and transparent hit targets above cable layers", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    const svg = composeRackSvg(SAMPLE_RACK, ports, {
      view: "side-by-side",
      routeResult: FIXTURE_ROUTE_RESULT,
    });

    // Connected front port sw-1:eth1 -> srv-1:nic1 via c1
    expect(svg).toContain(
      "eth1 (RJ45, front) \u2022 1 Gbps, PoE 30W \u2022 Connected: c1 \u2192 App Server 1U:nic1",
    );
    // Unconnected rear power port pdu-1:out2
    expect(svg).toContain("Rear PDU \u2014 out2 (IEC C13, rear) \u2022 1800W");
    // Tooltips use proper Unicode arrows and punctuation, never ASCII combos
    const tooltips = [...svg.matchAll(/data-tooltip="([^"]*)"/g)].map((m) => m[1] ?? "");
    expect(tooltips.length).toBeGreaterThan(0);
    for (const tip of tooltips) {
      expect(tip).not.toContain("->");
      expect(tip).not.toContain("-&gt;");
      expect(tip).not.toContain("<->");
      expect(tip).not.toContain("&lt;-&gt;");
      expect(tip).not.toContain(" -- ");
      expect(tip).not.toContain(" - Connected:");
    }
    // Transparent hit targets present and rendered after cable layers
    expect(svg).toContain('pointer-events="all"');
    expect(svg).toContain('data-layer="port-hit-targets"');
    expect(svg.indexOf('data-layer="port-hit-targets"')).toBeGreaterThan(
      svg.indexOf('data-layer="cables-lighting"'),
    );
    // Cable segment also carries data-tooltip
    expect(svg).toContain('data-tooltip="Uplink 1"');
    // XSS payload in sw-1 name is strictly escaped in port tooltips
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("formats port tooltips with Unicode em dash, bullet, and right arrow", () => {
    const port = resolvePorts(SAMPLE_RACK).get("pdu-1:out2");
    expect(port).toBeDefined();
    if (!port) {
      return;
    }

    const unconnected = formatPortTooltip({ deviceLabel: "Rear PDU", port });
    expect(unconnected).toBe("Rear PDU \u2014 out2 (IEC C13, rear) \u2022 1800W");
    expect(unconnected).not.toContain("--");
    expect(unconnected).not.toContain("->");

    const connected = formatPortTooltip({
      deviceLabel: "Storage Node 01 (2U)",
      port: {
        key: "srv:sfp1",
        deviceId: "srv",
        portId: "sfp1",
        connector: "sfp+",
        face: "rear",
        xMm: 100,
        yMm: 20,
        exitDir: "out",
        maxSpeedGbps: 10,
      },
      connection: {
        cableId: "c-storage-sfp1",
        cableLabel: "10G OM4",
        remoteDeviceLabel: "Core 24P PoE Switch",
        remotePortId: "sfp1",
        adapter: { from: "sfp+", to: "rj45" },
      },
    });
    expect(connected).toBe(
      "Storage Node 01 (2U) \u2014 sfp1 (SFP+, rear) \u2022 10 Gbps \u2022 Connected: c-storage-sfp1 (10G OM4) \u2192 Core 24P PoE Switch:sfp1 \u2022 Adapter: sfp+ \u2192 rj45",
    );
    expect(connected).not.toContain("--");
    expect(connected).not.toContain("->");
    expect(connected).not.toContain(" - Connected:");
  });

  it("renders inline SVG adapter badges with no native <title>, high contrast, and Unicode arrow tooltips", () => {
    const rack: RackSpec = {
      name: "Adapter Badge Rack",
      uTotal: 4,
      widthMm: 800,
      devices: [
        {
          id: "laptop-dock",
          name: "USB-C Dock",
          uStart: 4,
          uHeight: 1,
          face: "front",
          ports: [
            {
              portId: "usbc1",
              face: "front",
              connector: "usb-c",
              category: "av",
              dxMm: 120,
              dyMm: 22,
              maxSpeedGbps: 10,
            },
          ],
        },
        {
          id: "kvm-1",
          name: "1U KVM",
          slug: "generic-kvm-1u",
          uStart: 2,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
        },
      ],
      hardware: [],
      cables: [
        {
          id: "c-hdmi-adp",
          type: "hdmi",
          from: { deviceId: "laptop-dock", portId: "usbc1" },
          to: { deviceId: "kvm-1", portId: "hdmi1" },
          fromAdapter: {
            from: "usb-c",
            to: "hdmi",
            label: "USB-C HDMI Dongle",
            maxBandwidthGbps: 18,
          },
          label: "Dock Display",
        },
      ],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, {
      view: "side-by-side",
      routeResult: {
        segments: [
          {
            cableId: "c-hdmi-adp",
            category: "av",
            face: "front",
            color: "#7a337f",
            odMm: 6.5,
            svgPathD: "M 278.7 22 L 278.7 66",
            portalMarkers: [],
            label: "Dock Display",
          },
        ],
        diagnostics: [],
        channelFills: [],
      },
    });

    // Inline adapter badge present with required attributes and NO native <title>
    const badgeMatch = svg.match(/<g[^>]*class="rack-adapter-badge"[^>]*>([\s\S]*?)<\/g>/);
    expect(badgeMatch).not.toBeNull();
    const badgeFull = badgeMatch?.[0] ?? "";
    expect(badgeFull).toContain('data-adapter-end="from"');
    expect(badgeFull).toContain('data-adapter-from="usb-c"');
    expect(badgeFull).toContain('data-adapter-to="hdmi"');
    expect(badgeFull).toContain("Adapter: USB-C HDMI Dongle (usb-c \u2192 hdmi) (18 Gbps)");
    expect(badgeFull).not.toContain("<title>");
    expect(badgeFull).toContain("var(--rack-adapter-bg)");
    expect(badgeFull).toContain("var(--rack-adapter-stroke)");
    expect(badgeFull).toContain("var(--rack-adapter-text)");

    // Cable & port tooltips include adapter info with Unicode arrow
    expect(svg).toContain(
      "Dock Display \u2022 max 15m \u2022 Adapter: USB-C HDMI Dongle (usb-c \u2192 hdmi) (18 Gbps)",
    );
    expect(svg).toContain(
      "USB-C Dock \u2014 usbc1 (USB-C, front) \u2022 10 Gbps \u2022 Connected: c-hdmi-adp (Dock Display) \u2192 1U KVM:hdmi1 \u2022 Adapter: USB-C HDMI Dongle (usb-c \u2192 hdmi) (18 Gbps)",
    );

    // Theme tokens achieve >= 4.5:1 WCAG contrast in both dark and light modes
    for (const mode of ["light", "dark"] as const) {
      const theme = THEME_PALETTE[mode];
      expect(
        wcagContrast(theme.adapterText, theme.adapterBg),
        `${mode} adapter text vs bg`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("renders U-position labels in a dedicated badge group above cable-management and below hit-targets/diagnostics across views and rack widths", () => {
    for (const widthMm of [600, 800] as const) {
      const rack: RackSpec = {
        ...SAMPLE_RACK,
        widthMm,
        hardware: [
          ...SAMPLE_RACK.hardware,
          { id: "vduct-l", kind: "vertical-duct", face: "both", side: "left", label: "L-Duct" },
        ],
      };
      const ports = resolvePorts(rack);

      for (const view of ["front", "rear", "side-by-side"] as const) {
        for (const hiddenLayers of [[], ["cable-management"]] as SvgLayerName[][]) {
          const svg = composeRackSvg(rack, ports, {
            view,
            routeResult: FIXTURE_ROUTE_RESULT,
            hiddenLayers,
          });

          const uLabelsIdx = svg.indexOf('data-role="u-labels"');
          const cableMgmtIdx = svg.indexOf('data-layer="cable-management"');
          const railsCmaIdx = svg.indexOf('data-layer="rails-cma"');
          const accessoriesIdx = svg.indexOf('data-layer="accessories"');
          const hitTargetsIdx = svg.indexOf('data-layer="port-hit-targets"');
          const diagnosticsIdx = svg.indexOf('data-layer="diagnostics"');

          expect(uLabelsIdx, `${widthMm}mm ${view} missing u-labels`).toBeGreaterThan(-1);
          expect(uLabelsIdx, `${widthMm}mm ${view} after cable-management`).toBeGreaterThan(
            cableMgmtIdx,
          );
          expect(uLabelsIdx, `${widthMm}mm ${view} after rails-cma`).toBeGreaterThan(railsCmaIdx);
          expect(uLabelsIdx, `${widthMm}mm ${view} after accessories`).toBeGreaterThan(
            accessoriesIdx,
          );
          expect(uLabelsIdx, `${widthMm}mm ${view} before port-hit-targets`).toBeLessThan(
            hitTargetsIdx,
          );
          expect(uLabelsIdx, `${widthMm}mm ${view} before diagnostics`).toBeLessThan(
            diagnosticsIdx,
          );

          const uLabelsMatch = svg.match(
            /<g[^>]*class="rack-u-labels"[^>]*data-role="u-labels"[^>]*>([\s\S]*?)<\/g>(?=<g data-layer=)/,
          );
          expect(uLabelsMatch, `${widthMm}mm ${view} u-labels group structure`).not.toBeNull();
          const uLabelsMarkup = uLabelsMatch?.[0] ?? "";
          expect(uLabelsMarkup).not.toContain('display="none"');
          expect(uLabelsMarkup).toContain("var(--rack-u-badge-bg,");
          expect(uLabelsMarkup).toContain("var(--rack-u-badge-border,");
          expect(uLabelsMarkup).toContain("var(--rack-u-badge-text,");

          const expectedFaceCount = view === "side-by-side" ? 2 : 1;
          const badgeRects = uLabelsMarkup.match(/<rect /g) ?? [];
          expect(badgeRects.length).toBe(rack.uTotal * expectedFaceCount);
        }
      }
    }
  });
});

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const channels = [0, 2, 4].map((offset) => {
    const srgb = Number.parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function wcagContrast(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

function rgbToHueDeg(hex: string): number {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (delta === 0) {
    return 0;
  }
  let h = 0;
  if (max === r) {
    h = ((g - b) / delta) % 6;
  } else if (max === g) {
    h = (b - r) / delta + 2;
  } else {
    h = (r - g) / delta + 4;
  }
  return (h * 60 + 360) % 360;
}

describe("even-Lab theme palette contrast & hue distinctness", () => {
  it("achieves >= 4.5:1 WCAG 2.1 contrast for all 30 cable types in both dark and light themes", () => {
    expect(CABLE_TYPES).toHaveLength(30);
    for (const mode of ["light", "dark"] as const) {
      const theme = THEME_PALETTE[mode];
      for (const cableType of CABLE_TYPES) {
        const cableHex = theme.cables[cableType];
        expect(cableHex, `${mode} missing ${cableType}`).toMatch(/^#[0-9a-f]{6}$/i);
        expect(
          wcagContrast(cableHex, theme.bg),
          `${mode} ${cableType} vs bg`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          wcagContrast(cableHex, theme.frame),
          `${mode} ${cableType} vs frame`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          wcagContrast(cableHex, theme.hwFill),
          `${mode} ${cableType} vs brush/hw`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      // Verify CABLE_DEFAULTS defaultColor stays aligned with the light even-Lab palette
      for (const cableType of CABLE_TYPES) {
        expect(CABLE_DEFAULTS[cableType].defaultColor).toBe(THEME_PALETTE.light.cables[cableType]);
      }
    }
  });

  it("achieves >= 4.5:1 WCAG 2.1 contrast for passthrough portal badge text, fill, and brush panel in both themes", () => {
    for (const mode of ["light", "dark"] as const) {
      const theme = THEME_PALETTE[mode];
      expect(
        wcagContrast(theme.portalText, theme.portalBg),
        `${mode} portal text vs portal bg`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        wcagContrast(theme.portalBg, theme.hwFill),
        `${mode} portal bg vs brush/hw fill`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        wcagContrast(theme.hwText, theme.hwFill),
        `${mode} hw label vs hw fill`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("achieves >= 4.5:1 WCAG 2.1 contrast for U-position badge text and >= 3:1 border separation in dark and light themes", () => {
    for (const mode of ["light", "dark"] as const) {
      const theme = THEME_PALETTE[mode];
      expect(
        wcagContrast(theme.uBadgeText, theme.uBadgeBg),
        `${mode} u-badge text vs u-badge bg`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        wcagContrast(theme.uBadgeBorder, theme.channelBg),
        `${mode} u-badge border vs channelBg (cable-mgmt OFF)`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        wcagContrast(theme.uBadgeBorder, theme.hwFill),
        `${mode} u-badge border vs hwFill (cable-mgmt ON)`,
      ).toBeGreaterThanOrEqual(3.0);
    }
  });

  it("assigns distinct evenly distributed hues across all 30 cable types", () => {
    for (const mode of ["light", "dark"] as const) {
      const hues = CABLE_TYPES.map((t) => rgbToHueDeg(THEME_PALETTE[mode].cables[t])).sort(
        (a, b) => a - b,
      );
      for (let i = 0; i < hues.length; i++) {
        const curr = hues[i] ?? 0;
        const next = i === hues.length - 1 ? (hues[0] ?? 0) + 360 : (hues[i + 1] ?? 0);
        const gap = next - curr;
        expect(gap, `${mode} hue gap at index ${i}`).toBeGreaterThanOrEqual(5);
      }
    }
  });
});

describe("Server drive bay rendering", () => {
  it('renders 10x 2.5" front bays on a 1U server without overlapping front ports or device title', () => {
    const rack: RackSpec = {
      name: "1U NVMe Rack",
      uTotal: 4,
      widthMm: 800,
      devices: [
        {
          id: "srv-app",
          name: "App Server 01 (1U)",
          slug: "generic-server-1u",
          uStart: 3,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
          driveBays: {
            formFactor: "2.5",
            count: 10,
            media: "nvme",
            slots: [
              { bay: 1, capacity: "3.84TB" },
              { bay: 9, populated: false },
              { bay: 10, media: "empty" },
            ],
          },
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "side-by-side" });

    // Exactly 10 rendered bay groups on front face
    const bayMatches = [
      ...svg.matchAll(
        /<g[^>]*data-drive-bay="([^"]+)"[^>]*data-form-factor="([^"]+)"[^>]*data-populated="([^"]+)"[^>]*data-tooltip="([^"]+)"/g,
      ),
    ];
    expect(bayMatches.length).toBe(10);
    expect(bayMatches.every((m) => m[2] === "2.5")).toBe(true);

    // Populated vs empty state
    const populatedFlags = bayMatches.map((m) => m[3]);
    expect(populatedFlags.slice(0, 8).every((v) => v === "true")).toBe(true);
    expect(populatedFlags[8]).toBe("false");
    expect(populatedFlags[9]).toBe("false");

    // Unicode typography in tooltips (em-dash / en-dash, no raw ASCII --)
    const tip1 = bayMatches[0]?.[4] ?? "";
    const tip9 = bayMatches[8]?.[4] ?? "";
    expect(tip1).toContain("App Server 01 (1U) \u2014 Bay 1");
    expect(tip1).toContain("NVMe \u2013 3.84TB");
    expect(tip1).toContain("front");
    expect(tip1).not.toContain(" -- ");
    expect(tip9).toContain("App Server 01 (1U) \u2014 Bay 9");
    expect(tip9).toContain("Empty, front");

    // Verify 2x5 physical layout, realistic 2.5" SFF sizing (~70-76mm x 16-19mm), and zero port overlap
    const bayRects = [
      ...svg.matchAll(
        /<g[^>]*data-drive-bay="[^"]+"[^>]*>[\s\S]*?<rect[^>]*x="([\d.]+)"[^>]*y="([\d.]+)"[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/g,
      ),
    ];
    expect(bayRects.length).toBe(10);

    const uniqueRows = new Set(bayRects.map((m) => Number(m[2]).toFixed(1)));
    const uniqueCols = new Set(bayRects.map((m) => Number(m[1]).toFixed(1)));
    expect(uniqueRows.size).toBe(2);
    expect(uniqueCols.size).toBe(5);

    const vgaPort = ports.get("srv-app:vga-front");
    const usbPort = ports.get("srv-app:usb-front");
    expect(vgaPort).toBeDefined();
    expect(usbPort).toBeDefined();
    if (vgaPort && usbPort) {
      const vgaHit = getPortEffectiveDimensions(vgaPort.connector ?? "vga", vgaPort.rotationDeg);
      const usbHit = getPortEffectiveDimensions(usbPort.connector ?? "usb-a", usbPort.rotationDeg);
      const frontLeftEdge = Math.min(
        vgaPort.xMm - vgaHit.widthMm / 2,
        usbPort.xMm - usbHit.widthMm / 2,
      );
      // Side-grouped vertically on right edge of clear opening
      expect(Math.abs(vgaPort.xMm - usbPort.xMm)).toBeLessThanOrEqual(4);
      expect(Math.abs(vgaPort.yMm - usbPort.yMm)).toBeGreaterThanOrEqual(12);

      // 1U device at uStart=3 in 4U rack has yTop = 44.45, yBottom = 88.9
      for (const m of bayRects) {
        const bx = Number(m[1]);
        const by = Number(m[2]);
        const bw = Number(m[3]);
        const bh = Number(m[4]);
        expect(bw).toBeGreaterThanOrEqual(70);
        expect(bw).toBeLessThanOrEqual(76);
        expect(bh).toBeGreaterThanOrEqual(16);
        expect(bh).toBeLessThanOrEqual(19);
        expect(bx + bw).toBeLessThanOrEqual(frontLeftEdge);
        expect(by).toBeGreaterThanOrEqual(44.45);
        expect(by + bh).toBeLessThanOrEqual(44.45 * 2);
      }
    }
  });

  it('resolves realistic auto-grid layouts for 2.5" SFF and 3.5" LFF bays and honors overrides', () => {
    expect(resolveDriveBayGrid({ formFactor: "2.5", count: 10 }, 1)).toEqual({
      rows: 2,
      cols: 5,
      orientation: "horizontal",
    });
    expect(resolveDriveBayGrid({ formFactor: "2.5", count: 8 }, 1)).toEqual({
      rows: 2,
      cols: 4,
      orientation: "horizontal",
    });
    expect(resolveDriveBayGrid({ formFactor: "2.5", count: 6 }, 1)).toEqual({
      rows: 2,
      cols: 3,
      orientation: "horizontal",
    });
    expect(resolveDriveBayGrid({ formFactor: "2.5", count: 5 }, 1)).toEqual({
      rows: 1,
      cols: 5,
      orientation: "horizontal",
    });
    expect(resolveDriveBayGrid({ formFactor: "2.5", count: 24 }, 2)).toEqual({
      rows: 1,
      cols: 24,
      orientation: "vertical",
    });
    expect(resolveDriveBayGrid({ formFactor: "3.5", count: 4 }, 1)).toEqual({
      rows: 1,
      cols: 4,
      orientation: "horizontal",
    });
    expect(resolveDriveBayGrid({ formFactor: "3.5", count: 12 }, 2)).toEqual({
      rows: 3,
      cols: 4,
      orientation: "horizontal",
    });
    expect(resolveDriveBayGrid({ formFactor: "3.5", count: 16 }, 3)).toEqual({
      rows: 4,
      cols: 4,
      orientation: "horizontal",
    });
    // Explicit user overrides
    expect(
      resolveDriveBayGrid(
        { formFactor: "2.5", count: 8, rows: 1, cols: 8, orientation: "horizontal" },
        1,
      ),
    ).toEqual({
      rows: 1,
      cols: 8,
      orientation: "horizontal",
    });
  });

  it('renders 4x 3.5" on 1U and 12x 3.5" (3x4) + 24x 2.5" vertical on 2U servers at realistic physical scale', () => {
    const rack: RackSpec = {
      name: "Mixed Storage Rack",
      uTotal: 6,
      widthMm: 800,
      devices: [
        {
          id: "srv-1u-lff",
          name: "1U LFF Server",
          slug: "generic-server-1u",
          uStart: 6,
          uHeight: 1,
          face: "front",
          driveBays: {
            formFactor: "3.5",
            count: 4,
            media: "sata",
          },
        },
        {
          id: "srv-2u-lff",
          name: "2U Storage Server",
          slug: "generic-server-2u",
          uStart: 4,
          uHeight: 2,
          face: "front",
          driveBays: {
            formFactor: "3.5",
            count: 12,
            rows: 3,
            cols: 4,
            media: "hdd",
            slots: [{ bay: 12, populated: false }],
          },
        },
        {
          id: "srv-2u-sff",
          name: "2U All-Flash",
          slug: "generic-server-2u",
          uStart: 1,
          uHeight: 2,
          face: "front",
          driveBays: {
            formFactor: "2.5",
            count: 24,
            orientation: "vertical",
            media: "ssd",
          },
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "front" });

    const rectsFor = (prefix: string): Array<{ x: number; y: number; w: number; h: number }> =>
      [
        ...svg.matchAll(
          new RegExp(
            `<g[^>]*data-drive-bay="rd-${prefix}_bay_\\d+"[^>]*>[\\s\\S]*?<rect[^>]*x="([\\d.]+)"[^>]*y="([\\d.]+)"[^>]*width="([\\d.]+)"[^>]*height="([\\d.]+)"`,
            "g",
          ),
        ),
      ].map((m) => ({
        x: Number(m[1]),
        y: Number(m[2]),
        w: Number(m[3]),
        h: Number(m[4]),
      }));

    const lff1u = rectsFor("srv-1u-lff");
    const lff2u = rectsFor("srv-2u-lff");
    const sff2u = rectsFor("srv-2u-sff");

    expect(lff1u.length).toBe(4);
    expect(lff2u.length).toBe(12);
    expect(sff2u.length).toBe(24);
    expect(svg).toContain('data-form-factor="3.5"');
    expect(svg).toContain('data-form-factor="2.5"');
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("Infinity");

    // 12x 3.5" on 2U: 3x4 horizontal, ~100-106mm x 25-28mm
    expect(new Set(lff2u.map((r) => r.y.toFixed(1))).size).toBe(3);
    expect(new Set(lff2u.map((r) => r.x.toFixed(1))).size).toBe(4);
    for (const r of lff2u) {
      expect(r.w).toBeGreaterThanOrEqual(100);
      expect(r.w).toBeLessThanOrEqual(106);
      expect(r.h).toBeGreaterThanOrEqual(25);
      expect(r.h).toBeLessThanOrEqual(28);
    }

    // 24x 2.5" on 2U: 1x24 vertical, ~16-18.5mm x 70-76mm
    expect(new Set(sff2u.map((r) => r.y.toFixed(1))).size).toBe(1);
    expect(new Set(sff2u.map((r) => r.x.toFixed(1))).size).toBe(24);
    for (const r of sff2u) {
      expect(r.w).toBeGreaterThanOrEqual(16);
      expect(r.w).toBeLessThanOrEqual(18.5);
      expect(r.h).toBeGreaterThanOrEqual(70);
      expect(r.h).toBeLessThanOrEqual(76);
    }
  });

  it("renders optional rear drive bays on the rear face only without stretching few bays", () => {
    const rack: RackSpec = {
      name: "Rear Boot Bay Server",
      uTotal: 4,
      widthMm: 800,
      devices: [
        {
          id: "srv-rear-bays",
          name: "Compute Node",
          uStart: 2,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
          driveBays: {
            formFactor: "2.5",
            count: 2,
            face: "rear",
            media: "ssd",
          },
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const frontSvg = composeRackSvg(rack, ports, { view: "front" });
    const rearSvg = composeRackSvg(rack, ports, { view: "rear" });

    expect(frontSvg).not.toContain("data-drive-bay=");
    const rearBayRects = [
      ...rearSvg.matchAll(
        /<g[^>]*data-drive-bay="[^"]+"[^>]*>[\s\S]*?<rect[^>]*x="([\d.]+)"[^>]*y="([\d.]+)"[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/g,
      ),
    ];
    expect(rearBayRects.length).toBe(2);
    for (const m of rearBayRects) {
      const bw = Number(m[3]);
      const bh = Number(m[4]);
      expect(bw).toBeGreaterThanOrEqual(70);
      expect(bw).toBeLessThanOrEqual(76);
      expect(bh).toBeGreaterThanOrEqual(16);
      expect(bh).toBeLessThanOrEqual(19);
    }
    expect(rearSvg).toContain("rear");
  });

  it("has zero drive-bay/port overlaps across all built-in server presets and docs rack examples", async () => {
    const readDocFile = async (repoRelativePath: string): Promise<string> => {
      const fsModuleId = "node:fs";
      const fsMod = (await import(fsModuleId)) as {
        readFileSync: (filePath: string, encoding: string) => string;
      };
      return fsMod.readFileSync(repoRelativePath, "utf8");
    };
    const assertNoBayPortOverlap = (rack: RackSpec, contextLabel: string): void => {
      const ports = resolvePorts(rack);
      const svg = composeRackSvg(rack, ports, { view: "front" });
      for (const dev of rack.devices) {
        const bayRects = [
          ...svg.matchAll(
            new RegExp(
              `<g[^>]*data-drive-bay="rd-${sanitizeSvgId(dev.id).replace(/^rd-/, "")}_bay_\\d+"[^>]*>[\\s\\S]*?<rect[^>]*x="([\\d.]+)"[^>]*y="([\\d.]+)"[^>]*width="([\\d.]+)"[^>]*height="([\\d.]+)"`,
              "g",
            ),
          ),
        ].map((m) => ({
          x1: Number(m[1]),
          y1: Number(m[2]),
          x2: Number(m[1]) + Number(m[3]),
          y2: Number(m[2]) + Number(m[4]),
        }));
        if (bayRects.length === 0) {
          continue;
        }
        const devFrontPorts = [...ports.values()].filter(
          (p) => p.deviceId === dev.id && p.face === "front",
        );
        for (const bay of bayRects) {
          for (const port of devFrontPorts) {
            const hit = getPortEffectiveDimensions(port.connector ?? "rj45", port.rotationDeg);
            const px1 = port.xMm - hit.widthMm / 2;
            const py1 = port.yMm - hit.heightMm / 2;
            const px2 = port.xMm + hit.widthMm / 2;
            const py2 = port.yMm + hit.heightMm / 2;
            const overlaps = bay.x1 < px2 && bay.x2 > px1 && bay.y1 < py2 && bay.y2 > py1;
            expect(overlaps, `${contextLabel} ${dev.id} bay overlaps port ${port.portId}`).toBe(
              false,
            );
          }
        }
      }
    };

    // Built-in server presets
    const serverBuiltins = BUILTIN_DEVICES.filter((d) => d.metadata.driveBays !== undefined);
    expect(serverBuiltins.length).toBeGreaterThanOrEqual(2);
    for (const entry of serverBuiltins) {
      assertNoBayPortOverlap(
        {
          name: `Builtin ${entry.metadata.slug}`,
          uTotal: Math.max(4, entry.metadata.uHeight + 1),
          widthMm: 800,
          devices: [
            {
              id: "srv",
              slug: entry.metadata.slug,
              uStart: 1,
              uHeight: entry.metadata.uHeight,
              face: "front",
            },
          ],
          hardware: [],
          cables: [],
        },
        entry.metadata.slug,
      );
    }

    // Docs YAML examples
    for (const relDoc of ["docs/index.md", "docs/examples.md", "docs/diagnostics.md"]) {
      const md = await readDocFile(relDoc);
      const blocks = [...md.matchAll(/```rack\n([\s\S]*?)```/g)];
      expect(blocks.length, `${relDoc} rack blocks`).toBeGreaterThan(0);
      for (const [idx, match] of blocks.entries()) {
        // Wave 2B bumps docs/*.md blocks to schemaVersion "2.0.0"
        const rawBlock = (match[1] ?? "").replace(
          'schemaVersion: "1.1.0"',
          'schemaVersion: "2.0.0"',
        );
        const parsed = parseRackYaml(rawBlock);
        expect(parsed.ok, `${relDoc} block #${idx + 1}`).toBe(true);
        if (parsed.ok && parsed.spec) {
          assertNoBayPortOverlap(parsed.spec, `${relDoc}#${idx + 1}`);
        }
      }
    }
  });
});

describe("Hybrid label readability (rotated duct labels & hover-fade device Labels overlay)", () => {
  it("rotates vertical-duct and pdu-0u labels 90 degrees clear of left U-position badges across 600mm and 800mm racks", () => {
    for (const widthMm of [600, 800] as const) {
      const rack: RackSpec = {
        name: "Duct Label Geometry",
        uTotal: 8,
        widthMm,
        devices: [
          {
            id: "sw-1",
            name: "Edge Switch",
            slug: "generic-switch-24p-poe",
            uStart: 8,
            uHeight: 1,
            face: "front",
          },
        ],
        hardware: [
          {
            id: "duct-left",
            kind: "vertical-duct",
            face: "both",
            side: "left",
            label: "Undersized Duct",
          },
          {
            id: "pdu-right",
            kind: "pdu-0u",
            face: "rear",
            side: "right",
            label: "0U Rear PDU",
          },
        ],
        cables: [],
      };

      const ports = resolvePorts(rack);
      const svg = composeRackSvg(rack, ports, { view: "side-by-side" });

      // Extract U-badge left edge from u-labels group
      const uBadgeMatch = svg.match(
        /<g[^>]*data-u-labels-face="front"[^>]*><rect[^>]*\bx="([\d.]+)"[^>]*\bwidth="([\d.]+)"/,
      );
      expect(uBadgeMatch, `${widthMm}mm U-badge rect`).not.toBeNull();
      const badgeLeftX = Number(uBadgeMatch?.[1]);

      // Extract left vertical duct text transform & position
      const leftDuctMatch = svg.match(
        /<g id="rd-[0-9a-f]{8}_duct-left_front"[^>]*data-hw-kind="vertical-duct"[^>]*>[\s\S]*?<text([^>]*)>([^<]+)<\/text>/,
      );
      expect(leftDuctMatch, `${widthMm}mm left duct text`).not.toBeNull();
      const leftAttrs = leftDuctMatch?.[1] ?? "";
      expect(leftAttrs).toMatch(/transform="rotate\(-90,\s*[\d.]+,\s*[\d.]+\)"/);

      const leftCx = Number(leftAttrs.match(/\bx="([\d.]+)"/)?.[1]);
      const leftFontSize = Number(leftAttrs.match(/font-size="([\d.]+)"/)?.[1]);
      // Rotated text horizontal half-extent is ~fontSize / 2; must not overlap U-badge [badgeLeftX, ...]
      expect(leftCx + leftFontSize / 2, `${widthMm}mm left duct label clears U-badge`).toBeLessThan(
        badgeLeftX,
      );

      // Extract right 0U PDU text transform
      const rightPduMatch = svg.match(
        /<g id="rd-[0-9a-f]{8}_pdu-right_rear" data-hw-kind="pdu-0u"[^>]*>[\s\S]*?<text([^>]*)>([^<]+)<\/text>/,
      );
      expect(rightPduMatch, `${widthMm}mm right pdu-0u text`).not.toBeNull();
      const rightAttrs = rightPduMatch?.[1] ?? "";
      expect(rightAttrs).toMatch(/transform="rotate\(-90,\s*[\d.]+,\s*[\d.]+\)"/);
      expect(rightDuctOrPduText(rightPduMatch?.[2])).toBe("0U Rear PDU");
    }
  });

  it("renders device titles in a dedicated pointer-events=none labels layer with pill rect, text, and data-label-for linkage", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    const svg = composeRackSvg(SAMPLE_RACK, ports, { view: "side-by-side" });

    const labelsLayerMatch = svg.match(
      /<g[^>]*class="rack-layer-labels"[^>]*data-layer="labels"[^>]*>([\s\S]*?)<\/g>(?=<g class="rack-u-labels"|<g data-layer=)/,
    );
    expect(labelsLayerMatch).not.toBeNull();
    const labelsLayerTag = labelsLayerMatch?.[0] ?? "";
    expect(labelsLayerTag).toContain('pointer-events="none"');
    expect(labelsLayerTag).toContain('data-label-for="rd-sw-1_front"');
    expect(labelsLayerTag).toContain('data-label-for="rd-srv-1_front"');
    expect(labelsLayerTag).toContain('data-label-for="rd-pdu-1_rear"');
    expect(labelsLayerTag).toContain('fill="var(--rack-label-bg');
    expect(labelsLayerTag).toContain('fill="var(--rack-label-text');
    expect(labelsLayerTag).toContain("App Server 1U");

    // Labels layer appears after device layers (front/rear)
    expect(svg.indexOf('data-layer="labels"')).toBeGreaterThan(svg.indexOf('data-layer="rear"'));

    // Device label pills achieve >= 4.5:1 WCAG contrast in both light and dark themes
    for (const mode of ["light", "dark"] as const) {
      const theme = THEME_PALETTE[mode];
      expect(
        wcagContrast(theme.labelText, theme.labelBg),
        `${mode} label pill text vs bg`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("hides the labels layer when layers: { labels: false } is passed", () => {
    const ports = resolvePorts(SAMPLE_RACK);
    const svg = composeRackSvg(SAMPLE_RACK, ports, {
      view: "front",
      layers: { labels: false },
    });

    expect(svg).toMatch(
      /<g[^>]*class="rack-layer-labels"[^>]*data-layer="labels"[^>]*display="none"/,
    );
  });

  it("truncates long vertical-duct labels cleanly on short racks without vertical overflow", () => {
    const shortRack: RackSpec = {
      name: "Short 1U Rack",
      uTotal: 1,
      widthMm: 600,
      devices: [],
      hardware: [
        {
          id: "vduct-short",
          kind: "vertical-duct",
          face: "front",
          side: "left",
          label: "Very Long Undersized Vertical Cable Duct Label",
        },
      ],
      cables: [],
    };
    const svg = composeRackSvg(shortRack, new Map(), { view: "front" });
    const match = svg.match(
      /<g id="rd-[0-9a-f]{8}_vduct-short_front"[^>]*data-hw-kind="vertical-duct"[^>]*>[\s\S]*?<text([^>]*)>([^<]+)<\/text>/,
    );
    expect(match).not.toBeNull();
    expect(match?.[1] ?? "").toMatch(/transform="rotate\(-90,\s*[\d.]+,\s*[\d.]+\)"/);
    expect((match?.[2] ?? "").length).toBeLessThan(15);
    expect(match?.[2] ?? "").toContain("\u2026");
  });
});

function rightDuctOrPduText(raw: string | undefined): string {
  return (raw ?? "").trim();
}

describe("Passthrough & cable-management architectural styling and hover-fade labels", () => {
  const MGMT_RACK: RackSpec = {
    name: "Cable Management Styling",
    uTotal: 6,
    widthMm: 800,
    devices: [
      {
        id: "sw-1",
        name: "Core Switch",
        slug: "generic-switch-24p-poe",
        uStart: 6,
        uHeight: 1,
        face: "front",
      },
      {
        id: "srv-1",
        name: "Compute Node",
        slug: "generic-server-1u",
        uStart: 2,
        uHeight: 1,
        face: "front",
        isFullDepth: true,
      },
    ],
    hardware: [
      {
        id: "brush-5",
        kind: "brush-passthrough",
        face: "both",
        uStart: 5,
        uHeight: 1,
        label: "1U Brush Pass",
      },
      {
        id: "fduct-4",
        kind: "finger-duct",
        face: "front",
        uStart: 4,
        uHeight: 1,
        label: "1U Finger Duct",
      },
      {
        id: "dring-3",
        kind: "d-ring",
        face: "front",
        uStart: 3,
        uHeight: 1,
        label: "1U D-Ring Bar",
      },
      {
        id: "vduct-l",
        kind: "vertical-duct",
        face: "both",
        side: "left",
        label: "Left Duct",
      },
      {
        id: "vduct-r",
        kind: "vertical-duct",
        face: "front",
        side: "right",
        label: "Right Duct",
      },
    ],
    cables: [],
  };

  it("renders distinct minimal architectural SVG geometry with zero native <title> for all 4 management kinds", () => {
    const ports = resolvePorts(MGMT_RACK);
    const svg = composeRackSvg(MGMT_RACK, ports, { view: "side-by-side" });

    // Low-contrast theme tokens emitted for both light and dark (slate) themes
    for (const token of ["--rack-hw-recess", "--rack-hw-detail", "--rack-hw-detail-subtle"]) {
      expect(svg).toContain(token);
    }
    for (const mode of ["light", "dark"] as const) {
      const theme = THEME_PALETTE[mode];
      expect(theme.hwRecess).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.hwDetail).toMatch(/^#[0-9a-f]{6}$/i);
      expect(theme.hwDetailSubtle).toMatch(/^#[0-9a-f]{6}$/i);
    }

    // 1. brush-passthrough: bezel, recessed aperture, single compact bristles <path>, center split line
    const brushGroup =
      svg.match(
        /<g id="rd-[0-9a-f]{8}_brush-5_front"[^>]*data-hw-kind="brush-passthrough"[^>]*>([\s\S]*?)<\/g>/,
      )?.[0] ?? "";
    expect(brushGroup).toContain('class="rack-hw rack-hw-brush-passthrough"');
    expect(brushGroup).toContain('class="rack-brush-aperture"');
    expect(brushGroup).toContain('class="rack-brush-bristles"');
    expect(brushGroup).toContain('class="rack-brush-split"');
    expect(brushGroup).toContain('data-hw-key="rd-brush-5_front"');
    expect(brushGroup).toContain("data-tooltip=");
    expect(brushGroup).toContain("aria-label=");
    expect(brushGroup).not.toContain("<title>");
    expect(brushGroup).not.toContain("<text");
    // Compact single <path> for bristles, not hundreds of individual <line> elements
    expect((brushGroup.match(/<path /g) ?? []).length).toBe(1);
    expect((brushGroup.match(/<line /g) ?? []).length).toBe(1);

    // 2. finger-duct: body, recessed trough, single compact comb/finger slot <path>
    const fingerGroup =
      svg.match(
        /<g id="rd-[0-9a-f]{8}_fduct-4_front"[^>]*data-hw-kind="finger-duct"[^>]*>([\s\S]*?)<\/g>/,
      )?.[0] ?? "";
    expect(fingerGroup).toContain('class="rack-hw rack-hw-finger-duct"');
    expect(fingerGroup).toContain('class="rack-finger-duct-trough"');
    expect(fingerGroup).toContain('class="rack-finger-duct-comb"');
    expect(fingerGroup).toContain('data-hw-key="rd-fduct-4_front"');
    expect(fingerGroup).toContain("data-tooltip=");
    expect(fingerGroup).not.toContain("<title>");
    expect(fingerGroup).not.toContain("<text");
    expect((fingerGroup.match(/<path /g) ?? []).length).toBe(1);

    // 3. d-ring: slim mounting bar + ears + single compact open D-ring wire loops <path>
    const dRingGroup =
      svg.match(
        /<g id="rd-[0-9a-f]{8}_dring-3_front"[^>]*data-hw-kind="d-ring"[^>]*>([\s\S]*?)<\/g>/,
      )?.[0] ?? "";
    expect(dRingGroup).toContain('class="rack-hw rack-hw-d-ring"');
    expect(dRingGroup).toContain('class="rack-d-ring-bar"');
    expect(dRingGroup).toContain('class="rack-d-ring-loops"');
    expect(dRingGroup).toContain('fill="none"');
    expect(dRingGroup).toContain('data-hw-key="rd-dring-3_front"');
    expect(dRingGroup).toContain("data-tooltip=");
    expect(dRingGroup).not.toContain("<title>");
    expect(dRingGroup).not.toContain("<text");
    expect((dRingGroup.match(/<path /g) ?? []).length).toBe(1);

    // 4. vertical-duct: outer body, recessed channel, inner comb teeth on rack-facing edge, rotated label
    const vDuctGroup =
      svg.match(
        /<g id="rd-[0-9a-f]{8}_vduct-l_front"[^>]*data-hw-kind="vertical-duct"[^>]*>([\s\S]*?)<\/g>/,
      )?.[0] ?? "";
    expect(vDuctGroup).toContain('class="rack-hw rack-hw-vertical-duct"');
    expect(vDuctGroup).toContain('class="rack-vertical-duct-channel"');
    expect(vDuctGroup).toContain('class="rack-vertical-duct-comb"');
    expect(vDuctGroup).toContain("data-tooltip=");
    expect(vDuctGroup).not.toContain("<title>");
    expect(vDuctGroup).toContain("rotate(-90,");
    expect(vDuctGroup).toContain("Left Duct");
  });

  it("places passthrough labels in the hover-fade labels overlay with pointer-events=none and wires crossing cables & portals", () => {
    const ports = resolvePorts(MGMT_RACK);
    const routeResult: RouteResult = {
      segments: [
        {
          cableId: "c-pass",
          category: "data",
          face: "front",
          color: "#2e4fa2",
          odMm: 6,
          // Crosses U5 (brush-5: y=[44.45, 88.9]) and U4 (fduct-4: y=[88.9, 133.35])
          svgPathD: "M 220 22 L 220 66 L 340 66 L 340 110",
          portalMarkers: [
            {
              portalId: "brush-5",
              cableId: "c-pass",
              face: "front",
              xMm: 220,
              yMm: 66,
              targetFace: "rear",
              label: "Uplink",
            },
          ],
          label: "Uplink",
        },
      ],
      diagnostics: [],
      channelFills: [],
    };

    const svg = composeRackSvg(MGMT_RACK, ports, {
      view: "front",
      routeResult,
    });

    // CSS includes both .is-faded and .rack-label-faded opacity 0.06 rules for .rack-hw-label
    expect(svg).toContain(".rack-diagram .rack-hw-label.rack-label-faded");
    expect(svg).toContain("opacity: 0.06;");

    // Labels overlay contains passthrough pills with pointer-events="none" and data-label-for
    const labelsLayer =
      svg.match(
        /<g[^>]*class="rack-layer-labels"[^>]*data-layer="labels"[^>]*>([\s\S]*?)<\/g>(?=<g class="rack-u-labels"|<g data-layer=)/,
      )?.[0] ?? "";
    expect(labelsLayer).toContain('class="rack-device-label rack-hw-label"');
    expect(labelsLayer).toContain('data-label-for="rd-brush-5_front"');
    expect(labelsLayer).toContain('data-label-for="rd-fduct-4_front"');
    expect(labelsLayer).toContain('data-label-for="rd-dring-3_front"');
    expect(labelsLayer).toContain("1U Brush Pass");
    expect(labelsLayer).toContain("1U Finger Duct");
    expect(labelsLayer).toContain("1U D-Ring Bar");
    expect(labelsLayer).toContain('pointer-events="none"');

    // Portal marker carries data-label-target linking to brush-5_front
    expect(svg).toContain('data-label-target="rd-brush-5_front"');

    // Crossing cable carries data-crossed-labels for both brush-5_front and fduct-4_front
    expect(svg).toContain('data-crossed-labels="rd-brush-5_front rd-fduct-4_front"');

    // Hiding labels hides passthrough labels alongside device labels
    const hiddenLabelsSvg = composeRackSvg(MGMT_RACK, ports, {
      view: "front",
      layers: { labels: false },
    });
    expect(hiddenLabelsSvg).toMatch(
      /<g[^>]*class="rack-layer-labels"[^>]*data-layer="labels"[^>]*display="none"/,
    );

    // Hiding cable-management hides both the cable-management layer and passthrough label pills
    const hiddenMgmtSvg = composeRackSvg(MGMT_RACK, ports, {
      view: "front",
      layers: { "cable-management": false },
    });
    expect(hiddenMgmtSvg).toContain('data-layer="cable-management" display="none"');
    expect(hiddenMgmtSvg).toMatch(
      /<g[^>]*class="rack-device-label rack-hw-label"[^>]*display="none"/,
    );
  });
});

describe("Wave 2A: 25G-400G, DC, coax glyphs, direction tooltips, bay roles & device power tooltips", () => {
  it("renders distinct SVG connector glyphs and explicit hit boxes for all 9 new connectors", () => {
    const newConnectors = [
      "sfp28",
      "qsfp+",
      "qsfp28",
      "qsfp-dd",
      "usp-rps",
      "dc-barrel",
      "dc-terminal",
      "sma",
      "bnc",
    ] as const;

    expect(getPortEffectiveDimensions("sfp28")).toMatchObject({ widthMm: 14.0, heightMm: 9.0 });
    expect(getPortEffectiveDimensions("qsfp+")).toMatchObject({ widthMm: 18.4, heightMm: 8.5 });
    expect(getPortEffectiveDimensions("qsfp28")).toMatchObject({ widthMm: 18.4, heightMm: 8.5 });
    expect(getPortEffectiveDimensions("qsfp-dd")).toMatchObject({ widthMm: 18.4, heightMm: 9.0 });
    expect(getPortEffectiveDimensions("usp-rps")).toMatchObject({ widthMm: 24.0, heightMm: 12.0 });
    expect(getPortEffectiveDimensions("dc-barrel")).toMatchObject({
      widthMm: 11.0,
      heightMm: 11.0,
    });
    expect(getPortEffectiveDimensions("dc-terminal")).toMatchObject({
      widthMm: 16.0,
      heightMm: 12.0,
    });
    expect(getPortEffectiveDimensions("sma")).toMatchObject({ widthMm: 9.5, heightMm: 9.5 });
    expect(getPortEffectiveDimensions("bnc")).toMatchObject({ widthMm: 14.5, heightMm: 14.5 });

    const rack: RackSpec = {
      name: "New Connectors Rack",
      uTotal: 2,
      widthMm: 600,
      devices: [
        {
          id: "dev-conn",
          name: "Multi-Connector Node",
          uStart: 1,
          uHeight: 2,
          face: "front",
          ports: newConnectors.map((connector, idx) => ({
            portId: `p-${idx}`,
            face: "front",
            connector,
            dxMm: 30 + idx * 45,
            dyMm: 44,
          })),
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "front" });

    const extractGroup = (connector: string): string => {
      const escaped = connector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return (
        svg.match(new RegExp(`<g[^>]*data-connector="${escaped}"[^>]*>([\\s\\S]*?)</g>`))?.[1] ?? ""
      );
    };

    const sfp28Group = extractGroup("sfp28");
    expect(sfp28Group).toContain("<rect ");
    expect((sfp28Group.match(/<line /g) ?? []).length).toBeGreaterThanOrEqual(3);

    const qsfpPlusGroup = extractGroup("qsfp+");
    expect(qsfpPlusGroup).toContain("<rect ");
    expect(qsfpPlusGroup).toContain("<path ");

    const qsfp28Group = extractGroup("qsfp28");
    expect(qsfp28Group).toContain("<rect ");
    expect((qsfp28Group.match(/<line /g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(qsfp28Group).not.toEqual(qsfpPlusGroup);

    const qsfpDdGroup = extractGroup("qsfp-dd");
    expect(qsfpDdGroup).toContain('width="18.4"');
    expect(qsfpDdGroup).toContain("stroke-dasharray");

    const uspRpsGroup = extractGroup("usp-rps");
    expect(uspRpsGroup).toContain("<polygon ");
    expect((uspRpsGroup.match(/<circle /g) ?? []).length).toBeGreaterThanOrEqual(2);

    const dcBarrelGroup = extractGroup("dc-barrel");
    expect((dcBarrelGroup.match(/<circle /g) ?? []).length).toBeGreaterThanOrEqual(3);

    const dcTerminalGroup = extractGroup("dc-terminal");
    expect(dcTerminalGroup).toContain("<rect ");
    expect((dcTerminalGroup.match(/<circle /g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect((dcTerminalGroup.match(/<line /g) ?? []).length).toBeGreaterThanOrEqual(3);

    const smaGroup = extractGroup("sma");
    expect(smaGroup).toContain("<polygon ");
    expect((smaGroup.match(/<circle /g) ?? []).length).toBeGreaterThanOrEqual(2);

    const bncGroup = extractGroup("bnc");
    expect((bncGroup.match(/<circle /g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect((bncGroup.match(/<line /g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it("includes port.direction in formatPortTooltip when defined and omits it when undefined", () => {
    const basePort = {
      key: "pdu:in1",
      deviceId: "pdu",
      portId: "in1",
      connector: "c14" as const,
      face: "rear" as const,
      xMm: 100,
      yMm: 20,
      exitDir: "out" as const,
    };

    expect(formatPortTooltip({ deviceLabel: "Rear PDU", port: basePort })).toBe(
      "Rear PDU \u2014 in1 (IEC C14, rear)",
    );
    expect(
      formatPortTooltip({ deviceLabel: "Rear PDU", port: { ...basePort, direction: "input" } }),
    ).toBe("Rear PDU \u2014 in1 (IEC C14, rear, input)");
    expect(
      formatPortTooltip({ deviceLabel: "Rear PDU", port: { ...basePort, direction: "output" } }),
    ).toBe("Rear PDU \u2014 in1 (IEC C14, rear, output)");
    expect(
      formatPortTooltip({
        deviceLabel: "Core Switch",
        port: { ...basePort, connector: "qsfp28", face: "front", direction: "bidirectional" },
      }),
    ).toBe("Core Switch \u2014 in1 (QSFP28, front, bidirectional)");
  });

  it("renders module bay role visuals (psu, fan, storage, default interface) and hotSwappable HS badges", () => {
    const rack: RackSpec = {
      name: "Modular Chassis Rack",
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "chassis-1",
          name: "Modular Core",
          uStart: 2,
          uHeight: 2,
          face: "rear",
          moduleBays: [
            {
              id: "psu-1",
              widthMm: 80,
              heightMm: 36,
              bayKind: "psu",
              hotSwappable: true,
              dxMm: 10,
              dyMm: 8,
            },
            {
              id: "fan-1",
              widthMm: 80,
              heightMm: 36,
              bayKind: "fan",
              hotSwappable: true,
              dxMm: 100,
              dyMm: 8,
            },
            {
              id: "stor-1",
              widthMm: 80,
              heightMm: 36,
              bayKind: "storage",
              dxMm: 190,
              dyMm: 8,
            },
            {
              id: "iface-1",
              widthMm: 80,
              heightMm: 36,
              dxMm: 280,
              dyMm: 8,
            },
          ],
          modules: [
            {
              bay: "psu-1",
              name: "750W AC PSU",
              widthMm: 80,
              heightMm: 36,
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "rear" });

    // Installed PSU module with hotSwappable: true
    const psuGroup =
      svg.match(/<g[^>]*data-module="rd-chassis-1_psu-1"[^>]*>([\s\S]*?)<\/g>/)?.[0] ?? "";
    expect(psuGroup).toContain('data-bay-kind="psu"');
    expect(psuGroup).toContain('data-hot-swappable="true"');
    expect(psuGroup).toContain(">HS<");
    expect(psuGroup).toContain("PSU");
    expect(psuGroup).toContain("hot-swap");
    expect(psuGroup).toContain("<path ");

    // Empty fan bay with hotSwappable: true
    const fanGroup =
      svg.match(/<g[^>]*data-module-bay="rd-chassis-1_fan-1"[^>]*>([\s\S]*?)<\/g>/)?.[0] ?? "";
    expect(fanGroup).toContain('data-bay-kind="fan"');
    expect(fanGroup).toContain('data-hot-swappable="true"');
    expect(fanGroup).toContain(">HS<");
    expect(fanGroup).toContain("Fan");
    expect(fanGroup).toContain("hot-swap");
    expect(fanGroup).toContain("<circle ");

    // Empty storage bay without hotSwappable
    const storGroup =
      svg.match(/<g[^>]*data-module-bay="rd-chassis-1_stor-1"[^>]*>([\s\S]*?)<\/g>/)?.[0] ?? "";
    expect(storGroup).toContain('data-bay-kind="storage"');
    expect(storGroup).not.toContain("data-hot-swappable");
    expect(storGroup).not.toContain(">HS<");
    expect(storGroup).toContain("Storage");
    expect((storGroup.match(/<line /g) ?? []).length).toBeGreaterThanOrEqual(2);

    // Omitted bayKind defaults visually to "interface"
    const ifaceGroup =
      svg.match(/<g[^>]*data-module-bay="rd-chassis-1_iface-1"[^>]*>([\s\S]*?)<\/g>/)?.[0] ?? "";
    expect(ifaceGroup).toContain('data-bay-kind="interface"');
    expect(ifaceGroup).not.toContain("data-hot-swappable");
  });

  it("attaches DevicePowerSpec data-tooltip to chassis rect only when power metadata is defined (merging device.power over metadata.power)", () => {
    const rack: RackSpec = {
      name: "Power Tooltip Rack",
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "sw-powered",
          name: "Core Switch",
          slug: "custom-powered-switch",
          uStart: 4,
          uHeight: 1,
          face: "front",
          power: {
            maxPowerWatts: 650,
            poeBudgetWatts: 420,
            upsBatteryBackup: true,
          },
        },
        {
          id: "sw-plain",
          name: "Passive Panel",
          uStart: 2,
          uHeight: 1,
          face: "front",
        },
      ],
      hardware: [],
      cables: [],
    };

    const meta: DeviceMetadata = {
      slug: "custom-powered-switch",
      model: "Custom Powered Switch",
      uHeight: 1,
      isFullDepth: false,
      interfaces: [],
      power: {
        maxPowerWatts: 500,
        psuCount: 2,
        psuRedundant: true,
        psuHotSwap: true,
        heatDissipationBtuHr: 2218,
      },
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, {
      view: "front",
      resolveDeviceMetadata: (slug) => (slug === meta.slug ? meta : undefined),
    });

    const poweredGroup =
      svg.match(/<g[^>]*data-device-id="rd-sw-powered"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? "";
    const poweredChassis = poweredGroup.match(/<rect[^>]*>/)?.[0] ?? "";
    expect(poweredChassis).toContain(
      'data-tooltip="Core Switch \u2014 650W max \u00b7 420W PoE \u00b7 2x PSU (redundant, hot-swap) \u00b7 2218 BTU/hr \u00b7 UPS"',
    );

    const plainGroup =
      svg.match(/<g[^>]*data-device-id="rd-sw-plain"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? "";
    const plainChassis = plainGroup.match(/<rect[^>]*>/)?.[0] ?? "";
    expect(plainChassis).not.toContain("data-tooltip=");
  });
});

describe("Wave 2A (#5 & #6): DB9 glyph, serial-rs232 CSS vars, catalog & unidirectional tooltips", () => {
  it("renders a distinct DE-9 DB9 SVG glyph with 9 pins + thumbscrews and standard 30.8x12.55 mm dimensions", () => {
    expect(getPortEffectiveDimensions("db9")).toMatchObject({ widthMm: 30.8, heightMm: 12.55 });

    const rack: RackSpec = {
      name: "Serial Console Rack",
      uTotal: 2,
      widthMm: 600,
      devices: [
        {
          id: "ups-1",
          name: "Rack UPS",
          uStart: 1,
          uHeight: 2,
          face: "front",
          ports: [
            { portId: "serial-1", face: "front", connector: "db9", dxMm: 60, dyMm: 44 },
            { portId: "vga-1", face: "front", connector: "vga", dxMm: 120, dyMm: 44 },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "front" });

    const db9Group = svg.match(/<g[^>]*data-connector="db9"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? "";
    const vgaGroup = svg.match(/<g[^>]*data-connector="vga"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? "";

    // DE-9 trapezoid polygon + 2 thumbscrew circles + 9 pin circles (5 top + 4 bottom)
    expect(db9Group).toContain("<polygon ");
    expect((db9Group.match(/<circle /g) ?? []).length).toBe(11);
    expect(db9Group).toContain('width="30.8" height="12.55"');
    expect(db9Group).not.toEqual(vgaGroup);
    expect(svg).toContain("Rack UPS \u2014 serial-1 (DB9 (Male), front)");
  });

  it("emits serial-rs232 light/dark CSS variables and uses var(--rack-cable-serial-rs232)", () => {
    const rack: RackSpec = {
      name: "RS-232 Theme Rack",
      uTotal: 2,
      widthMm: 600,
      devices: [
        {
          id: "host-1",
          name: "Console Host",
          uStart: 2,
          uHeight: 1,
          face: "front",
          ports: [{ portId: "usbc-1", face: "front", connector: "usb-c", dxMm: 60, dyMm: 22 }],
        },
        {
          id: "ups-1",
          name: "Rack UPS",
          uStart: 1,
          uHeight: 1,
          face: "front",
          ports: [{ portId: "db9-1", face: "front", connector: "db9", dxMm: 60, dyMm: 22 }],
        },
      ],
      hardware: [],
      cables: [
        {
          id: "c-serial",
          slug: "generic-usb-c-to-db9-serial-1.8m",
          from: { deviceId: "host-1", portId: "usbc-1" },
          to: { deviceId: "ups-1", portId: "db9-1" },
          label: "UPS Serial",
        },
      ],
    };

    const ports = resolvePorts(rack);
    const routeResult: RouteResult = {
      segments: [
        {
          cableId: "c-serial",
          face: "front",
          category: "data",
          color: CABLE_DEFAULTS["serial-rs232"].defaultColor,
          odMm: 4.5,
          svgPathD: "M 100 30 L 100 70",
          portalMarkers: [],
          label: "UPS Serial",
        },
      ],
      diagnostics: [],
      channelFills: [],
    };

    const svg = composeRackSvg(rack, ports, { view: "front", routeResult });

    expect(svg).toContain(
      `--rack-cable-serial-rs232: ${THEME_PALETTE.light.cables["serial-rs232"]};`,
    );
    expect(svg).toContain(
      `--rack-cable-serial-rs232: ${THEME_PALETTE.dark.cables["serial-rs232"]};`,
    );
    expect(svg).toContain('stroke="var(--rack-cable-serial-rs232, #006735)"');
    // Built-in catalog fallback (without explicit options.resolveCable)
    expect(svg).toContain('data-cable-slug="generic-usb-c-to-db9-serial-1.8m"');
    expect(svg).toContain(
      'data-tooltip="UPS Serial \u2022 USB-C to DB9 RS-232 Serial Cable (1.8m) \u2022 1.8m"',
    );
  });

  it("renders catalog cable name, length, data-cable-slug, and unidirectional tooltip/attribute", () => {
    const customCatalog: CableCatalogSpec = {
      slug: "custom-dac-10g-2m",
      name: "Custom 10G Twinax DAC",
      manufacturer: "Acme",
      type: "dac-twinax",
      lengthM: 2,
      fromConnector: "sfp+",
      toConnector: "sfp+",
      odMm: 6.0,
      minBendRadiusMm: 30,
      unidirectional: false,
    };

    const rack: RackSpec = {
      name: "Catalog & Unidirectional Rack",
      uTotal: 3,
      widthMm: 600,
      devices: [
        {
          id: "src-1",
          name: "Source Node",
          uStart: 3,
          uHeight: 1,
          face: "front",
          ports: [
            {
              portId: "hdmi-out",
              face: "front",
              connector: "hdmi",
              category: "av",
              direction: "output",
              dxMm: 60,
              dyMm: 22,
            },
            {
              portId: "sfp-1",
              face: "front",
              connector: "sfp+",
              category: "data",
              dxMm: 100,
              dyMm: 22,
            },
          ],
        },
        {
          id: "dst-1",
          name: "Sink Node",
          uStart: 1,
          uHeight: 1,
          face: "front",
          ports: [
            {
              portId: "hdmi-in",
              face: "front",
              connector: "hdmi",
              category: "av",
              direction: "input",
              dxMm: 60,
              dyMm: 22,
            },
            {
              portId: "sfp-1",
              face: "front",
              connector: "sfp+",
              category: "data",
              dxMm: 100,
              dyMm: 22,
            },
          ],
        },
      ],
      hardware: [],
      cables: [
        {
          id: "c-hdmi-aoc",
          slug: "generic-hdmi-aoc-5m",
          from: { deviceId: "src-1", portId: "hdmi-out" },
          to: { deviceId: "dst-1", portId: "hdmi-in" },
          label: "KVM Video",
        },
        {
          id: "c-custom-dac",
          slug: "custom-dac-10g-2m",
          from: { deviceId: "src-1", portId: "sfp-1" },
          to: { deviceId: "dst-1", portId: "sfp-1" },
          label: "Uplink DAC",
        },
      ],
    };

    const ports = resolvePorts(rack);
    const routeResult: RouteResult = {
      segments: [
        {
          cableId: "c-hdmi-aoc",
          face: "front",
          category: "av",
          color: CABLE_DEFAULTS.hdmi.defaultColor,
          odMm: 4.5,
          svgPathD: "M 100 30 L 100 110",
          portalMarkers: [],
          label: "KVM Video",
        },
        {
          cableId: "c-custom-dac",
          face: "front",
          category: "data",
          color: CABLE_DEFAULTS["dac-twinax"].defaultColor,
          odMm: 6.0,
          svgPathD: "M 140 30 L 140 110",
          portalMarkers: [],
          label: "Uplink DAC",
        },
      ],
      diagnostics: [],
      channelFills: [],
    };

    const resolveCable = (slug: string): CableCatalogSpec | undefined =>
      slug === customCatalog.slug
        ? customCatalog
        : slug === "generic-hdmi-aoc-5m"
          ? {
              slug: "generic-hdmi-aoc-5m",
              name: "HDMI 2.1 Active Optical Cable (5m)",
              manufacturer: "Generic",
              type: "hdmi",
              lengthM: 5,
              fromConnector: "hdmi",
              toConnector: "hdmi",
              odMm: 4.5,
              minBendRadiusMm: 45,
              unidirectional: true,
              maxBandwidthGbps: 48,
            }
          : undefined;

    const svg = composeRackSvg(rack, ports, {
      view: "4-wide",
      routeResult,
      resolveCable,
    });

    // Built-in/resolved unidirectional catalog cable: tooltip + data attributes
    expect(svg).toContain('data-cable-slug="generic-hdmi-aoc-5m"');
    expect(svg).toContain('data-unidirectional="true"');
    expect(svg).toContain(
      'data-tooltip="KVM Video \u2022 HDMI 2.1 Active Optical Cable (5m) \u2022 5m \u2022 max 15m \u2022 Unidirectional (source \u2192 sink)"',
    );

    // Custom catalog bidirectional cable: tooltip + data-cable-slug, no data-unidirectional
    const dacGroup = svg.match(/<g[^>]*data-cable-id="rd-c-custom-dac"[^>]*>/)?.[0] ?? "";
    expect(dacGroup).toContain('data-cable-slug="custom-dac-10g-2m"');
    expect(dacGroup).not.toContain("data-unidirectional=");
    expect(dacGroup).toContain('data-tooltip="Uplink DAC \u2022 Custom 10G Twinax DAC \u2022 2m"');

    // Side-view consistency: custom catalog odMm (6.0 * 0.65 = 3.9) and attributes propagated
    const sideDacGroup =
      svg.match(
        /<g[^>]*data-side-cable="true"[^>]*data-cable-id="rd-c-custom-dac"[^>]*>([\s\S]*?)<\/g>/,
      )?.[0] ?? "";
    expect(sideDacGroup).toContain('data-cable-slug="custom-dac-10g-2m"');
    expect(sideDacGroup).toContain('stroke-width="3.9"');
  });

  it("renders distinct glyphs and hitboxes for c8, nema-5-20, and nema-l5-30 with outlet metadata tooltips", () => {
    expect(getPortEffectiveDimensions("c8")).toMatchObject({ widthMm: 20.5, heightMm: 12.5 });
    expect(getPortEffectiveDimensions("nema-5-20")).toMatchObject({
      widthMm: 27.5,
      heightMm: 27.5,
    });
    expect(getPortEffectiveDimensions("nema-l5-30")).toMatchObject({
      widthMm: 40.0,
      heightMm: 40.0,
    });

    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "ups-1",
          name: "Rack UPS",
          uStart: 1,
          uHeight: 2,
          face: "rear",
          ports: [
            {
              portId: "in-l530",
              face: "rear",
              dxMm: 40,
              dyMm: 20,
              connector: "nema-l5-30",
              category: "power",
              direction: "input",
            },
            {
              portId: "out-520",
              face: "rear",
              dxMm: 100,
              dyMm: 20,
              connector: "nema-5-20",
              category: "power",
              direction: "output",
              maxPowerWatts: 1800,
              outletBank: "Bank A",
              switched: true,
              batteryBacked: true,
              surgeProtected: true,
            },
            {
              portId: "out-c8",
              face: "rear",
              dxMm: 160,
              dyMm: 20,
              connector: "c8",
              category: "power",
              direction: "output",
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "rear" });

    const c8Match = svg.match(
      /<g[^>]*data-port-id="rd-ups-1_out-c8"[^>]*data-connector="c8"[^>]*>([\s\S]*?)<\/g>/,
    );
    const n520Match = svg.match(
      /<g[^>]*data-port-id="rd-ups-1_out-520"[^>]*data-connector="nema-5-20"[^>]*>([\s\S]*?)<\/g>/,
    );
    const nl530Match = svg.match(
      /<g[^>]*data-port-id="rd-ups-1_in-l530"[^>]*data-connector="nema-l5-30"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(c8Match).not.toBeNull();
    expect(n520Match).not.toBeNull();
    expect(nl530Match).not.toBeNull();

    // Distinct glyph geometry
    expect(c8Match?.[1]).toContain("<path ");
    expect(n520Match?.[1]).toContain("<rect ");
    expect(nl530Match?.[1]).toContain("A 11.2 11.2");

    // Outlet metadata in tooltip
    expect(n520Match?.[0]).toContain("1800W, Bank A, Switched, Battery-backed, Surge-protected");
  });

  it("renders port-bearing 0U PDUs with ports, hit targets, power tooltip, and suppresses rotated text", () => {
    const rack: RackSpec = {
      uTotal: 12,
      widthMm: 600,
      devices: [
        {
          id: "srv-1",
          name: "App Server",
          slug: "generic-server-1u",
          uStart: 6,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
        },
      ],
      hardware: [
        {
          id: "pdu-r",
          kind: "pdu-0u",
          slug: "generic-pdu-0u-24p",
          face: "rear",
          side: "right",
          label: "Right 0U PDU",
        },
      ],
      cables: [
        {
          id: "c-pwr",
          type: "power-ac",
          from: { deviceId: "pdu-r", portId: "out1" },
          to: { deviceId: "srv-1", portId: "psu1" },
        },
      ],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "rear" });

    // 0U PDU group includes power summary in data-tooltip
    const pduGroupMatch = svg.match(
      /<g id="rd-[0-9a-f]{8}_pdu-r_rear" data-hw-kind="pdu-0u" data-tooltip="([^"]+)">([\s\S]*?)<\/g>(?=<\/g>)/,
    );
    expect(pduGroupMatch).not.toBeNull();
    expect(pduGroupMatch?.[1]).toContain("Right 0U PDU");
    expect(pduGroupMatch?.[1]).toContain("2880W max");
    expect(pduGroupMatch?.[1]).toContain("120V");
    expect(pduGroupMatch?.[1]).toContain("24A");

    // Ports rendered inside 0U PDU and rotated text suppressed
    expect(svg).toContain('data-port-id="rd-pdu-r_out1"');
    expect(svg).toContain('data-port-id="rd-pdu-r_inlet"');
    expect(pduGroupMatch?.[2]).not.toContain("rotate(-90");

    // Port hit targets emitted for 0U PDU ports above cables
    const hitLayer =
      svg.match(/<g data-layer="port-hit-targets">([\s\S]*?)<\/g>(?=<g[^>]*data-layer=)/)?.[1] ??
      "";
    expect(hitLayer).toContain('data-port-hit="rd-pdu-r_out1"');
    expect(hitLayer).toContain("Connected: c-pwr \u2192 App Server:psu1");

    // Remote server PSU port tooltip resolves 0U PDU label via deviceLabels
    expect(hitLayer).toContain("Connected: c-pwr \u2192 Right 0U PDU:out1");
  });

  it("renders M.2, multi-array, explicit bounding-box, combo/hot-swap, and rear-face drive bays", () => {
    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "nas-1",
          name: "Hybrid NAS",
          uStart: 1,
          uHeight: 2,
          face: "front",
          isFullDepth: false,
          driveBays: [
            {
              count: 3,
              formFactor: "3.5",
              acceptedFormFactors: ["3.5", "2.5"],
              hotSwap: true,
              face: "front",
              media: "empty",
              dxMm: 80,
              dyMm: 4,
              widthMm: 340,
              heightMm: 36,
            },
            {
              count: 4,
              formFactor: "3.5",
              face: "front",
              media: "hdd",
              dxMm: 20,
              dyMm: 44,
              widthMm: 400,
              heightMm: 36,
            },
            {
              count: 2,
              formFactor: "m.2",
              face: "rear",
              media: "nvme",
              slots: [{ bay: 1, drive: "generic-ssd-m2-nvme", capacity: "2TB" }],
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "side-by-side" });

    // Multi-array unique data-drive-bay-array and data-drive-bay attributes
    expect(svg).toContain('data-drive-bay-array="rd-nas-1_front"');
    expect(svg).toContain('data-drive-bay-array="rd-nas-1_front_a1"');
    expect(svg).toContain('data-drive-bay="rd-nas-1_bay_1"');
    expect(svg).toContain('data-drive-bay="rd-nas-1_bay_1_a1"');

    // Combo acceptedFormFactors + hot-swap tooltip on empty bay
    expect(svg).toContain("Hybrid NAS \u2014 Bay 1 (3.5&quot;/2.5&quot; Empty, hot-swap, front)");

    // Rear-face M.2 bays render on rear view even though device is front-mounted and not full-depth
    expect(svg).toContain('data-drive-bay-array="rd-nas-1_rear_a2"');
    expect(svg).toContain('data-form-factor="m.2"');
    expect(svg).toContain("Hybrid NAS \u2014 Bay 1 (M.2 NVMe \u2013 2TB, rear)");
  });

  it("renders shelf-item driveBays and appends power summary to shelf-item tooltip", () => {
    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [
        {
          id: "shelf-1",
          name: "Storage Shelf",
          slug: "generic-2u-shelf",
          uStart: 1,
          uHeight: 2,
          face: "front",
          shelfItems: [
            {
              id: "mini-nas",
              name: "Desktop NAS",
              widthMm: 200,
              heightMm: 76,
              depthMm: 220,
              weightKg: 3.5,
              power: {
                maxPowerWatts: 65,
                nominalVoltageV: 120,
              },
              driveBays: [
                {
                  count: 2,
                  formFactor: "m.2",
                  face: "front",
                  media: "nvme",
                  hotSwap: true,
                },
              ],
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "front" });

    // Shelf item tooltip includes power summary
    const itemGroup =
      svg.match(/<g[^>]*data-shelf-item-id="rd-mini-nas"[^>]*data-tooltip="([^"]+)"/)?.[1] ?? "";
    expect(itemGroup).toContain("Desktop NAS (mini-nas)");
    expect(itemGroup).toContain("65W max \u00b7 120V");

    // Shelf item drive bays rendered inside shelf item
    expect(svg).toContain('data-drive-bay-array="rd-shelf-1_mini-nas_front"');
    expect(svg).toContain('data-drive-bay="rd-shelf-1_mini-nas_bay_1"');
    expect(svg).toContain("Storage Shelf / Desktop NAS \u2014 Bay 1 (M.2 NVMe, hot-swap, front)");
  });
});

describe("Pro-AV connector glyphs, cable management visuals & enriched tooltips (#10/#11/#12)", () => {
  it("renders 14 distinct geometric SVG glyphs for all new AV connectors and formats AV port specs", () => {
    const avConnectors = [
      "displayport",
      "smpte-311m",
      "opticalcon",
      "xlr-3",
      "xlr-5",
      "trs",
      "ts",
      "rca",
      "speakon",
      "db25",
      "phoenix",
      "ethercon",
      "powercon-20a",
      "powercon-true1",
    ] as const;

    const glyphs = new Set<string>();
    for (const connector of avConnectors) {
      const rack: RackSpec = {
        name: `AV-${connector}`,
        uTotal: 1,
        widthMm: 600,
        devices: [
          {
            id: "av-dev",
            uStart: 1,
            uHeight: 1,
            face: "front",
            ports: [
              {
                portId: "p1",
                face: "front",
                connector,
                category: connector.startsWith("powercon") ? "power" : "audio",
                dxMm: 100,
                dyMm: 22,
              },
            ],
          },
        ],
        hardware: [],
        cables: [],
      };
      const ports = resolvePorts(rack);
      const svg = composeRackSvg(rack, ports, { view: "front" });
      expect(svg, `missing data-connector for ${connector}`).toContain(
        `data-connector="${connector}"`,
      );
      const groupInner =
        svg.match(new RegExp(`<g[^>]*data-connector="${connector}"[^>]*>([\\s\\S]*?)</g>`))?.[1] ??
        "";
      const normalizedGeom = groupInner
        .replace(/<rect[^>]*fill="transparent"[^>]*\/>/g, "")
        .replace(/<title>[\s\S]*?<\/title>/g, "");
      expect(normalizedGeom.length, `empty glyph for ${connector}`).toBeGreaterThan(20);
      glyphs.add(normalizedGeom);

      const box = getPortEffectiveDimensions(connector);
      expect(box.widthMm).toBeGreaterThanOrEqual(11);
      expect(box.heightMm).toBeGreaterThanOrEqual(5.5);
    }
    // Every one of the 14 AV connectors has a distinct geometric silhouette
    expect(glyphs.size).toBe(14);

    // AV port spec formatting
    const sdiTip = formatPortTooltip({
      deviceLabel: "Video Switcher",
      port: {
        key: "sw:sdi1",
        deviceId: "sw",
        portId: "sdi1",
        face: "rear",
        xMm: 100,
        yMm: 22,
        exitDir: "out",
        connector: "bnc",
        category: "video",
        direction: "input",
        sdiStandard: "12g-sdi",
        impedanceOhms: 75,
        avProtocol: "sdi",
      },
    });
    expect(sdiTip).toContain("12G-SDI");
    expect(sdiTip).toContain("75\u03a9");
    expect(sdiTip).toContain("SDI");

    const micTip = formatPortTooltip({
      deviceLabel: "Audio Mixer",
      port: {
        key: "mix:ch1",
        deviceId: "mix",
        portId: "ch1",
        face: "rear",
        xMm: 100,
        yMm: 22,
        exitDir: "out",
        connector: "xlr-3",
        category: "audio",
        direction: "input",
        signalLevel: "mic",
        balanced: true,
        phantomPower48v: true,
      },
    });
    expect(micTip).toContain("Mic");
    expect(micTip).toContain("Balanced");
    expect(micTip).toContain("+48V");

    const dmxTip = formatPortTooltip({
      deviceLabel: "DMX Node",
      port: {
        key: "dmx:out1",
        deviceId: "dmx",
        portId: "out1",
        face: "front",
        xMm: 100,
        yMm: 22,
        exitDir: "out",
        connector: "xlr-5",
        category: "lighting",
        direction: "output",
        impedanceOhms: 120,
        signalLevel: "dmx",
        avProtocol: "sacn",
        dmxUniverse: 2,
      },
    });
    expect(dmxTip).toContain("120\u03a9");
    expect(dmxTip).toContain("DMX");
    expect(dmxTip).toContain("sACN");
    expect(dmxTip).toContain("Universe 2");
  });

  it("omits 1U box fallback for velcro/zip-tie and renders lacing-bar, slack-spool, tiePoints, slackLoop, externalExit, enriched tooltips & AV cable layers", () => {
    const rack: RackSpec = {
      name: "AV & Slack Rack",
      uTotal: 6,
      widthMm: 800,
      devices: [
        {
          id: "sw-vid",
          name: "Video Switcher",
          slug: "generic-av-video-switcher-2u",
          uStart: 5,
          uHeight: 2,
          face: "front",
          isFullDepth: true,
        },
        {
          id: "dmx-1",
          name: "DMX Node",
          slug: "generic-av-dmx-node-1u",
          uStart: 1,
          uHeight: 1,
          face: "front",
        },
      ],
      hardware: [
        { id: "velcro-1", kind: "velcro", face: "both", side: "left", label: "Velcro Straps" },
        { id: "ziptie-1", kind: "zip-tie", face: "front", side: "right" },
        { id: "lbar-4", kind: "lacing-bar", face: "rear", uStart: 4, uHeight: 1, label: "Lacing" },
        {
          id: "spool-3",
          kind: "slack-spool",
          face: "rear",
          uStart: 3,
          uHeight: 1,
          label: "Slack Spool",
        },
      ],
      cables: [
        {
          id: "c-sdi-1",
          type: "sdi-12g",
          from: { deviceId: "sw-vid", portId: "sdi-out-1" },
          to: { external: true, label: 'PTZ <Cam> "1"', exit: "bottom", connector: "bnc" },
          lengthMm: 5000,
          lengthMode: "custom",
          label: "Cam 1 Feed",
        },
        {
          id: "c-aud-1",
          type: "audio-xlr",
          from: { deviceId: "sw-vid", portId: "audio-in-1" },
          to: { external: true, label: "Stage Box A", exit: "bottom", connector: "xlr-3" },
          label: "FOH L",
        },
        {
          id: "c-dmx-1",
          type: "dmx",
          from: { deviceId: "dmx-1", portId: "dmx-1" },
          to: { external: true, label: "Truss Rig", exit: "top", connector: "xlr-5" },
          label: "House Lights",
        },
      ],
    };

    const routeResult: RouteResult = {
      segments: [
        {
          cableId: "c-sdi-1",
          category: "video",
          face: "rear",
          color: "#2320c5",
          odMm: 7.0,
          svgPathD: "M 180 60 L 60 60 L 60 266",
          portalMarkers: [],
          label: "Cam 1 Feed",
          routedLengthMm: 950,
          serviceLoopMm: 300,
          purchasedLengthMm: 5000,
          excessSlackMm: 3750,
          lengthMode: "custom",
          externalExit: { edge: "bottom", xMm: 60, yMm: 266, label: 'PTZ <Cam> "1"' },
          slackLoop: {
            hardwareId: "spool-3",
            face: "rear",
            xMm: 240,
            yMm: 155,
            radiusMm: 70,
            loopCount: 3,
            slackMm: 3750,
          },
          tiePoints: [
            { kind: "velcro", xMm: 60, yMm: 120, face: "rear" },
            { kind: "zip-tie", xMm: 60, yMm: 180, face: "rear" },
          ],
        },
        {
          cableId: "c-aud-1",
          category: "audio",
          face: "rear",
          color: "#5b5c0f",
          odMm: 6.0,
          svgPathD: "M 220 60 L 740 60 L 740 266",
          portalMarkers: [],
          label: "FOH L",
          routedLengthMm: 700,
          serviceLoopMm: 150,
          purchasedLengthMm: 1000,
          excessSlackMm: 150,
          lengthMode: "standard",
          externalExit: { edge: "bottom", xMm: 740, yMm: 266, label: "Stage Box A" },
        },
        {
          cableId: "c-dmx-1",
          category: "lighting",
          face: "front",
          color: "#951ba7",
          odMm: 6.2,
          svgPathD: "M 200 244 L 60 244 L 60 0",
          portalMarkers: [],
          label: "House Lights",
          externalExit: { edge: "top", xMm: 60, yMm: 0, label: "Truss Rig" },
        },
      ],
      diagnostics: [],
      channelFills: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, {
      view: "side-by-side",
      routeResult,
      hiddenLayers: ["cables-lighting"],
    });

    // Velcro and zip-tie do NOT render 1U hardware boxes
    expect(svg).not.toContain('data-hw-kind="velcro"');
    expect(svg).not.toContain('data-hw-kind="zip-tie"');

    // Lacing bar and slack spool render with dedicated classes
    expect(svg).toContain('class="rack-hw rack-hw-lacing-bar"');
    expect(svg).toContain('data-hw-kind="lacing-bar"');
    expect(svg).toContain('class="rack-hw rack-hw-slack-spool"');
    expect(svg).toContain('data-hw-kind="slack-spool"');

    // Tie points and slack loop render cleanly
    expect(svg).toContain('class="rack-tie-point" data-tie-kind="velcro"');
    expect(svg).toContain('class="rack-tie-point" data-tie-kind="zip-tie"');
    expect(svg).toContain('class="rack-slack-loop"');
    expect(svg).toContain('data-slack-loops="3"');

    // External exit badges render with XML-escaped labels and NO native <title>
    expect(svg).toContain('class="rack-external-exit"');
    expect(svg).toContain('data-external-edge="bottom"');
    expect(svg).toContain("PTZ &lt;Cam&gt; &quot;1&quot;");
    const extBadgeMatch = svg.match(/<g class="rack-external-exit"[^>]*>[\s\S]*?<\/g>/);
    expect(extBadgeMatch?.[0] ?? "").not.toContain("<title>");

    // Enriched tooltips contain purchased/routed/service-loop/excess lengths, mode, and AV specs
    expect(svg).toContain("Purchased: 5m (custom)");
    expect(svg).toContain("Routed: 950mm");
    expect(svg).toContain("Service loop: 300mm");
    expect(svg).toContain("Excess slack: 3.75m");
    expect(svg).toContain("12G-SDI, 75\u03a9, max 80m");
    expect(svg).toContain("Purchased: 1m (standard)");

    // New AV cable layers present and toggleable
    expect(svg).toContain('data-layer="cables-video"');
    expect(svg).toContain('data-layer="cables-audio"');
    expect(svg).toContain('data-layer="cables-lighting" display="none"');
  });
});

describe("Wave 2A: Pro-AV connector icons, SMPTE 2110/MADI tooltips & M.2 2280 card rendering (#13/#14/#15)", () => {
  it("renders distinct SVG glyphs and hitboxes for xlr-4, micro-bnc, din-1-0-2-3, and trs-3-5", () => {
    expect(getPortEffectiveDimensions("xlr-4")).toMatchObject({ widthMm: 26.0, heightMm: 31.0 });
    expect(getPortEffectiveDimensions("micro-bnc")).toMatchObject({ widthMm: 7.5, heightMm: 7.5 });
    expect(getPortEffectiveDimensions("din-1-0-2-3")).toMatchObject({
      widthMm: 7.8,
      heightMm: 7.8,
    });
    expect(getPortEffectiveDimensions("trs-3-5")).toMatchObject({ widthMm: 8.0, heightMm: 8.0 });

    const comparedConnectors = [
      "xlr-3",
      "xlr-4",
      "xlr-5",
      "bnc",
      "micro-bnc",
      "din-1-0-2-3",
      "trs",
      "trs-3-5",
      "dc-barrel",
    ] as const;

    const glyphs = new Map<string, string>();
    for (const connector of comparedConnectors) {
      const rack: RackSpec = {
        name: `Conn-${connector}`,
        uTotal: 1,
        widthMm: 600,
        devices: [
          {
            id: "av-node",
            uStart: 1,
            uHeight: 1,
            face: "front",
            ports: [
              {
                portId: "p1",
                face: "front",
                connector,
                category: connector === "xlr-4" || connector === "dc-barrel" ? "power" : "video",
                dxMm: 120,
                dyMm: 22,
              },
            ],
          },
        ],
        hardware: [],
        cables: [],
      };
      const ports = resolvePorts(rack);
      const svg = composeRackSvg(rack, ports, { view: "front" });
      expect(svg).toContain(`data-connector="${connector}"`);
      const groupInner =
        svg.match(new RegExp(`<g[^>]*data-connector="${connector}"[^>]*>([\\s\\S]*?)</g>`))?.[1] ??
        "";
      const normalizedGeom = groupInner
        .replace(/<rect[^>]*fill="transparent"[^>]*\/>/g, "")
        .replace(/<title>[\s\S]*?<\/title>/g, "");
      expect(normalizedGeom.length, `empty glyph for ${connector}`).toBeGreaterThan(20);
      glyphs.set(connector, normalizedGeom);
    }

    // All 9 compared connectors (including the 4 new ones) have unique geometric silhouettes
    expect(new Set(glyphs.values()).size).toBe(comparedConnectors.length);
  });

  it("formats SMPTE 2110 and MADI avProtocol labels in port tooltips", () => {
    const smpteTip = formatPortTooltip({
      deviceLabel: "IP Gateway",
      port: {
        key: "gw:sfp1",
        deviceId: "gw",
        portId: "sfp1",
        face: "rear",
        xMm: 100,
        yMm: 22,
        exitDir: "out",
        connector: "sfp28",
        category: "video",
        direction: "bidirectional",
        maxSpeedGbps: 25,
        avProtocol: "smpte-2110",
      },
    });
    expect(smpteTip).toContain("SMPTE 2110");
    expect(smpteTip).toContain("25 Gbps");

    const madiTip = formatPortTooltip({
      deviceLabel: "MADI Router",
      port: {
        key: "madi:bnc1",
        deviceId: "madi",
        portId: "bnc1",
        face: "rear",
        xMm: 140,
        yMm: 22,
        exitDir: "out",
        connector: "micro-bnc",
        category: "audio",
        direction: "output",
        impedanceOhms: 75,
        avProtocol: "madi",
      },
    });
    expect(madiTip).toContain("Micro-BNC");
    expect(madiTip).toContain("75\u03a9");
    expect(madiTip).toContain("MADI");
  });

  it("renders M.2 2280 empty slots and installed capture cards with PCB motif, no PCIe flange, and clean tooltips", () => {
    const rack: RackSpec = {
      name: "M.2 Capture Chassis",
      uTotal: 5,
      widthMm: 800,
      devices: [
        {
          id: "cap-1u",
          name: "1U Broadcast Capture",
          uStart: 5,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
          pcieSlots: [
            {
              id: "m2-1",
              face: "rear",
              formFactor: "m.2",
              pcieGen: 3,
              lanes: 4,
              maxPowerWatts: 12,
            },
            {
              id: "m2-2",
              face: "rear",
              formFactor: "m.2",
              pcieGen: 3,
              lanes: 4,
              maxPowerWatts: 12,
            },
          ],
          cards: [
            {
              slot: "m2-1",
              name: "DeckLink Micro Recorder",
              formFactor: "m.2",
              pcieGen: 3,
              lanes: 4,
              powerWatts: 10,
              ports: [
                {
                  portId: "sdi-in",
                  face: "rear",
                  connector: "micro-bnc",
                  category: "video",
                  direction: "input",
                  sdiStandard: "12g-sdi",
                  impedanceOhms: 75,
                  avProtocol: "sdi",
                },
              ],
            },
          ],
        },
        {
          id: "cap-3u",
          name: "3U Vertical M.2 Node",
          uStart: 1,
          uHeight: 3,
          face: "front",
          isFullDepth: true,
          pcieSlots: [
            {
              id: "m2-v1",
              face: "rear",
              formFactor: "m.2",
              pcieGen: 4,
              lanes: 4,
            },
            {
              id: "pcie-1",
              face: "rear",
              height: "full-height",
              pcieGen: 4,
              lanes: 16,
            },
          ],
          cards: [
            {
              slot: "m2-v1",
              name: "Vertical M.2 Capture",
              formFactor: "m.2",
              pcieGen: 4,
              lanes: 4,
              powerWatts: 8,
            },
            {
              slot: "pcie-1",
              name: "Full-Height GPU",
              height: "full-height",
              slotWidth: 1,
              pcieGen: 4,
              lanes: 16,
              powerWatts: 75,
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "rear" });

    // Empty M.2 slot: data-form-factor="m.2", M-key + standoff motif, clean tooltip
    const emptyM2Match = svg.match(/<g[^>]*data-pcie-slot="rd-cap-1u_m2-2"[^>]*>([\s\S]*?)<\/g>/);
    expect(emptyM2Match).not.toBeNull();
    const emptyM2Full = emptyM2Match?.[0] ?? "";
    expect(emptyM2Full).toContain('data-form-factor="m.2"');
    expect(emptyM2Full).not.toContain("data-bracket-height=");
    expect(emptyM2Full).toContain('class="rack-m2-edge-key"');
    expect(emptyM2Full).toContain('class="rack-m2-standoff"');
    expect(emptyM2Full).toContain(
      "1U Broadcast Capture \u2014 m2-2 (Empty M.2 2280 Slot) \u2022 PCIe Gen3 x4 \u2022 max 12W",
    );

    // Populated horizontal M.2 card: data-form-factor="m.2", M-key + standoff screw, NO PCIe accent flange
    const cardM2Match = svg.match(/<g[^>]*data-pcie-card="rd-cap-1u_m2-1"[^>]*>([\s\S]*?)<\/g>/);
    expect(cardM2Match).not.toBeNull();
    const cardM2Full = cardM2Match?.[0] ?? "";
    expect(cardM2Full).toContain('data-form-factor="m.2"');
    expect(cardM2Full).not.toContain("data-bracket-height=");
    expect(cardM2Full).not.toContain("data-slot-width=");
    expect(cardM2Full).not.toContain("var(--rack-pcie-card-accent)");
    expect(cardM2Full).toContain('class="rack-m2-edge-key"');
    expect(cardM2Full).toContain('class="rack-m2-standoff"');
    expect(cardM2Full).toContain(
      "1U Broadcast Capture \u2014 m2-1: DeckLink Micro Recorder \u2022 M.2 2280 \u2022 PCIe Gen3 x4 \u2022 10W",
    );

    // M.2 card port renders with Micro-BNC icon and 12G-SDI tooltip
    expect(svg).toContain('data-port-id="rd-cap-1u_m2-1_sdi-in"');
    expect(svg).toContain('data-connector="micro-bnc"');
    expect(svg).toContain("12G-SDI, 75\u03a9, SDI");

    // Vertical M.2 card also uses M.2 motif without PCIe flange
    const vertM2Match = svg.match(/<g[^>]*data-pcie-card="rd-cap-3u_m2-v1"[^>]*>([\s\S]*?)<\/g>/);
    expect(vertM2Match).not.toBeNull();
    expect(vertM2Match?.[0] ?? "").toContain('data-form-factor="m.2"');
    expect(vertM2Match?.[0] ?? "").not.toContain("var(--rack-pcie-card-accent)");
    expect(vertM2Match?.[0] ?? "").toContain('class="rack-m2-edge-key"');
    expect(vertM2Match?.[0] ?? "").toContain('class="rack-m2-standoff"');

    // Standard PCIe card retains data-form-factor="pcie", bracket flange accent, and height/slotWidth tooltip
    const pcieCardMatch = svg.match(
      /<g[^>]*data-pcie-card="rd-cap-3u_pcie-1"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(pcieCardMatch).not.toBeNull();
    expect(pcieCardMatch?.[0] ?? "").toContain('data-form-factor="pcie"');
    expect(pcieCardMatch?.[0] ?? "").toContain('data-bracket-height="full-height"');
    expect(pcieCardMatch?.[0] ?? "").toContain('data-slot-width="1"');
    expect(pcieCardMatch?.[0] ?? "").toContain("var(--rack-pcie-card-accent)");
    expect(pcieCardMatch?.[0] ?? "").toContain("Full-Height, 1-slot");
  });

  it("renders Mini PCIe (50.8 x 30 mm) slots and cards with front/rear PCB layout, distinct edge-key + dual-standoff motif, and tooltips (#16)", () => {
    const rack: RackSpec = {
      name: "Mini PCIe Capture Rack",
      uTotal: 4,
      widthMm: 800,
      depthMm: 1000,
      devices: [
        {
          id: "mpcie-1u",
          name: "1U Compact Capture",
          uStart: 4,
          uHeight: 1,
          face: "front",
          isFullDepth: true,
          pcieSlots: [
            {
              id: "mpcie-f1",
              face: "front",
              formFactor: "mini-pcie",
              pcieGen: 1,
              lanes: 1,
              maxPowerWatts: 5,
            },
            {
              id: "mpcie-f2",
              face: "front",
              formFactor: "mini-pcie",
              pcieGen: 3,
              lanes: 1,
              maxPowerWatts: 5,
            },
          ],
          cards: [
            {
              slot: "mpcie-f1",
              name: "DeckLink Micro Recorder",
              formFactor: "mini-pcie",
              pcieGen: 1,
              lanes: 1,
              powerWatts: 4,
              ports: [
                {
                  portId: "sdi-in",
                  face: "front",
                  connector: "micro-bnc",
                  category: "video",
                  direction: "input",
                  dxMm: 18,
                  dyMm: 15,
                },
                {
                  portId: "hdmi-in",
                  face: "front",
                  connector: "hdmi",
                  category: "video",
                  direction: "input",
                  dxMm: 36,
                  dyMm: 15,
                },
              ],
            },
          ],
        },
        {
          id: "mpcie-2u",
          name: "2U Vertical Mini PCIe Host",
          uStart: 1,
          uHeight: 2,
          face: "front",
          isFullDepth: true,
          pcieSlots: [
            {
              id: "mpcie-v1",
              face: "rear",
              formFactor: "mini-pcie",
              pcieGen: 3,
              lanes: 1,
            },
          ],
          cards: [
            {
              slot: "mpcie-v1",
              name: "DeckLink SDI Micro",
              formFactor: "mini-pcie",
              pcieGen: 3,
              lanes: 1,
              powerWatts: 4,
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const ports = resolvePorts(rack);
    const frontSvg = composeRackSvg(rack, ports, { view: "front" });
    const rearSvg = composeRackSvg(rack, ports, { view: "rear" });

    // 1U horizontal populated Mini PCIe card on front face: 50.8 x 30 mm
    const cardMatch = frontSvg.match(
      /<g[^>]*data-pcie-card="rd-mpcie-1u_mpcie-f1"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(cardMatch).not.toBeNull();
    const cardFull = cardMatch?.[0] ?? "";
    expect(cardFull).toContain('data-form-factor="mini-pcie"');
    expect(cardFull).not.toContain("data-bracket-height=");
    expect(cardFull).not.toContain("data-slot-width=");
    expect(cardFull).not.toContain("var(--rack-pcie-card-accent)");
    expect(cardFull).toContain('width="50.8"');
    expect(cardFull).toContain('height="30"');
    expect(cardFull).toContain('class="rack-mini-pcie-edge-key"');
    expect(cardFull.match(/class="rack-mini-pcie-standoff"/g)).toHaveLength(2);
    expect(cardFull).toContain(
      "1U Compact Capture \u2014 mpcie-f1: DeckLink Micro Recorder \u2022 Mini PCIe \u2022 PCIe Gen1 x1 \u2022 4W",
    );

    // Front-face top-PCB ports render on the front view
    expect(frontSvg).toContain('data-port-id="rd-mpcie-1u_mpcie-f1_sdi-in"');
    expect(frontSvg).toContain('data-port-id="rd-mpcie-1u_mpcie-f1_hdmi-in"');

    // Empty Mini PCIe slot on front face
    const emptyMatch = frontSvg.match(
      /<g[^>]*data-pcie-slot="rd-mpcie-1u_mpcie-f2"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(emptyMatch).not.toBeNull();
    const emptyFull = emptyMatch?.[0] ?? "";
    expect(emptyFull).toContain('data-form-factor="mini-pcie"');
    expect(emptyFull).not.toContain("data-bracket-height=");
    expect(emptyFull).toContain('width="50.8"');
    expect(emptyFull).toContain('height="30"');
    expect(emptyFull).toContain('class="rack-mini-pcie-edge-key"');
    expect(emptyFull.match(/class="rack-mini-pcie-standoff"/g)).toHaveLength(2);
    expect(emptyFull).toContain(
      "1U Compact Capture \u2014 mpcie-f2 (Empty Mini PCIe Slot) \u2022 PCIe Gen3 x1 \u2022 max 5W",
    );

    // 2U vertical Mini PCIe card on rear face: 30 x 50.8 mm
    const vertMatch = rearSvg.match(
      /<g[^>]*data-pcie-card="rd-mpcie-2u_mpcie-v1"[^>]*>([\s\S]*?)<\/g>/,
    );
    expect(vertMatch).not.toBeNull();
    const vertFull = vertMatch?.[0] ?? "";
    expect(vertFull).toContain('data-form-factor="mini-pcie"');
    expect(vertFull).not.toContain("var(--rack-pcie-card-accent)");
    expect(vertFull).toContain('width="30"');
    expect(vertFull).toContain('height="50.8"');
    expect(vertFull).toContain('class="rack-mini-pcie-edge-key"');
    expect(vertFull.match(/class="rack-mini-pcie-standoff"/g)).toHaveLength(2);
    expect(vertFull).toContain(
      "2U Vertical Mini PCIe Host \u2014 mpcie-v1: DeckLink SDI Micro \u2022 Mini PCIe \u2022 PCIe Gen3 x1 \u2022 4W",
    );
  });
});

describe("v2.0.0 Wave 2A: true-scale 50-connector SVG glyphs, renderStandardPortSvg, rotationDeg & VGA drive-bay avoidance", () => {
  it("renders embedded and standalone standard port SVGs for all 50 connectors at exact PORT_STANDARDS mm", () => {
    expect(PORT_CONNECTOR_TYPES).toHaveLength(50);

    for (const connector of PORT_CONNECTOR_TYPES) {
      const spec = PORT_STANDARDS[connector];
      const embedded = renderStandardPortSvg({
        connector,
        cxMm: 50,
        cyMm: 20,
        id: `port-${connector}`,
      });
      expect(embedded).toContain("<g ");
      expect(embedded).toContain(`data-connector="${connector}"`);
      expect(embedded).toContain(`data-width-mm="${spec.widthMm}"`);
      expect(embedded).toContain(`data-height-mm="${spec.heightMm}"`);
      expect(embedded).not.toContain("transform=");

      const standalone = renderStandardPortSvg({
        connector,
        standalone: true,
        stroke: "#0f172a",
        fill: "#ffffff",
      });
      expect(standalone).toContain("<svg ");
      expect(standalone).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(standalone).toContain(`data-connector="${connector}"`);
      expect(standalone).toContain(`width="${Number((spec.widthMm + 2).toFixed(2))}mm"`);
      expect(standalone).toContain(`height="${Number((spec.heightMm + 2).toFixed(2))}mm"`);
    }
  });

  it("applies SVG rotate transforms and swaps hit-target dimensions for rotationDeg 90/180/270", () => {
    const rot90 = renderStandardPortSvg({
      connector: "vga",
      cxMm: 100,
      cyMm: 40,
      rotationDeg: 90,
      standalone: true,
    });
    expect(rot90).toContain('transform="rotate(90 100 40)"');
    expect(rot90).toContain('data-width-mm="12.55"');
    expect(rot90).toContain('data-height-mm="30.8"');
    expect(rot90).toContain('data-rotation-deg="90"');

    const rack: RackSpec = {
      uTotal: 2,
      widthMm: 600,
      devices: [
        {
          id: "rot-dev",
          uStart: 1,
          uHeight: 2,
          face: "front",
          ports: [
            {
              portId: "vga-90",
              face: "front",
              connector: "vga",
              dxMm: 80,
              dyMm: 44,
              rotationDeg: 90,
            },
            {
              portId: "rj-180",
              face: "front",
              connector: "rj45",
              dxMm: 140,
              dyMm: 44,
              rotationDeg: 180,
            },
            {
              portId: "c13-270",
              face: "front",
              connector: "c13",
              dxMm: 200,
              dyMm: 44,
              rotationDeg: 270,
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };
    const ports = resolvePorts(rack);
    const svg = composeRackSvg(rack, ports, { view: "front" });

    const vgaPort = ports.get("rot-dev:vga-90");
    expect(vgaPort?.rotationDeg).toBe(90);
    expect(svg).toContain(`transform="rotate(90 ${vgaPort?.xMm} ${vgaPort?.yMm})"`);
    expect(svg).toContain('data-rotation-deg="90"');
    expect(svg).toContain('data-rotation-deg="180"');
    expect(svg).toContain('data-rotation-deg="270"');

    // Hit target for 90-deg rotated VGA uses swapped 12.55 x 30.8 mm
    const vgaHitGroup =
      svg.match(/<g[^>]*data-port-hit="rd-rot-dev_vga-90"[^>]*>([\s\S]*?)<\/g>/)?.[0] ?? "";
    expect(vgaHitGroup).toContain('width="12.55"');
    expect(vgaHitGroup).toContain('height="30.8"');

    // Hit target for 270-deg rotated C13 uses swapped 19.8 x 27.5 mm
    const c13HitGroup =
      svg.match(/<g[^>]*data-port-hit="rd-rot-dev_c13-270"[^>]*>([\s\S]*?)<\/g>/)?.[0] ?? "";
    expect(c13HitGroup).toContain('width="19.8"');
    expect(c13HitGroup).toContain('height="27.5"');
  });

  it("avoids exact 30.8 mm standard VGA width (and respects rotationDeg) in drive-bay free-span calculation", () => {
    const vgaHorizontal = findFreeHorizontalSpan(0, 450, 0, 44, [
      {
        key: "srv:vga",
        deviceId: "srv",
        portId: "vga",
        face: "front",
        connector: "vga",
        xMm: 420,
        yMm: 22,
        exitDir: "out",
      },
    ]);
    // 420 - 30.8 / 2 - 4 (PORT_MARGIN_MM) = 400.6
    expect(vgaHorizontal.end).toBeCloseTo(400.6, 2);

    const vgaVertical = findFreeHorizontalSpan(0, 450, 0, 44, [
      {
        key: "srv:vga",
        deviceId: "srv",
        portId: "vga",
        face: "front",
        connector: "vga",
        rotationDeg: 90,
        xMm: 420,
        yMm: 22,
        exitDir: "out",
      },
    ]);
    // 420 - 12.55 / 2 - 4 = 409.725
    expect(vgaVertical.end).toBeCloseTo(409.725, 2);
  });

  it("renders continuous path slack (spool-racetrack & vertical-hairpin) with zero Nx text badges inside the cable semantic layer", () => {
    const rack: RackSpec = {
      schemaVersion: "2.1.0",
      uTotal: 8,
      widthMm: 800,
      devices: [
        {
          id: "pp",
          name: "Patch Panel",
          slug: "generic-patch-panel-24p",
          uStart: 8,
          uHeight: 1,
          face: "front",
        },
        {
          id: "sw",
          name: "Core Switch",
          slug: "generic-switch-24p-poe",
          uStart: 7,
          uHeight: 1,
          face: "front",
        },
      ],
      hardware: [
        {
          id: "spool-1",
          kind: "slack-spool",
          face: "front",
          side: "left",
          uStart: 5,
          uHeight: 1,
          label: "Front Spool",
        },
        {
          id: "velcro-l",
          kind: "velcro",
          face: "front",
          side: "left",
        },
      ],
      cables: [
        {
          id: "c-spool",
          type: "cat6",
          from: { deviceId: "pp", portId: "p1" },
          to: { deviceId: "sw", portId: "eth1" },
          lengthMm: 1800,
          lengthMode: "standard",
          slackHardwareId: "spool-1",
        },
        {
          id: "c-hairpin",
          type: "cat6",
          from: { deviceId: "pp", portId: "p2" },
          to: { deviceId: "sw", portId: "eth2" },
          lengthMm: 1200,
          lengthMode: "standard",
        },
      ],
    };

    const ports = resolvePorts(rack);
    const routeResult = routeCables({ rack, ports, hardware: rack.hardware, cables: rack.cables });
    const svg = composeRackSvg(rack, ports, { view: "front", routeResult });

    // Zero stacked Nx text badges anywhere in SVG
    expect(svg).not.toMatch(/<text[^>]*>\d+x<\/text>/);

    // Spool wrap renders continuous halo + cable <path> with data-slack-method & data-tooltip
    const spoolGroup =
      svg.match(
        /<g[^>]*class="rack-slack-loop"[^>]*data-cable-id="rd-c-spool"[^>]*>[\s\S]*?<\/g>/,
      )?.[0] ?? "";
    expect(spoolGroup).toContain('data-slack-method="spool-racetrack"');
    expect(spoolGroup).toContain('data-tooltip="Spool wrap');
    expect(spoolGroup).toContain('aria-label="Spool wrap');
    expect(spoolGroup).toContain('stroke="var(--rack-cable-halo)"');
    expect(spoolGroup).toContain("<path ");
    expect(spoolGroup).not.toContain("<text");

    // Slack lives inside cables-data semantic layer so layer toggles hide slack with its cable
    const dataLayer = svg.match(/<g[^>]*data-layer="cables-data"[^>]*>[\s\S]*?<\/g><g/)?.[0] ?? "";
    expect(dataLayer).toContain('data-slack-method="spool-racetrack"');
  });

  it("renders cabinet cable entries (brush, grommet, knockout, conduit) and collision-free ingress/egress external badges with leader ticks", () => {
    const rack: RackSpec = {
      schemaVersion: "2.1.0",
      uTotal: 8,
      widthMm: 800,
      enclosure: {
        cableEntries: [
          {
            id: "top-data",
            edge: "top",
            side: "left",
            kind: "brush",
            purpose: "data",
            label: "Roof Data Brush",
          },
          {
            id: "bot-pwr",
            edge: "bottom",
            side: "right",
            kind: "grommet",
            purpose: "power",
            face: "rear",
            label: "Floor Power Grommet",
          },
          {
            id: "side-ko",
            edge: "left",
            uStart: 4,
            kind: "knockout",
            purpose: "any",
          },
          {
            id: "side-cond",
            edge: "right",
            uStart: 4,
            kind: "conduit",
            purpose: "data",
          },
        ],
      },
      devices: [
        {
          id: "sw",
          name: "Switch",
          slug: "generic-switch-24p-poe",
          uStart: 6,
          uHeight: 1,
          face: "front",
        },
      ],
      hardware: [],
      cables: [
        {
          id: "c-ingress",
          type: "cat6a-shielded",
          from: { external: true, label: "ISP Feed", exit: "top", entryId: "top-data" },
          to: { deviceId: "sw", portId: "eth1" },
          lengthMm: 20000,
          lengthMode: "custom",
        },
        {
          id: "c-egress",
          type: "cat6a-shielded",
          from: { deviceId: "sw", portId: "eth2" },
          to: { external: true, label: "Desk Drop", exit: "top", entryId: "top-data" },
          lengthMm: 25000,
          lengthMode: "custom",
        },
      ],
    };

    const ports = resolvePorts(rack);
    const routeResult = routeCables({ rack, ports, hardware: rack.hardware, cables: rack.cables });
    const svg = composeRackSvg(rack, ports, { view: "side-by-side", routeResult });

    // Cabinet entries render on front & rear views with proper kind/purpose attributes
    expect(svg).toContain('data-cabinet-entry="rd-top-data"');
    expect(svg).toContain('data-entry-kind="brush"');
    expect(svg).toContain('data-cabinet-entry="rd-bot-pwr"');
    expect(svg).toContain('data-entry-kind="grommet"');
    expect(svg).toContain('data-entry-kind="knockout"');
    expect(svg).toContain('data-entry-kind="conduit"');

    // Ingress arrow points down into top edge (\u2193); egress arrow points up out of top edge (\u2191)
    expect(svg).toContain('data-external-flow="ingress"');
    expect(svg).toContain("\u2193 ISP Feed");
    expect(svg).toContain('data-external-flow="egress"');
    expect(svg).toContain("\u2191 Desk Drop");

    // Leader tick lines connect entry points to collision-free badges
    const extBadge =
      svg.match(
        /<g[^>]*class="rack-external-exit"[^>]*data-cable-id="rd-c-egress"[^>]*>[\s\S]*?<\/g>/,
      )?.[0] ?? "";
    expect(extBadge).toContain("<line ");
    expect(extBadge).toContain('data-entry-id="rd-top-data"');
  });

  it("renders distinct male vs female SVG glyphs and data-gender for all 9 gendered connectors and formats gender tooltips", () => {
    const genderedConnectors = PORT_CONNECTOR_TYPES.filter(
      (c) => PORT_STANDARDS[c].supportsGender === true,
    );
    expect(genderedConnectors).toHaveLength(9);

    for (const connector of genderedConnectors) {
      const maleSvg = renderStandardPortSvg({ connector, gender: "male", cxMm: 50, cyMm: 20 });
      const femaleSvg = renderStandardPortSvg({ connector, gender: "female", cxMm: 50, cyMm: 20 });
      expect(maleSvg).toContain('data-gender="male"');
      expect(femaleSvg).toContain('data-gender="female"');
      expect(maleSvg).not.toBe(femaleSvg);
    }

    // XLR-3 female has push-release latch tab and hollow sockets; male has inner shroud (r="8.4") and solid pins
    const xlrFemale = renderStandardPortSvg({ connector: "xlr-3", gender: "female" });
    const xlrMale = renderStandardPortSvg({ connector: "xlr-3", gender: "male" });
    expect(xlrFemale).toContain('width="4.4" height="5.2"');
    expect(xlrFemale).toContain('r="1.8"');
    expect(xlrFemale).not.toContain('r="8.4"');
    expect(xlrMale).toContain('r="8.4"');
    expect(xlrMale).toContain('r="1.45"');
    expect(xlrMale).not.toContain('width="4.4" height="5.2"');

    // Non-gendered connectors omit data-gender even when gender is passed
    const rj45Svg = renderStandardPortSvg({ connector: "rj45", gender: "male" });
    expect(rj45Svg).not.toContain("data-gender=");

    // Tooltips append (Female) / (Male) for gendered connectors and omit for non-gendered connectors
    const xlrInTip = formatPortTooltip({
      deviceLabel: "3U Audio Mixer",
      port: {
        key: "mix:in-1",
        deviceId: "mix",
        portId: "in-1",
        face: "rear",
        xMm: 100,
        yMm: 20,
        exitDir: "out",
        connector: "xlr-3",
        category: "audio",
        direction: "input",
        signalLevel: "mic",
        balanced: true,
        phantomPower48v: true,
      },
    });
    expect(xlrInTip).toContain("XLR-3 (Female), rear, input");

    const xlrOutTip = formatPortTooltip({
      deviceLabel: "3U Audio Mixer",
      port: {
        key: "mix:out-1",
        deviceId: "mix",
        portId: "out-1",
        face: "rear",
        xMm: 130,
        yMm: 20,
        exitDir: "out",
        connector: "xlr-3",
        category: "audio",
        direction: "output",
      },
    });
    expect(xlrOutTip).toContain("XLR-3 (Male), rear, output");

    const dmxOutTip = formatPortTooltip({
      deviceLabel: "DMX Node",
      port: {
        key: "dmx:dmx-1",
        deviceId: "dmx",
        portId: "dmx-1",
        face: "rear",
        xMm: 160,
        yMm: 20,
        exitDir: "out",
        connector: "xlr-5",
        category: "lighting",
        direction: "output",
        signalLevel: "dmx",
        dmxUniverse: 1,
      },
    });
    expect(dmxOutTip).toContain("XLR-5 (Female), rear, output");

    const rj45Tip = formatPortTooltip({
      deviceLabel: "Core Switch",
      port: {
        key: "sw:eth1",
        deviceId: "sw",
        portId: "eth1",
        face: "front",
        xMm: 80,
        yMm: 20,
        exitDir: "out",
        connector: "rj45",
        category: "data",
      },
    });
    expect(rj45Tip).toContain("(RJ45, front)");
    expect(rj45Tip).not.toContain("(Male)");
    expect(rj45Tip).not.toContain("(Female)");
  });

  it("renders visually distinct male vs female SVG glyphs for IEC C13/C14 and C19/C20", () => {
    const c13Svg = renderStandardPortSvg({ connector: "c13" });
    const c14Svg = renderStandardPortSvg({ connector: "c14" });
    expect(c14Svg).not.toBe(c13Svg);
    // C13 female outlet: recessed housing + dark vertical contact slots
    expect(c13Svg).toContain('class="rack-port-iec-slot"');
    expect(c13Svg).not.toContain('class="rack-port-iec-prong"');
    // C14 male inlet: dark recessed shroud + bright metallic vertical blade prongs
    expect(c14Svg).toContain('class="rack-port-iec-shroud"');
    expect(c14Svg).toContain('class="rack-port-iec-prong"');

    const c19Svg = renderStandardPortSvg({ connector: "c19" });
    const c20Svg = renderStandardPortSvg({ connector: "c20" });
    expect(c20Svg).not.toBe(c19Svg);
    // C19 female outlet: recessed housing + dark horizontal contact slots
    expect(c19Svg).toContain('class="rack-port-iec-slot"');
    expect(c19Svg).not.toContain('class="rack-port-iec-prong"');
    // C20 male inlet: dark recessed shroud + bright metallic horizontal blade prongs
    expect(c20Svg).toContain('class="rack-port-iec-shroud"');
    expect(c20Svg).toContain('class="rack-port-iec-prong"');
  });
});
