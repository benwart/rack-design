import { describe, expect, it } from "vitest";
import { renderRack } from "../src/index.js";

const FULL_INTEGRATION_YAML = `
name: Integration Lab 12U
uTotal: 12
widthMm: 800
depthMm: 1000
devices:
  - id: patch-1
    name: 24P Patch Panel
    slug: generic-patch-panel-24p
    uStart: 12
    uHeight: 1
    face: front
  - id: sw-core
    name: Core 24P PoE Switch
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
    isFullDepth: true
  - id: kvm-1
    name: 1U Console KVM
    slug: generic-kvm-1u
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
  - id: srv-app
    name: App Server 01
    slug: generic-server-1u
    uStart: 6
    uHeight: 1
    face: front
    isFullDepth: true
  - id: pdu-1
    name: Rear 1U PDU
    slug: generic-pdu-1u
    uStart: 4
    uHeight: 1
    face: rear
  - id: ups-1
    name: 2U UPS
    slug: generic-ups-2u
    uStart: 2
    uHeight: 2
    face: front
    isFullDepth: true
hardware:
  - id: brush-11
    kind: brush-passthrough
    face: both
    uStart: 11
    uHeight: 1
    areaMm2: 1800
    label: Front-to-Rear Brush
  - id: duct-9
    kind: finger-duct
    face: front
    uStart: 9
    uHeight: 1
    areaMm2: 1400
  - id: vduct-left
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 2400
  - id: velcro-mid
    kind: velcro
    face: front
    side: left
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
  - id: c-patch-sw
    type: cat6
    from: patch-1:p1
    to: sw-core:eth1
    color: "#2563eb"
    label: Patch 1
  - id: c-uplink-srv
    type: cat6a-shielded
    from: sw-core:eth2
    to: srv-app:nic1
    color: "#0f766e"
    viaPassthroughId: brush-11
    onCma: true
    label: App NIC1
  - id: c-fiber-srv
    type: fiber-om3-om4
    from: sw-core:sfp1
    to: srv-app:sfp1
    viaPassthroughId: brush-11
    label: 10G Fiber
  - id: c-kvm-vga
    type: vga
    from: kvm-1:vga-console
    to: srv-app:vga-rear
    color: "#9333ea"
    label: KVM Video
  - id: c-pwr-srv
    type: power-ac
    from: pdu-1:out1
    to: srv-app:psu1
    color: "#dc2626"
    gaugeAwg: 14
    label: PSU1
`;

const FILL_WARNING_YAML = `
name: Tight Channel Rack
uTotal: 6
widthMm: 600
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
  - id: patch-1
    slug: generic-patch-panel-24p
    uStart: 2
    uHeight: 1
    face: front
hardware:
  - id: tiny-vduct
    kind: vertical-duct
    face: front
    side: left
    areaMm2: 120
cables:
  - id: c1
    type: cat6a-shielded
    from: sw-1:eth1
    to: patch-1:p1
  - id: c2
    type: cat6a-shielded
    from: sw-1:eth2
    to: patch-1:p2
  - id: c3
    type: cat6a-shielded
    from: sw-1:eth3
    to: patch-1:p3
`;

describe("renderRack() end-to-end integration", () => {
  it("renders YAML end-to-end with front/rear passthroughs, fillets, and semantic layers", () => {
    const result = renderRack(FULL_INTEGRATION_YAML, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.svg).toBeDefined();
    expect(result.spec?.uTotal).toBe(12);
    expect(result.routeResult).toBeDefined();

    const svg = result.svg ?? "";
    expect(svg).toContain("<svg");
    expect(svg).toContain("Integration Lab 12U");

    // Semantic layers present
    for (const layer of [
      "front",
      "rear",
      "cables-data",
      "cables-power",
      "cables-av",
      "cable-management",
      "rails-cma",
      "accessories",
      "diagnostics",
    ]) {
      expect(svg).toContain(`data-layer="${layer}"`);
    }

    // Cross-plane passthrough generates matched front + rear segments & portal markers
    const crossSegments = result.routeResult?.segments.filter((s) => s.cableId === "c-uplink-srv");
    expect(crossSegments?.length).toBe(2);
    expect(crossSegments?.some((s) => s.face === "front")).toBe(true);
    expect(crossSegments?.some((s) => s.face === "rear")).toBe(true);
    expect(crossSegments?.every((s) => s.portalMarkers.length > 0)).toBe(true);

    // Bend-radius fillets emit SVG A arcs and zero NaN/Infinity
    const allPaths = result.routeResult?.segments.map((s) => s.svgPathD).join(" ") ?? "";
    expect(allPaths).toContain("A ");
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("Infinity");
  });

  it("emits TIA-569 channel fill diagnostics when channel capacity is exceeded", () => {
    const result = renderRack(FILL_WARNING_YAML, { view: "front" });
    expect(result.ok).toBe(true);
    expect(result.routeResult?.channelFills.some((f) => f.exceedsWarning)).toBe(true);
    expect(result.diagnostics.some((d) => d.severity === "warning")).toBe(true);
    expect(result.svg).toContain('data-layer="diagnostics"');
  });

  it("respects hiddenLayers option in rendered SVG", () => {
    const result = renderRack(FULL_INTEGRATION_YAML, {
      view: "front",
      hiddenLayers: ["cables-power", "accessories"],
    });
    expect(result.ok).toBe(true);
    const svg = result.svg ?? "";
    expect(svg).toContain('data-layer="cables-power" display="none"');
    expect(svg).toContain('data-layer="accessories" display="none"');
    expect(svg).not.toContain('data-layer="cables-data" display="none"');
  });

  it("returns ok: false with diagnostics on invalid YAML input", () => {
    const result = renderRack("uTotal: 0\nwidthMm: 500\n");
    expect(result.ok).toBe(false);
    expect(result.svg).toBeUndefined();
    expect(result.diagnostics.length).toBeGreaterThan(0);
  });
});
