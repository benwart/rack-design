import type {
  AddInCardSpec,
  CableCatalogSpec,
  CableCategory,
  DeviceMetadata,
  DevicePortSpec,
  ModuleBaySpec,
  ModuleSpec,
  PortConnector,
  PortCoord,
  PortOverlay,
  ShelfItemCatalogSpec,
  StorageDriveSpec,
  ViewFace,
  ZeroUPduCatalogSpec,
} from "../types.js";

export interface BuiltinDeviceEntry {
  readonly metadata: DeviceMetadata;
  readonly overlay: PortOverlay;
}

function makePortRow(params: {
  readonly prefix: string;
  readonly startIndex: number;
  readonly count: number;
  readonly startXMm: number;
  readonly stepXMm: number;
  readonly dyMm: number;
  readonly face: ViewFace;
  readonly connector: PortConnector;
  readonly category: CableCategory;
  readonly maxSpeedGbps?: number;
  readonly maxPowerWatts?: number;
  readonly poeWatts?: number;
  readonly maxBandwidthGbps?: number;
  readonly groupSize?: number;
  readonly groupGapMm?: number;
}): PortCoord[] {
  const ports: PortCoord[] = [];
  const groupSize = params.groupSize ?? 0;
  const groupGapMm = params.groupGapMm ?? 0;

  for (let i = 0; i < params.count; i++) {
    const groupOffset = groupSize > 0 ? Math.floor(i / groupSize) * groupGapMm : 0;
    ports.push({
      portId: `${params.prefix}${params.startIndex + i}`,
      face: params.face,
      connector: params.connector,
      category: params.category,
      ...(params.maxSpeedGbps !== undefined ? { maxSpeedGbps: params.maxSpeedGbps } : {}),
      ...(params.maxPowerWatts !== undefined ? { maxPowerWatts: params.maxPowerWatts } : {}),
      ...(params.poeWatts !== undefined ? { poeWatts: params.poeWatts } : {}),
      ...(params.maxBandwidthGbps !== undefined
        ? { maxBandwidthGbps: params.maxBandwidthGbps }
        : {}),
      dxMm: Number((params.startXMm + i * params.stepXMm + groupOffset).toFixed(2)),
      dyMm: params.dyMm,
      exitDir: "out",
    });
  }
  return ports;
}

function toPortSpecs(ports: readonly PortCoord[]): DevicePortSpec[] {
  return ports.map((p) => ({
    name: p.portId,
    face: p.face,
    ...(p.connector !== undefined ? { connector: p.connector } : {}),
    ...(p.category !== undefined ? { category: p.category } : {}),
    ...(p.supportedCables !== undefined ? { supportedCables: p.supportedCables } : {}),
    ...(p.maxSpeedGbps !== undefined ? { maxSpeedGbps: p.maxSpeedGbps } : {}),
    ...(p.maxPowerWatts !== undefined ? { maxPowerWatts: p.maxPowerWatts } : {}),
    ...(p.poeWatts !== undefined ? { poeWatts: p.poeWatts } : {}),
    ...(p.maxBandwidthGbps !== undefined ? { maxBandwidthGbps: p.maxBandwidthGbps } : {}),
  }));
}

function buildSwitch24Poe(): BuiltinDeviceEntry {
  const frontEthTop = makePortRow({
    prefix: "eth",
    startIndex: 1,
    count: 12,
    startXMm: 56,
    stepXMm: 16,
    dyMm: 14,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    poeWatts: 30,
    groupSize: 6,
    groupGapMm: 10,
  });
  const frontEthBottom = makePortRow({
    prefix: "eth",
    startIndex: 13,
    count: 12,
    startXMm: 56,
    stepXMm: 16,
    dyMm: 30,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    poeWatts: 30,
    groupSize: 6,
    groupGapMm: 10,
  });
  const sfpPorts = makePortRow({
    prefix: "sfp",
    startIndex: 1,
    count: 4,
    startXMm: 368,
    stepXMm: 20,
    dyMm: 22,
    face: "front",
    connector: "sfp+",
    category: "data",
    maxSpeedGbps: 10,
  });
  const consolePort: PortCoord = {
    portId: "console",
    face: "front",
    connector: "console",
    category: "data",
    dxMm: 34,
    dyMm: 22,
    exitDir: "out",
  };
  const psuPort: PortCoord = {
    portId: "psu1",
    face: "rear",
    connector: "c14",
    category: "power",
    maxPowerWatts: 500,
    dxMm: 420,
    dyMm: 22,
    exitDir: "out",
  };
  const ports = [consolePort, ...frontEthTop, ...frontEthBottom, ...sfpPorts, psuPort];
  return {
    metadata: {
      slug: "generic-switch-24p-poe",
      manufacturer: "Generic",
      model: "24-Port PoE+ Managed Switch (4x SFP+)",
      uHeight: 1,
      isFullDepth: false,
      depthMm: 280,
      interfaces: toPortSpecs([...frontEthTop, ...frontEthBottom, ...sfpPorts]),
      consolePorts: toPortSpecs([consolePort]),
      powerPorts: toPortSpecs([psuPort]),
    },
    overlay: {
      slug: "generic-switch-24p-poe",
      uHeight: 1,
      ports,
    },
  };
}

