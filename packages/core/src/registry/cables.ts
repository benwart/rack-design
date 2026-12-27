import { CABLE_DEFAULTS } from "../standards.js";
import type {
  AudioSignalLevel,
  CableCatalogSpec,
  CableCategory,
  CableSpec,
  CableType,
  SdiStandard,
} from "../types.js";
import { BUILTIN_CABLES } from "./builtins.js";

export const BUILTIN_CABLE_MAP: ReadonlyMap<string, CableCatalogSpec> = new Map(
  BUILTIN_CABLES.map((cable) => [cable.slug, cable]),
);

export interface ResolvedCableSpec {
  readonly cable: CableSpec;
  readonly catalog?: CableCatalogSpec;
  readonly type: CableType;
  readonly category: CableCategory;
  readonly odMm: number;
  readonly minBendRadiusMm: number;
  readonly bootClearanceMm: number;
  readonly color: string;
  readonly unidirectional: boolean;
  readonly forbidsZipTie: boolean;
  readonly lengthMm?: number;
  readonly impedanceOhms?: number;
  readonly sdiStandard?: SdiStandard;
  readonly maxDistanceM?: number;
  readonly signalLevel?: AudioSignalLevel;
  readonly balanced?: boolean;
  readonly maxSpeedGbps?: number;
  readonly maxBandwidthGbps?: number;
  readonly maxPowerWatts?: number;
  readonly poeWatts?: number;
}

function isValidPositive(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

/**
 * Resolves effective cable properties with precedence:
 * inline CableSpec > resolved CableCatalogSpec > CABLE_DEFAULTS[type].
 *
 * Returns undefined when neither cable.type nor a resolvable cable.slug provides a CableType.
 */
export function resolveCableSpec(
  cable: CableSpec,
  resolveCable?: (slug: string) => CableCatalogSpec | undefined,
): ResolvedCableSpec | undefined {
  const catalog = cable.slug
    ? resolveCable
      ? resolveCable(cable.slug)
      : BUILTIN_CABLE_MAP.get(cable.slug)
    : undefined;

  const type = cable.type ?? catalog?.type;
  if (!type) {
    return undefined;
  }

  const defaults = CABLE_DEFAULTS[type];
  const category = cable.category ?? defaults.category;
  const odMm = isValidPositive(cable.odMm)
    ? cable.odMm
    : isValidPositive(catalog?.odMm)
      ? catalog.odMm
      : defaults.odMm;
  const hasExplicitOd = isValidPositive(cable.odMm) || isValidPositive(catalog?.odMm);
  const minBendRadiusMm = isValidPositive(cable.minBendRadiusMm)
    ? cable.minBendRadiusMm
    : isValidPositive(catalog?.minBendRadiusMm)
      ? catalog.minBendRadiusMm
      : hasExplicitOd
        ? odMm * defaults.bendMultiplier
        : defaults.minBendRadiusMm;
  const color = cable.color ?? defaults.defaultColor;
  const unidirectional = cable.unidirectional ?? catalog?.unidirectional ?? false;
  const lengthMm = isValidPositive(cable.lengthMm)
    ? cable.lengthMm
    : isValidPositive(catalog?.lengthM)
      ? Math.round(catalog.lengthM * 1000 * 100) / 100
      : undefined;
  const impedanceOhms = cable.impedanceOhms ?? catalog?.impedanceOhms ?? defaults.impedanceOhms;
  const sdiStandard = cable.sdiStandard ?? catalog?.sdiStandard ?? defaults.sdiStandard;
  const maxDistanceM = cable.maxDistanceM ?? catalog?.maxDistanceM ?? defaults.maxDistanceM;
  const maxSpeedGbps = catalog?.maxSpeedGbps ?? defaults.maxSpeedGbps;
  const maxBandwidthGbps = catalog?.maxBandwidthGbps ?? defaults.maxBandwidthGbps;
  const maxPowerWatts = defaults.maxPowerWatts;
  const poeWatts = defaults.poeWatts;

  return {
    cable,
    ...(catalog !== undefined ? { catalog } : {}),
    type,
    category,
    odMm,
    minBendRadiusMm,
    bootClearanceMm: defaults.bootClearanceMm,
    color,
    unidirectional,
    forbidsZipTie: defaults.forbidsZipTie,
    ...(lengthMm !== undefined ? { lengthMm } : {}),
    ...(impedanceOhms !== undefined ? { impedanceOhms } : {}),
    ...(sdiStandard !== undefined ? { sdiStandard } : {}),
    ...(maxDistanceM !== undefined ? { maxDistanceM } : {}),
    ...(defaults.signalLevel !== undefined ? { signalLevel: defaults.signalLevel } : {}),
    ...(defaults.balanced !== undefined ? { balanced: defaults.balanced } : {}),
    ...(maxSpeedGbps !== undefined ? { maxSpeedGbps } : {}),
    ...(maxBandwidthGbps !== undefined ? { maxBandwidthGbps } : {}),
    ...(maxPowerWatts !== undefined ? { maxPowerWatts } : {}),
    ...(poeWatts !== undefined ? { poeWatts } : {}),
  };
}
