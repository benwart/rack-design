import { describe, expect, it } from "vitest";
import { parseRackYaml } from "../../src/dsl/parse.js";
import { resolvePorts } from "../../src/registry/index.js";
import {
  computeModuleBayGeometries,
  resolveInstalledModules,
  resolveModulePorts,
} from "../../src/registry/module-layout.js";
import {
  computePcieSlotGeometries,
  resolveCardPorts,
  resolveInstalledCards,
} from "../../src/registry/pcie-layout.js";
import {
  computeShelfGeometry,
  resolveShelfItemPorts,
  resolveShelfItems,
} from "../../src/registry/shelf-layout.js";
import { composeRackSvg } from "../../src/render/compose-svg.js";
import type {
  AddInCardSpec,
  DevicePlacement,
  ModuleSpec,
  RackSpec,
  RenderOptions,
  ShelfItemCatalogSpec,
} from "../../src/types.js";

function renderRack(rack: RackSpec, options?: RenderOptions): string {
  return composeRackSvg(rack, resolvePorts(rack), options);
}

describe("component faceplate images: DSL parsing & security validation", () => {
  it("parses front and rear imageHref fields on modules (including ranges), shelfItems, and cards", () => {
    const yaml = `
schemaVersion: "2.0.0"
uTotal: 6
widthMm: 600
devices:
  - id: tray-1
    slug: generic-1u-module-tray-4bay
    uStart: 1
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        slug: generic-mini-kvm
        imageHref: ./assets/kvm-front.png
        rearImageHref: ./assets/kvm-rear.webp
      - bays: "bay-2..bay-3"
        slug: generic-mini-compute
        image_href: images/compute-front.jpg
        rear_image_href: images/compute-rear.jpeg
  - id: shelf-1
    slug: generic-2u-shelf
    uStart: 2
    uHeight: 2
    face: front
    shelfItems:
      - id: mini-1
        slug: generic-mini-desktop
        imageHref: ./assets/mini-front.png
        rearImageHref: ./assets/mini-rear.png
  - id: srv-1
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    isFullDepth: true
    cards:
      - slot: slot-1
        slug: generic-nic-2x10g-sfp+
        image: ./assets/nic-front.png
        rearImage: ./assets/nic-rear.png
`;
    const parsed = parseRackYaml(yaml);
    expect(parsed.ok, JSON.stringify(parsed.diagnostics)).toBe(true);
    expect(parsed.spec).toBeDefined();

    const tray = parsed.spec?.devices.find((d) => d.id === "tray-1");
    expect(tray?.modules).toHaveLength(3);
    expect(tray?.modules?.[0]?.imageHref).toBe("./assets/kvm-front.png");
    expect(tray?.modules?.[0]?.rearImageHref).toBe("./assets/kvm-rear.webp");
    expect(tray?.modules?.[1]?.bay).toBe("bay-2");
    expect(tray?.modules?.[1]?.imageHref).toBe("images/compute-front.jpg");
    expect(tray?.modules?.[1]?.rearImageHref).toBe("images/compute-rear.jpeg");
    expect(tray?.modules?.[2]?.bay).toBe("bay-3");
    expect(tray?.modules?.[2]?.imageHref).toBe("images/compute-front.jpg");

    const shelf = parsed.spec?.devices.find((d) => d.id === "shelf-1");
    expect(shelf?.shelfItems?.[0]?.imageHref).toBe("./assets/mini-front.png");
    expect(shelf?.shelfItems?.[0]?.rearImageHref).toBe("./assets/mini-rear.png");

    const srv = parsed.spec?.devices.find((d) => d.id === "srv-1");
    expect(srv?.cards?.[0]?.imageHref).toBe("./assets/nic-front.png");
    expect(srv?.cards?.[0]?.rearImageHref).toBe("./assets/nic-rear.png");
  });

  it("rejects unsafe schemes and gates https image hrefs behind allowHttpsImages", () => {
    const unsafeYaml = `
schemaVersion: "2.0.0"
uTotal: 6
widthMm: 600
devices:
  - id: tray-1
    slug: generic-1u-module-tray-4bay
    uStart: 1
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        imageHref: "javascript:alert(1)"
      - bay: bay-2
        rearImageHref: "data:text/html,<script>alert(1)</script>"
  - id: shelf-1
    slug: generic-2u-shelf
    uStart: 2
    uHeight: 2
    face: front
    shelfItems:
      - id: bad-shelf
        imageHref: "data:image/png;base64,AAAA"
        rearImageHref: "../escape.png"
  - id: srv-1
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    cards:
      - slot: slot-1
        rearImageHref: "javascript:void(0)"
`;
    const unsafeRes = parseRackYaml(unsafeYaml, { allowHttpsImages: true });
    expect(unsafeRes.ok).toBe(false);
    const invalidCodes = unsafeRes.diagnostics.filter((d) => d.code === "INVALID_IMAGE_HREF");
    expect(invalidCodes).toHaveLength(5);

    const httpsYaml = `
schemaVersion: "2.0.0"
uTotal: 6
widthMm: 600
devices:
  - id: tray-1
    slug: generic-1u-module-tray-4bay
    uStart: 1
    uHeight: 1
    face: front
    modules:
      - bay: bay-1
        imageHref: "https://cdn.example.com/mod.png"
  - id: shelf-1
    slug: generic-2u-shelf
    uStart: 2
    uHeight: 2
    face: front
    shelfItems:
      - id: mini-1
        imageHref: "https://cdn.example.com/mini.png"
  - id: srv-1
    slug: generic-server-2u
    uStart: 4
    uHeight: 2
    face: front
    cards:
      - slot: slot-1
        rearImageHref: "https://cdn.example.com/nic.png"
`;
    const denied = parseRackYaml(httpsYaml, { allowHttpsImages: false });
    expect(denied.ok).toBe(false);
    expect(denied.diagnostics.filter((d) => d.code === "INVALID_IMAGE_HREF")).toHaveLength(3);

    const allowed = parseRackYaml(httpsYaml, { allowHttpsImages: true });
    expect(allowed.ok, JSON.stringify(allowed.diagnostics)).toBe(true);
    expect(allowed.spec?.devices[0]?.modules?.[0]?.imageHref).toBe(
      "https://cdn.example.com/mod.png",
    );
    expect(allowed.spec?.devices[1]?.shelfItems?.[0]?.imageHref).toBe(
      "https://cdn.example.com/mini.png",
    );
    expect(allowed.spec?.devices[2]?.cards?.[0]?.rearImageHref).toBe(
      "https://cdn.example.com/nic.png",
    );
  });
});