function buildSwitch48(): BuiltinDeviceEntry {
  const topRow = makePortRow({
    prefix: "eth",
    startIndex: 1,
    count: 24,
    startXMm: 36,
    stepXMm: 13.5,
    dyMm: 14,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    groupSize: 12,
    groupGapMm: 8,
  });
  const bottomRow = makePortRow({
    prefix: "eth",
    startIndex: 25,
    count: 24,
    startXMm: 36,
    stepXMm: 13.5,
    dyMm: 30,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    groupSize: 12,
    groupGapMm: 8,
  });
  const sfpPorts = makePortRow({
    prefix: "sfp",
    startIndex: 1,
    count: 4,
    startXMm: 382,
    stepXMm: 18,
    dyMm: 22,
    face: "front",
    connector: "sfp+",
    category: "data",
    maxSpeedGbps: 10,
  });
  const psu1: PortCoord = {
    portId: "psu1",
    face: "rear",
    connector: "c14",
    category: "power",
    maxPowerWatts: 350,
    dxMm: 390,
    dyMm: 22,
    exitDir: "out",
  };
  const psu2: PortCoord = {
    portId: "psu2",
    face: "rear",
    connector: "c14",
    category: "power",
    maxPowerWatts: 350,
    dxMm: 432,
    dyMm: 22,
    exitDir: "out",
  };
  const ports = [...topRow, ...bottomRow, ...sfpPorts, psu1, psu2];
  return {
    metadata: {
      slug: "generic-switch-48p",
      manufacturer: "Generic",
      model: "48-Port Access Switch (4x SFP+)",
      uHeight: 1,
      isFullDepth: false,
      depthMm: 340,
      interfaces: toPortSpecs([...topRow, ...bottomRow, ...sfpPorts]),
      powerPorts: toPortSpecs([psu1, psu2]),
    },
    overlay: {
      slug: "generic-switch-48p",
      uHeight: 1,
      ports,
    },
  };
}

function buildPatchPanel24(): BuiltinDeviceEntry {
  const frontPorts = makePortRow({
    prefix: "p",
    startIndex: 1,
    count: 24,
    startXMm: 42,
    stepXMm: 16.5,
    dyMm: 22.2,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 10,
    groupSize: 6,
    groupGapMm: 6,
  });
  const rearPorts = makePortRow({
    prefix: "rear-p",
    startIndex: 1,
    count: 24,
    startXMm: 42,
    stepXMm: 16.5,
    dyMm: 22.2,
    face: "rear",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 10,
    groupSize: 6,
    groupGapMm: 6,
  });
  return {
    metadata: {
      slug: "generic-patch-panel-24p",
      manufacturer: "Generic",
      model: "24-Port Cat6A Keystone Patch Panel",
      uHeight: 1,
      isFullDepth: false,
      depthMm: 120,
      interfaces: [],
      frontPorts: toPortSpecs(frontPorts),
      rearPorts: toPortSpecs(rearPorts),
    },
    overlay: {
      slug: "generic-patch-panel-24p",
      uHeight: 1,
      ports: [...frontPorts, ...rearPorts],
    },
  };
}

function buildKeystoneBays24(): ModuleBaySpec[] {
  const bays: ModuleBaySpec[] = [];
  for (let i = 0; i < 24; i++) {
    bays.push({
      id: `ks-${i + 1}`,
      widthMm: 15,
      heightMm: 22,
      dxMm: Number((13.4 + i * 17 + Math.floor(i / 6) * 6).toFixed(2)),
      dyMm: 17,
      maxBaySpan: 1,
      acceptedFormFactors: ["keystone"],
      face: "both",
    });
  }
  return bays;
}

function buildKeystonePatchPanel24(params: {
  readonly slug: string;
  readonly manufacturer: string;
  readonly model: string;
}): BuiltinDeviceEntry {
  return {
    metadata: {
      slug: params.slug,
      manufacturer: params.manufacturer,
      model: params.model,
      uHeight: 1,
      isFullDepth: false,
      depthMm: 80,
      interfaces: [],
      moduleBays: buildKeystoneBays24(),
    },
    overlay: {
      slug: params.slug,
      uHeight: 1,
      ports: [],
    },
  };
}

function makeKeystoneRj45Ports(maxSpeedGbps: number): PortCoord[] {
  return (["front", "rear"] as const).map((face) => ({
    portId: face,
    face,
    connector: "rj45",
    category: "data",
    maxSpeedGbps,
    poeWatts: 90,
    nx: 0.5,
    ny: 0.5,
    exitDir: "out",
  }));
}

function buildServer1U(): BuiltinDeviceEntry {
  const ports: PortCoord[] = [
    {
      portId: "vga-front",
      face: "front",
      connector: "vga",
      category: "av",
      maxBandwidthGbps: 1.5,
      dxMm: 448,
      dyMm: 14,
      exitDir: "out",
    },
    {
      portId: "usb-front",
      face: "front",
      connector: "usb-a",
      category: "av",
      maxSpeedGbps: 5,
      maxPowerWatts: 4.5,
      dxMm: 448,
      dyMm: 30,
      exitDir: "out",
    },
    {
      portId: "ipmi",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 70,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "nic1",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 110,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "nic2",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 136,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "sfp1",
      face: "rear",
      connector: "sfp+",
      category: "data",
      maxSpeedGbps: 10,
      dxMm: 174,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "sfp2",
      face: "rear",
      connector: "sfp+",
      category: "data",
      maxSpeedGbps: 10,
      dxMm: 202,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "vga-rear",
      face: "rear",
      connector: "vga",
      category: "av",
      maxBandwidthGbps: 1.5,
      dxMm: 248,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "usb-rear",
      face: "rear",
      connector: "usb-a",
      category: "av",
      maxSpeedGbps: 5,
      maxPowerWatts: 4.5,
      dxMm: 282,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "psu1",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 750,
      dxMm: 386,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "psu2",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 750,
      dxMm: 432,
      dyMm: 22,
      exitDir: "out",
    },
  ];
  return {
    metadata: {
      slug: "generic-server-1u",
      manufacturer: "Generic",
      model: "1U Rackmount Server",
      uHeight: 1,
      isFullDepth: true,
      depthMm: 710,
      interfaces: toPortSpecs(ports.filter((p) => p.category === "data")),
      powerPorts: toPortSpecs(ports.filter((p) => p.category === "power")),
      frontPorts: toPortSpecs(ports.filter((p) => p.face === "front")),
      rearPorts: toPortSpecs(ports.filter((p) => p.face === "rear")),
      driveBays: {
        formFactor: "2.5",
        count: 10,
        rows: 2,
        cols: 5,
        orientation: "horizontal",
        face: "front",
        media: "nvme",
      },
      pcieSlots: [
        {
          id: "slot-1",
          height: "low-profile",
          orientation: "horizontal",
          maxSlotWidth: 1,
          lanes: 8,
          pcieGen: 4,
          maxPowerWatts: 75,
          face: "rear",
          dxMm: 334,
          dyMm: 12,
        },
        {
          id: "slot-2",
          height: "low-profile",
          orientation: "horizontal",
          maxSlotWidth: 1,
          lanes: 8,
          pcieGen: 4,
          maxPowerWatts: 75,
          face: "rear",
          dxMm: 334,
          dyMm: 32.32,
        },
      ],
    },
    overlay: {
      slug: "generic-server-1u",
      uHeight: 1,
      ports,
    },
  };
}

