import { CABLE_DEFAULTS, CABLE_TYPES } from "../standards.js";
import type {
  CableAdapterSpec,
  CableSpec,
  CableType,
  Diagnostic,
  PortConnector,
  ResolvedPort,
} from "../types.js";

export const CONNECTOR_COMPATIBLE_CABLES: Readonly<Record<PortConnector, readonly CableType[]>> = {
  rj45: ["cat6", "cat6a-utp", "cat6a-shielded", "cat6-slim"],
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
  "usb-a": ["usb"],
  "usb-c": ["usb"],
  sata: ["sata-sas"],
  "mini-sas": ["sata-sas"],
  c13: ["power-ac"],
  c14: ["power-ac"],
  c19: ["power-ac"],
  c20: ["power-ac"],
  "nema-5-15": ["power-ac"],
  "usp-rps": ["power-dc"],
  "dc-barrel": ["power-dc"],
  "dc-terminal": ["power-dc"],
  sma: ["coax"],
  bnc: ["coax"],
  console: ["cat6", "cat6-slim", "usb"],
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
  port: ResolvedPort,
  adapter: CableAdapterSpec | undefined,
  endField: "fromAdapter" | "toAdapter",
  diagnostics: Diagnostic[],
): boolean {
  const cableDefaults = CABLE_DEFAULTS[cable.type];
  const effectiveCableCategory = cable.category ?? cableDefaults.category;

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
    if (!isConnectorCompatibleWithCable(adapter.to, cable.type)) {
      diagnostics.push(
        makeDiag(
          "error",
          "ADAPTER_INCOMPATIBLE",
          `Cable "${cable.id}" ${endField} outputs "${adapter.to}", which is incompatible with cable type "${cable.type}".`,
          cable,
          port,
        ),
      );
      ok = false;
    }
    return ok;
  }

  if (port.supportedCables !== undefined) {
    if (!port.supportedCables.includes(cable.type)) {
      const hint = adapterHint(port, cable.type, endField);
      diagnostics.push(
        makeDiag(
          "error",
          "PORT_CABLE_INCOMPATIBLE",
          `Cable "${cable.id}" (${cable.type}) is not in supportedCables [${port.supportedCables.join(", ")}] for ${port.deviceId}:${port.portId} (${port.connector ?? "port"}).${hint}`,
          cable,
          port,
        ),
      );
      return false;
    }
    return true;
  }

  if (port.connector && !isConnectorCompatibleWithCable(port.connector, cable.type)) {
    const hint = adapterHint(port, cable.type, endField);
    diagnostics.push(
      makeDiag(
        "error",
        "PORT_CABLE_INCOMPATIBLE",
        `Cable "${cable.id}" (${cable.type}) is incompatible with ${port.deviceId}:${port.portId} connector "${port.connector}".${hint}`,
        cable,
        port,
      ),
    );
    return false;
  }

  const isConsoleUsbException = port.connector === "console" && cable.type === "usb";
  if (
    port.category !== undefined &&
    effectiveCableCategory !== port.category &&
    !isConsoleUsbException
  ) {
    const hint = adapterHint(port, cable.type, endField);
    diagnostics.push(
      makeDiag(
        "error",
        "PORT_CABLE_INCOMPATIBLE",
        `Cable "${cable.id}" (${cable.type}, category "${effectiveCableCategory}") is incompatible with ${port.deviceId}:${port.portId} (category "${port.category}").${hint}`,
        cable,
        port,
      ),
    );
    return false;
  }

  return true;
}