describe("component faceplate images: catalog resolution & per-instance overrides", () => {
  it("resolves catalog imageHref/rearImageHref and lets instance fields override them", () => {
    const customModule: ModuleSpec = {
      slug: "custom-mod",
      name: "Custom Module",
      widthMm: 100,
      heightMm: 36,
      imageHref: "./catalog/mod-front.png",
      rearImageHref: "./catalog/mod-rear.png",
      ports: [],
    };
    const modDevice: DevicePlacement = {
      id: "tray",
      uStart: 1,
      uHeight: 1,
      face: "front",
      moduleBays: [
        { id: "b1", widthMm: 108, face: "both" },
        { id: "b2", widthMm: 108, face: "both" },
      ],
      modules: [
        { bay: "b1", slug: "custom-mod" },
        { bay: "b2", slug: "custom-mod", imageHref: "./override/mod-front.png" },
      ],
    };
    const bayGeoms = computeModuleBayGeometries({
      bays: modDevice.moduleBays ?? [],
      bodyLeftMm: 75,
      bodyWidthMm: 450,
      deviceTopYMm: 0,
      deviceHeightMm: 44.45,
    });
    const mods = resolveInstalledModules({
      device: modDevice,
      bayGeometries: bayGeoms,
      resolveModule: (slug) => (slug === "custom-mod" ? customModule : undefined),
    });
    expect(mods[0]?.imageHref).toBe("./catalog/mod-front.png");
    expect(mods[0]?.rearImageHref).toBe("./catalog/mod-rear.png");
    expect(mods[1]?.imageHref).toBe("./override/mod-front.png");
    expect(mods[1]?.rearImageHref).toBe("./catalog/mod-rear.png");

    const customShelfItem: ShelfItemCatalogSpec = {
      slug: "custom-mini",
      name: "Custom Mini",
      widthMm: 160,
      heightMm: 36,
      imageHref: "./catalog/mini-front.png",
      rearImageHref: "./catalog/mini-rear.png",
      ports: [],
    };
    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [],
      hardware: [],
      cables: [],
    };
    const shelfDevice: DevicePlacement = {
      id: "shelf",
      uStart: 1,
      uHeight: 2,
      face: "front",
      shelf: {},
      shelfItems: [
        { id: "i1", slug: "custom-mini" },
        { id: "i2", slug: "custom-mini", rearImageHref: "./override/mini-rear.png" },
      ],
    };
    const shelfGeom = computeShelfGeometry({
      rack,
      device: shelfDevice,
      shelf: {},
      panelLeftMm: 58.7,
    });
    const shelfItems = resolveShelfItems({
      device: shelfDevice,
      shelfGeom,
      resolveShelfItem: (slug) => (slug === "custom-mini" ? customShelfItem : undefined),
    });
    expect(shelfItems[0]?.imageHref).toBe("./catalog/mini-front.png");
    expect(shelfItems[0]?.rearImageHref).toBe("./catalog/mini-rear.png");
    expect(shelfItems[1]?.imageHref).toBe("./catalog/mini-front.png");
    expect(shelfItems[1]?.rearImageHref).toBe("./override/mini-rear.png");

    const customCard: AddInCardSpec = {
      slug: "custom-nic",
      name: "Custom NIC",
      height: "low-profile",
      slotWidth: 1,
      imageHref: "./catalog/nic-front.png",
      rearImageHref: "./catalog/nic-rear.png",
      ports: [],
    };
    const cardDevice: DevicePlacement = {
      id: "srv",
      uStart: 1,
      uHeight: 2,
      face: "front",
      pcieSlots: [
        { id: "s1", height: "low-profile", face: "rear" },
        { id: "s2", height: "low-profile", face: "rear" },
      ],
      cards: [
        { slot: "s1", slug: "custom-nic" },
        { slot: "s2", slug: "custom-nic", rearImageHref: "./override/nic-rear.png" },
      ],
    };
    const slotGeoms = computePcieSlotGeometries({
      slots: cardDevice.pcieSlots ?? [],
      panelLeftMm: 58.7,
      deviceTopYMm: 0,
      deviceHeightMm: 88.9,
    });
    const cards = resolveInstalledCards({
      device: cardDevice,
      slotGeometries: slotGeoms,
      resolveAddInCard: (slug) => (slug === "custom-nic" ? customCard : undefined),
    });
    expect(cards[0]?.imageHref).toBe("./catalog/nic-front.png");
    expect(cards[0]?.rearImageHref).toBe("./catalog/nic-rear.png");
    expect(cards[1]?.imageHref).toBe("./catalog/nic-front.png");
    expect(cards[1]?.rearImageHref).toBe("./override/nic-rear.png");
  });
});

