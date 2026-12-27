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
} from "../types.js";

export interface ValidateCableCompatibilityOptions {
  readonly resolveCable?: (slug: string) => CableCatalogSpec | undefined;
  readonly resolved?: ResolvedCableSpec;
}

export const CONNECTOR_COMPATIBLE_CABLES: Readonly<Record<PortConnector, readonly CableType[]>> = {
  rj45: ["cat6", "cat6a-utp", "cat6a-shielded", "cat6-slim", "serial-rs232"],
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
  bnc: ["coax"],
  db9: ["serial-rs232", "usb"],
  console: ["cat6", "cat6-slim", "usb", "serial-rs232"],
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
  if (
    port.category !== undefined &&
    effectiveCableCategory !== port.category &&
    !isConsoleUsbException &&
    !isSerialUsbException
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
