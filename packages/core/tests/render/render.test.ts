import { describe, expect, it } from "vitest";
import { resolvePorts } from "../../src/registry/index.js";
import {
  composeRackSvg,
  escapeXml,
  sanitizeSvgId,
  stripControlChars,
  svgEl,
} from "../../src/render/index.js";
import type { RackSpec, RouteResult, RouterFn, SvgLayerName } from "../../src/types.js";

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
      "cables-data",
      "cables-power",
      "cables-av",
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
});