describe("component port coordinates: dxMm/dyMm, nx/ny, and auto-placement fallback", () => {
  it("resolves explicit dxMm/dyMm, normalized nx/ny, and auto-placement on modules, shelf items, and cards", () => {
    // Module ports
    const modDevice: DevicePlacement = {
      id: "tray",
      uStart: 1,
      uHeight: 1,
      face: "front",
      moduleBays: [{ id: "b1", widthMm: 100, heightMm: 40, dxMm: 10, dyMm: 2, face: "front" }],
      modules: [
        {
          bay: "b1",
          widthMm: 100,
          heightMm: 40,
          ports: [
            { portId: "p-mm", face: "front", connector: "rj45", dxMm: 20, dyMm: 12 },
            { portId: "p-norm", face: "front", connector: "rj45", nx: 0.75, ny: 0.5 },
            { portId: "p-auto", face: "front", connector: "rj45" },
          ],
        },
      ],
    };
    const bayGeoms = computeModuleBayGeometries({
      bays: modDevice.moduleBays ?? [],
      bodyLeftMm: 100,
      bodyWidthMm: 450,
      deviceTopYMm: 50,
      deviceHeightMm: 44.45,
    });
    const [mod] = resolveInstalledModules({
      device: modDevice,
      bayGeometries: bayGeoms,
      resolveModule: () => undefined,
    });
    if (!mod) {
      throw new Error("Expected resolved module");
    }
    const modPorts = resolveModulePorts("tray", mod);
    expect(modPorts.find((p) => p.portId === "b1/p-mm")).toMatchObject({
      xMm: mod.xMm + 20,
      yMm: mod.yMm + 12,
    });
    expect(modPorts.find((p) => p.portId === "b1/p-norm")).toMatchObject({
      xMm: mod.xMm + 75,
      yMm: Number((mod.yMm + mod.renderHeightMm * 0.5).toFixed(3)),
    });
    const modAuto = modPorts.find((p) => p.portId === "b1/p-auto");
    expect(modAuto?.xMm).toBeGreaterThan(mod.xMm);
    expect(modAuto?.yMm).toBeCloseTo(mod.yMm + mod.renderHeightMm * 0.64, 2);

    // Shelf item ports
    const rack: RackSpec = {
      uTotal: 4,
      widthMm: 600,
      devices: [],
      hardware: [],
      cables: [],
    };
    const shelfDevice: DevicePlacement = {
      id: "shelf",
      uStart: 1,
      uHeight: 2,
      face: "front",
      shelf: {},
      shelfItems: [
        {
          id: "mini",
          widthMm: 200,
          heightMm: 40,
          xOffsetMm: 20,
          ports: [
            { portId: "p-mm", face: "front", connector: "usb-c", dxMm: 30, dyMm: 15 },
            { portId: "p-norm", face: "front", connector: "rj45", nx: 0.8, ny: 0.25 },
            { portId: "p-auto", face: "front", connector: "hdmi" },
          ],
        },
      ],
    };
    const shelfGeom = computeShelfGeometry({
      rack,
      device: shelfDevice,
      shelf: {},
      panelLeftMm: 58.7,
    });
    const [item] = resolveShelfItems({
      device: shelfDevice,
      shelfGeom,
      resolveShelfItem: () => undefined,
    });
    if (!item) {
      throw new Error("Expected resolved shelf item");
    }
    const shelfPorts = resolveShelfItemPorts("shelf", item);
    expect(shelfPorts.find((p) => p.portId === "mini/p-mm")).toMatchObject({
      xMm: Number((item.xMm + 30).toFixed(3)),
      yMm: Number((item.yMm + 15).toFixed(3)),
    });
    expect(shelfPorts.find((p) => p.portId === "mini/p-norm")).toMatchObject({
      xMm: Number((item.xMm + 160).toFixed(3)),
      yMm: Number((item.yMm + 10).toFixed(3)),
    });
    const shelfAuto = shelfPorts.find((p) => p.portId === "mini/p-auto");
    expect(shelfAuto?.xMm).toBeGreaterThan(item.xMm);
    expect(shelfAuto?.yMm).toBeGreaterThan(item.yMm);

    // PCIe add-in card ports
    const cardDevice: DevicePlacement = {
      id: "srv",
      uStart: 1,
      uHeight: 2,
      face: "front",
      pcieSlots: [{ id: "s1", height: "full-height", orientation: "horizontal", face: "rear" }],
      cards: [
        {
          slot: "s1",
          height: "full-height",
          slotWidth: 1,
          ports: [
            { portId: "p-mm", face: "rear", connector: "sfp+", dxMm: 24, dyMm: 8 },
            { portId: "p-norm", face: "rear", connector: "sfp+", nx: 0.75, ny: 0.5 },
            { portId: "p-auto", face: "rear", connector: "rj45" },
          ],
        },
      ],
    };
    const slotGeoms = computePcieSlotGeometries({
      slots: cardDevice.pcieSlots ?? [],
      panelLeftMm: 58.7,
      deviceTopYMm: 20,
      deviceHeightMm: 88.9,
    });
    const [card] = resolveInstalledCards({
      device: cardDevice,
      slotGeometries: slotGeoms,
      resolveAddInCard: () => undefined,
    });
    if (!card) {
      throw new Error("Expected resolved card");
    }
    const cardPorts = resolveCardPorts("srv", card);
    expect(cardPorts.find((p) => p.portId === "s1/p-mm")).toMatchObject({
      xMm: Number((card.xMm + 24).toFixed(3)),
      yMm: Number((card.yMm + 8).toFixed(3)),
    });
    expect(cardPorts.find((p) => p.portId === "s1/p-norm")).toMatchObject({
      xMm: Number((card.xMm + card.widthMm * 0.75).toFixed(3)),
      yMm: Number((card.yMm + card.heightMm * 0.5).toFixed(3)),
    });
    const cardAuto = cardPorts.find((p) => p.portId === "s1/p-auto");
    expect(cardAuto?.xMm).toBeGreaterThan(card.xMm);
    expect(cardAuto?.yMm).toBeCloseTo(card.slotGeometry.cyMm, 2);
  });
});

