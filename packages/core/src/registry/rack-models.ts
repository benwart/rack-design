import { sideChannelWidthMm } from "../standards.js";
import type {
  CabinetCableEntrySpec,
  EnclosurePanelSpec,
  RackFinish,
  RackModelSpec,
  RackSpec,
  RackWidthMm,
} from "../types.js";

export const DEFAULT_RACK_DEPTH_MM = 1000;
export const DEFAULT_RACK_DEPTH_OVERHEAD_MM = 150;

const OPEN_PANEL: EnclosurePanelSpec = { material: "open" };
const SOLID_PANEL: EnclosurePanelSpec = { material: "solid" };

export const DEFAULT_SOLID_RACK_CABLE_ENTRIES: readonly CabinetCableEntrySpec[] = [
  {
    id: "entry-top-data",
    edge: "top",
    side: "left",
    kind: "brush",
    purpose: "data",
    face: "both",
    areaMm2: 3200,
    label: "Top Data Brush Entry",
  },
  {
    id: "entry-top-power",
    edge: "top",
    side: "right",
    kind: "brush",
    purpose: "power",
    face: "rear",
    areaMm2: 2400,
    label: "Top Power Brush Entry",
  },
  {
    id: "entry-bottom-data",
    edge: "bottom",
    side: "left",
    kind: "grommet",
    purpose: "data",
    face: "both",
    areaMm2: 3200,
    label: "Bottom Data Grommet Entry",
  },
  {
    id: "entry-bottom-power",
    edge: "bottom",
    side: "right",
    kind: "grommet",
    purpose: "power",
    face: "rear",
    areaMm2: 2400,
    label: "Bottom Power Grommet Entry",
  },
];

export const BUILTIN_RACK_MODELS: readonly RackModelSpec[] = [
  {
    slug: "generic-42u-solid-rack",
    manufacturer: "Generic",
    name: "42U Solid-Side Server Rack (600x1000mm)",
    uHeight: 42,
    widthMm: 600,
    depthMm: 1000,
    usableDepthMm: 850,
    sideCableClearanceMm: 58.7,
    finish: "matte-black",
    enclosure: {
      frontDoor: OPEN_PANEL,
      rearDoor: OPEN_PANEL,
      leftPanel: SOLID_PANEL,
      rightPanel: SOLID_PANEL,
      topPanel: SOLID_PANEL,
      cableEntries: DEFAULT_SOLID_RACK_CABLE_ENTRIES,
    },
  },
  {
    slug: "generic-open-cabinet",
    manufacturer: "Generic",
    name: "Open-Frame Server Cabinet (600x800mm)",
    uHeight: 18,
    widthMm: 600,
    depthMm: 800,
    usableDepthMm: 720,
    sideCableClearanceMm: 58.7,
    finish: "matte-black",
    enclosure: {
      frontDoor: OPEN_PANEL,
      rearDoor: OPEN_PANEL,
      leftPanel: OPEN_PANEL,
      rightPanel: OPEN_PANEL,
      topPanel: OPEN_PANEL,
    },
  },
];

const BUILTIN_RACK_MODEL_MAP: ReadonlyMap<string, RackModelSpec> = new Map(
  BUILTIN_RACK_MODELS.map((model) => [model.slug, model]),
);

export interface ResolvedRackEnclosure {
  readonly frontDoor: EnclosurePanelSpec;
  readonly rearDoor: EnclosurePanelSpec;
  readonly leftPanel: EnclosurePanelSpec;
  readonly rightPanel: EnclosurePanelSpec;
  readonly topPanel: EnclosurePanelSpec;
  readonly cableEntries: readonly CabinetCableEntrySpec[];
}

export interface ResolvedRackConfiguration {
  readonly model?: RackModelSpec;
  readonly uTotal: number;
  readonly widthMm: RackWidthMm;
  readonly depthMm: number;
  readonly usableDepthMm: number;
  readonly leftCableClearanceMm: number;
  readonly rightCableClearanceMm: number;
  readonly color?: string;
  readonly finish?: RackFinish;
  readonly enclosure: ResolvedRackEnclosure;
}

function defaultUsableDepthMm(depthMm: number): number {
  if (depthMm <= 100) {
    return depthMm;
  }
  return Math.max(100, depthMm - DEFAULT_RACK_DEPTH_OVERHEAD_MM);
}

/**
 * Resolves effective rack physical geometry, clearances, finish, and per-face
 * enclosure configuration by layering inline `RackSpec` overrides over an
 * optional `RackModelSpec` and canonical fallback defaults.
 */
export function resolveRackConfiguration(
  rack: RackSpec,
  resolveRackModel?: (slug: string) => RackModelSpec | undefined,
): ResolvedRackConfiguration {
  const model = rack.model
    ? resolveRackModel
      ? resolveRackModel(rack.model)
      : BUILTIN_RACK_MODEL_MAP.get(rack.model)
    : undefined;

  const widthMm: RackWidthMm = rack.widthMm;
  const depthMm = rack.depthMm ?? model?.depthMm ?? DEFAULT_RACK_DEPTH_MM;
  const usableDepthMm =
    rack.usableDepthMm ??
    (rack.depthMm !== undefined
      ? defaultUsableDepthMm(rack.depthMm)
      : (model?.usableDepthMm ?? defaultUsableDepthMm(depthMm)));

  const channelFallback = sideChannelWidthMm(widthMm);
  const leftCableClearanceMm =
    rack.leftCableClearanceMm ??
    rack.sideCableClearanceMm ??
    model?.leftCableClearanceMm ??
    model?.sideCableClearanceMm ??
    channelFallback;
  const rightCableClearanceMm =
    rack.rightCableClearanceMm ??
    rack.sideCableClearanceMm ??
    model?.rightCableClearanceMm ??
    model?.sideCableClearanceMm ??
    channelFallback;

  const color = rack.color ?? model?.color;
  const finish = rack.finish ?? model?.finish;

  const topPanel = rack.enclosure?.topPanel ?? model?.enclosure.topPanel ?? OPEN_PANEL;
  const cableEntries =
    rack.enclosure?.cableEntries ??
    model?.enclosure.cableEntries ??
    (topPanel.material !== "open" ? DEFAULT_SOLID_RACK_CABLE_ENTRIES : []);

  const enclosure: ResolvedRackEnclosure = {
    frontDoor: rack.enclosure?.frontDoor ?? model?.enclosure.frontDoor ?? OPEN_PANEL,
    rearDoor: rack.enclosure?.rearDoor ?? model?.enclosure.rearDoor ?? OPEN_PANEL,
    leftPanel: rack.enclosure?.leftPanel ?? model?.enclosure.leftPanel ?? OPEN_PANEL,
    rightPanel: rack.enclosure?.rightPanel ?? model?.enclosure.rightPanel ?? OPEN_PANEL,
    topPanel,
    cableEntries,
  };

  return {
    ...(model !== undefined ? { model } : {}),
    uTotal: rack.uTotal,
    widthMm,
    depthMm,
    usableDepthMm,
    leftCableClearanceMm,
    rightCableClearanceMm,
    ...(color !== undefined ? { color } : {}),
    ...(finish !== undefined ? { finish } : {}),
    enclosure,
  };
}