function buildServer2U(): BuiltinDeviceEntry {
  const ports: PortCoord[] = [
    {
      portId: "vga-front",
      face: "front",
      connector: "vga",
      category: "av",
      maxBandwidthGbps: 1.5,
      dxMm: 448,
      dyMm: 30,
      exitDir: "out",
    },
    {
      portId: "usb-front",
      face: "front",
      connector: "usb-a",
      category: "av",
      maxSpeedGbps: 5,
      maxPowerWatts: 4.5,
      dxMm: 448,
      dyMm: 58,
      exitDir: "out",
    },
    {
      portId: "ipmi",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 62,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "nic1",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 98,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "nic2",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 122,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "nic3",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 146,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "nic4",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 170,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "sfp1",
      face: "rear",
      connector: "sfp+",
      category: "data",
      maxSpeedGbps: 10,
      dxMm: 210,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "sfp2",
      face: "rear",
      connector: "sfp+",
      category: "data",
      maxSpeedGbps: 10,
      dxMm: 236,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "sas1",
      face: "rear",
      connector: "mini-sas",
      category: "data",
      maxSpeedGbps: 12,
      dxMm: 280,
      dyMm: 30,
      exitDir: "out",
    },
    {
      portId: "sas2",
      face: "rear",
      connector: "mini-sas",
      category: "data",
      maxSpeedGbps: 12,
      dxMm: 312,
      dyMm: 30,
      exitDir: "out",
    },
    {
      portId: "vga-rear",
      face: "rear",
      connector: "vga",
      category: "av",
      maxBandwidthGbps: 1.5,
      dxMm: 280,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "usb-rear",
      face: "rear",
      connector: "usb-a",
      category: "av",
      maxSpeedGbps: 5,
      maxPowerWatts: 4.5,
      dxMm: 312,
      dyMm: 62,
      exitDir: "out",
    },
    {
      portId: "psu1",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 1100,
      dxMm: 392,
      dyMm: 30,
      exitDir: "out",
    },
    {
      portId: "psu2",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 1100,
      dxMm: 392,
      dyMm: 62,
      exitDir: "out",
    },
  ];
  return {
    metadata: {
      slug: "generic-server-2u",
      manufacturer: "Generic",
      model: "2U Storage / Compute Server",
      uHeight: 2,
      isFullDepth: true,
      depthMm: 740,
      interfaces: toPortSpecs(ports.filter((p) => p.category === "data")),
      powerPorts: toPortSpecs(ports.filter((p) => p.category === "power")),
      frontPorts: toPortSpecs(ports.filter((p) => p.face === "front")),
      rearPorts: toPortSpecs(ports.filter((p) => p.face === "rear")),
      driveBays: {
        formFactor: "3.5",
        count: 12,
        rows: 3,
        cols: 4,
        orientation: "horizontal",
        face: "front",
        media: "hdd",
      },
      pcieSlots: [
        {
          id: "slot-1",
          height: "full-height",
          orientation: "horizontal",
          maxSlotWidth: 2,
          lanes: 16,
          pcieGen: 4,
          maxPowerWatts: 300,
          face: "rear",
          dxMm: 96,
          dyMm: 15,
        },
        {
          id: "slot-2",
          height: "full-height",
          orientation: "horizontal",
          maxSlotWidth: 1,
          lanes: 8,
          pcieGen: 4,
          maxPowerWatts: 75,
          face: "rear",
          dxMm: 96,
          dyMm: 35.32,
        },
        {
          id: "slot-3",
          height: "low-profile",
          orientation: "horizontal",
          maxSlotWidth: 1,
          lanes: 8,
          pcieGen: 4,
          maxPowerWatts: 75,
          face: "rear",
          dxMm: 204,
          dyMm: 15,
        },
      ],
    },
    overlay: {
      slug: "generic-server-2u",
      uHeight: 2,
      ports,
    },
  };
}

function buildPdu1U(): BuiltinDeviceEntry {
  const outlets = makePortRow({
    prefix: "out",
    startIndex: 1,
    count: 8,
    startXMm: 64,
    stepXMm: 46,
    dyMm: 22.2,
    face: "rear",
    connector: "c13",
    category: "power",
    maxPowerWatts: 1800,
  });
  const inlet: PortCoord = {
    portId: "inlet",
    face: "rear",
    connector: "c20",
    category: "power",
    maxPowerWatts: 2400,
    dxMm: 436,
    dyMm: 22.2,
    exitDir: "out",
  };
  const ports = [...outlets, inlet];
  return {
    metadata: {
      slug: "generic-pdu-1u",
      manufacturer: "Generic",
      model: "1U Horizontal 8-Outlet Rack PDU",
      uHeight: 1,
      isFullDepth: false,
      depthMm: 150,
      interfaces: [],
      powerPorts: toPortSpecs(ports),
    },
    overlay: {
      slug: "generic-pdu-1u",
      uHeight: 1,
      ports,
    },
  };
}

