import { type ResolvedCableSpec, resolveCableSpec } from "../registry/cables.js";
import { CABLE_DEFAULTS, CABLE_TYPES } from "../standards.js";
import type {
  CableAdapterSpec,
  CableCatalogSpec,
  CableSpec,
  CableType,
  Diagnostic,
  PortConnector,
  ResolvedPort,
  SdiStandard,
} from "../types.js";

export interface ValidateCableCompatibilityOptions {
  readonly resolveCable?: (slug: string) => CableCatalogSpec | undefined;
  readonly resolved?: ResolvedCableSpec;
}

export const CONNECTOR_COMPATIBLE_CABLES: Readonly<Record<PortConnector, readonly CableType[]>> = {
  rj45: ["cat6", "cat6a-utp", "cat6a-shielded", "cat6-slim", "serial-rs232", "serial-rs422"],
  sfp: ["fiber-om3-om4", "fiber-os2", "dac-twinax"],
  "sfp+": ["fiber-om3-om4", "fiber-os2", "dac-twinax"],
  sfp28: ["fiber-om3-om4", "fiber-os2", "dac-twinax"],
  qsfp: ["fiber-om3-om4", "fiber-os2", "dac-twinax"],
  "qsfp+": ["fiber-om3-om4", "fiber-os2", "dac-twinax"],
  qsfp28: ["fiber-om3-om4", "fiber-os2", "dac-twinax"],
  "qsfp-dd": ["fiber-om3-om4", "fiber-os2", "dac-twinax"],
  lc: ["fiber-om3-om4", "fiber-os2"],
  sc: ["fiber-om3-om4", "fiber-os2"],
  hdmi: ["hdmi"],
  vga: ["vga"],
  "usb-a": ["usb", "serial-rs232"],
  "usb-c": ["usb", "serial-rs232"],
  sata: ["sata-sas"],
  "mini-sas": ["sata-sas"],
  c8: ["power-ac"],
  c13: ["power-ac"],
  c14: ["power-ac"],
  c19: ["power-ac"],
  c20: ["power-ac"],
  "nema-5-15": ["power-ac"],
  "nema-5-20": ["power-ac"],
  "nema-l5-30": ["power-ac"],
  "usp-rps": ["power-dc"],
  "dc-barrel": ["power-dc"],
  "dc-terminal": ["power-dc"],
  sma: ["coax"],
  bnc: ["coax", "sdi-3g", "sdi-12g", "sync-coax"],
  "micro-bnc": ["coax", "sdi-3g", "sdi-12g", "sync-coax"],
  "din-1-0-2-3": ["coax", "sdi-3g", "sdi-12g", "sync-coax"],
  db9: ["serial-rs232", "serial-rs422", "usb"],
  console: ["cat6", "cat6-slim", "usb", "serial-rs232"],
  displayport: ["displayport"],
  "smpte-311m": ["smpte-fiber"],
  opticalcon: ["smpte-fiber", "fiber-om3-om4", "fiber-os2"],
  "xlr-3": ["audio-xlr", "audio-aes-ebu", "dmx"],
  "xlr-4": ["power-dc"],
  "xlr-5": ["dmx", "audio-xlr"],
  trs: ["audio-trs", "audio-unbalanced"],
  "trs-3-5": ["audio-trs", "audio-unbalanced"],
  ts: ["audio-unbalanced"],
  rca: ["audio-unbalanced"],
  speakon: ["audio-speaker"],
  db25: ["audio-snake-db25", "audio-aes-ebu", "gpi-tally-db25"],
  phoenix: ["audio-install"],
  ethercon: ["cat6", "cat6a-utp", "cat6a-shielded"],
  "powercon-20a": ["power-ac"],
  "powercon-true1": ["power-ac"],
  other: CABLE_TYPES,
};

export function isConnectorCompatibleWithCable(
  connector: PortConnector,
  cableType: CableType,
): boolean {
  const allowed = CONNECTOR_COMPATIBLE_CABLES[connector];
  return allowed.includes(cableType);
}

