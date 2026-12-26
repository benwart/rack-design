import { describe, expect, it } from "vitest";
import {
  BUILTIN_SHELF_ITEMS,
  computeShelfGeometry,
  createDefaultRegistry,
  parseRackYaml,
  renderRack,
  resolveDeviceShelf,
  resolveShelfItems,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../../src/index.js";

describe("Rack shelf & desktop item built-in catalogs", () => {
  it("registers generic-1u-shelf, generic-2u-shelf, and built-in desktop shelf items", () => {
    const registry = createDefaultRegistry();

    const shelf1u = registry.getMetadata("generic-1u-shelf");
    expect(shelf1u?.uHeight).toBe(1);
    expect(shelf1u?.shelf?.mountStyle).toBe("cantilever");
    expect(shelf1u?.shelf?.supportDirection).toBe("below");
    expect(shelf1u?.shelf?.deckThicknessMm).toBe(3);
    expect(shelf1u?.shelf?.usableWidthMm).toBe(440);
    expect(shelf1u?.shelf?.maxLoadKg).toBe(20);

    const shelf2u = registry.getMetadata("generic-2u-shelf");
    expect(shelf2u?.uHeight).toBe(2);
    expect(shelf2u?.shelf?.supportDirection).toBe("below");
    expect(shelf2u?.shelf?.deckThicknessMm).toBe(3);
    expect(shelf2u?.shelf?.usableWidthMm).toBe(440);
    expect(shelf2u?.shelf?.maxLoadKg).toBe(35);

    expect(BUILTIN_SHELF_ITEMS.length).toBeGreaterThanOrEqual(3);
    const mini = registry.getShelfItem("generic-mini-desktop");
    expect(mini?.widthMm).toBe(197);
    expect(mini?.heightMm).toBe(36);
    expect(mini?.weightKg).toBe(1.2);
    expect(mini?.ports.some((p) => p.face === "front" && p.connector === "usb-c")).toBe(true);
    expect(mini?.ports.some((p) => p.face === "rear" && p.connector === "rj45")).toBe(true);

    const miniTall = registry.getShelfItem("generic-mini-desktop-tall");
    expect(miniTall?.widthMm).toBe(127);
    expect(miniTall?.heightMm).toBe(50);
    expect(miniTall?.weightKg).toBe(0.73);

    const modem = registry.getShelfItem("generic-isp-modem");
    expect(modem?.widthMm).toBe(180);
    expect(modem?.heightMm).toBe(34);
    expect(modem?.weightKg).toBe(0.6);
  });
});

describe("Rack shelf DSL parsing & security bounds", () => {
  it("parses shelf specs and shelfItems cleanly", () => {
    const parsed = parseRackYaml(`
name: Shelf Parse Test
uTotal: 6
widthMm: 800
devices:
  - id: shelf-2u
    name: 2U Desktop Shelf
    slug: generic-2u-shelf
    uStart: 2
    uHeight: 2
    face: front
    shelf:
      mountStyle: four-post
      supportDirection: below
      supportU: 1
      deckThicknessMm: 3
      usableWidthMm: 440
      clearanceU: 2
      maxLoadKg: 35
    shelfItems:
      - id: mac-studio
        slug: generic-mini-desktop-tall
        name: Build Host
      - id: ont-1
        slug: generic-isp-modem
        name: Fiber ONT
`);
    expect(parsed.ok).toBe(true);
    expect(parsed.diagnostics).toEqual([]);
    expect(parsed.spec?.devices[0]?.shelf?.mountStyle).toBe("four-post");
    expect(parsed.spec?.devices[0]?.shelfItems?.length).toBe(2);
  });

  it("rejects out-of-bounds shelf specs, unsafe names, excessive items, duplicate IDs, and prototype pollution", () => {
    const badShelfSpec = parseRackYaml(`
uTotal: 4
devices:
  - id: s1
    uStart: 1
    uHeight: 1
    shelf:
      mountStyle: magnetic
      supportDirection: sideways
      deckThicknessMm: 99
      usableWidthMm: 600
      clearanceU: 99
      maxLoadKg: -5
`);
    expect(badShelfSpec.ok).toBe(false);
    expect(badShelfSpec.diagnostics.filter((d) => d.code === "INVALID_SHELF_SPEC").length).toBe(6);

    const badName = parseRackYaml(`
uTotal: 4
devices:
  - id: s1
    slug: generic-1u-shelf
    uStart: 1
    uHeight: 1
    shelfItems:
      - id: item-1
        name: "<script>alert(1)</script>"
`);
    expect(badName.ok).toBe(false);
    expect(badName.diagnostics.some((d) => d.code === "INVALID_SHELF_ITEM_NAME")).toBe(true);

    const dupIds = parseRackYaml(`
uTotal: 4
devices:
  - id: s1
    slug: generic-1u-shelf
    uStart: 1
    uHeight: 1
    shelfItems:
      - id: box-1
        slug: generic-mini-desktop
      - id: box-1
        slug: generic-isp-modem
`);
    expect(dupIds.ok).toBe(false);
    expect(dupIds.diagnostics.some((d) => d.code === "DUPLICATE_ID")).toBe(true);

    const tooManyItems = parseRackYaml(`
uTotal: 4
devices:
  - id: s1
    slug: generic-1u-shelf
    uStart: 1
    uHeight: 1
    shelfItems:
${Array.from({ length: 17 }, (_, i) => `      - id: item-${i + 1}\n        widthMm: 20\n        heightMm: 20`).join("\n")}
`);
    expect(tooManyItems.ok).toBe(false);
    expect(tooManyItems.diagnostics.some((d) => d.code === "MAX_SHELF_ITEMS_EXCEEDED")).toBe(true);

    const protoPollute = parseRackYaml(`
uTotal: 4
devices:
  - id: s1
    slug: generic-1u-shelf
    uStart: 1
    uHeight: 1
    shelfItems:
      - id: item-1
        __proto__:
          polluted: true
`);
    expect(protoPollute.ok).toBe(false);
    expect(protoPollute.diagnostics.some((d) => d.code === "FORBIDDEN_KEY")).toBe(true);
  });
});

describe("Rack shelf geometry, cableable ports, and open-shelf SVG rendering", () => {
  it("computes bottom deck flush alignment, usable headroom, and exact shelf item port coordinates", () => {
    const result = renderRack(
      `
name: Rack Shelves & Desktop Devices
uTotal: 10
widthMm: 800
devices:
  - id: sw-core
    name: Core 24P Switch
    slug: generic-switch-24p-poe
    uStart: 10
    uHeight: 1
    face: front
    isFullDepth: true
  - id: shelf-2u
    name: 2U Desktop Shelf
    slug: generic-2u-shelf
    uStart: 5
    uHeight: 2
    face: front
    shelfItems:
      - id: mini-tall
        slug: generic-mini-desktop-tall
        name: Tall Mini PC
      - id: modem-1
        slug: generic-isp-modem
        name: ISP Modem
  - id: shelf-1u
    name: 1U Cantilever Shelf
    slug: generic-1u-shelf
    uStart: 3
    uHeight: 1
    face: front
    shelfItems:
      - id: mini-low
        slug: generic-mini-desktop
        name: Low-Profile Mini
  - id: pdu-rear
    name: Rear 1U PDU
    slug: generic-pdu-1u
    uStart: 1
    uHeight: 1
    face: rear
hardware:
  - id: brush-8
    kind: brush-passthrough
    face: both
    uStart: 8
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-mini-tall-eth
    type: cat6a-utp
    from: shelf-2u:mini-tall/eth0
    to: sw-core:eth1
    viaPassthroughId: brush-8
    label: Tall Mini 10G
  - id: c-modem-eth
    type: cat6a-utp
    from: shelf-2u:modem-1/eth0
    to: sw-core:eth2
    viaPassthroughId: brush-8
    label: ISP 2.5G
  - id: c-mini-low-eth
    type: cat6a-utp
    from: shelf-1u:mini-low/eth0
    to: sw-core:eth3
    viaPassthroughId: brush-8
    label: Low Mini 10G
  - id: c-mini-tall-pwr
    type: power-ac
    from: pdu-rear:out1
    to: shelf-2u:mini-tall/psu0
    label: Tall Mini AC
`,
      { view: "side-by-side" },
    );

    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.spec).toBeDefined();

    const registry = createDefaultRegistry();
    const shelf2uDev = result.spec?.devices.find((d) => d.id === "shelf-2u");
    expect(shelf2uDev).toBeDefined();
    if (!result.spec || !shelf2uDev) {
      throw new Error("Expected shelf-2u");
    }

    const shelfSpec = resolveDeviceShelf(shelf2uDev, registry.getMetadata("generic-2u-shelf"));
    expect(shelfSpec).toBeDefined();
    if (!shelfSpec) {
      throw new Error("Expected shelf spec");
    }

    const geom = computeShelfGeometry({
      rack: result.spec,
      device: shelf2uDev,
      shelf: shelfSpec,
      panelLeftMm: sideChannelWidthMm(800),
    });

    // 2U * 44.45 - 3 = 85.9 mm usable headroom
    expect(geom.usableHeightMm).toBeCloseTo(2 * U_HEIGHT_MM - 3, 2);
    expect(geom.shelfBottomYMm).toBeCloseTo(uToTopYMm(10, 5, 1) + U_HEIGHT_MM, 2);
    expect(geom.deckTopYMm).toBeCloseTo(geom.shelfBottomYMm - 3, 2);

    const items = resolveShelfItems({
      device: shelf2uDev,
      shelfGeom: geom,
      resolveShelfItem: (slug) => registry.getShelfItem(slug),
    });
    expect(items.length).toBe(2);
    for (const item of items) {
      // Every item rests flush on top of the metal deck
      expect(item.yMm + item.heightMm).toBeCloseTo(geom.deckTopYMm, 3);
    }

    // Verify cableable ports sit inside each shelf item's bounding box
    const tallEth = result.ports?.get("shelf-2u:mini-tall/eth0");
    const tallItem = items[0];
    expect(tallEth).toBeDefined();
    expect(tallItem).toBeDefined();
    if (tallEth && tallItem) {
      expect(tallEth.xMm).toBeGreaterThan(tallItem.xMm);
      expect(tallEth.xMm).toBeLessThan(tallItem.xMm + tallItem.widthMm);
      expect(tallEth.yMm).toBeGreaterThan(tallItem.yMm);
      expect(tallEth.yMm).toBeLessThan(tallItem.yMm + tallItem.heightMm);
      expect(tallEth.face).toBe("rear");
      expect(tallEth.connector).toBe("rj45");
    }

    // Verify open-shelf SVG structure and absence of native <title> inside shelf markup
    const svg = result.svg ?? "";
    expect(svg).toContain('data-shelf-device="true"');
    expect(svg).toContain('data-shelf-headroom="true"');
    expect(svg).toContain('data-shelf-support="below"');
    expect(svg).toContain('data-shelf-deck="true"');
    expect(svg).toContain('data-shelf-item="rd-shelf-2u_mini-tall"');
    expect(svg).toContain('data-shelf-item="rd-shelf-2u_modem-1"');
    expect(svg).toContain('data-shelf-item="rd-shelf-1u_mini-low"');

    const shelfGroups = svg.match(/<g data-rack-shelf="[^"]+"[\s\S]*?<\/g><\/g>/g) ?? [];
    expect(shelfGroups.length).toBeGreaterThanOrEqual(2);
    for (const group of shelfGroups) {
      expect(group).not.toContain("<title>");
    }
  });

  it("enforces cable connector compatibility on shelf item ports", () => {
    const result = renderRack(`
name: Shelf Port Mismatch
uTotal: 6
widthMm: 800
devices:
  - id: sw-1
    slug: generic-switch-24p-poe
    uStart: 6
    uHeight: 1
    face: front
  - id: shelf-2u
    slug: generic-2u-shelf
    uStart: 2
    uHeight: 2
    face: front
    shelfItems:
      - id: mini-1
        slug: generic-mini-desktop-tall
hardware:
  - id: brush-4
    kind: brush-passthrough
    face: both
    uStart: 4
    uHeight: 1
    areaMm2: 1800
cables:
  - id: c-bad
    type: cat6
    from: shelf-2u:mini-1/hdmi0
    to: sw-1:eth1
    viaPassthroughId: brush-4
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics.some((d) => d.code === "PORT_CABLE_INCOMPATIBLE")).toBe(true);
  });
});

describe("Rack shelf validation diagnostics", () => {
  it("emits SHELF_HEIGHT_OVERFLOW, SHELF_WIDTH_OVERFLOW, SHELF_ITEM_COLLISION, SHELF_CLEARANCE_COLLISION, and SHELF_LOAD_EXCEEDED", () => {
    const result = renderRack(`
name: Shelf Validation Errors
uTotal: 8
widthMm: 800
devices:
  - id: shelf-1u-tall-item
    name: 1U Shelf (Height + Load Errors)
    slug: generic-1u-shelf
    uStart: 7
    uHeight: 1
    face: front
    shelf:
      maxLoadKg: 5
    shelfItems:
      - id: tall-mini
        slug: generic-mini-desktop-tall
        weightKg: 6
  - id: shelf-collision
    name: 2U Shelf (Item Collision + Width Overflow)
    slug: generic-2u-shelf
    uStart: 4
    uHeight: 2
    face: front
    shelfItems:
      - id: box-a
        name: Box A
        widthMm: 200
        heightMm: 35
        xOffsetMm: 10
      - id: box-b
        name: Box B
        widthMm: 200
        heightMm: 35
        xOffsetMm: 150
      - id: box-overflow
        name: Overflow Box
        widthMm: 120
        heightMm: 35
        xOffsetMm: 380
  - id: shelf-clearance
    name: 1U Shelf with 2U Headroom
    slug: generic-1u-shelf
    uStart: 1
    uHeight: 1
    face: front
    shelf:
      clearanceU: 2
    shelfItems:
      - id: mini-tall
        slug: generic-mini-desktop-tall
  - id: sw-intruder
    name: Intruding Switch in Headroom
    slug: generic-switch-24p-poe
    uStart: 2
    uHeight: 1
    face: front
`);
    expect(result.ok).toBe(true);
    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain("SHELF_HEIGHT_OVERFLOW");
    expect(codes).toContain("SHELF_LOAD_EXCEEDED");
    expect(codes).toContain("SHELF_ITEM_COLLISION");
    expect(codes).toContain("SHELF_WIDTH_OVERFLOW");
    expect(codes).toContain("SHELF_CLEARANCE_COLLISION");

    expect(result.diagnostics.find((d) => d.code === "SHELF_HEIGHT_OVERFLOW")?.severity).toBe(
      "error",
    );
    expect(result.diagnostics.find((d) => d.code === "SHELF_WIDTH_OVERFLOW")?.severity).toBe(
      "error",
    );
    expect(result.diagnostics.find((d) => d.code === "SHELF_ITEM_COLLISION")?.severity).toBe(
      "error",
    );
    expect(result.diagnostics.find((d) => d.code === "SHELF_CLEARANCE_COLLISION")?.severity).toBe(
      "error",
    );
    expect(result.diagnostics.find((d) => d.code === "SHELF_LOAD_EXCEEDED")?.severity).toBe(
      "warning",
    );
  });

  it("emits SHELF_WIDTH_OVERFLOW when auto-laid-out items exceed usableWidthMm without false collision", () => {
    const result = renderRack(`
name: Auto Layout Width Overflow
uTotal: 4
widthMm: 800
devices:
  - id: shelf-1u
    slug: generic-1u-shelf
    uStart: 2
    uHeight: 1
    face: front
    shelfItems:
      - id: a
        widthMm: 240
        heightMm: 30
      - id: b
        widthMm: 240
        heightMm: 30
`);
    expect(result.ok).toBe(true);
    const codes = result.diagnostics.map((d) => d.code);
    expect(codes).toContain("SHELF_WIDTH_OVERFLOW");
    expect(codes).not.toContain("SHELF_ITEM_COLLISION");
  });

  it("allows opposite-face shelf items to share horizontal X without SHELF_ITEM_COLLISION", () => {
    const result = renderRack(`
name: Front and Rear Shelf Items
uTotal: 4
widthMm: 800
devices:
  - id: shelf-1u
    slug: generic-1u-shelf
    uStart: 2
    uHeight: 1
    face: front
    shelfItems:
      - id: front-box
        widthMm: 180
        heightMm: 34
        align: left
        face: front
      - id: rear-box
        widthMm: 180
        heightMm: 34
        align: left
        face: rear
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
  });
});

describe("Graceful progressive fallback for non-shelf devices", () => {
  it("renders standard racks identically with zero shelf markup and zero diagnostics", () => {
    const result = renderRack(`
name: Standard Non-Shelf Rack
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
    expect(result.svg).not.toContain("data-rack-shelf=");
    expect(result.svg).not.toContain("data-shelf-device=");
  });
});