function buildKvm1U(): BuiltinDeviceEntry {
  const hdmiPorts = makePortRow({
    prefix: "hdmi",
    startIndex: 1,
    count: 4,
    startXMm: 68,
    stepXMm: 32,
    dyMm: 16,
    face: "rear",
    connector: "hdmi",
    category: "av",
    maxBandwidthGbps: 18,
  });
  const usbPorts = makePortRow({
    prefix: "usb",
    startIndex: 1,
    count: 4,
    startXMm: 68,
    stepXMm: 32,
    dyMm: 31,
    face: "rear",
    connector: "usb-a",
    category: "av",
    maxSpeedGbps: 5,
    maxPowerWatts: 4.5,
  });
  const extra: PortCoord[] = [
    {
      portId: "usb-front",
      face: "front",
      connector: "usb-a",
      category: "av",
      maxSpeedGbps: 5,
      maxPowerWatts: 4.5,
      dxMm: 410,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "vga-console",
      face: "rear",
      connector: "vga",
      category: "av",
      maxBandwidthGbps: 1.5,
      dxMm: 240,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "mgmt",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 292,
      dyMm: 22,
      exitDir: "out",
    },
    {
      portId: "psu1",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 100,
      dxMm: 422,
      dyMm: 22,
      exitDir: "out",
    },
  ];
  const ports = [...hdmiPorts, ...usbPorts, ...extra];
  return {
    metadata: {
      slug: "generic-kvm-1u",
      manufacturer: "Generic",
      model: "1U Rackmount KVM Console",
      uHeight: 1,
      isFullDepth: true,
      depthMm: 520,
      interfaces: toPortSpecs(ports.filter((p) => p.category !== "power")),
      powerPorts: toPortSpecs(ports.filter((p) => p.category === "power")),
    },
    overlay: {
      slug: "generic-kvm-1u",
      uHeight: 1,
      ports,
    },
  };
}

function buildUps2U(): BuiltinDeviceEntry {
  const outlets = makePortRow({
    prefix: "out",
    startIndex: 1,
    count: 6,
    startXMm: 68,
    stepXMm: 42,
    dyMm: 48,
    face: "rear",
    connector: "c13",
    category: "power",
    maxPowerWatts: 1800,
  });
  const extra: PortCoord[] = [
    {
      portId: "mgmt",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 344,
      dyMm: 28,
      exitDir: "out",
    },
    {
      portId: "usb",
      face: "rear",
      connector: "usb-a",
      category: "av",
      maxSpeedGbps: 0.48,
      maxPowerWatts: 2.5,
      dxMm: 378,
      dyMm: 28,
      exitDir: "out",
    },
    {
      portId: "inlet",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 1800,
      dxMm: 426,
      dyMm: 56,
      exitDir: "out",
    },
  ];
  const ports = [...outlets, ...extra];
  return {
    metadata: {
      slug: "generic-ups-2u",
      manufacturer: "Generic",
      model: "2U Online Rackmount UPS",
      uHeight: 2,
      isFullDepth: true,
      depthMm: 680,
      interfaces: toPortSpecs(extra.filter((p) => p.category !== "power")),
      powerPorts: toPortSpecs([...outlets, extra[2] as PortCoord]),
    },
    overlay: {
      slug: "generic-ups-2u",
      uHeight: 2,
      ports,
    },
  };
}

function buildServer4U(): BuiltinDeviceEntry {
  const ports: PortCoord[] = [
    {
      portId: "vga-front",
      face: "front",
      connector: "vga",
      category: "av",
      maxBandwidthGbps: 1.5,
      dxMm: 448,
      dyMm: 50,
      exitDir: "out",
    },
    {
      portId: "usb-front",
      face: "front",
      connector: "usb-a",
      category: "av",
      maxSpeedGbps: 5,
      maxPowerWatts: 4.5,
      dxMm: 448,
      dyMm: 86,
      exitDir: "out",
    },
    {
      portId: "ipmi",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 1,
      dxMm: 270,
      dyMm: 146,
      exitDir: "out",
    },
    {
      portId: "nic1",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 10,
      dxMm: 300,
      dyMm: 146,
      exitDir: "out",
    },
    {
      portId: "nic2",
      face: "rear",
      connector: "rj45",
      category: "data",
      maxSpeedGbps: 10,
      dxMm: 324,
      dyMm: 146,
      exitDir: "out",
    },
    {
      portId: "psu1",
      face: "rear",
      connector: "c20",
      category: "power",
      maxPowerWatts: 2000,
      dxMm: 410,
      dyMm: 56,
      exitDir: "out",
    },
    {
      portId: "psu2",
      face: "rear",
      connector: "c20",
      category: "power",
      maxPowerWatts: 2000,
      dxMm: 410,
      dyMm: 120,
      exitDir: "out",
    },
  ];
  return {
    metadata: {
      slug: "generic-server-4u",
      manufacturer: "Generic",
      model: "4U GPU / Expansion Server",
      uHeight: 4,
      isFullDepth: true,
      depthMm: 760,
      interfaces: toPortSpecs(ports.filter((p) => p.category === "data")),
      powerPorts: toPortSpecs(ports.filter((p) => p.category === "power")),
      frontPorts: toPortSpecs(ports.filter((p) => p.face === "front")),
      rearPorts: toPortSpecs(ports.filter((p) => p.face === "rear")),
      driveBays: {
        formFactor: "3.5",
        count: 16,
        rows: 4,
        cols: 4,
        orientation: "horizontal",
        face: "front",
        media: "hdd",
      },
      pcieSlots: [
        {
          id: "slot-1",
          height: "full-height",
          orientation: "vertical",
          maxSlotWidth: 4,
          lanes: 16,
          pcieGen: 5,
          maxPowerWatts: 600,
          face: "rear",
          dxMm: 54,
          dyMm: 88,
        },
        {
          id: "slot-2",
          height: "full-height",
          orientation: "vertical",
          maxSlotWidth: 3,
          lanes: 16,
          pcieGen: 5,
          maxPowerWatts: 450,
          face: "rear",
          dxMm: 74.32,
          dyMm: 88,
        },
        {
          id: "slot-3",
          height: "full-height",
          orientation: "vertical",
          maxSlotWidth: 2,
          lanes: 16,
          pcieGen: 5,
          maxPowerWatts: 450,
          face: "rear",
          dxMm: 94.64,
          dyMm: 88,
        },
        {
          id: "slot-4",
          height: "full-height",
          orientation: "vertical",
          maxSlotWidth: 1,
          lanes: 16,
          pcieGen: 5,
          maxPowerWatts: 300,
          face: "rear",
          dxMm: 114.96,
          dyMm: 88,
        },
        {
          id: "slot-5",
          height: "full-height",
          orientation: "vertical",
          maxSlotWidth: 2,
          lanes: 16,
          pcieGen: 4,
          maxPowerWatts: 300,
          face: "rear",
          dxMm: 155.6,
          dyMm: 88,
        },
        {
          id: "slot-6",
          height: "full-height",
          orientation: "vertical",
          maxSlotWidth: 1,
          lanes: 8,
          pcieGen: 4,
          maxPowerWatts: 75,
          face: "rear",
          dxMm: 175.92,
          dyMm: 88,
        },
      ],
    },
    overlay: {
      slug: "generic-server-4u",
      uHeight: 4,
      ports,
    },
  };
}

