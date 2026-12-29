import { describe, expect, it } from "vitest";
import {
  computeRackPowerSummary,
  getPortEffectiveDimensions,
  isExternalEndpoint,
  PORT_STANDARDS,
  renderRack,
  resolvePorts,
} from "../src/index.js";

async function readDocFile(repoRelativePath: string): Promise<string> {
  const fsModuleId = "node:fs";
  const fsMod = (await import(fsModuleId)) as {
    readFileSync: (filePath: string, encoding: string) => string;
  };
  return fsMod.readFileSync(repoRelativePath, "utf8");
}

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
      "cables-video",
      "cables-audio",
      "cables-lighting",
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

  it("aligns every routed cable endpoint within 0.01 mm of rendered port centers on 1U/2U front & rear across 600mm and 800mm racks", () => {
    function parseRenderedPortCenters(svg: string): Map<string, { x: number; y: number }> {
      const centers = new Map<string, { x: number; y: number }>();
      for (const m of svg.matchAll(
        /<g[^>]*data-port-id="([^"]+)"[^>]*data-port-cx="([\d.+-]+)"[^>]*data-port-cy="([\d.+-]+)"/g,
      )) {
        centers.set(m[1] as string, { x: Number(m[2]), y: Number(m[3]) });
      }
      return centers;
    }

    function parsePathEndpoints(d: string): { x0: number; y0: number; x1: number; y1: number } {
      const start = d.match(/^M\s+([\d.+-]+)\s+([\d.+-]+)/);
      const end = d.match(/([\d.+-]+)\s+([\d.+-]+)$/);
      return {
        x0: Number(start?.[1]),
        y0: Number(start?.[2]),
        x1: Number(end?.[1]),
        y1: Number(end?.[2]),
      };
    }

    for (const widthMm of [600, 800] as const) {
      const yaml = `
name: Alignment ${widthMm}mm
uTotal: 10
widthMm: ${widthMm}
devices:
  - id: patch-1
    slug: generic-patch-panel-24p
    uStart: 10
    uHeight: 1
    face: front
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 8
    uHeight: 1
    face: front
    isFullDepth: true
  - id: srv-2u
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
  - id: pdu-1
    slug: generic-pdu-1u
    uStart: 3
    uHeight: 1
    face: rear
  - id: ups-2u
    slug: generic-ups-2u
    uStart: 1
    uHeight: 2
    face: front
    isFullDepth: true
hardware:
  - id: brush-9
    kind: brush-passthrough
    face: both
    uStart: 9
    uHeight: 1
cables:
  - id: c-front
    type: cat6
    from: patch-1:p1
    to: sw-1:eth1
  - id: c-cross
    type: fiber-om3-om4
    from: sw-1:sfp1
    to: srv-2u:sfp1
    viaPassthroughId: brush-9
  - id: c-rear-2u
    type: power-ac
    from: pdu-1:out1
    to: srv-2u:psu1
  - id: c-ups
    type: power-ac
    from: ups-2u:out1
    to: pdu-1:inlet
`;
      const result = renderRack(yaml, { view: "side-by-side" });
      expect(result.ok).toBe(true);
      const svg = result.svg ?? "";
      const spec = result.spec;
      expect(spec).toBeDefined();
      if (!spec) {
        continue;
      }
      const ports = resolvePorts(spec);
      const renderedCenters = parseRenderedPortCenters(svg);

      for (const cable of spec.cables) {
        if (isExternalEndpoint(cable.from) || isExternalEndpoint(cable.to)) {
          continue;
        }
        const segs = result.routeResult?.segments.filter((s) => s.cableId === cable.id) ?? [];
        expect(segs.length).toBeGreaterThanOrEqual(1);
        const fromKey = `${cable.from.deviceId}:${cable.from.portId}`;
        const toKey = `${cable.to.deviceId}:${cable.to.portId}`;
        const fromPort = ports.get(fromKey);
        const toPort = ports.get(toKey);
        const fromRendered = renderedCenters.get(`rd-${cable.from.deviceId}_${cable.from.portId}`);
        const toRendered = renderedCenters.get(`rd-${cable.to.deviceId}_${cable.to.portId}`);
        const firstSeg = segs[0];
        const lastSeg = segs[segs.length - 1];

        expect(fromPort).toBeDefined();
        expect(toPort).toBeDefined();
        expect(fromRendered).toBeDefined();
        expect(toRendered).toBeDefined();
        expect(firstSeg).toBeDefined();
        expect(lastSeg).toBeDefined();
        if (!fromPort || !toPort || !fromRendered || !toRendered || !firstSeg || !lastSeg) {
          continue;
        }

        const startPts = parsePathEndpoints(firstSeg.svgPathD);
        const endPts = parsePathEndpoints(lastSeg.svgPathD);

        expect(Math.abs(startPts.x0 - fromRendered.x)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(startPts.y0 - fromRendered.y)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(startPts.x0 - fromPort.xMm)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(startPts.y0 - fromPort.yMm)).toBeLessThanOrEqual(0.01);

        expect(Math.abs(endPts.x1 - toRendered.x)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(endPts.y1 - toRendered.y)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(endPts.x1 - toPort.xMm)).toBeLessThanOrEqual(0.01);
        expect(Math.abs(endPts.y1 - toPort.yMm)).toBeLessThanOrEqual(0.01);
      }
    }
  });

  it("renders docs/index.md Overview with zero diagnostics, no device U-overlaps, and aligned ports", async () => {
    const indexMd = await readDocFile("docs/index.md");
    const match = indexMd.match(/```rack\n([\s\S]*?)```/);
    const yaml = match?.[1];
    expect(yaml).toBeDefined();
    if (!yaml) {
      return;
    }

    expect(yaml).toContain('schemaVersion: "2.0.0"');
    const result = renderRack(yaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);

    const svg = result.svg ?? "";
    expect([...svg.matchAll(/data-drive-bay="rd-srv-app_bay_\d+"/g)].length).toBe(10);
    expect([...svg.matchAll(/data-drive-bay="rd-srv-storage_bay_\d+"/g)].length).toBe(12);
    expect(svg).toContain('data-form-factor="2.5"');
    expect(svg).toContain('data-form-factor="3.5"');
    expect(svg).toContain('data-populated="true"');
    expect(svg).toContain('data-populated="false"');

    const spec = result.spec;
    expect(spec).toBeDefined();
    if (!spec) {
      return;
    }

    // Verify no two devices occupy the same U on the same face
    const occupied = new Set<string>();
    for (const dev of spec.devices) {
      const faces = dev.isFullDepth ? (["front", "rear"] as const) : ([dev.face] as const);
      for (const face of faces) {
        for (let u = dev.uStart; u < dev.uStart + dev.uHeight; u++) {
          const slot = `${face}:U${u}`;
          expect(occupied.has(slot), `Duplicate device occupancy at ${slot}`).toBe(false);
          occupied.add(slot);
        }
      }
    }

    // Verify every cable in the Overview aligns to its resolved port centers within 0.01 mm
    const ports = resolvePorts(spec);
    for (const cable of spec.cables) {
      if (isExternalEndpoint(cable.from) || isExternalEndpoint(cable.to)) {
        continue;
      }
      const segs = result.routeResult?.segments.filter((s) => s.cableId === cable.id) ?? [];
      const firstSeg = segs[0];
      const lastSeg = segs[segs.length - 1];
      const fromPort = ports.get(`${cable.from.deviceId}:${cable.from.portId}`);
      const toPort = ports.get(`${cable.to.deviceId}:${cable.to.portId}`);
      expect(firstSeg).toBeDefined();
      expect(lastSeg).toBeDefined();
      expect(fromPort).toBeDefined();
      expect(toPort).toBeDefined();
      if (!firstSeg || !lastSeg || !fromPort || !toPort) {
        continue;
      }
      const startMatch = firstSeg.svgPathD.match(/^M\s+([\d.+-]+)\s+([\d.+-]+)/);
      const endMatch = lastSeg.svgPathD.match(/([\d.+-]+)\s+([\d.+-]+)$/);
      expect(Math.abs(Number(startMatch?.[1]) - fromPort.xMm)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(Number(startMatch?.[2]) - fromPort.yMm)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(Number(endMatch?.[1]) - toPort.xMm)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(Number(endMatch?.[2]) - toPort.yMm)).toBeLessThanOrEqual(0.01);
    }
  });

  it("keeps every block in docs/examples.md 100% diagnostic-free with unique SVG IDs and verified feature showcases", async () => {
    const examplesMd = await readDocFile("docs/examples.md");
    const blocks = [...examplesMd.matchAll(/```rack\n([\s\S]*?)```/g)]
      .map((m) => m[1])
      .filter((b): b is string => b !== undefined);
    expect(blocks.length).toBe(14);

    // Every single block in docs/examples.md must be v2.2.0, valid, 0 errors/0 warnings
    // (including 0 PORT_OVERLAP and 0 PORT_OUT_OF_BOUNDS), and unique SVG IDs
    const seenSvgIds = new Set<string>();
    const duplicateSvgIds: string[] = [];
    for (const [idx, block] of blocks.entries()) {
      expect(block).toContain('schemaVersion: "2.2.0"');
      const parsed = renderRack(block);
      expect(parsed.ok, `docs/examples.md block #${idx} should parse cleanly`).toBe(true);
      expect(
        parsed.diagnostics.filter(
          (d) => d.code === "PORT_OVERLAP" || d.code === "PORT_OUT_OF_BOUNDS",
        ),
        `docs/examples.md block #${idx} should have 0 PORT_OVERLAP / PORT_OUT_OF_BOUNDS`,
      ).toEqual([]);
      expect(
        parsed.diagnostics,
        `docs/examples.md block #${idx} should have 0 errors and 0 warnings`,
      ).toEqual([]);
      const rendered = renderRack(block, { view: parsed.spec?.view ?? "side-by-side" });
      expect(rendered.ok).toBe(true);
      expect(rendered.diagnostics).toEqual([]);
      for (const m of (rendered.svg ?? "").matchAll(/\sid="([^"]+)"/g)) {
        const id = m[1] as string;
        if (seenSvgIds.has(id)) {
          duplicateSvgIds.push(id);
        }
        seenSvgIds.add(id);
      }
    }
    expect(duplicateSvgIds).toEqual([]);

    const adaptersYaml = blocks[1];
    const enclosedYaml = blocks[7];
    expect(adaptersYaml).toBeDefined();
    expect(enclosedYaml).toBeDefined();
    if (!adaptersYaml || !enclosedYaml) {
      return;
    }

    const adaptersDemo = renderRack(adaptersYaml, { view: "side-by-side" });
    expect(adaptersDemo.ok).toBe(true);
    expect(adaptersDemo.diagnostics).toEqual([]);
    expect(adaptersDemo.svg).toContain('class="rack-adapter-badge"');
    expect(adaptersDemo.svg).toContain('data-adapter-from="usb-c"');
    expect(adaptersDemo.svg).toContain('data-adapter-from="sfp+"');

    const enclosed2x2 = renderRack(enclosedYaml, { view: "2x2" });
    expect(enclosed2x2.ok).toBe(true);
    expect(enclosed2x2.diagnostics).toEqual([]);
    const enclosedSvg = enclosed2x2.svg ?? "";
    expect(enclosedSvg).toContain('data-rack-frame="front"');
    expect(enclosedSvg).toContain('data-rack-frame="rear"');
    expect(enclosedSvg).toContain('data-rack-frame="left"');
    expect(enclosedSvg).toContain('data-rack-frame="right"');
    const portHitIdx = enclosedSvg.indexOf('data-layer="port-hit-targets"');
    const panelsIdx = enclosedSvg.indexOf('data-layer="enclosure-panels"');
    const doorsIdx = enclosedSvg.indexOf('data-layer="enclosure-doors"');
    const diagIdx = enclosedSvg.indexOf('data-layer="diagnostics"');
    expect(portHitIdx).toBeGreaterThan(-1);
    expect(panelsIdx).toBeGreaterThan(portHitIdx);
    expect(doorsIdx).toBeGreaterThan(panelsIdx);
    expect(diagIdx).toBeGreaterThan(doorsIdx);

    const churchAvYaml = blocks[11];
    const lengthsVelcroYaml = blocks[12];
    expect(churchAvYaml).toBeDefined();
    expect(lengthsVelcroYaml).toBeDefined();
    if (!churchAvYaml || !lengthsVelcroYaml) {
      return;
    }

    const churchAv = renderRack(churchAvYaml, { view: "side-by-side" });
    expect(churchAv.ok).toBe(true);
    expect(churchAv.diagnostics).toEqual([]);
    expect(churchAv.svg).toContain('data-layer="cables-video"');
    expect(churchAv.svg).toContain('data-layer="cables-audio"');
    expect(churchAv.svg).toContain('data-layer="cables-lighting"');
    expect(
      churchAv.routeResult?.segments.some((s) => s.externalExit?.label === "Stage Box A"),
    ).toBe(true);
    expect(churchAv.routeResult?.segments.some((s) => s.externalExit?.label === "PTZ Cam 1")).toBe(
      true,
    );

    const lengthsVelcro = renderRack(lengthsVelcroYaml, { view: "side-by-side" });
    expect(lengthsVelcro.ok).toBe(true);
    expect(lengthsVelcro.diagnostics).toEqual([]);
    expect(lengthsVelcro.spec?.cableLengthUnit).toBe("imperial");
    expect(lengthsVelcro.spec?.serviceLoopPolicy).toEqual({ factoryMm: 100, fieldMm: 300 });
    expect(lengthsVelcro.routeResult?.cableSummaries?.length).toBe(5);
    expect(
      lengthsVelcro.routeResult?.segments.some(
        (s) => s.cableId === "c-len-spool-patch" && s.slackLoop?.hardwareId === "len-spool-front",
      ),
    ).toBe(true);
  });

  it("verifies every block in docs/diagnostics.md triggers its expected validation errors or warnings with unique SVG IDs", async () => {
    const diagnosticsMd = await readDocFile("docs/diagnostics.md");
    const blocks = [...diagnosticsMd.matchAll(/```rack\n([\s\S]*?)```/g)]
      .map((m) => m[1])
      .filter((b): b is string => b !== undefined);
    expect(blocks.length).toBe(10);

    const seenSvgIds = new Set<string>();
    const duplicateSvgIds: string[] = [];
    for (const [idx, block] of blocks.entries()) {
      const parsed = renderRack(block);
      if (idx === 8) {
        // Intentional legacy v1.1.0 UNSUPPORTED_SCHEMA_MAJOR parse rejection demo
        expect(block).toContain('schemaVersion: "1.1.0"');
        expect(parsed.ok).toBe(false);
        expect(parsed.diagnostics.some((d) => d.code === "UNSUPPORTED_SCHEMA_MAJOR")).toBe(true);
        continue;
      }
      expect(block).toContain('schemaVersion: "2.0.0"');
      expect(parsed.ok, `docs/diagnostics.md block #${idx} should parse cleanly`).toBe(true);
      expect(
        parsed.diagnostics.length,
        `docs/diagnostics.md block #${idx} should emit at least one diagnostic`,
      ).toBeGreaterThan(0);
      const rendered = renderRack(block, { view: parsed.spec?.view ?? "side-by-side" });
      for (const m of (rendered.svg ?? "").matchAll(/\sid="([^"]+)"/g)) {
        const id = m[1] as string;
        if (seenSvgIds.has(id)) {
          duplicateSvgIds.push(id);
        }
        seenSvgIds.add(id);
      }
    }
    expect(duplicateSvgIds).toEqual([]);

    const [
      warningYaml,
      incompatYaml,
      slotDriveYaml,
      subWidthYaml,
      shelfYaml,
      depthErrorYaml,
      avHazardsYaml,
      lengthSlackYaml,
      legacyMajorYaml,
      portGeomYaml,
    ] = blocks;
    if (
      !warningYaml ||
      !incompatYaml ||
      !slotDriveYaml ||
      !subWidthYaml ||
      !shelfYaml ||
      !depthErrorYaml ||
      !avHazardsYaml ||
      !lengthSlackYaml ||
      !legacyMajorYaml ||
      !portGeomYaml
    ) {
      return;
    }

    const warningDemo = renderRack(warningYaml, { view: "side-by-side" });
    expect(warningDemo.diagnostics.some((d) => d.code === "CHANNEL_FILL_EXCEEDED")).toBe(true);
    expect(warningDemo.diagnostics.some((d) => d.code === "BEND_RADIUS_VIOLATION")).toBe(true);

    const incompatDemo = renderRack(incompatYaml, { view: "side-by-side" });
    expect(
      incompatDemo.diagnostics.filter((d) => d.code === "PORT_CABLE_INCOMPATIBLE").length,
    ).toBeGreaterThanOrEqual(2);

    const slotDriveDemo = renderRack(slotDriveYaml, { view: "side-by-side" });
    expect(slotDriveDemo.diagnostics.some((d) => d.code === "PCIE_HEIGHT_INCOMPATIBLE")).toBe(true);
    expect(slotDriveDemo.diagnostics.some((d) => d.code === "PCIE_SLOT_COLLISION")).toBe(true);
    expect(slotDriveDemo.diagnostics.some((d) => d.code === "DRIVE_FORM_FACTOR_INCOMPATIBLE")).toBe(
      true,
    );
    expect(slotDriveDemo.diagnostics.some((d) => d.code === "DRIVE_INTERFACE_INCOMPATIBLE")).toBe(
      true,
    );

    const subWidthDemo = renderRack(subWidthYaml, { view: "side-by-side" });
    expect(subWidthDemo.diagnostics.some((d) => d.code === "DEVICE_WIDTH_OVERFLOW")).toBe(true);
    expect(subWidthDemo.diagnostics.some((d) => d.code === "DEVICE_HORIZONTAL_COLLISION")).toBe(
      true,
    );
    expect(subWidthDemo.diagnostics.some((d) => d.code === "DEVICE_UNSUPPORTED_MOUNT")).toBe(true);
    expect(subWidthDemo.diagnostics.some((d) => d.code === "MODULE_FORM_FACTOR_INCOMPATIBLE")).toBe(
      true,
    );
    expect(subWidthDemo.diagnostics.some((d) => d.code === "MODULE_SIZE_OVERFLOW")).toBe(true);
    expect(subWidthDemo.diagnostics.some((d) => d.code === "MODULE_BAY_COLLISION")).toBe(true);

    const shelfDemo = renderRack(shelfYaml, { view: "side-by-side" });
    expect(shelfDemo.diagnostics.some((d) => d.code === "SHELF_HEIGHT_OVERFLOW")).toBe(true);
    expect(shelfDemo.diagnostics.some((d) => d.code === "SHELF_ITEM_COLLISION")).toBe(true);
    expect(shelfDemo.diagnostics.some((d) => d.code === "SHELF_CLEARANCE_COLLISION")).toBe(true);

    const depthError4Wide = renderRack(depthErrorYaml, { view: "4-wide" });
    expect(depthError4Wide.diagnostics.some((d) => d.code === "DEVICE_DEPTH_EXCEEDS_RACK")).toBe(
      true,
    );
    expect(
      depthError4Wide.diagnostics.some((d) => d.code === "CABLE_DEPTH_CLEARANCE_EXCEEDED"),
    ).toBe(true);
    expect(depthError4Wide.svg).toContain('data-rack-frame="left"');
    expect(depthError4Wide.svg).toContain('data-rack-frame="right"');

    const avHazardsDemo = renderRack(avHazardsYaml, { view: "side-by-side" });
    expect(avHazardsDemo.diagnostics.some((d) => d.code === "SIGNAL_LEVEL_MISMATCH")).toBe(true);
    expect(avHazardsDemo.diagnostics.some((d) => d.code === "IMPEDANCE_MISMATCH")).toBe(true);
    expect(avHazardsDemo.diagnostics.some((d) => d.code === "SDI_STANDARD_MISMATCH")).toBe(true);
    expect(avHazardsDemo.diagnostics.some((d) => d.code === "DMX_MIC_CABLE_MISMATCH")).toBe(true);
    expect(avHazardsDemo.diagnostics.some((d) => d.code === "PHANTOM_POWER_HAZARD")).toBe(true);
    expect(avHazardsDemo.diagnostics.some((d) => d.code === "AES50_UNSHIELDED_WARNING")).toBe(true);
    expect(avHazardsDemo.diagnostics.some((d) => d.code === "BALANCED_UNBALANCED_MISMATCH")).toBe(
      true,
    );

    const lengthSlackDemo = renderRack(lengthSlackYaml, { view: "side-by-side" });
    expect(lengthSlackDemo.diagnostics.some((d) => d.code === "CABLE_LENGTH_TOO_SHORT")).toBe(true);
    expect(lengthSlackDemo.diagnostics.some((d) => d.code === "SERVICE_LOOP_INSUFFICIENT")).toBe(
      true,
    );
    expect(lengthSlackDemo.diagnostics.some((d) => d.code === "EXCESS_SLACK_UNMANAGED")).toBe(true);
    expect(lengthSlackDemo.diagnostics.some((d) => d.code === "CABLE_DISTANCE_EXCEEDED")).toBe(
      true,
    );
    expect(lengthSlackDemo.diagnostics.some((d) => d.code === "ZIP_TIE_ON_SENSITIVE_CABLE")).toBe(
      true,
    );
    expect(lengthSlackDemo.diagnostics.some((d) => d.code === "MISSING_VELCRO_SUPPORT")).toBe(true);

    const legacyMajorDemo = renderRack(legacyMajorYaml, { view: "front" });
    expect(legacyMajorDemo.ok).toBe(false);
    expect(legacyMajorDemo.diagnostics.some((d) => d.code === "UNSUPPORTED_SCHEMA_MAJOR")).toBe(
      true,
    );

    const portGeomDemo = renderRack(portGeomYaml, { view: "front" });
    expect(portGeomDemo.ok).toBe(true);
    expect(portGeomDemo.diagnostics.some((d) => d.code === "PORT_OVERLAP")).toBe(true);
    expect(portGeomDemo.diagnostics.some((d) => d.code === "PORT_OUT_OF_BOUNDS")).toBe(true);
  });

  it("integrates v2.0.0 rack models, 4-wide/2x2 layouts, top-z enclosure layers, and depth validation end-to-end", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: End-to-End Enclosure & Depth Rack
model: generic-42u-solid-rack
uTotal: 10
widthMm: 800
depthMm: 1000
view: 4-wide
enclosure:
  frontDoor:
    material: mesh
    lockable: true
  rearDoor:
    material: perforated
    hingeSide: split
  leftPanel: solid
  rightPanel: solid
  topPanel:
    material: solid
    fans:
      count: 4
      diameterMm: 120
      airflow: exhaust
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
  - id: srv-1
    slug: generic-server-2u
    uStart: 6
    uHeight: 2
    face: front
    isFullDepth: true
  - id: pdu-1
    slug: generic-pdu-1u
    uStart: 1
    uHeight: 1
    face: rear
cables:
  - id: c-pwr
    type: power-ac
    from: pdu-1:out1
    to: srv-1:psu1
`;
    const rendered = renderRack(yaml, { view: "4-wide" });
    expect(rendered.ok).toBe(true);
    expect(rendered.spec?.schemaVersion).toBe("2.0.0");
    expect(rendered.spec?.model).toBe("generic-42u-solid-rack");
    expect(rendered.diagnostics).toEqual([]);

    const svg = rendered.svg ?? "";
    expect(svg).toContain('data-rack-frame="front"');
    expect(svg).toContain('data-rack-frame="rear"');
    expect(svg).toContain('data-rack-frame="left"');
    expect(svg).toContain('data-rack-frame="right"');
    expect(svg).toContain('data-layer="enclosure-panels"');
    expect(svg).toContain('data-layer="enclosure-doors"');
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("Infinity");

    // Shorthand layers { panels: false, doors: false } hides enclosure layers
    const hidden = renderRack(yaml, {
      view: "2x2",
      layers: { panels: false, doors: false },
    });
    expect(hidden.ok).toBe(true);
    expect(hidden.svg).toContain('data-layer="enclosure-panels" display="none"');
    expect(hidden.svg).toContain('data-layer="enclosure-doors" display="none"');
  });

  it("resolves custom cable catalog entries via RenderOptions.resolveCable end-to-end", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Custom Cable Catalog Rack
uTotal: 6
widthMm: 800
depthMm: 1000
devices:
  - id: hub-1
    name: Serial Admin Hub
    uStart: 6
    uHeight: 1
    face: front
    ports:
      - portId: usbc1
        face: front
        connector: usb-c
        category: av
        dxMm: 120
        dyMm: 22
  - id: plc-1
    name: Rack Telemetry Controller
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: ser1
        face: front
        connector: db9
        category: data
        dxMm: 120
        dyMm: 22
cables:
  - id: c-custom-serial
    slug: acme-usb-c-to-db9-3m
    from: hub-1:usbc1
    to: plc-1:ser1
    label: Custom Serial Cable
`;
    const result = renderRack(yaml, {
      view: "front",
      resolveCable: (slug) =>
        slug === "acme-usb-c-to-db9-3m"
          ? {
              slug: "acme-usb-c-to-db9-3m",
              name: "Acme USB-C to DB9 Serial Cable (3m)",
              manufacturer: "Acme",
              type: "serial-rs232",
              lengthM: 3,
              fromConnector: "usb-c",
              toConnector: "db9",
              odMm: 4.8,
              minBendRadiusMm: 29,
              unidirectional: false,
            }
          : undefined,
    });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.routeResult?.segments.some((s) => s.cableId === "c-custom-serial")).toBe(true);
    expect(result.svg).toContain('data-layer="cables-data"');
  });

  it("emits UNIDIRECTIONAL_CABLE_REVERSED when a unidirectional cable is wired input -> output", () => {
    const yaml = `
schemaVersion: "2.0.0"
name: Reversed Unidirectional Cable Rack
uTotal: 6
widthMm: 800
depthMm: 1000
devices:
  - id: display-1
    name: Rack Monitor
    uStart: 6
    uHeight: 1
    face: front
    ports:
      - portId: hdmi-in
        face: front
        connector: hdmi
        category: av
        direction: input
        maxBandwidthGbps: 48
        dxMm: 320
        dyMm: 22
  - id: player-1
    name: Media Source
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: hdmi-out
        face: front
        connector: hdmi
        category: av
        direction: output
        maxBandwidthGbps: 48
        dxMm: 320
        dyMm: 22
cables:
  - id: c-reversed-aoc
    slug: generic-hdmi-aoc-5m
    from: display-1:hdmi-in
    to: player-1:hdmi-out
    label: Reversed HDMI AOC
`;
    const result = renderRack(yaml, { view: "front" });
    expect(result.ok).toBe(true);
    const reversedErrors = result.diagnostics.filter(
      (d) => d.code === "UNIDIRECTIONAL_CABLE_REVERSED" && d.severity === "error",
    );
    expect(reversedErrors.length).toBe(2);
    expect(reversedErrors.some((d) => d.message.includes("display-1:hdmi-in"))).toBe(true);
    expect(reversedErrors.some((d) => d.message.includes("player-1:hdmi-out"))).toBe(true);
  });

  it("validates docs/examples.md 0U PDU showcase end-to-end: 0U PDU routing, AC connectors, multi-array/combo M.2 bays, shelf-item power, and computeRackPowerSummary", async () => {
    const examplesMd = await readDocFile("docs/examples.md");
    const blocks = [...examplesMd.matchAll(/```rack\n([\s\S]*?)```/g)]
      .map((m) => m[1])
      .filter((b): b is string => b !== undefined);
    const showcaseYaml = blocks[10];
    expect(showcaseYaml).toBeDefined();
    if (!showcaseYaml) {
      return;
    }

    expect(showcaseYaml).toContain('schemaVersion: "2.2.0"');
    const result = renderRack(showcaseYaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.spec).toBeDefined();
    expect(result.ports).toBeDefined();
    expect(result.routeResult).toBeDefined();
    if (!result.spec || !result.ports || !result.routeResult) {
      return;
    }

    // 0U PDU ports resolved with catalog + inline override metadata
    const pduInlet = result.ports.get("pdu-0u-pwr:inlet");
    const pduOut8 = result.ports.get("pdu-0u-pwr:out8");
    const pduOut2 = result.ports.get("pdu-0u-pwr:out2");
    expect(pduInlet?.connector).toBe("nema-l5-30");
    expect(pduOut8?.connector).toBe("nema-5-20");
    expect(pduOut8?.outletBank).toBe("Bank A");
    expect(pduOut8?.switched).toBe(true);
    expect(pduOut8?.batteryBacked).toBe(true);
    expect(pduOut8?.surgeProtected).toBe(true);
    expect(pduOut2?.connector).toBe("nema-5-15");
    expect(pduOut2?.outletBank).toBe("Bank A");
    expect(pduOut2?.switched).toBe(true);

    // Shelf-item C8 port resolved and all 3 power cables routed cleanly
    const shelfC8 = result.ports.get("shelf-edge-2u:mini-nas-1/psu-c8");
    expect(shelfC8?.connector).toBe("c8");
    expect(result.routeResult.segments.some((s) => s.cableId === "c-ups-pdu-l530")).toBe(true);
    expect(result.routeResult.segments.some((s) => s.cableId === "c-pdu-nas-520")).toBe(true);
    expect(result.routeResult.segments.some((s) => s.cableId === "c-pdu-edge-c8")).toBe(true);

    // Multi-array & combo drive bays on server + M.2 drive bays & manufacturer on shelf item
    const nas = result.spec.devices.find((d) => d.id === "nas-hybrid-2u");
    expect(Array.isArray(nas?.driveBays)).toBe(true);
    if (Array.isArray(nas?.driveBays)) {
      expect(nas.driveBays.length).toBe(2);
      expect(nas.driveBays[0]?.acceptedFormFactors).toEqual(["3.5", "2.5"]);
      expect(nas.driveBays[0]?.hotSwap).toBe(true);
      expect(nas.driveBays[1]?.formFactor).toBe("m.2");
      expect(nas.driveBays[1]?.face).toBe("rear");
      expect(nas.driveBays[1]?.dxMm).toBe(48);
    }

    const shelf = result.spec.devices.find((d) => d.id === "shelf-edge-2u");
    const miniNas = shelf?.shelfItems?.find((item) => item.id === "mini-nas-1");
    expect(miniNas?.manufacturer).toBe("Generic");
    expect(miniNas?.power?.maxPowerWatts).toBe(65);
    expect(miniNas?.driveBays).toBeDefined();

    // Rack power rollup aggregates devices + shelf items + 0U PDU
    const summary = computeRackPowerSummary(result.spec);
    expect(summary.deviceCount).toBe(3);
    expect(summary.shelfItemCount).toBe(1);
    expect(summary.zeroUPduCount).toBe(1);
    expect(summary.totalMaxPowerWatts).toBe(420 + 65 + 2700 + 1800);
    expect(summary.totalHeatDissipationBtuHr).toBe(1433 + 222 + 680);
    expect(summary.totalUpsCapacityVa).toBe(3000);
    expect(summary.totalUpsBatteryWh).toBe(864);
    expect(summary.hasUpsBackup).toBe(true);

    expect(result.svg).toContain('data-layer="cables-power"');
    expect(result.svg).not.toContain("NaN");
    expect(result.svg).not.toContain("Infinity");
  });

  it("validates docs/examples.md Example 14 broadcast showcase end-to-end: M.2 card, >16-port module, 4 new connectors, smpte-2110/madi, serial-rs422, gpi-tally-db25, and xlr-5 audio intercom", async () => {
    const examplesMd = await readDocFile("docs/examples.md");
    const blocks = [...examplesMd.matchAll(/```rack\n([\s\S]*?)```/g)]
      .map((m) => m[1])
      .filter((b): b is string => b !== undefined);
    const showcaseYaml = blocks[13];
    expect(showcaseYaml).toBeDefined();
    if (!showcaseYaml) {
      return;
    }

    expect(showcaseYaml).toContain('schemaVersion: "2.2.0"');
    const result = renderRack(showcaseYaml, { view: "side-by-side" });
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.spec).toBeDefined();
    expect(result.ports).toBeDefined();
    expect(result.routeResult).toBeDefined();
    if (!result.spec || !result.ports || !result.routeResult) {
      return;
    }

    // M.2 and Mini PCIe slots and installed capture cards
    const capHost = result.spec.devices.find((d) => d.id === "bc-srv-cap");
    expect(capHost?.pcieSlots?.[0]?.formFactor).toBe("m.2");
    expect(capHost?.pcieSlots?.[1]?.formFactor).toBe("mini-pcie");
    expect(capHost?.cards?.[0]?.formFactor).toBe("m.2");
    expect(capHost?.cards?.[1]?.formFactor).toBe("mini-pcie");
    const m2Sdi1 = result.ports.get("bc-srv-cap:m2-1/sdi1");
    expect(m2Sdi1?.connector).toBe("micro-bnc");
    expect(m2Sdi1?.sdiStandard).toBe("12g-sdi");
    const mpcieSdi = result.ports.get("bc-srv-cap:mpcie-1/sdi-in");
    expect(mpcieSdi?.face).toBe("front");
    expect(mpcieSdi?.connector).toBe("micro-bnc");
    expect(mpcieSdi?.sdiStandard).toBe("3g-sdi");
    const mpcieHdmi = result.ports.get("bc-srv-cap:mpcie-1/hdmi-in");
    expect(mpcieHdmi?.face).toBe("front");
    expect(mpcieHdmi?.connector).toBe("hdmi");
    expect(result.svg).toContain('data-form-factor="mini-pcie"');

    // Dense >16-port broadcast module (20 ports) with DIN 1.0/2.3, MADI, RS-422, and XLR-4 DC
    const tray = result.spec.devices.find((d) => d.id === "bc-tray-av");
    expect(tray?.modules?.[0]?.ports?.length).toBe(20);
    expect(result.ports.get("bc-tray-av:bay-1/sdi-1")?.connector).toBe("din-1-0-2-3");
    expect(result.ports.get("bc-tray-av:bay-1/madi-out")?.avProtocol).toBe("madi");
    expect(result.ports.get("bc-tray-av:bay-1/dc-in")?.connector).toBe("xlr-4");

    // SMPTE 2110, 3.5mm TRS, XLR-5 audio intercom, and DB25 GPI/Tally ports
    expect(result.ports.get("bc-ip-sw:st2110-1")?.avProtocol).toBe("smpte-2110");
    expect(result.ports.get("bc-srv-cap:st2110-in")?.avProtocol).toBe("smpte-2110");
    expect(result.ports.get("bc-intercom:aux-35")?.connector).toBe("trs-3-5");
    expect(result.ports.get("bc-intercom:ic-1")?.connector).toBe("xlr-5");
    expect(result.ports.get("bc-intercom:ic-1")?.category).toBe("audio");
    expect(result.ports.get("bc-deck-ctrl:gpi-1")?.connector).toBe("db25");
    expect(result.ports.get("bc-deck-ctrl:gpi-1")?.category).toBe("data");

    // All 8 showcase cables routed cleanly
    for (const cableId of [
      "c-bc-st2110",
      "c-bc-sdi-micro",
      "c-bc-madi",
      "c-bc-rs422",
      "c-bc-intercom",
      "c-bc-gpi-tally",
      "c-bc-trs35",
      "c-bc-dc-xlr4",
    ]) {
      expect(
        result.routeResult.segments.some((s) => s.cableId === cableId),
        `Expected cable ${cableId} to be routed`,
      ).toBe(true);
    }

    const svg = result.svg ?? "";
    expect(svg).toContain('data-layer="cables-data"');
    expect(svg).toContain('data-layer="cables-video"');
    expect(svg).toContain('data-layer="cables-audio"');
    expect(svg).toContain('data-layer="cables-power"');
    expect(svg).not.toContain("NaN");
    expect(svg).not.toContain("Infinity");
  });

  it("enforces v2.0.0 schemaVersion gate, rotationDeg, PORT_OVERLAP/PORT_OUT_OF_BOUNDS, generic-dseries-panel-16, generic-pdu-0u-8p, and ports.json parity end-to-end", async () => {
    // 1. Reject explicit 1.1.0 with UNSUPPORTED_SCHEMA_MAJOR
    const legacyRes = renderRack(`
schemaVersion: "1.1.0"
uTotal: 4
widthMm: 800
devices: []
`);
    expect(legacyRes.ok).toBe(false);
    expect(legacyRes.diagnostics.some((d) => d.code === "UNSUPPORTED_SCHEMA_MAJOR")).toBe(true);

    // 2. Reject invalid rotationDeg with INVALID_PORT_ROTATION
    const badRotRes = renderRack(`
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 800
devices:
  - id: dev-rot-bad
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: p1
        face: front
        connector: hdmi
        category: video
        dxMm: 100
        dyMm: 22
        rotationDeg: 45
`);
    expect(badRotRes.ok).toBe(false);
    expect(badRotRes.diagnostics.some((d) => d.code === "INVALID_PORT_ROTATION")).toBe(true);

    // 3. Valid v2.0.0 rack with rotationDeg (90/180), generic-dseries-panel-16, and generic-pdu-0u-8p
    const v2CleanRes = renderRack(
      `
schemaVersion: "2.0.0"
name: v2.0.0 Standardized Ports Integration
model: generic-open-cabinet
uTotal: 12
widthMm: 800
depthMm: 1000
devices:
  - id: dpanel-1
    name: 16-Port D-Series Panel
    slug: generic-dseries-panel-16
    uStart: 12
    uHeight: 1
    face: front
    modules:
      - bays: "d-1..d-4"
        slug: dseries-xlr-3
      - bays: "d-5..d-8"
        slug: dseries-ethercon
  - id: custom-rot
    name: Rotated Port Panel
    uStart: 6
    uHeight: 1
    face: front
    ports:
      - portId: c13-rot90
        face: rear
        connector: c13
        category: power
        dxMm: 100
        dyMm: 22.2
        rotationDeg: 90
      - portId: rj45-inv
        face: front
        connector: rj45
        category: data
        dxMm: 100
        dyMm: 22.2
        rotationDeg: 180
hardware:
  - id: pdu-8p
    kind: pdu-0u
    slug: generic-pdu-0u-8p
    face: rear
    side: right
cables:
  - id: c-pwr-rot
    type: power-ac
    from: pdu-8p:out1
    to: custom-rot:c13-rot90
`,
      { view: "side-by-side" },
    );
    expect(v2CleanRes.ok).toBe(true);
    expect(v2CleanRes.diagnostics).toEqual([]);
    expect(v2CleanRes.ports?.get("dpanel-1:d-1/front")?.connector).toBe("xlr-3");
    expect(v2CleanRes.ports?.get("dpanel-1:d-5/rear")?.connector).toBe("ethercon");
    expect(v2CleanRes.ports?.get("custom-rot:c13-rot90")?.rotationDeg).toBe(90);
    expect(v2CleanRes.ports?.get("custom-rot:rj45-inv")?.rotationDeg).toBe(180);
    expect(v2CleanRes.ports?.get("pdu-8p:out8")?.connector).toBe("nema-5-15");

    // 4. PORT_OVERLAP and PORT_OUT_OF_BOUNDS detection with rotationDeg dimensions
    const eff90 = getPortEffectiveDimensions("c13", 90);
    expect(eff90.widthMm).toBe(PORT_STANDARDS.c13.heightMm);
    expect(eff90.heightMm).toBe(PORT_STANDARDS.c13.widthMm);
    const overlapOobRes = renderRack(`
schemaVersion: "2.0.0"
uTotal: 4
widthMm: 800
devices:
  - id: bad-geom
    uStart: 4
    uHeight: 1
    face: front
    ports:
      - portId: p1
        face: front
        connector: xlr-3
        category: audio
        dxMm: 100
        dyMm: 22.2
      - portId: p2
        face: front
        connector: xlr-3
        category: audio
        dxMm: 110
        dyMm: 22.2
      - portId: p-oob
        face: front
        connector: rj45
        category: data
        dxMm: 472
        dyMm: 22.2
`);
    expect(overlapOobRes.ok).toBe(true);
    expect(overlapOobRes.diagnostics.some((d) => d.code === "PORT_OVERLAP")).toBe(true);
    expect(overlapOobRes.diagnostics.some((d) => d.code === "PORT_OUT_OF_BOUNDS")).toBe(true);

    // 5. packages/core/standards/ports.json exports all 50 connectors matching PORT_STANDARDS
    const portsJson = JSON.parse(await readDocFile("packages/core/standards/ports.json")) as {
      schemaVersion: string;
      unit: string;
      connectors: Record<string, { widthMm: number; heightMm: number }>;
    };
    expect(portsJson.schemaVersion).toBe("2.2.0");
    expect(portsJson.unit).toBe("mm");
    expect(Object.keys(portsJson.connectors).length).toBe(50);
    expect(portsJson.connectors.rj45?.widthMm).toBe(PORT_STANDARDS.rj45.widthMm);
    expect(portsJson.connectors["xlr-3"]?.heightMm).toBe(PORT_STANDARDS["xlr-3"].heightMm);
  });

  it("places every bundle tie strictly on actual straight cable segments (zero floating ties) across all 14 docs/examples.md racks", async () => {
    interface ParsedLine {
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
    }

    function parseStraightLineSegments(svgPathD: string): ParsedLine[] {
      const tokens = svgPathD.match(/[MLAC]|-?\d+(?:\.\d+)?/g) ?? [];
      const lines: ParsedLine[] = [];
      let i = 0;
      let x = 0;
      let y = 0;
      const num = (): number => Number(tokens[i++]);
      while (i < tokens.length) {
        const cmd = tokens[i++];
        if (cmd === "M") {
          x = num();
          y = num();
        } else if (cmd === "L") {
          const nx = num();
          const ny = num();
          if (Math.hypot(nx - x, ny - y) > 1e-4) {
            lines.push({ x1: x, y1: y, x2: nx, y2: ny });
          }
          x = nx;
          y = ny;
        } else if (cmd === "A") {
          // A rx ry x-axis-rotation large-arc-flag sweep-flag x y
          i += 5;
          x = num();
          y = num();
        } else if (cmd === "C") {
          // C x1 y1 x2 y2 x y
          i += 4;
          x = num();
          y = num();
        }
      }
      return lines;
    }

    const examplesMd = await readDocFile("docs/examples.md");
    const blocks = [...examplesMd.matchAll(/```rack\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");
    expect(blocks.length).toBe(14);

    let totalTiesChecked = 0;
    for (let idx = 0; idx < blocks.length; idx++) {
      const res = renderRack(blocks[idx] as string);
      expect(res.ok, `Example #${idx + 1} failed to render`).toBe(true);
      const ties = res.routeResult?.bundleTies ?? [];
      const segments = res.routeResult?.segments ?? [];

      for (const tie of ties) {
        totalTiesChecked += 1;
        expect(tie.cableIds.length).toBeGreaterThanOrEqual(1);
        const halfSpan = tie.spanMm / 2 + 0.05;

        for (const cableId of tie.cableIds) {
          const matchingSegs = segments.filter((s) => s.cableId === cableId && s.face === tie.face);
          expect(
            matchingSegs.length,
            `Example #${idx + 1}: tie references missing cable ${cableId} on ${tie.face}`,
          ).toBeGreaterThan(0);

          // Category separation check: never mix power with non-power
          for (const seg of matchingSegs) {
            const segGroup = seg.category === "power" ? "power" : "data";
            expect(segGroup).toBe(tie.categoryGroup);
          }

          // Every cable in tie.cableIds must have an actual straight segment covering the tie station
          // (either on the main routed run or on a continuous dressed slack wrap path).
          const onStraightSegment = matchingSegs.some((seg) => {
            const lines = [
              ...parseStraightLineSegments(seg.svgPathD),
              ...(seg.slackLoop?.svgPathD ? parseStraightLineSegments(seg.slackLoop.svgPathD) : []),
            ];
            return lines.some((ln) => {
              if (tie.orientation === "horizontal") {
                if (Math.abs(ln.x1 - ln.x2) > 0.05) return false;
                const x = (ln.x1 + ln.x2) / 2;
                const yLo = Math.min(ln.y1, ln.y2);
                const yHi = Math.max(ln.y1, ln.y2);
                return (
                  tie.yMm > yLo + 0.5 &&
                  tie.yMm < yHi - 0.5 &&
                  x >= tie.xMm - halfSpan &&
                  x <= tie.xMm + halfSpan
                );
              }
              if (Math.abs(ln.y1 - ln.y2) > 0.05) return false;
              const y = (ln.y1 + ln.y2) / 2;
              const xLo = Math.min(ln.x1, ln.x2);
              const xHi = Math.max(ln.x1, ln.x2);
              return (
                tie.xMm > xLo + 0.5 &&
                tie.xMm < xHi - 0.5 &&
                y >= tie.yMm - halfSpan &&
                y <= tie.yMm + halfSpan
              );
            });
          });
          expect(
            onStraightSegment,
            `Example #${idx + 1}: tie (${tie.xMm}, ${tie.yMm}) does not lie on straight segment of ${cableId}`,
          ).toBe(true);
        }
      }
    }

    // Example #12 (Church Broadcast) has real multi-cable bundles with ties verified above
    expect(totalTiesChecked).toBeGreaterThanOrEqual(3);
  });

  it("verifies Example 11 (Church Broadcast) and Example 12 (Lengths & Slack) render clean continuous slack, cabinet entries, and non-overlapping external badges", async () => {
    const examplesMd = await readDocFile("docs/examples.md");
    const blocks = [...examplesMd.matchAll(/```rack\n([\s\S]*?)```/g)].map((m) => m[1] ?? "");

    const ex11Yaml = blocks[11];
    const ex12Yaml = blocks[12];
    expect(ex11Yaml).toContain("Church Broadcast");
    expect(ex12Yaml).toContain("Standard Cable Lengths");

    // Example 11: zero stacked coils on external runs, non-overlapping Stage Box A / FOH Console badges
    const ex11 = renderRack(ex11Yaml as string, { view: "side-by-side" });
    expect(ex11.ok).toBe(true);
    expect(ex11.diagnostics).toEqual([]);
    expect(ex11.svg ?? "").not.toMatch(/<text[^>]*>\d+x<\/text>/);

    // Example 11: XLR-3 mixer inputs render female and outputs render male
    const ex11Svg = ex11.svg ?? "";
    const mixerIn1 = ex11Svg.match(/<g[^>]*data-port-id="rd-av-mixer-3u_in-1"[^>]*>/)?.[0] ?? "";
    const mixerOut1 = ex11Svg.match(/<g[^>]*data-port-id="rd-av-mixer-3u_out-1"[^>]*>/)?.[0] ?? "";
    expect(mixerIn1).toContain('data-gender="female"');
    expect(mixerIn1).toContain("XLR-3 (Female)");
    expect(mixerOut1).toContain('data-gender="male"');
    expect(mixerOut1).toContain("XLR-3 (Male)");

    // Example 14: explicit gender overrides on DB9 RS-422 and XLR-5 intercom
    const ex14Yaml = blocks[13];
    const ex14 = renderRack(ex14Yaml as string, { view: "side-by-side" });
    expect(ex14.ok).toBe(true);
    expect(ex14.ports?.get("bc-deck-ctrl:rs422-1")?.gender).toBe("female");
    expect(ex14.ports?.get("bc-intercom:ic-1")?.gender).toBe("male");
    expect(ex14.ports?.get("bc-deck-ctrl:ic-in")?.gender).toBe("female");
    expect(ex14.svg ?? "").toContain('data-port-id="rd-bc-deck-ctrl_rs422-1" data-connector="db9"');
    expect(
      ex14.svg?.match(/<g[^>]*data-port-id="rd-bc-deck-ctrl_rs422-1"[^>]*>/)?.[0] ?? "",
    ).toContain('data-gender="female"');
    expect(ex14.svg?.match(/<g[^>]*data-port-id="rd-bc-intercom_ic-1"[^>]*>/)?.[0] ?? "").toContain(
      'data-gender="male"',
    );

    const ex11ExternalIds = [
      "c-av-ptz-ext",
      "c-av-aes50-stage",
      "c-av-foh-ext",
      "c-av-dmx-truss",
      "c-av-pwr-dmx",
    ];
    for (const extId of ex11ExternalIds) {
      const segs = (ex11.routeResult?.segments ?? []).filter((s) => s.cableId === extId);
      expect(segs.length).toBeGreaterThan(0);
      for (const seg of segs) {
        expect(seg.slackLoop).toBeUndefined();
        expect(seg.excessSlackMm ?? 0).toBe(0);
      }
    }

    const stageExit = ex11.routeResult?.segments.find(
      (s) => s.cableId === "c-av-aes50-stage",
    )?.externalExit;
    const fohExit = ex11.routeResult?.segments.find(
      (s) => s.cableId === "c-av-foh-ext",
    )?.externalExit;
    expect(stageExit?.badgeXMm).toBeDefined();
    expect(fohExit?.badgeXMm).toBeDefined();
    expect(Math.abs((stageExit?.badgeXMm ?? 0) - (fohExit?.badgeXMm ?? 0))).toBeGreaterThanOrEqual(
      40,
    );

    // Example 12: continuous spool wrap, vertical hairpin, cabinet entries, and external inRackSlack
    const ex12 = renderRack(ex12Yaml as string, { view: "4-wide" });
    expect(ex12.ok).toBe(true);
    expect(ex12.diagnostics).toEqual([]);
    const ex12Svg = ex12.svg ?? "";
    expect(ex12Svg).not.toMatch(/<text[^>]*>\d+x<\/text>/);
    expect(ex12Svg).toContain('data-slack-method="spool-racetrack"');
    expect(ex12Svg).toContain('data-slack-method="vertical-hairpin"');
    expect(ex12Svg).toContain('data-cabinet-entry="rd-entry-roof-data"');
    expect(ex12Svg).toContain('data-cabinet-entry="rd-entry-floor-power"');
    expect(ex12Svg).toContain("Roof Data Brush Entry");

    const spoolPatchSeg = ex12.routeResult?.segments.find(
      (s) => s.cableId === "c-len-spool-patch" && s.slackLoop !== undefined,
    );
    expect(spoolPatchSeg?.slackLoop?.method).toBe("spool-racetrack");
    expect(spoolPatchSeg?.slackLoop?.svgPathD).toBeDefined();

    const fiberSeg = ex12.routeResult?.segments.find(
      (s) => s.cableId === "c-len-fiber-srv" && s.slackLoop !== undefined,
    );
    expect(fiberSeg?.slackLoop).toBeDefined();

    const extTrunkSeg = ex12.routeResult?.segments.find((s) => s.cableId === "c-len-ext-trunk");
    expect(extTrunkSeg?.externalExit?.entryId).toBe("entry-roof-data");
    expect(extTrunkSeg?.slackLoop).toBeDefined();
  });
});