function adapterHint(
  port: ResolvedPort,
  cableType: CableType,
  endField: "fromAdapter" | "toAdapter",
): string {
  const cableDefaults = CABLE_DEFAULTS[cableType];
  const portCategory = port.category;
  // Never suggest bridging AC power to non-power data/AV ports
  if (
    (portCategory === "power" && cableDefaults.category !== "power") ||
    (portCategory !== undefined && portCategory !== "power" && cableDefaults.category === "power")
  ) {
    return "";
  }
  const targetConnector = cableDefaults.supportedConnectors[0];
  if (!port.connector || port.connector === "other" || !targetConnector) {
    return "";
  }
  return ` Use ${endField} (e.g. "${port.connector}-to-${targetConnector}") if bridging with an adapter.`;
}

function makeDiag(
  severity: Diagnostic["severity"],
  code: string,
  message: string,
  cable: CableSpec,
  port: ResolvedPort,
): Diagnostic {
  return {
    severity,
    code,
    message,
    cableId: cable.id,
    location: { xMm: port.xMm, yMm: port.yMm, face: port.face },
    ...(cable.line !== undefined ? { line: cable.line } : {}),
    ...(cable.column !== undefined ? { column: cable.column } : {}),
  };
}

function validateEndCompatibility(
  cable: CableSpec,
  resolved: ResolvedCableSpec,
  port: ResolvedPort,
  adapter: CableAdapterSpec | undefined,
  endField: "fromAdapter" | "toAdapter",
  diagnostics: Diagnostic[],
): boolean {
  const effectiveType = resolved.type;
  const effectiveCableCategory = resolved.category;

  if (adapter) {
    let ok = true;
    if (port.connector && port.connector !== "other" && adapter.from !== port.connector) {
      diagnostics.push(
        makeDiag(
          "error",
          "ADAPTER_INCOMPATIBLE",
          `Cable "${cable.id}" ${endField} expects "${adapter.from}" port, but ${port.deviceId}:${port.portId} has connector "${port.connector}".`,
          cable,
          port,
        ),
      );
      ok = false;
    }
    if (!isConnectorCompatibleWithCable(adapter.to, effectiveType)) {
      diagnostics.push(
        makeDiag(
          "error",
          "ADAPTER_INCOMPATIBLE",
          `Cable "${cable.id}" ${endField} outputs "${adapter.to}", which is incompatible with cable type "${effectiveType}".`,
          cable,
          port,
        ),
      );
      ok = false;
    }
    return ok;
  }

  if (port.supportedCables !== undefined) {
    if (!port.supportedCables.includes(effectiveType)) {
      const hint = adapterHint(port, effectiveType, endField);
      diagnostics.push(
        makeDiag(
          "error",
          "PORT_CABLE_INCOMPATIBLE",
          `Cable "${cable.id}" (${effectiveType}) is not in supportedCables [${port.supportedCables.join(", ")}] for ${port.deviceId}:${port.portId} (${port.connector ?? "port"}).${hint}`,
          cable,
          port,
        ),
      );
      return false;
    }
    return true;
  }

  if (port.connector && !isConnectorCompatibleWithCable(port.connector, effectiveType)) {
    const hint = adapterHint(port, effectiveType, endField);
    diagnostics.push(
      makeDiag(
        "error",
        "PORT_CABLE_INCOMPATIBLE",
        `Cable "${cable.id}" (${effectiveType}) is incompatible with ${port.deviceId}:${port.portId} connector "${port.connector}".${hint}`,
        cable,
        port,
      ),
    );
    return false;
  }

  const isConsoleUsbException =
    (port.connector === "console" || port.connector === "db9") && effectiveType === "usb";
  const isSerialUsbException =
    effectiveType === "serial-rs232" && (port.connector === "usb-c" || port.connector === "usb-a");
  const isAvBroadCategoryMatch =
    (port.category === "av" &&
      (effectiveCableCategory === "video" ||
        effectiveCableCategory === "audio" ||
        effectiveCableCategory === "lighting" ||
        effectiveCableCategory === "data")) ||
    (effectiveCableCategory === "av" && (port.category === "video" || port.category === "audio"));
  const isBncCoaxCrossCategory =
    (port.connector === "bnc" ||
      port.connector === "micro-bnc" ||
      port.connector === "din-1-0-2-3") &&
    (effectiveType === "coax" ||
      effectiveType === "sdi-3g" ||
      effectiveType === "sdi-12g" ||
      effectiveType === "sync-coax");
  const isXlrDmxCrossCategory =
    (port.connector === "xlr-3" || port.connector === "xlr-5") &&
    (effectiveType === "dmx" || effectiveType === "audio-xlr" || effectiveType === "audio-aes-ebu");
  if (
    port.category !== undefined &&
    effectiveCableCategory !== port.category &&
    !isConsoleUsbException &&
    !isSerialUsbException &&
    !isAvBroadCategoryMatch &&
    !isBncCoaxCrossCategory &&
    !isXlrDmxCrossCategory
  ) {
    const hint = adapterHint(port, effectiveType, endField);
    diagnostics.push(
      makeDiag(
        "error",
        "PORT_CABLE_INCOMPATIBLE",
        `Cable "${cable.id}" (${effectiveType}, category "${effectiveCableCategory}") is incompatible with ${port.deviceId}:${port.portId} (category "${port.category}").${hint}`,
        cable,
        port,
      ),
    );
    return false;
  }

  return true;
}

