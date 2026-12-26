import type {
  CableCategory,
  DeviceMetadata,
  DevicePortSpec,
  PortConnector,
  PortCoord,
  PortOverlay,
  ViewFace,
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

export const BUILTIN_DEVICES: readonly BuiltinDeviceEntry[] = [
  buildSwitch24Poe(),
  buildSwitch48(),
  buildPatchPanel24(),
  buildServer1U(),
  buildServer2U(),
  buildPdu1U(),
  buildKvm1U(),
  buildUps2U(),
];