function buildSwitch16Compact(): BuiltinDeviceEntry {
  const topRow = makePortRow({
    prefix: "eth",
    startIndex: 1,
    count: 8,
    startXMm: 28,
    stepXMm: 26,
    dyMm: 16,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    poeWatts: 30,
  });
  const bottomRow = makePortRow({
    prefix: "eth",
    startIndex: 9,
    count: 8,
    startXMm: 28,
    stepXMm: 26,
    dyMm: 30,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    poeWatts: 30,
  });
  const sfp = makePortRow({
    prefix: "sfp",
    startIndex: 1,
    count: 2,
    startXMm: 266,
    stepXMm: 28,
    dyMm: 23,
    face: "front",
    connector: "sfp+",
    category: "data",
    maxSpeedGbps: 10,
  });
  const psu: PortCoord = {
    portId: "psu1",
    face: "rear",
    connector: "c14",
    category: "power",
    maxPowerWatts: 180,
    dxMm: 280,
    dyMm: 22.2,
    exitDir: "out",
  };
  const ports = [...topRow, ...bottomRow, ...sfp, psu];
  return {
    metadata: {
      slug: "generic-switch-16p-compact",
      manufacturer: "Generic",
      model: "16-Port Compact Managed Switch + 2x SFP+",
      uHeight: 1,
      isFullDepth: false,
      widthMm: 325,
      depthMm: 200,
      interfaces: toPortSpecs([...topRow, ...bottomRow, ...sfp]),
      powerPorts: toPortSpecs([psu]),
    },
    overlay: {
      slug: "generic-switch-16p-compact",
      uHeight: 1,
      ports,
    },
  };
}

function buildSwitch8HalfWidth(): BuiltinDeviceEntry {
  const ethPorts = makePortRow({
    prefix: "eth",
    startIndex: 1,
    count: 8,
    startXMm: 22,
    stepXMm: 23.5,
    dyMm: 25,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
  });
  const psu: PortCoord = {
    portId: "psu1",
    face: "rear",
    connector: "c14",
    category: "power",
    maxPowerWatts: 60,
    dxMm: 174,
    dyMm: 22.2,
    exitDir: "out",
  };
  const ports = [...ethPorts, psu];
  return {
    metadata: {
      slug: "generic-switch-8p-halfwidth",
      manufacturer: "Generic",
      model: "8-Port Half-Width Gigabit Switch",
      uHeight: 1,
      isFullDepth: false,
      widthMm: 210,
      depthMm: 160,
      interfaces: toPortSpecs(ethPorts),
      powerPorts: toPortSpecs([psu]),
    },
    overlay: {
      slug: "generic-switch-8p-halfwidth",
      uHeight: 1,
      ports,
    },
  };
}

function buildModuleTray1U4Bay(): BuiltinDeviceEntry {
  const moduleBays = [1, 2, 3, 4].map((idx) => ({
    id: `bay-${idx}`,
    widthMm: 108,
    maxBaySpan: 2,
    acceptedFormFactors: ["compact-kvm", "mini-module"] as const,
    face: "front" as const,
  }));
  return {
    metadata: {
      slug: "generic-1u-module-tray-4bay",
      manufacturer: "Generic",
      model: "1U 4-Bay Modular Carrier Tray",
      uHeight: 1,
      isFullDepth: false,
      depthMm: 250,
      interfaces: [],
      moduleBays,
    },
    overlay: {
      slug: "generic-1u-module-tray-4bay",
      uHeight: 1,
      ports: [],
    },
  };
}