function validateUnidirectionalDirection(
  cable: CableSpec,
  resolved: ResolvedCableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  diagnostics: Diagnostic[],
): void {
  if (!resolved.unidirectional) {
    return;
  }
  if (fromPort.direction === "input") {
    diagnostics.push(
      makeDiag(
        "error",
        "UNIDIRECTIONAL_CABLE_REVERSED",
        `Unidirectional cable "${cable.id}" starts at input port ${fromPort.deviceId}:${fromPort.portId}; source ("from") must be an output port.`,
        cable,
        fromPort,
      ),
    );
  }
  if (toPort.direction === "output") {
    diagnostics.push(
      makeDiag(
        "error",
        "UNIDIRECTIONAL_CABLE_REVERSED",
        `Unidirectional cable "${cable.id}" ends at output port ${toPort.deviceId}:${toPort.portId}; sink ("to") must be an input port.`,
        cable,
        toPort,
      ),
    );
  }
}

function connectorMatchesCatalog(
  actual: PortConnector | undefined,
  expected: PortConnector,
): boolean {
  return actual === undefined || actual === "other" || actual === expected;
}

function validateCatalogConnectors(
  cable: CableSpec,
  resolved: ResolvedCableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  diagnostics: Diagnostic[],
): boolean {
  const catalog = resolved.catalog;
  if (!catalog) {
    return true;
  }

  const fromConn = cable.fromAdapter ? cable.fromAdapter.to : fromPort.connector;
  const toConn = cable.toAdapter ? cable.toAdapter.to : toPort.connector;

  const directMatch =
    connectorMatchesCatalog(fromConn, catalog.fromConnector) &&
    connectorMatchesCatalog(toConn, catalog.toConnector);
  const reverseMatch =
    !resolved.unidirectional &&
    connectorMatchesCatalog(fromConn, catalog.toConnector) &&
    connectorMatchesCatalog(toConn, catalog.fromConnector);

  if (!directMatch && !reverseMatch) {
    const expectedOrder = resolved.unidirectional
      ? `${catalog.fromConnector} \u2192 ${catalog.toConnector}`
      : `${catalog.fromConnector} / ${catalog.toConnector}`;
    diagnostics.push(
      makeDiag(
        "error",
        "PORT_CABLE_INCOMPATIBLE",
        `Cable "${cable.id}" (${catalog.slug}) requires ${expectedOrder} connectors, but endpoints have "${fromConn ?? "untyped"}" and "${toConn ?? "untyped"}".`,
        cable,
        fromPort,
      ),
    );
    return false;
  }

  return true;
}