describe("component faceplate images: SVG rendering, clipping, fallback, and port layering", () => {
  it("renders clipped face-matched images on modules, shelf items, and cards with ports drawn above", () => {
    const rack: RackSpec = {
      uTotal: 6,
      widthMm: 600,
      devices: [
        {
          id: "tray-1",
          name: "Tray",
          uStart: 1,
          uHeight: 1,
          face: "front",
          moduleBays: [
            { id: "b1", widthMm: 120, face: "both" },
            { id: "b2", widthMm: 120, face: "both" },
          ],
          modules: [
            {
              bay: "b1",
              name: "KVM With Front Faceplate",
              imageHref: "./assets/kvm-front.png",
              ports: [{ portId: "eth0", face: "front", connector: "rj45", dxMm: 30, dyMm: 20 }],
            },
            {
              bay: "b2",
              name: "Plain Module",
              ports: [{ portId: "eth0", face: "front", connector: "rj45" }],
            },
          ],
        },
        {
          id: "shelf-1",
          name: "Desktop Shelf",
          uStart: 2,
          uHeight: 2,
          face: "front",
          shelf: {},
          shelfItems: [
            {
              id: "mini-1",
              name: "Mini With Faceplates",
              widthMm: 180,
              heightMm: 36,
              imageHref: "./assets/mini-front.png",
              rearImageHref: "./assets/mini-rear.png",
              ports: [
                { portId: "usbc0", face: "front", connector: "usb-c", dxMm: 40, dyMm: 18 },
                { portId: "eth0", face: "rear", connector: "rj45", dxMm: 60, dyMm: 18 },
              ],
            },
            {
              id: "modem-1",
              name: "Plain Modem",
              widthMm: 140,
              heightMm: 34,
              ports: [],
            },
          ],
        },
        {
          id: "srv-1",
          name: "App Server",
          uStart: 4,
          uHeight: 2,
          face: "front",
          isFullDepth: true,
          pcieSlots: [
            { id: "slot-1", height: "low-profile", face: "rear" },
            { id: "slot-2", height: "low-profile", face: "rear" },
          ],
          cards: [
            {
              slot: "slot-1",
              name: "NIC With Rear Faceplate",
              rearImageHref: "./assets/nic-rear.png",
              ports: [{ portId: "sfp1", face: "rear", connector: "sfp+", dxMm: 20, dyMm: 8 }],
            },
            {
              slot: "slot-2",
              name: "Plain NIC",
              ports: [],
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const frontSvg = renderRack(rack, { view: "front" });
    // Front module b1 has clipped image and suppresses overlapping generic text label
    expect(frontSvg).toContain('href="./assets/kvm-front.png"');
    expect(frontSvg).toContain("<clipPath id=");
    expect(frontSvg).toContain('clip-path="url(#');
    expect(frontSvg).not.toContain(">KVM With Front Faceplate</text>");
    // Front module b2 has no image -> falls back to generic label + accent
    expect(frontSvg).toContain("Plain Module</text>");
    // Front shelf item mini-1 has clipped front image and suppresses generic label
    expect(frontSvg).toContain('href="./assets/mini-front.png"');
    expect(frontSvg).not.toContain('href="./assets/mini-rear.png"');
    expect(frontSvg).not.toContain(">Mini With Faceplates</text>");
    // Plain shelf item keeps generic label
    expect(frontSvg).toContain("Plain Modem</text>");
    // Ports are emitted after the faceplate images so they render on top
    expect(frontSvg.indexOf('href="./assets/kvm-front.png"')).toBeLessThan(
      frontSvg.indexOf('data-port-id="rd-tray-1_b1_eth0"'),
    );
    expect(frontSvg.indexOf('href="./assets/mini-front.png"')).toBeLessThan(
      frontSvg.indexOf('data-port-id="rd-shelf-1_mini-1_usbc0"'),
    );

    const rearSvg = renderRack(rack, { view: "rear" });
    // Module b1 has no rearImageHref -> falls back to generic box (no front image on rear face)
    expect(rearSvg).not.toContain('href="./assets/kvm-front.png"');
    // Shelf item mini-1 renders rearImageHref on rear face with port drawn above
    expect(rearSvg).toContain('href="./assets/mini-rear.png"');
    expect(rearSvg.indexOf('href="./assets/mini-rear.png"')).toBeLessThan(
      rearSvg.indexOf('data-port-id="rd-shelf-1_mini-1_eth0"'),
    );
    // PCIe card slot-1 renders clipped rearImageHref with port drawn above; slot-2 falls back to accent tab
    expect(rearSvg).toContain('href="./assets/nic-rear.png"');
    expect(rearSvg.indexOf('href="./assets/nic-rear.png"')).toBeLessThan(
      rearSvg.indexOf('data-port-id="rd-srv-1_slot-1_sfp1"'),
    );
    expect(rearSvg).toContain("var(--rack-pcie-card-accent)");
  });

  it("enforces validateImageHref in renderer: blocks unsafe schemes and gates https on allowHttpsImages", () => {
    const rack: RackSpec = {
      uTotal: 6,
      widthMm: 600,
      devices: [
        {
          id: "tray-1",
          uStart: 1,
          uHeight: 1,
          face: "front",
          moduleBays: [
            { id: "b1", widthMm: 120, face: "front" },
            { id: "b2", widthMm: 120, face: "front" },
          ],
          modules: [
            { bay: "b1", name: "Unsafe Mod", imageHref: "javascript:alert(1)" },
            { bay: "b2", name: "Https Mod", imageHref: "https://cdn.example.com/mod.png" },
          ],
        },
        {
          id: "shelf-1",
          uStart: 2,
          uHeight: 2,
          face: "front",
          shelf: {},
          shelfItems: [
            {
              id: "i1",
              name: "Https Mini",
              widthMm: 150,
              heightMm: 36,
              imageHref: "https://cdn.example.com/mini.png",
            },
          ],
        },
        {
          id: "srv-1",
          uStart: 4,
          uHeight: 2,
          face: "front",
          isFullDepth: true,
          pcieSlots: [{ id: "s1", height: "low-profile", face: "rear" }],
          cards: [
            {
              slot: "s1",
              name: "Https NIC",
              rearImageHref: "https://cdn.example.com/nic.png",
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const blockedSvg = renderRack(rack, { view: "side-by-side", allowHttpsImages: false });
    expect(blockedSvg).not.toContain("javascript:");
    expect(blockedSvg).not.toContain("https://cdn.example.com/");
    expect(blockedSvg).not.toContain("<image ");
    // Falls back to generic labels when images are rejected
    expect(blockedSvg).toContain("Unsafe Mod</text>");
    expect(blockedSvg).toContain("Https Mod</text>");
    expect(blockedSvg).toContain("Https Mini</text>");

    const allowedSvg = renderRack(rack, { view: "side-by-side", allowHttpsImages: true });
    expect(allowedSvg).not.toContain("javascript:");
    expect(allowedSvg).toContain('href="https://cdn.example.com/mod.png"');
    expect(allowedSvg).toContain('href="https://cdn.example.com/mini.png"');
    expect(allowedSvg).toContain('href="https://cdn.example.com/nic.png"');
  });

  it("renders shelf item on rear view when rearImageHref is provided even without rear ports", () => {
    const rack: RackSpec = {
      uTotal: 2,
      widthMm: 600,
      devices: [
        {
          id: "shelf-1",
          uStart: 1,
          uHeight: 2,
          face: "front",
          shelf: {},
          shelfItems: [
            {
              id: "mini-rear-only-img",
              name: "Rear Photo Mini",
              widthMm: 160,
              heightMm: 36,
              rearImageHref: "./assets/rear-only.png",
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const rearSvg = renderRack(rack, { view: "rear" });
    expect(rearSvg).toContain('href="./assets/rear-only.png"');
  });

  it("renders clipped faceplate image on 0U PDU, gates https, and suppresses rotated text when valid", () => {
    const rack: RackSpec = {
      uTotal: 12,
      widthMm: 600,
      devices: [],
      hardware: [
        {
          id: "pdu-local",
          kind: "pdu-0u",
          face: "rear",
          side: "right",
          label: "Local PDU",
          imageHref: "./assets/pdu-0u.png",
        },
        {
          id: "pdu-https",
          kind: "pdu-0u",
          face: "rear",
          side: "left",
          label: "HTTPS PDU",
          imageHref: "https://cdn.example.com/pdu-0u.png",
        },
      ],
      cables: [],
    };

    const blockedSvg = renderRack(rack, { view: "rear", allowHttpsImages: false });
    expect(blockedSvg).toContain('href="./assets/pdu-0u.png"');
    expect(blockedSvg).not.toContain("https://cdn.example.com/pdu-0u.png");
    // Valid image suppresses rotated label; blocked image falls back to rotated label
    expect(blockedSvg).not.toContain(">Local PDU</text>");
    expect(blockedSvg).toContain(">HTTPS PDU</text>");

    const allowedSvg = renderRack(rack, { view: "rear", allowHttpsImages: true });
    expect(allowedSvg).toContain('href="./assets/pdu-0u.png"');
    expect(allowedSvg).toContain('href="https://cdn.example.com/pdu-0u.png"');
    expect(allowedSvg).not.toContain(">HTTPS PDU</text>");
  });

  it("preserves clipped raster faceplates underneath rotated standard ports with exact hit target dimensions", () => {
    const rack: RackSpec = {
      uTotal: 2,
      widthMm: 600,
      devices: [
        {
          id: "tray-rot",
          uStart: 1,
          uHeight: 1,
          face: "front",
          moduleBays: [{ id: "b1", widthMm: 100, face: "front" }],
          modules: [
            {
              bay: "b1",
              imageHref: "./assets/mod-front.png",
              ports: [
                {
                  portId: "hdmi-1",
                  face: "front",
                  connector: "hdmi",
                  dxMm: 50,
                  dyMm: 20,
                  rotationDeg: 90,
                },
              ],
            },
          ],
        },
      ],
      hardware: [],
      cables: [],
    };

    const svg = renderRack(rack, { view: "front" });
    expect(svg.indexOf('href="./assets/mod-front.png"')).toBeLessThan(
      svg.indexOf('data-port-id="rd-tray-rot_b1_hdmi-1"'),
    );
    expect(svg).toContain('data-rotation-deg="90"');
    const hitGroup =
      svg.match(/<g[^>]*data-port-hit="rd-tray-rot_b1_hdmi-1"[^>]*>([\s\S]*?)<\/g>/)?.[0] ?? "";
    expect(hitGroup).toContain('width="5.5"');
    expect(hitGroup).toContain('height="15"');
  });
});