function buildRouter1U(): BuiltinDeviceEntry {
  const wan = makePortRow({
    prefix: "wan",
    startIndex: 1,
    count: 2,
    startXMm: 52,
    stepXMm: 30,
    dyMm: 23,
    face: "front",
    connector: "sfp+",
    category: "data",
    maxSpeedGbps: 10,
  });
  const lan = makePortRow({
    prefix: "lan",
    startIndex: 1,
    count: 8,
    startXMm: 136,
    stepXMm: 24,
    dyMm: 23,
    face: "front",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
  });
  const sfp = makePortRow({
    prefix: "sfp",
    startIndex: 1,
    count: 2,
    startXMm: 356,
    stepXMm: 28,
    dyMm: 23,
    face: "front",
    connector: "sfp+",
    category: "data",
    maxSpeedGbps: 10,
  });
  const consolePort: PortCoord = {
    portId: "console",
    face: "front",
    connector: "console",
    category: "data",
    dxMm: 422,
    dyMm: 23,
    exitDir: "out",
  };
  const psus: PortCoord[] = [
    {
      portId: "psu1",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 250,
      dxMm: 386,
      dyMm: 22.2,
      exitDir: "out",
    },
    {
      portId: "psu2",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 250,
      dxMm: 426,
      dyMm: 22.2,
      exitDir: "out",
    },
  ];
  const ports = [...wan, ...lan, ...sfp, consolePort, ...psus];
  return {
    metadata: {
      slug: "generic-router-1u",
      manufacturer: "Generic",
      model: "1U Enterprise Edge Router",
      uHeight: 1,
      isFullDepth: true,
      depthMm: 420,
      interfaces: toPortSpecs([...wan, ...lan, ...sfp]),
      consolePorts: toPortSpecs([consolePort]),
      powerPorts: toPortSpecs(psus),
    },
    overlay: {
      slug: "generic-router-1u",
      uHeight: 1,
      ports,
    },
  };
}

function buildJbod4U(): BuiltinDeviceEntry {
  const sasPorts = makePortRow({
    prefix: "sas",
    startIndex: 1,
    count: 4,
    startXMm: 100,
    stepXMm: 44,
    dyMm: 92,
    face: "rear",
    connector: "mini-sas",
    category: "data",
    maxSpeedGbps: 12,
  });
  const mgmt: PortCoord = {
    portId: "mgmt",
    face: "rear",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    dxMm: 296,
    dyMm: 92,
    exitDir: "out",
  };
  const psus: PortCoord[] = [
    {
      portId: "psu1",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 1200,
      dxMm: 382,
      dyMm: 64,
      exitDir: "out",
    },
    {
      portId: "psu2",
      face: "rear",
      connector: "c14",
      category: "power",
      maxPowerWatts: 1200,
      dxMm: 382,
      dyMm: 118,
      exitDir: "out",
    },
  ];
  const ports = [...sasPorts, mgmt, ...psus];
  return {
    metadata: {
      slug: "generic-jbod-4u",
      manufacturer: "Generic",
      model: '4U 24-Bay 3.5" SAS JBOD Shelf',
      uHeight: 4,
      isFullDepth: true,
      depthMm: 750,
      interfaces: toPortSpecs([...sasPorts, mgmt]),
      powerPorts: toPortSpecs(psus),
      driveBays: {
        formFactor: "3.5",
        count: 24,
        rows: 4,
        cols: 6,
        orientation: "horizontal",
        face: "front",
        media: "hdd",
        supportedInterfaces: ["sas", "sata"],
        maxSpeedGbps: 12,
      },
    },
    overlay: {
      slug: "generic-jbod-4u",
      uHeight: 4,
      ports,
    },
  };
}

function buildUps4U(): BuiltinDeviceEntry {
  const outlets = makePortRow({
    prefix: "out",
    startIndex: 1,
    count: 8,
    startXMm: 64,
    stepXMm: 36,
    dyMm: 90,
    face: "rear",
    connector: "c13",
    category: "power",
    maxPowerWatts: 1800,
  });
  const mgmt: PortCoord = {
    portId: "mgmt",
    face: "rear",
    connector: "rj45",
    category: "data",
    maxSpeedGbps: 1,
    dxMm: 368,
    dyMm: 90,
    exitDir: "out",
  };
  const inlet: PortCoord = {
    portId: "inlet",
    face: "rear",
    connector: "c20",
    category: "power",
    maxPowerWatts: 2400,
    dxMm: 422,
    dyMm: 90,
    exitDir: "out",
  };
  const ports = [...outlets, mgmt, inlet];
  return {
    metadata: {
      slug: "generic-ups-4u",
      manufacturer: "Generic",
      model: "4U High-Capacity Online UPS",
      uHeight: 4,
      isFullDepth: true,
      depthMm: 720,
      interfaces: toPortSpecs([mgmt]),
      powerPorts: toPortSpecs([...outlets, inlet]),
    },
    overlay: {
      slug: "generic-ups-4u",
      uHeight: 4,
      ports,
    },
  };
}

function buildShelf1U(): BuiltinDeviceEntry {
  return {
    metadata: {
      slug: "generic-1u-shelf",
      manufacturer: "Generic",
      model: "1U Cantilever Rack Shelf",
      uHeight: 1,
      isFullDepth: true,
      depthMm: 450,
      shelf: {
        mountStyle: "cantilever",
        supportDirection: "below",
        supportU: 1,
        deckThicknessMm: 3,
        usableWidthMm: 440,
        maxLoadKg: 20,
      },
      interfaces: [],
    },
    overlay: {
      slug: "generic-1u-shelf",
      uHeight: 1,
      ports: [],
    },
  };
}

function buildShelf2U(): BuiltinDeviceEntry {
  return {
    metadata: {
      slug: "generic-2u-shelf",
      manufacturer: "Generic",
      model: "2U Heavy-Duty Four-Post Rack Shelf",
      uHeight: 2,
      isFullDepth: true,
      depthMm: 650,
      shelf: {
        mountStyle: "four-post",
        supportDirection: "below",
        supportU: 1,
        deckThicknessMm: 3,
        usableWidthMm: 440,
        maxLoadKg: 35,
      },
      interfaces: [],
    },
    overlay: {
      slug: "generic-2u-shelf",
      uHeight: 2,
      ports: [],
    },
  };
}