function validateSpeedAndBandwidth(
  cable: CableSpec,
  resolved: ResolvedCableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  diagnostics: Diagnostic[],
): void {
  const effectiveType = resolved.type;
  const ratedSpeed = resolved.maxSpeedGbps;
  const cableSpeed = cable.speedGbps ?? ratedSpeed;

  if (cable.speedGbps !== undefined && ratedSpeed !== undefined && cable.speedGbps > ratedSpeed) {
    diagnostics.push(
      makeDiag(
        "warning",
        "CABLE_SPEED_MISMATCH",
        `Cable "${cable.id}" requests ${cable.speedGbps} Gbps, exceeding ${effectiveType} default rating of ${ratedSpeed} Gbps.`,
        cable,
        fromPort,
      ),
    );
  }

  if (cable.speedGbps !== undefined) {
    for (const port of [fromPort, toPort]) {
      if (port.maxSpeedGbps !== undefined && cable.speedGbps > port.maxSpeedGbps) {
        diagnostics.push(
          makeDiag(
            "warning",
            "CABLE_SPEED_MISMATCH",
            `Cable "${cable.id}" requests ${cable.speedGbps} Gbps, exceeding ${port.deviceId}:${port.portId} rating of ${port.maxSpeedGbps} Gbps.`,
            cable,
            port,
          ),
        );
      }
    }
  }

  if (
    cableSpeed !== undefined &&
    fromPort.maxSpeedGbps !== undefined &&
    toPort.maxSpeedGbps !== undefined
  ) {
    const endpointMin = Math.min(fromPort.maxSpeedGbps, toPort.maxSpeedGbps);
    if (cableSpeed < endpointMin) {
      diagnostics.push(
        makeDiag(
          "warning",
          "CABLE_SPEED_MISMATCH",
          `Cable "${cable.id}" (${effectiveType}, ${cableSpeed} Gbps) bottlenecks link between ${fromPort.deviceId}:${fromPort.portId} (${fromPort.maxSpeedGbps} Gbps) and ${toPort.deviceId}:${toPort.portId} (${toPort.maxSpeedGbps} Gbps).`,
          cable,
          fromPort,
        ),
      );
    }
  }

  const ratedBw = resolved.maxBandwidthGbps;
  const cableBw = cable.bandwidthGbps ?? ratedBw;
  if (cable.bandwidthGbps !== undefined && ratedBw !== undefined && cable.bandwidthGbps > ratedBw) {
    diagnostics.push(
      makeDiag(
        "warning",
        "CABLE_SPEED_MISMATCH",
        `Cable "${cable.id}" requests ${cable.bandwidthGbps} Gbps bandwidth, exceeding ${effectiveType} default rating of ${ratedBw} Gbps.`,
        cable,
        fromPort,
      ),
    );
  }

  if (cable.bandwidthGbps !== undefined) {
    for (const port of [fromPort, toPort]) {
      if (port.maxBandwidthGbps !== undefined && cable.bandwidthGbps > port.maxBandwidthGbps) {
        diagnostics.push(
          makeDiag(
            "warning",
            "CABLE_SPEED_MISMATCH",
            `Cable "${cable.id}" requests ${cable.bandwidthGbps} Gbps bandwidth, exceeding ${port.deviceId}:${port.portId} rating of ${port.maxBandwidthGbps} Gbps.`,
            cable,
            port,
          ),
        );
      }
    }
  }

  if (
    cableBw !== undefined &&
    fromPort.maxBandwidthGbps !== undefined &&
    toPort.maxBandwidthGbps !== undefined
  ) {
    const endpointMinBw = Math.min(fromPort.maxBandwidthGbps, toPort.maxBandwidthGbps);
    if (cableBw < endpointMinBw) {
      diagnostics.push(
        makeDiag(
          "warning",
          "CABLE_SPEED_MISMATCH",
          `Cable "${cable.id}" (${effectiveType}, ${cableBw} Gbps) bottlenecks bandwidth between ${fromPort.deviceId}:${fromPort.portId} (${fromPort.maxBandwidthGbps} Gbps) and ${toPort.deviceId}:${toPort.portId} (${toPort.maxBandwidthGbps} Gbps).`,
          cable,
          fromPort,
        ),
      );
    }
  }
}