function validateSpeedAndBandwidth(
  cable: CableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  diagnostics: Diagnostic[],
): void {
  const defaults = CABLE_DEFAULTS[cable.type];
  const cableSpeed = cable.speedGbps ?? defaults.maxSpeedGbps;

  if (
    cable.speedGbps !== undefined &&
    defaults.maxSpeedGbps !== undefined &&
    cable.speedGbps > defaults.maxSpeedGbps
  ) {
    diagnostics.push(
      makeDiag(
        "warning",
        "CABLE_SPEED_MISMATCH",
        `Cable "${cable.id}" requests ${cable.speedGbps} Gbps, exceeding ${cable.type} default rating of ${defaults.maxSpeedGbps} Gbps.`,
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
          `Cable "${cable.id}" (${cable.type}, ${cableSpeed} Gbps) bottlenecks link between ${fromPort.deviceId}:${fromPort.portId} (${fromPort.maxSpeedGbps} Gbps) and ${toPort.deviceId}:${toPort.portId} (${toPort.maxSpeedGbps} Gbps).`,
          cable,
          fromPort,
        ),
      );
    }
  }

  const cableBw = cable.bandwidthGbps ?? defaults.maxBandwidthGbps;
  if (
    cable.bandwidthGbps !== undefined &&
    defaults.maxBandwidthGbps !== undefined &&
    cable.bandwidthGbps > defaults.maxBandwidthGbps
  ) {
    diagnostics.push(
      makeDiag(
        "warning",
        "CABLE_SPEED_MISMATCH",
        `Cable "${cable.id}" requests ${cable.bandwidthGbps} Gbps bandwidth, exceeding ${cable.type} default rating of ${defaults.maxBandwidthGbps} Gbps.`,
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
          `Cable "${cable.id}" (${cable.type}, ${cableBw} Gbps) bottlenecks bandwidth between ${fromPort.deviceId}:${fromPort.portId} (${fromPort.maxBandwidthGbps} Gbps) and ${toPort.deviceId}:${toPort.portId} (${toPort.maxBandwidthGbps} Gbps).`,
          cable,
          fromPort,
        ),
      );
    }
  }
}

function validatePowerAndPoe(
  cable: CableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
  diagnostics: Diagnostic[],
): void {
  const defaults = CABLE_DEFAULTS[cable.type];

  if (cable.powerWatts !== undefined) {
    if (defaults.maxPowerWatts !== undefined && cable.powerWatts > defaults.maxPowerWatts) {
      diagnostics.push(
        makeDiag(
          "warning",
          "CABLE_POWER_MISMATCH",
          `Cable "${cable.id}" requests ${cable.powerWatts}W, exceeding ${cable.type} rating of ${defaults.maxPowerWatts}W.`,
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
    if (defaults.poeWatts === undefined || cable.poeWatts > defaults.poeWatts) {
      const capMsg =
        defaults.poeWatts === undefined
          ? `${cable.type} does not support PoE`
          : `exceeding ${cable.type} PoE rating of ${defaults.poeWatts}W`;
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
  port: ResolvedPort,
  adapter: CableAdapterSpec,
  endField: "fromAdapter" | "toAdapter",
  diagnostics: Diagnostic[],
): void {
  const defaults = CABLE_DEFAULTS[cable.type];
  const cableSpeed = cable.speedGbps ?? defaults.maxSpeedGbps;
  const cableBw = cable.bandwidthGbps ?? defaults.maxBandwidthGbps;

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
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps speed at ${adapter.maxSpeedGbps} Gbps below cable ${cable.type} (${cableSpeed} Gbps).`,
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
          `Cable "${cable.id}" ${endField} (${adapter.from} \u2192 ${adapter.to}) caps bandwidth at ${adapter.maxBandwidthGbps} Gbps below cable ${cable.type} (${cableBw} Gbps).`,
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

export function validateCableCompatibility(
  cable: CableSpec,
  fromPort: ResolvedPort,
  toPort: ResolvedPort,
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  const fromOk = validateEndCompatibility(
    cable,
    fromPort,
    cable.fromAdapter,
    "fromAdapter",
    diagnostics,
  );
  const toOk = validateEndCompatibility(cable, toPort, cable.toAdapter, "toAdapter", diagnostics);

  if (fromOk && toOk) {
    validateSpeedAndBandwidth(cable, fromPort, toPort, diagnostics);
    validatePowerAndPoe(cable, fromPort, toPort, diagnostics);
    if (cable.fromAdapter) {
      validateAdapterPerformance(cable, fromPort, cable.fromAdapter, "fromAdapter", diagnostics);
    }
    if (cable.toAdapter) {
      validateAdapterPerformance(cable, toPort, cable.toAdapter, "toAdapter", diagnostics);
    }
  }

  return diagnostics;
}
