import {
  computeModuleBayGeometries,
  type ModuleBayGeometry,
  moduleBayMatchesFace,
  type ResolvedInstalledModule,
  resolveInstalledModules,
} from "../registry/module-layout.js";
import type {
  DevicePlacement,
  ModuleBayKind,
  ModuleBaySpec,
  ModuleSpec,
  ViewFace,
} from "../types.js";
import { renderClippedFaceplateImage } from "./faceplate-image.js";
import { escapeXml, fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

const BAY_KIND_LABELS: Readonly<Record<ModuleBayKind, string>> = {
  interface: "Interface",
  psu: "PSU",
  fan: "Fan",
  storage: "Storage",
};

function resolveBayKind(bay: ModuleBaySpec): ModuleBayKind {
  return bay.bayKind ?? "interface";
}

export function formatModuleBayTooltip(deviceLabel: string, bay: ModuleBaySpec): string {
  const bayKind = resolveBayKind(bay);
  const kindLabel = bay.bayKind ? `Empty ${BAY_KIND_LABELS[bayKind]} Bay` : "Empty Module Bay";
  const headDetails = [`${kindLabel}`, `${bay.widthMm} mm`];
  if (bay.hotSwappable) {
    headDetails.push("hot-swap");
  }
  const parts: string[] = [`${deviceLabel} \u2014 ${bay.id} (${headDetails.join(", ")})`];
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
  const bay = installed.bayGeometry.bay;
  const bayLabel =
    installed.occupiedBayIds.length > 1
      ? `${installed.occupiedBayIds[0]}..${installed.occupiedBayIds[installed.occupiedBayIds.length - 1]}`
      : installed.module.bay;
  const parts: string[] = [`${deviceLabel} \u2014 ${bayLabel}: ${installed.name}`];
  parts.push(`${installed.widthMm} mm`);
  if (bay.bayKind) {
    parts.push(`${BAY_KIND_LABELS[bay.bayKind]} bay`);
  }
  if (bay.hotSwappable) {
    parts.push("hot-swap");
  }
  if (installed.formFactor) {
    parts.push(installed.formFactor);
  }
  if (installed.baySpan > 1) {
    parts.push(`${installed.baySpan}-bay`);
  }
  return parts.join(" \u2022 ");
}

function renderBayRoleVisuals(params: {
  readonly bayKind: ModuleBayKind;
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly populated: boolean;
}): string {
  const { bayKind, xMm, yMm, widthMm, heightMm, populated } = params;
  if (bayKind === "interface" || widthMm < 22 || heightMm < 14) {
    return "";
  }

  const stroke = populated ? "var(--rack-module-stroke)" : "var(--rack-module-bay-stroke)";

  if (bayKind === "psu") {
    // Subtle power bolt icon in top-left corner
    const bx = xMm + 5.5;
    const by = yMm + (populated ? 7.5 : 5.5);
    const boltD = [
      `M ${fmtNum(bx + 1.2)} ${fmtNum(by - 3.2)}`,
      `L ${fmtNum(bx - 1.6)} ${fmtNum(by + 0.3)}`,
      `L ${fmtNum(bx + 0.1)} ${fmtNum(by + 0.3)}`,
      `L ${fmtNum(bx - 1.2)} ${fmtNum(by + 3.4)}`,
      `L ${fmtNum(bx + 1.8)} ${fmtNum(by - 0.3)}`,
      `L ${fmtNum(bx + 0.1)} ${fmtNum(by - 0.3)}`,
      "Z",
    ].join(" ");
    return svgEl("path", {
      d: boltD,
      fill: "var(--rack-port-power)",
      "fill-opacity": populated ? 0.9 : 0.75,
      "pointer-events": "none",
    });
  }

  if (bayKind === "fan") {
    // Subtle circular fan shroud + blade motif in top-left corner
    const fx = xMm + 6.5;
    const fy = yMm + (populated ? 8 : 6.5);
    const r = 3.2;
    const bladesD = [
      `M ${fmtNum(fx - 2.1)} ${fmtNum(fy - 2.1)} L ${fmtNum(fx + 2.1)} ${fmtNum(fy + 2.1)}`,
      `M ${fmtNum(fx + 2.1)} ${fmtNum(fy - 2.1)} L ${fmtNum(fx - 2.1)} ${fmtNum(fy + 2.1)}`,
    ].join(" ");
    return [
      svgEl("circle", {
        cx: fmtNum(fx),
        cy: fmtNum(fy),
        r: fmtNum(r),
        fill: "none",
        stroke,
        "stroke-width": 0.75,
        "stroke-opacity": 0.8,
        "pointer-events": "none",
      }),
      svgEl("path", {
        d: bladesD,
        fill: "none",
        stroke,
        "stroke-width": 0.75,
        "stroke-opacity": 0.75,
        "pointer-events": "none",
      }),
    ].join("");
  }

  // storage: subtle horizontal drive-tray guide lines
  const lineLeft = xMm + 3;
  const lineRight = xMm + widthMm - 3;
  const y1 = yMm + heightMm * 0.33;
  const y2 = yMm + heightMm * 0.67;
  return [
    svgEl("line", {
      x1: fmtNum(lineLeft),
      y1: fmtNum(y1),
      x2: fmtNum(lineRight),
      y2: fmtNum(y1),
      stroke,
      "stroke-width": 0.65,
      "stroke-opacity": 0.45,
      "pointer-events": "none",
    }),
    svgEl("line", {
      x1: fmtNum(lineLeft),
      y1: fmtNum(y2),
      x2: fmtNum(lineRight),
      y2: fmtNum(y2),
      stroke,
      "stroke-width": 0.65,
      "stroke-opacity": 0.45,
      "pointer-events": "none",
    }),
  ].join("");
}

function renderHotSwapBadge(params: {
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly populated: boolean;
}): string {
  const { xMm, yMm, widthMm, heightMm, populated } = params;
  if (widthMm < 20 || heightMm < 12) {
    return "";
  }
  const badgeW = 12.5;
  const badgeH = 7.6;
  const bx = xMm + widthMm - badgeW - 2;
  const by = yMm + (populated ? 4.4 : 2);
  return [
    svgEl("rect", {
      x: fmtNum(bx),
      y: fmtNum(by),
      width: fmtNum(badgeW),
      height: fmtNum(badgeH),
      rx: 1.5,
      fill: "var(--rack-label-bg)",
      stroke: "var(--rack-label-border)",
      "stroke-width": 0.6,
      "pointer-events": "none",
    }),
    svgEl(
      "text",
      {
        x: fmtNum(bx + badgeW / 2),
        y: fmtNum(by + badgeH / 2),
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-size": 5,
        "font-weight": "700",
        fill: "var(--rack-label-text)",
        "pointer-events": "none",
      },
      "HS",
    ),
  ].join("");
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
  const bayKind = resolveBayKind(geom.bay);
  const tooltip = formatModuleBayTooltip(deviceLabel, geom.bay);
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(geom.xMm),
      y: fmtNum(geom.yMm),
      width: fmtNum(geom.widthMm),
      height: fmtNum(geom.heightMm),
      rx: 2,
      fill: "var(--rack-module-bay-bg)",
      stroke: bayKind === "psu" ? "var(--rack-port-power)" : "var(--rack-module-bay-stroke)",
      "stroke-width": 0.9,
      "stroke-dasharray": "3 2",
    }),
  ];

  const roleSvg = renderBayRoleVisuals({
    bayKind,
    xMm: geom.xMm,
    yMm: geom.yMm,
    widthMm: geom.widthMm,
    heightMm: geom.heightMm,
    populated: false,
  });
  if (roleSvg.length > 0) {
    parts.push(roleSvg);
  }

  if (geom.bay.hotSwappable) {
    const hsBadge = renderHotSwapBadge({
      xMm: geom.xMm,
      yMm: geom.yMm,
      widthMm: geom.widthMm,
      heightMm: geom.heightMm,
      populated: false,
    });
    if (hsBadge.length > 0) {
      parts.push(hsBadge);
    }
  }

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
      "data-bay-kind": bayKind,
      ...(geom.bay.hotSwappable ? { "data-hot-swappable": "true" } : {}),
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
  face: ViewFace,
  allowHttpsImages: boolean,
  scopeId: string,
): string {
  const bay = installed.bayGeometry.bay;
  const bayKind = resolveBayKind(bay);
  const tooltip = formatInstalledModuleTooltip(deviceLabel, installed);
  const accentFill = bayKind === "psu" ? "var(--rack-port-power)" : "var(--rack-module-accent)";
  const faceplateSvg = renderClippedFaceplateImage({
    face,
    ...(installed.imageHref !== undefined ? { imageHref: installed.imageHref } : {}),
    ...(installed.rearImageHref !== undefined ? { rearImageHref: installed.rearImageHref } : {}),
    allowHttpsImages,
    clipIdSeed: `${scopeId}_cm_${deviceId}_${installed.module.bay}_${face}`,
    xMm: installed.xMm,
    yMm: installed.yMm,
    widthMm: installed.renderWidthMm,
    heightMm: installed.renderHeightMm,
    rx: 2,
  });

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
  ];

  if (faceplateSvg !== undefined) {
    parts.push(faceplateSvg);
  } else {
    parts.push(
      svgEl("rect", {
        x: fmtNum(installed.xMm + 1.5),
        y: fmtNum(installed.yMm + 1.5),
        width: fmtNum(Math.max(2, installed.renderWidthMm - 3)),
        height: 2.2,
        rx: 0.8,
        fill: accentFill,
      }),
    );

    const roleSvg = renderBayRoleVisuals({
      bayKind,
      xMm: installed.xMm,
      yMm: installed.yMm,
      widthMm: installed.renderWidthMm,
      heightMm: installed.renderHeightMm,
      populated: true,
    });
    if (roleSvg.length > 0) {
      parts.push(roleSvg);
    }

    if (bay.hotSwappable) {
      const hsBadge = renderHotSwapBadge({
        xMm: installed.xMm,
        yMm: installed.yMm,
        widthMm: installed.renderWidthMm,
        heightMm: installed.renderHeightMm,
        populated: true,
      });
      if (hsBadge.length > 0) {
        parts.push(hsBadge);
      }
    }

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
  }

  return svgEl(
    "g",
    {
      "data-module": sanitizeSvgId(`${deviceId}_${installed.module.bay}`),
      "data-bay-id": sanitizeSvgId(installed.module.bay),
      "data-bay-kind": bayKind,
      ...(bay.hotSwappable ? { "data-hot-swappable": "true" } : {}),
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
  readonly allowHttpsImages?: boolean;
  readonly scopeId?: string;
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
  const allowHttpsImages = params.allowHttpsImages ?? false;
  const scopeId = params.scopeId ?? "rack";
  for (const mod of installedModules) {
    parts.push(
      renderInstalledModule(
        params.device.id,
        params.deviceLabel,
        mod,
        params.face,
        allowHttpsImages,
        scopeId,
      ),
    );
  }

  return svgEl(
    "g",
    {
      "data-module-bay-array": sanitizeSvgId(`${params.device.id}_${params.face}`),
    },
    parts.join(""),
  );
}