function validatePowerAndPoe(
  cable: CableSpec,
  resolved: ResolvedCableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  diagnostics: Diagnostic[],
): void {
  const effectiveType = resolved.type;

  if (cable.powerWatts !== undefined) {
    if (resolved.maxPowerWatts !== undefined && cable.powerWatts > resolved.maxPowerWatts) {
      diagnostics.push(
        makeDiag(
          "warning",
          "CABLE_POWER_MISMATCH",
          `Cable "${cable.id}" requests ${cable.powerWatts}W, exceeding ${effectiveType} rating of ${resolved.maxPowerWatts}W.`,
          cable,
          fromPort,
        ),
      );
    }
    for (const port of [fromPort, toPort]) {
      if (port.maxPowerWatts !== undefined && cable.powerWatts > port.maxPowerWatts) {
        diagnostics.push(
          makeDiag(
            "warning",
            "CABLE_POWER_MISMATCH",
            `Cable "${cable.id}" requests ${cable.powerWatts}W, exceeding ${port.deviceId}:${port.portId} rating of ${port.maxPowerWatts}W.`,
            cable,
            port,
          ),
        );
      }
    }
  }

  if (cable.poeWatts !== undefined) {
    if (resolved.poeWatts === undefined || cable.poeWatts > resolved.poeWatts) {
      const capMsg =
        resolved.poeWatts === undefined
          ? `${effectiveType} does not support PoE`
          : `exceeding ${effectiveType} PoE rating of ${resolved.poeWatts}W`;
      diagnostics.push(
        makeDiag(
          "warning",
          "CABLE_POWER_MISMATCH",
          `Cable "${cable.id}" requests ${cable.poeWatts}W PoE (${capMsg}).`,
          cable,
          fromPort,
        ),
      );
    }
    for (const port of [fromPort, toPort]) {
      if (port.poeWatts !== undefined && cable.poeWatts > port.poeWatts) {
        diagnostics.push(
          makeDiag(
            "warning",
            "CABLE_POWER_MISMATCH",
            `Cable "${cable.id}" requests ${cable.poeWatts}W PoE, exceeding ${port.deviceId}:${port.portId} PoE budget of ${port.poeWatts}W.`,
            cable,
            port,
          ),
        );
      }
    }
  }
}

function validateAdapterPerformance(
  cable: CableSpec,
  resolved: ResolvedCableSpec,
  port: ResolvedPort,
  adapter: CableAdapterSpec,
  endField: "fromAdapter" | "toAdapter",
  diagnostics: Diagnostic[],
): void {
  const effectiveType = resolved.type;
  const cableSpeed = cable.speedGbps ?? resolved.maxSpeedGbps;
  const cableBw = cable.bandwidthGbps ?? resolved.maxBandwidthGbps;

  if (adapter.maxSpeedGbps !== undefined) {
    if (port.maxSpeedGbps !== undefined && adapter.maxSpeedGbps < port.maxSpeedGbps) {
      diagnostics.push(
        makeDiag(
          "warning",
          "ADAPTER_PERFORMANCE_LIMIT",
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps speed at ${adapter.maxSpeedGbps} Gbps below ${port.deviceId}:${port.portId} (${port.maxSpeedGbps} Gbps).`,
          cable,
          port,
        ),
      );
    } else if (cableSpeed !== undefined && adapter.maxSpeedGbps < cableSpeed) {
      diagnostics.push(
        makeDiag(
          "warning",
          "ADAPTER_PERFORMANCE_LIMIT",
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps speed at ${adapter.maxSpeedGbps} Gbps below cable ${effectiveType} (${cableSpeed} Gbps).`,
          cable,
          port,
        ),
      );
    }
  }

  if (adapter.maxBandwidthGbps !== undefined) {
    if (port.maxBandwidthGbps !== undefined && adapter.maxBandwidthGbps < port.maxBandwidthGbps) {
      diagnostics.push(
        makeDiag(
          "warning",
          "ADAPTER_PERFORMANCE_LIMIT",
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps bandwidth at ${adapter.maxBandwidthGbps} Gbps below ${port.deviceId}:${port.portId} (${port.maxBandwidthGbps} Gbps).`,
          cable,
          port,
        ),
      );
    } else if (cableBw !== undefined && adapter.maxBandwidthGbps < cableBw) {
      diagnostics.push(
        makeDiag(
          "warning",
          "ADAPTER_PERFORMANCE_LIMIT",
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps bandwidth at ${adapter.maxBandwidthGbps} Gbps below cable ${effectiveType} (${cableBw} Gbps).`,
          cable,
          port,
        ),
      );
    }
  }

  if (adapter.maxPowerWatts !== undefined) {
    if (cable.powerWatts !== undefined && cable.powerWatts > adapter.maxPowerWatts) {
      diagnostics.push(
        makeDiag(
          "warning",
          "ADAPTER_PERFORMANCE_LIMIT",
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps power at ${adapter.maxPowerWatts}W below requested ${cable.powerWatts}W.`,
          cable,
          port,
        ),
      );
    } else if (port.maxPowerWatts !== undefined && adapter.maxPowerWatts < port.maxPowerWatts) {
      diagnostics.push(
        makeDiag(
          "warning",
          "ADAPTER_PERFORMANCE_LIMIT",
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps power at ${adapter.maxPowerWatts}W below ${port.deviceId}:${port.portId} (${port.maxPowerWatts}W).`,
          cable,
          port,
        ),
      );
    }
  }
}