export const BUILTIN_DEVICES: readonly BuiltinDeviceEntry[] = [
  buildSwitch24Poe(),
  buildSwitch48(),
  buildSwitch16Compact(),
  buildSwitch8HalfWidth(),
  buildModuleTray1U4Bay(),
  buildShelf1U(),
  buildShelf2U(),
  buildRouter1U(),
  buildPatchPanel24(),
  buildKeystonePatchPanel24({
    slug: "generic-keystone-patch-panel-24",
    manufacturer: "Generic",
    model: "24-Bay Blank Keystone Patch Panel",
  }),
  buildKeystonePatchPanel24({
    slug: "ubiquiti-uacc-rack-panel-patch-blank-24",
    manufacturer: "Ubiquiti",
    model: "24-Port Blank Keystone Patch Panel (UACC-Rack-Panel-Patch-Blank-24)",
  }),
  buildServer1U(),
  buildServer2U(),
  buildServer4U(),
  buildJbod4U(),
  buildPdu1U(),
  buildKvm1U(),
  buildUps2U(),
  buildUps4U(),
];

export const BUILTIN_ADD_IN_CARDS: readonly AddInCardSpec[] = [
  {
    slug: "generic-nic-2x10g-sfp+",
    name: "Dual-Port 10G SFP+ NIC",
    height: "low-profile",
    slotWidth: 1,
    lanes: 8,
    pcieGen: 3,
    powerWatts: 12,
    ports: [
      {
        portId: "sfp1",
        face: "rear",
        connector: "sfp+",
        category: "data",
        maxSpeedGbps: 10,
        exitDir: "out",
      },
      {
        portId: "sfp2",
        face: "rear",
        connector: "sfp+",
        category: "data",
        maxSpeedGbps: 10,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-nic-4x1g-rj45",
    name: "Quad-Port 1G RJ45 NIC",
    height: "low-profile",
    slotWidth: 1,
    lanes: 4,
    pcieGen: 2,
    powerWatts: 8,
    ports: [
      {
        portId: "eth1",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 1,
        exitDir: "out",
      },
      {
        portId: "eth2",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 1,
        exitDir: "out",
      },
      {
        portId: "eth3",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 1,
        exitDir: "out",
      },
      {
        portId: "eth4",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 1,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-nic-2x25g-sfp28",
    name: "Dual-Port 25G SFP28 NIC",
    height: "low-profile",
    slotWidth: 1,
    lanes: 8,
    pcieGen: 3,
    powerWatts: 15,
    ports: [
      {
        portId: "sfp1",
        face: "rear",
        connector: "sfp+",
        category: "data",
        maxSpeedGbps: 25,
        exitDir: "out",
      },
      {
        portId: "sfp2",
        face: "rear",
        connector: "sfp+",
        category: "data",
        maxSpeedGbps: 25,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-hba-2x-minisas",
    name: "Dual-Port 12G Mini-SAS HBA",
    height: "low-profile",
    slotWidth: 1,
    lanes: 8,
    pcieGen: 3,
    powerWatts: 14,
    ports: [
      {
        portId: "sas1",
        face: "rear",
        connector: "mini-sas",
        category: "data",
        maxSpeedGbps: 12,
        exitDir: "out",
      },
      {
        portId: "sas2",
        face: "rear",
        connector: "mini-sas",
        category: "data",
        maxSpeedGbps: 12,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-gpu-2slot",
    name: "Dual-Slot PCIe Gen4 GPU",
    height: "full-height",
    slotWidth: 2,
    lanes: 16,
    pcieGen: 4,
    powerWatts: 300,
    ports: [
      {
        portId: "hdmi1",
        face: "rear",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 48,
        exitDir: "out",
      },
      {
        portId: "hdmi2",
        face: "rear",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 48,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-gpu-3slot",
    name: "Triple-Slot PCIe Gen5 GPU",
    height: "full-height",
    slotWidth: 3,
    lanes: 16,
    pcieGen: 5,
    powerWatts: 450,
    ports: [
      {
        portId: "hdmi1",
        face: "rear",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 48,
        exitDir: "out",
      },
      {
        portId: "hdmi2",
        face: "rear",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 48,
        exitDir: "out",
      },
    ],
  },
];

export const BUILTIN_STORAGE_DRIVES: readonly StorageDriveSpec[] = [
  {
    slug: "generic-hdd-3.5-sata",
    name: '3.5" SATA HDD (6 Gbps)',
    formFactor: "3.5",
    media: "hdd",
    interface: "sata",
    speedGbps: 6,
  },
  {
    slug: "generic-hdd-3.5-sas",
    name: '3.5" SAS HDD (12 Gbps)',
    formFactor: "3.5",
    media: "hdd",
    interface: "sas",
    speedGbps: 12,
  },
  {
    slug: "generic-ssd-2.5-sata",
    name: '2.5" SATA SSD (6 Gbps)',
    formFactor: "2.5",
    media: "ssd",
    interface: "sata",
    speedGbps: 6,
  },
  {
    slug: "generic-ssd-2.5-sas",
    name: '2.5" SAS SSD (12 Gbps)',
    formFactor: "2.5",
    media: "ssd",
    interface: "sas",
    speedGbps: 12,
  },
  {
    slug: "generic-ssd-2.5-nvme",
    name: '2.5" NVMe SSD (PCIe Gen4 x4)',
    formFactor: "2.5",
    media: "nvme",
    interface: "nvme",
    speedGbps: 64,
    pcieGen: 4,
    pcieLanes: 4,
  },
  {
    slug: "generic-ssd-m2-nvme",
    name: "M.2 NVMe SSD (PCIe Gen4 x4)",
    formFactor: "m.2",
    media: "nvme",
    interface: "nvme",
    speedGbps: 64,
    pcieGen: 4,
    pcieLanes: 4,
  },
];

export const BUILTIN_MODULES: readonly ModuleSpec[] = [
  {
    slug: "generic-mini-kvm",
    name: "Compact IP-KVM Module",
    widthMm: 100,
    formFactor: "compact-kvm",
    ports: [
      {
        portId: "hdmi0",
        face: "front",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 18,
        exitDir: "out",
      },
      {
        portId: "usb0",
        face: "front",
        connector: "usb-c",
        category: "av",
        maxSpeedGbps: 10,
        maxPowerWatts: 15,
        exitDir: "out",
      },
      {
        portId: "eth0",
        face: "front",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 1,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-mini-compute",
    name: "Compact Compute Node Module",
    widthMm: 100,
    formFactor: "mini-module",
    ports: [
      {
        portId: "eth0",
        face: "front",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 2.5,
        exitDir: "out",
      },
      {
        portId: "hdmi0",
        face: "front",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 18,
        exitDir: "out",
      },
      {
        portId: "usb0",
        face: "front",
        connector: "usb-a",
        category: "av",
        maxSpeedGbps: 5,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "keystone-cat6-rj45",
    name: "Cat6 RJ45 Keystone Jack",
    widthMm: 15,
    heightMm: 22,
    formFactor: "keystone",
    ports: makeKeystoneRj45Ports(1),
  },
  {
    slug: "keystone-cat6a-rj45",
    name: "Cat6A RJ45 Keystone Jack",
    widthMm: 15,
    heightMm: 22,
    formFactor: "keystone",
    ports: makeKeystoneRj45Ports(10),
  },
  {
    slug: "keystone-blank",
    name: "Blank Keystone Insert",
    widthMm: 15,
    heightMm: 22,
    formFactor: "keystone",
    ports: [],
  },
];

export const BUILTIN_SHELF_ITEMS: readonly ShelfItemCatalogSpec[] = [
  {
    slug: "generic-mini-desktop",
    name: "Compact Mini Desktop",
    widthMm: 197,
    heightMm: 36,
    depthMm: 197,
    weightKg: 1.2,
    ports: [
      {
        portId: "usbc-front",
        face: "front",
        connector: "usb-c",
        category: "av",
        maxSpeedGbps: 10,
        maxPowerWatts: 15,
        exitDir: "out",
      },
      {
        portId: "eth0",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 10,
        exitDir: "out",
      },
      {
        portId: "hdmi0",
        face: "rear",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 48,
        exitDir: "out",
      },
      {
        portId: "usbc0",
        face: "rear",
        connector: "usb-c",
        category: "av",
        maxSpeedGbps: 10,
        maxPowerWatts: 15,
        exitDir: "out",
      },
      {
        portId: "psu0",
        face: "rear",
        connector: "c14",
        category: "power",
        maxPowerWatts: 150,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-mini-desktop-tall",
    name: "Tall Mini Desktop",
    widthMm: 127,
    heightMm: 50,
    depthMm: 127,
    weightKg: 0.73,
    ports: [
      {
        portId: "eth0",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 10,
        exitDir: "out",
      },
      {
        portId: "hdmi0",
        face: "rear",
        connector: "hdmi",
        category: "av",
        maxBandwidthGbps: 48,
        exitDir: "out",
      },
      {
        portId: "usbc0",
        face: "rear",
        connector: "usb-c",
        category: "av",
        maxSpeedGbps: 10,
        maxPowerWatts: 15,
        exitDir: "out",
      },
      {
        portId: "psu0",
        face: "rear",
        connector: "c14",
        category: "power",
        maxPowerWatts: 155,
        exitDir: "out",
      },
    ],
  },
  {
    slug: "generic-isp-modem",
    name: "Desktop ISP Modem / ONT",
    widthMm: 180,
    heightMm: 34,
    depthMm: 140,
    weightKg: 0.6,
    ports: [
      {
        portId: "eth0",
        face: "rear",
        connector: "rj45",
        category: "data",
        maxSpeedGbps: 2.5,
        exitDir: "out",
      },
      {
        portId: "psu0",
        face: "rear",
        connector: "c14",
        category: "power",
        maxPowerWatts: 30,
        exitDir: "out",
      },
    ],
  },
];

export const BUILTIN_CABLES: readonly CableCatalogSpec[] = [
  {
    slug: "generic-usb-c-to-db9-serial-1.8m",
    name: "USB-C to DB9 RS-232 Serial Cable (1.8m)",
    manufacturer: "Generic",
    type: "serial-rs232",
    lengthM: 1.8,
    fromConnector: "usb-c",
    toConnector: "db9",
    odMm: 4.5,
    minBendRadiusMm: 27,
    unidirectional: false,
  },
  {
    slug: "generic-usb-c-to-console-serial-1.8m",
    name: "USB-C to RJ45 Console Serial Cable (1.8m)",
    manufacturer: "Generic",
    type: "serial-rs232",
    lengthM: 1.8,
    fromConnector: "usb-c",
    toConnector: "console",
    odMm: 4.5,
    minBendRadiusMm: 27,
    unidirectional: false,
  },
  {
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
  },
];

function buildZeroUPdu24Ports(): PortCoord[] {
  const inlet: PortCoord = {
    portId: "inlet",
    face: "rear",
    connector: "nema-l5-30",
    category: "power",
    direction: "input",
    maxPowerWatts: 2880,
    dxMm: 27.5,
    dyMm: 36,
    exitDir: "down",
  };
  const outlets: PortCoord[] = [];
  for (let i = 0; i < 24; i++) {
    outlets.push({
      portId: `out${i + 1}`,
      face: "rear",
      connector: "nema-5-15",
      category: "power",
      direction: "output",
      maxPowerWatts: 1800,
      outletBank: i < 12 ? "Bank A" : "Bank B",
      switched: true,
      dxMm: 27.5,
      dyMm: Number((95 + i * 56).toFixed(2)),
    });
  }
  return [inlet, ...outlets];
}

export const BUILTIN_ZERO_U_PDUS: readonly ZeroUPduCatalogSpec[] = [
  {
    slug: "generic-pdu-0u-24p",
    manufacturer: "Generic",
    name: "0U Vertical 24-Outlet Switched Rack PDU",
    heightMm: 1485,
    widthMm: 55,
    depthMm: 56,
    power: {
      maxPowerWatts: 2880,
      nominalVoltageV: 120,
      maxInputAmps: 24,
    },
    ports: buildZeroUPdu24Ports(),
  },
];
