import {
  computeModuleBayGeometries,
  type ModuleBayGeometry,
  moduleBayMatchesFace,
  type ResolvedInstalledModule,
  resolveInstalledModules,
} from "../registry/module-layout.js";
import type { DevicePlacement, ModuleBaySpec, ModuleSpec, ViewFace } from "../types.js";
import { escapeXml, fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

export function formatModuleBayTooltip(deviceLabel: string, bay: ModuleBaySpec): string {
  const parts: string[] = [`${deviceLabel} \u2014 ${bay.id} (Empty Module Bay, ${bay.widthMm} mm)`];
  if (bay.acceptedFormFactors && bay.acceptedFormFactors.length > 0) {
    parts.push(`Accepts: ${bay.acceptedFormFactors.join(", ")}`);
  }
  if (bay.maxBaySpan !== undefined && bay.maxBaySpan > 1) {
    parts.push(`Max span: ${bay.maxBaySpan} bays`);
  }
  return parts.join(" \u2022 ");
}

export function formatInstalledModuleTooltip(
  deviceLabel: string,
  installed: ResolvedInstalledModule,
): string {
  const bayLabel =
    installed.occupiedBayIds.length > 1
      ? `${installed.occupiedBayIds[0]}..${installed.occupiedBayIds[installed.occupiedBayIds.length - 1]}`
      : installed.module.bay;
  const parts: string[] = [`${deviceLabel} \u2014 ${bayLabel}: ${installed.name}`];
  parts.push(`${installed.widthMm} mm`);
  if (installed.formFactor) {
    parts.push(installed.formFactor);
  }
  if (installed.baySpan > 1) {
    parts.push(`${installed.baySpan}-bay`);
  }
  return parts.join(" \u2022 ");
}

function truncateLabel(text: string, maxWidthMm: number, fontSize: number): string {
  const trimmed = text.trim();
  const maxChars = Math.max(3, Math.floor(maxWidthMm / (fontSize * 0.58)));
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(1, maxChars - 1))}\u2026`;
}

function renderEmptyModuleBay(
  deviceId: string,
  deviceLabel: string,
  geom: ModuleBayGeometry,
): string {
  const tooltip = formatModuleBayTooltip(deviceLabel, geom.bay);
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(geom.xMm),
      y: fmtNum(geom.yMm),
      width: fmtNum(geom.widthMm),
      height: fmtNum(geom.heightMm),
      rx: 2,
      fill: "var(--rack-module-bay-bg)",
      stroke: "var(--rack-module-bay-stroke)",
      "stroke-width": 0.9,
      "stroke-dasharray": "3 2",
    }),
  ];

  if (geom.widthMm >= 28 && geom.heightMm >= 14) {
    parts.push(
      svgEl(
        "text",
        {
          x: fmtNum(geom.cxMm),
          y: fmtNum(geom.cyMm),
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-size": 6.4,
          "font-weight": "500",
          fill: "var(--rack-module-bay-stroke)",
          "pointer-events": "none",
        },
        escapeXml(truncateLabel(geom.bay.id, geom.widthMm - 8, 6.4)),
      ),
    );
  }

  return svgEl(
    "g",
    {
      "data-module-bay": sanitizeSvgId(`${deviceId}_${geom.bay.id}`),
      "data-bay-id": sanitizeSvgId(geom.bay.id),
      "data-populated": "false",
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

function renderInstalledModule(
  deviceId: string,
  deviceLabel: string,
  installed: ResolvedInstalledModule,
): string {
  const tooltip = formatInstalledModuleTooltip(deviceLabel, installed);
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(installed.xMm),
      y: fmtNum(installed.yMm),
      width: fmtNum(installed.renderWidthMm),
      height: fmtNum(installed.renderHeightMm),
      rx: 2,
      fill: "var(--rack-module-bg)",
      stroke: "var(--rack-module-stroke)",
      "stroke-width": 1.1,
    }),
    svgEl("rect", {
      x: fmtNum(installed.xMm + 1.5),
      y: fmtNum(installed.yMm + 1.5),
      width: fmtNum(Math.max(2, installed.renderWidthMm - 3)),
      height: 2.2,
      rx: 0.8,
      fill: "var(--rack-module-accent)",
    }),
  ];

  if (installed.renderWidthMm >= 28 && installed.renderHeightMm >= 16) {
    const fontSize = 6.2;
    const labelY =
      installed.ports.length > 0
        ? installed.yMm + Math.min(9.5, installed.renderHeightMm * 0.28)
        : installed.yMm + installed.renderHeightMm / 2 + 1;
    parts.push(
      svgEl(
        "text",
        {
          x: fmtNum(installed.xMm + installed.renderWidthMm / 2),
          y: fmtNum(labelY),
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-size": fmtNum(fontSize),
          "font-weight": "600",
          fill: "var(--rack-module-text)",
          "pointer-events": "none",
        },
        escapeXml(truncateLabel(installed.name, installed.renderWidthMm - 8, fontSize)),
      ),
    );
  }

  return svgEl(
    "g",
    {
      "data-module": sanitizeSvgId(`${deviceId}_${installed.module.bay}`),
      "data-bay-id": sanitizeSvgId(installed.module.bay),
      "data-module-slug": installed.module.slug ? sanitizeSvgId(installed.module.slug) : undefined,
      "data-bay-span": installed.baySpan,
      "data-populated": "true",
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export interface RenderModuleBaysParams {
  readonly device: DevicePlacement;
  readonly deviceLabel: string;
  readonly face: ViewFace;
  readonly bodyLeftMm: number;
  readonly bodyWidthMm: number;
  readonly deviceTopYMm: number;
  readonly deviceHeightMm: number;
  readonly moduleBays: readonly ModuleBaySpec[];
  readonly resolveModule: (slug: string) => ModuleSpec | undefined;
}

export function renderModuleBays(params: RenderModuleBaysParams): string {
  if (params.moduleBays.length === 0) {
    return "";
  }

  const bayGeoms = computeModuleBayGeometries({
    bays: params.moduleBays,
    bodyLeftMm: params.bodyLeftMm,
    bodyWidthMm: params.bodyWidthMm,
    deviceTopYMm: params.deviceTopYMm,
    deviceHeightMm: params.deviceHeightMm,
    defaultFace: params.device.face,
  });

  const faceBays = bayGeoms.filter((g) => moduleBayMatchesFace(g.face, params.face));
  if (faceBays.length === 0) {
    return "";
  }

  const installedModules = resolveInstalledModules({
    device: params.device,
    bayGeometries: bayGeoms,
    resolveModule: params.resolveModule,
  }).filter((m) => moduleBayMatchesFace(m.bayGeometry.face, params.face));

  const occupiedBayIds = new Set<string>();
  for (const mod of installedModules) {
    for (const id of mod.occupiedBayIds) {
      occupiedBayIds.add(id);
    }
  }

  const parts: string[] = [];
  for (const bayGeom of faceBays) {
    if (!occupiedBayIds.has(bayGeom.bay.id)) {
      parts.push(renderEmptyModuleBay(params.device.id, params.deviceLabel, bayGeom));
    }
  }
  for (const mod of installedModules) {
    parts.push(renderInstalledModule(params.device.id, params.deviceLabel, mod));
  }

  return svgEl(
    "g",
    {
      "data-module-bay-array": sanitizeSvgId(`${params.device.id}_${params.face}`),
    },
    parts.join(""),
  );
}