const SDI_STANDARD_RANK: Readonly<Record<SdiStandard, number>> = {
  "hd-sdi": 1,
  "3g-sdi": 2,
  "6g-sdi": 3,
  "12g-sdi": 4,
};

const UNSHIELDED_TWISTED_PAIR_TYPES: ReadonlySet<CableType> = new Set([
  "cat6",
  "cat6a-utp",
  "cat6-slim",
]);

function isUnbalancedPort(port: ResolvedPort): boolean {
  return port.balanced === false || port.connector === "ts" || port.connector === "rca";
}

function isBalancedPort(port: ResolvedPort): boolean {
  if (port.balanced === true) {
    return true;
  }
  if (port.balanced === false) {
    return false;
  }
  return port.connector === "xlr-3" || port.connector === "trs" || port.connector === "phoenix";
}

function validateAvSignalsAndDistance(
  cable: CableSpec,
  resolved: ResolvedCableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  diagnostics: Diagnostic[],
): void {
  const endpoints: readonly [ResolvedPort, CableAdapterSpec | undefined][] = [
    [fromPort, cable.fromAdapter],
    [toPort, cable.toAdapter],
  ];

  // 1. SDI_STANDARD_MISMATCH
  if (resolved.sdiStandard !== undefined) {
    const cableRank = SDI_STANDARD_RANK[resolved.sdiStandard];
    for (const [port] of endpoints) {
      if (port.sdiStandard !== undefined && SDI_STANDARD_RANK[port.sdiStandard] > cableRank) {
        diagnostics.push(
          makeDiag(
            "warning",
            "SDI_STANDARD_MISMATCH",
            `Cable "${cable.id}" (${resolved.type}, ${resolved.sdiStandard}) is under-rated for ${port.deviceId}:${port.portId} (${port.sdiStandard}).`,
            cable,
            port,
          ),
        );
      }
    }
  }

  // 2. IMPEDANCE_MISMATCH
  let impedanceWarned = false;
  for (const [port] of endpoints) {
    if (
      port.impedanceOhms !== undefined &&
      resolved.impedanceOhms !== undefined &&
      port.impedanceOhms !== resolved.impedanceOhms
    ) {
      diagnostics.push(
        makeDiag(
          "warning",
          "IMPEDANCE_MISMATCH",
          `Cable "${cable.id}" (${resolved.type}, ${resolved.impedanceOhms}Ω) mismatches ${port.deviceId}:${port.portId} (${port.impedanceOhms}Ω).`,
          cable,
          port,
        ),
      );
      impedanceWarned = true;
    } else if (
      (port.impedanceOhms === 110 || port.signalLevel === "aes-ebu") &&
      resolved.impedanceOhms !== 110 &&
      resolved.type === "audio-xlr"
    ) {
      diagnostics.push(
        makeDiag(
          "warning",
          "IMPEDANCE_MISMATCH",
          `Cable "${cable.id}" (${resolved.type}) is not 110Ω rated for AES/EBU port ${port.deviceId}:${port.portId}.`,
          cable,
          port,
        ),
      );
      impedanceWarned = true;
    }
  }
  if (
    !impedanceWarned &&
    fromPort.impedanceOhms !== undefined &&
    toPort.impedanceOhms !== undefined &&
    fromPort.impedanceOhms !== toPort.impedanceOhms
  ) {
    diagnostics.push(
      makeDiag(
        "warning",
        "IMPEDANCE_MISMATCH",
        `Cable "${cable.id}" bridges mismatched impedances between ${fromPort.deviceId}:${fromPort.portId} (${fromPort.impedanceOhms}Ω) and ${toPort.deviceId}:${toPort.portId} (${toPort.impedanceOhms}Ω).`,
        cable,
        fromPort,
      ),
    );
  }

  // 3. DMX_MIC_CABLE_MISMATCH
  if (resolved.type === "audio-xlr") {
    const dmxPort = [fromPort, toPort].find(
      (p) =>
        p.signalLevel === "dmx" ||
        p.avProtocol === "dmx" ||
        p.impedanceOhms === 120 ||
        (p.connector === "xlr-5" &&
          p.category !== "audio" &&
          p.signalLevel !== "mic" &&
          p.signalLevel !== "line"),
    );
    if (dmxPort) {
      diagnostics.push(
        makeDiag(
          "warning",
          "DMX_MIC_CABLE_MISMATCH",
          `Cable "${cable.id}" uses microphone cable ("audio-xlr") on DMX512 port ${dmxPort.deviceId}:${dmxPort.portId}; use 120Ω "dmx" cable.`,
          cable,
          dmxPort,
        ),
      );
    }
  }

  // 4. SIGNAL_LEVEL_MISMATCH
  const cableIsSpeaker = resolved.signalLevel === "speaker" || resolved.type === "audio-speaker";
  const fromIsSpeaker = fromPort.signalLevel === "speaker" || fromPort.connector === "speakon";
  const toIsSpeaker = toPort.signalLevel === "speaker" || toPort.connector === "speakon";
  const isMicOrLine = (p: ResolvedPort): boolean =>
    p.signalLevel === "mic" || p.signalLevel === "line";

  if (cableIsSpeaker) {
    for (const [port] of endpoints) {
      if (isMicOrLine(port)) {
        diagnostics.push(
          makeDiag(
            "error",
            "SIGNAL_LEVEL_MISMATCH",
            `Speaker-level cable "${cable.id}" (${resolved.type}) cannot connect to ${port.signalLevel}-level port ${port.deviceId}:${port.portId}.`,
            cable,
            port,
          ),
        );
      }
    }
  } else if ((fromIsSpeaker && isMicOrLine(toPort)) || (toIsSpeaker && isMicOrLine(fromPort))) {
    const lowPort = isMicOrLine(fromPort) ? fromPort : toPort;
    diagnostics.push(
      makeDiag(
        "error",
        "SIGNAL_LEVEL_MISMATCH",
        `Cable "${cable.id}" connects speaker-level output directly to ${lowPort.signalLevel}-level port ${lowPort.deviceId}:${lowPort.portId}.`,
        cable,
        lowPort,
      ),
    );
  }

  // 5. BALANCED_UNBALANCED_MISMATCH
  const noAdapters = !cable.fromAdapter && !cable.toAdapter;
  if (noAdapters) {
    const fromBal = isBalancedPort(fromPort);
    const toBal = isBalancedPort(toPort);
    const fromUnbal = isUnbalancedPort(fromPort);
    const toUnbal = isUnbalancedPort(toPort);
    if ((fromBal && toUnbal) || (toBal && fromUnbal)) {
      diagnostics.push(
        makeDiag(
          "warning",
          "BALANCED_UNBALANCED_MISMATCH",
          `Cable "${cable.id}" connects balanced and unbalanced ports (${fromPort.deviceId}:${fromPort.portId} \u2194 ${toPort.deviceId}:${toPort.portId}) without an adapter or DI/transformer.`,
          cable,
          fromPort,
        ),
      );
    } else if (resolved.balanced === false && (fromBal || toBal)) {
      const balPort = fromBal ? fromPort : toPort;
      diagnostics.push(
        makeDiag(
          "warning",
          "BALANCED_UNBALANCED_MISMATCH",
          `Unbalanced cable "${cable.id}" (${resolved.type}) connected to balanced port ${balPort.deviceId}:${balPort.portId} without an adapter.`,
          cable,
          balPort,
        ),
      );
    } else if (resolved.balanced === true && (fromUnbal || toUnbal)) {
      const unbalPort = fromUnbal ? fromPort : toPort;
      diagnostics.push(
        makeDiag(
          "warning",
          "BALANCED_UNBALANCED_MISMATCH",
          `Balanced cable "${cable.id}" (${resolved.type}) connected to unbalanced port ${unbalPort.deviceId}:${unbalPort.portId} without an adapter.`,
          cable,
          unbalPort,
        ),
      );
    }
  }

  // 6. PHANTOM_POWER_HAZARD
  const checkPhantomPair = (phantomPort: ResolvedPort, otherPort: ResolvedPort): void => {
    if (!phantomPort.phantomPower48v) {
      return;
    }
    if (
      isUnbalancedPort(otherPort) ||
      otherPort.signalLevel === "aes-ebu" ||
      resolved.balanced === false ||
      resolved.type === "audio-aes-ebu"
    ) {
      diagnostics.push(
        makeDiag(
          "warning",
          "PHANTOM_POWER_HAZARD",
          `48V phantom power on ${phantomPort.deviceId}:${phantomPort.portId} may damage unbalanced or digital AES/EBU endpoint ${otherPort.deviceId}:${otherPort.portId}.`,
          cable,
          phantomPort,
        ),
      );
    }
  };
  checkPhantomPair(fromPort, toPort);
  checkPhantomPair(toPort, fromPort);

  // 7. AES50_UNSHIELDED_WARNING
  if (UNSHIELDED_TWISTED_PAIR_TYPES.has(resolved.type)) {
    const aes50Port = [fromPort, toPort].find((p) => p.avProtocol === "aes50");
    if (aes50Port) {
      diagnostics.push(
        makeDiag(
          "warning",
          "AES50_UNSHIELDED_WARNING",
          `AES50 port ${aes50Port.deviceId}:${aes50Port.portId} requires shielded Cat5e/Cat6A cable ("cat6a-shielded"); "${resolved.type}" is unshielded.`,
          cable,
          aes50Port,
        ),
      );
    }
  }

  // 8. CABLE_DISTANCE_EXCEEDED
  if (resolved.lengthMm !== undefined) {
    const lengthM = resolved.lengthMm / 1000;
    const isActiveOpticalHdmi =
      resolved.type === "hdmi" &&
      resolved.unidirectional &&
      cable.maxDistanceM === undefined &&
      resolved.catalog?.maxDistanceM === undefined;
    let effectiveMaxM = isActiveOpticalHdmi ? undefined : resolved.maxDistanceM;
    const hasAes50 = fromPort.avProtocol === "aes50" || toPort.avProtocol === "aes50";
    if (hasAes50 && cable.maxDistanceM === undefined) {
      effectiveMaxM = effectiveMaxM !== undefined ? Math.min(effectiveMaxM, 80) : 80;
    }
    if (effectiveMaxM !== undefined && lengthM > effectiveMaxM) {
      diagnostics.push(
        makeDiag(
          "warning",
          "CABLE_DISTANCE_EXCEEDED",
          `Cable "${cable.id}" (${resolved.type}) length ${Number(lengthM.toFixed(2))} m exceeds maximum rated distance of ${effectiveMaxM} m.`,
          cable,
          fromPort,
        ),
      );
    }
  }
}

