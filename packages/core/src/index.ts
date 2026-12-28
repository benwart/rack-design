import { parseRackYaml } from "./dsl/index.js";
import { type DeviceRegistry, resolvePorts } from "./registry/index.js";
import { composeRackSvg } from "./render/index.js";
import { routeCables } from "./router/index.js";
import type { Diagnostic, RackSpec, RenderOptions, ResolvedPort, RouteResult } from "./types.js";

export * from "./dsl/index.js";
export {
  MAX_CABLE_LENGTH_MM,
  MAX_DMX_UNIVERSE,
  MAX_EXTERNAL_LABEL_LEN,
  MAX_IMPEDANCE_OHMS,
  MAX_IN_RACK_SLACK_MM,
  MAX_SERVICE_LOOP_MM,
  parseCableLengthMm,
} from "./dsl/validators.js";
export * from "./port-standards.js";
export * from "./registry/index.js";
export * from "./render/index.js";
export * from "./router/index.js";
export * from "./standards.js";
export * from "./types.js";
export * from "./validate/index.js";

export interface RenderRackOptions extends RenderOptions {
  readonly registry?: DeviceRegistry;
}

export interface RenderRackResult {
  readonly ok: boolean;
  readonly svg?: string;
  readonly spec?: RackSpec;
  readonly ports?: ReadonlyMap<string, ResolvedPort>;
  readonly routeResult?: RouteResult;
  readonly diagnostics: readonly Diagnostic[];
}

export function renderRack(yamlSource: string, options: RenderRackOptions = {}): RenderRackResult {
  const parsed = parseRackYaml(yamlSource, {
    ...(options.allowHttpsImages !== undefined
      ? { allowHttpsImages: options.allowHttpsImages }
      : {}),
  });

  if (!parsed.ok || !parsed.spec) {
    return {
      ok: false,
      diagnostics: parsed.diagnostics,
    };
  }

  const spec = parsed.spec;
  const ports = resolvePorts(spec, options.registry);
  const resolveDeviceMetadata =
    options.resolveDeviceMetadata ??
    (options.registry ? (slug: string) => options.registry?.getMetadata(slug) : undefined);
  const resolveRackModel =
    options.resolveRackModel ??
    (options.registry ? (slug: string) => options.registry?.getRackModel(slug) : undefined);
  const resolveCable =
    options.resolveCable ??
    (options.registry ? (slug: string) => options.registry?.getCable(slug) : undefined);
  const resolveZeroUPdu =
    options.resolveZeroUPdu ??
    (options.registry ? (slug: string) => options.registry?.getZeroUPdu(slug) : undefined);

  const routeResult =
    options.routeResult ??
    (options.router ?? routeCables)({
      rack: spec,
      ports,
      hardware: spec.hardware,
      cables: spec.cables,
      ...(resolveDeviceMetadata ? { resolveDeviceMetadata } : {}),
      ...(resolveRackModel ? { resolveRackModel } : {}),
      ...(resolveCable ? { resolveCable } : {}),
      ...(resolveZeroUPdu ? { resolveZeroUPdu } : {}),
    });

  const svg = composeRackSvg(spec, ports, {
    ...options,
    ...(resolveDeviceMetadata ? { resolveDeviceMetadata } : {}),
    ...(resolveRackModel ? { resolveRackModel } : {}),
    ...(resolveCable ? { resolveCable } : {}),
    ...(resolveZeroUPdu ? { resolveZeroUPdu } : {}),
    ...(options.registry && !options.resolveAddInCard
      ? { resolveAddInCard: (slug) => options.registry?.getAddInCard(slug) }
      : {}),
    ...(options.registry && !options.resolveStorageDrive
      ? { resolveStorageDrive: (slug) => options.registry?.getStorageDrive(slug) }
      : {}),
    ...(options.registry && !options.resolveModule
      ? { resolveModule: (slug) => options.registry?.getModule(slug) }
      : {}),
    ...(options.registry && !options.resolveShelfItem
      ? { resolveShelfItem: (slug) => options.registry?.getShelfItem(slug) }
      : {}),
    routeResult,
  });

  return {
    ok: true,
    svg,
    spec,
    ports,
    routeResult,
    diagnostics: [...parsed.diagnostics, ...routeResult.diagnostics],
  };
}