export function validateCableCompatibility(
  cable: CableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  options: ValidateCableCompatibilityOptions = {},
): Diagnostic[] {
  const resolved = options.resolved ?? resolveCableSpec(cable, options.resolveCable);
  if (!resolved) {
    return [];
  }

  const diagnostics: Diagnostic[] = [];

  validateUnidirectionalDirection(cable, resolved, fromPort, toPort, diagnostics);

  const fromOk = validateEndCompatibility(
    cable,
    resolved,
    fromPort,
    cable.fromAdapter,
    "fromAdapter",
    diagnostics,
  );
  const toOk = validateEndCompatibility(
    cable,
    resolved,
    toPort,
    cable.toAdapter,
    "toAdapter",
    diagnostics,
  );

  validateAvSignalsAndDistance(cable, resolved, fromPort, toPort, diagnostics);

  if (fromOk && toOk) {
    const catalogOk = validateCatalogConnectors(cable, resolved, fromPort, toPort, diagnostics);
    if (catalogOk) {
      validateSpeedAndBandwidth(cable, resolved, fromPort, toPort, diagnostics);
      validatePowerAndPoe(cable, resolved, fromPort, toPort, diagnostics);
      if (cable.fromAdapter) {
        validateAdapterPerformance(
          cable,
          resolved,
          fromPort,
          cable.fromAdapter,
          "fromAdapter",
          diagnostics,
        );
      }
      if (cable.toAdapter) {
        validateAdapterPerformance(
          cable,
          resolved,
          toPort,
          cable.toAdapter,
          "toAdapter",
          diagnostics,
        );
      }
    }
  }

  return diagnostics;
}
