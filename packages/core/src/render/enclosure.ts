import { isValidColor } from "../dsl/validators.js";
import type { ResolvedRackEnclosure } from "../registry/rack-models.js";
import type { ResolvedCabinetEntry } from "../router/entries.js";
import type {
  ElevationFace,
  EnclosureFanSpec,
  EnclosureMaterial,
  EnclosurePanelSpec,
  SideFace,
  ViewMode,
} from "../types.js";
import { fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

export interface EnclosureDefIds {
  readonly scopeId: string;
  readonly meshPatternId: string;
  readonly perfPatternId: string;
  readonly glassGradientId: string;
  readonly acrylicGradientId: string;
}

export type EnclosureFaceKey = "frontDoor" | "rearDoor" | "leftPanel" | "rightPanel" | "topPanel";

const DEFAULT_MATERIAL_OPACITY: Readonly<Record<EnclosureMaterial, number>> = {
  open: 0,
  solid: 1.0,
  perforated: 0.9,
  mesh: 0.78,
  glass: 0.38,
  acrylic: 0.32,
};

const FACE_DISPLAY_NAME: Readonly<Record<EnclosureFaceKey, string>> = {
  frontDoor: "Front Door",
  rearDoor: "Rear Door",
  leftPanel: "Left Panel",
  rightPanel: "Right Panel",
  topPanel: "Top Panel",
};

/**
 * Deterministic 32-bit FNV-1a hex hash so inline SVGs on the same page
 * never collide on `<defs>` pattern/gradient IDs and never interpolate raw user text.
 */
export function computeEnclosureScopeId(params: {
  readonly rackName?: string;
  readonly uTotal: number;
  readonly view: ViewMode;
  readonly color?: string;
  readonly contentSignature?: string;
}): string {
  const baseSeed = `${params.rackName ?? ""}|${params.uTotal}|${params.view}|${params.color ?? ""}`;
  const seed =
    params.contentSignature !== undefined ? `${baseSeed}|${params.contentSignature}` : baseSeed;
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

export function createEnclosureDefIds(scopeId: string): EnclosureDefIds {
  const safeScope = scopeId.replace(/[^a-f0-9]/gi, "").slice(0, 12) || "00000000";
  return {
    scopeId: safeScope,
    meshPatternId: `rd-p-${safeScope}-mesh`,
    perfPatternId: `rd-p-${safeScope}-perf`,
    glassGradientId: `rd-g-${safeScope}-glass`,
    acrylicGradientId: `rd-g-${safeScope}-acrylic`,
  };
}

export function hasVisibleEnclosure(enclosure: ResolvedRackEnclosure): boolean {
  return (
    enclosure.frontDoor.material !== "open" ||
    enclosure.rearDoor.material !== "open" ||
    enclosure.leftPanel.material !== "open" ||
    enclosure.rightPanel.material !== "open" ||
    enclosure.topPanel.material !== "open"
  );
}

export function buildEnclosureDefs(defIds: EnclosureDefIds): string {
  const meshPattern = svgEl(
    "pattern",
    {
      id: defIds.meshPatternId,
      width: 8,
      height: 8,
      patternUnits: "userSpaceOnUse",
    },
    [
      svgEl("rect", {
        width: 8,
        height: 8,
        fill: "var(--rack-enclosure-mesh-fill)",
        "fill-opacity": 0.35,
      }),
      svgEl("path", {
        d: "M 0 0 L 8 8 M 8 0 L 0 8",
        stroke: "var(--rack-enclosure-mesh-stroke)",
        "stroke-width": 1.1,
      }),
    ].join(""),
  );

  const perfPattern = svgEl(
    "pattern",
    {
      id: defIds.perfPatternId,
      width: 10,
      height: 10,
      patternUnits: "userSpaceOnUse",
    },
    [
      svgEl("rect", {
        width: 10,
        height: 10,
        fill: "var(--rack-enclosure-perf-fill)",
        "fill-opacity": 0.65,
      }),
      svgEl("circle", {
        cx: 2.5,
        cy: 2.5,
        r: 1.7,
        fill: "var(--rack-enclosure-perf-hole)",
        "fill-opacity": 0.75,
      }),
      svgEl("circle", {
        cx: 7.5,
        cy: 7.5,
        r: 1.7,
        fill: "var(--rack-enclosure-perf-hole)",
        "fill-opacity": 0.75,
      }),
    ].join(""),
  );

  const glassGradient = svgEl(
    "linearGradient",
    {
      id: defIds.glassGradientId,
      x1: "0%",
      y1: "0%",
      x2: "100%",
      y2: "100%",
    },
    [
      svgEl("stop", {
        offset: "0%",
        "stop-color": "var(--rack-enclosure-glass-sheen)",
        "stop-opacity": 0.38,
      }),
      svgEl("stop", {
        offset: "35%",
        "stop-color": "var(--rack-enclosure-glass-sheen)",
        "stop-opacity": 0.08,
      }),
      svgEl("stop", {
        offset: "55%",
        "stop-color": "var(--rack-enclosure-glass-sheen)",
        "stop-opacity": 0.28,
      }),
      svgEl("stop", {
        offset: "100%",
        "stop-color": "var(--rack-enclosure-glass-sheen)",
        "stop-opacity": 0.05,
      }),
    ].join(""),
  );

  const acrylicGradient = svgEl(
    "linearGradient",
    {
      id: defIds.acrylicGradientId,
      x1: "0%",
      y1: "0%",
      x2: "100%",
      y2: "100%",
    },
    [
      svgEl("stop", {
        offset: "0%",
        "stop-color": "var(--rack-enclosure-acrylic-sheen)",
        "stop-opacity": 0.34,
      }),
      svgEl("stop", {
        offset: "50%",
        "stop-color": "var(--rack-enclosure-acrylic-sheen)",
        "stop-opacity": 0.14,
      }),
      svgEl("stop", {
        offset: "100%",
        "stop-color": "var(--rack-enclosure-acrylic-sheen)",
        "stop-opacity": 0.22,
      }),
    ].join(""),
  );

  return svgEl("defs", {}, [meshPattern, perfPattern, glassGradient, acrylicGradient].join(""));
}

function resolveOpacity(panel: EnclosurePanelSpec): number {
  if (panel.opacity !== undefined && Number.isFinite(panel.opacity) && panel.opacity > 0) {
    return Math.min(1, panel.opacity);
  }
  return DEFAULT_MATERIAL_OPACITY[panel.material];
}

function resolveSafeColor(color?: string): string | undefined {
  return color && isValidColor(color) ? color : undefined;
}

export function formatFanTooltip(fans: EnclosureFanSpec): string {
  const diameter = Math.round(fans.diameterMm ?? 120);
  const airflowPart = fans.airflow ? ` ${fans.airflow}` : "";
  const unit = fans.count === 1 ? "fan" : "fans";
  return `${fans.count}x ${diameter}mm${airflowPart} ${unit}`;
}

export function formatEnclosureTooltip(face: EnclosureFaceKey, panel: EnclosurePanelSpec): string {
  const parts: string[] = [FACE_DISPLAY_NAME[face]];
  if (panel.label) {
    parts.push(panel.label);
  }
  parts.push(panel.material);
  if (panel.hingeSide === "split") {
    parts.push("split door");
  }
  if (panel.lockable) {
    parts.push("lockable");
  }
  if (panel.fans) {
    parts.push(formatFanTooltip(panel.fans));
  }
  return parts.join(" \u2022 ");
}

function renderPerimeterBezel(params: {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly bezelMm: number;
  readonly fill: string;
  readonly stroke: string;
}): string {
  const { widthMm, heightMm, bezelMm, fill, stroke } = params;
  const innerH = Math.max(0, heightMm - bezelMm * 2);
  const parts = [
    // Top, bottom, left, right frame bars so interior remains unobstructed for translucent materials
    svgEl("rect", { x: 0, y: 0, width: fmtNum(widthMm), height: fmtNum(bezelMm), fill }),
    svgEl("rect", {
      x: 0,
      y: fmtNum(heightMm - bezelMm),
      width: fmtNum(widthMm),
      height: fmtNum(bezelMm),
      fill,
    }),
    svgEl("rect", {
      x: 0,
      y: fmtNum(bezelMm),
      width: fmtNum(bezelMm),
      height: fmtNum(innerH),
      fill,
    }),
    svgEl("rect", {
      x: fmtNum(widthMm - bezelMm),
      y: fmtNum(bezelMm),
      width: fmtNum(bezelMm),
      height: fmtNum(innerH),
      fill,
    }),
    // Outer & inner crisp border strokes
    svgEl("rect", {
      x: 0,
      y: 0,
      width: fmtNum(widthMm),
      height: fmtNum(heightMm),
      rx: 3,
      fill: "none",
      stroke,
      "stroke-width": 1.6,
    }),
    svgEl("rect", {
      x: fmtNum(bezelMm),
      y: fmtNum(bezelMm),
      width: fmtNum(Math.max(0, widthMm - bezelMm * 2)),
      height: fmtNum(innerH),
      fill: "none",
      stroke,
      "stroke-width": 1,
    }),
  ];
  return parts.join("");
}

function renderFanCutout(cx: number, cy: number, radius: number, tooltip: string): string {
  const r = Math.max(8, radius);
  const hubR = Math.max(2.5, r * 0.22);
  const bladeLen = r * 0.78;
  const blades: string[] = [];
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const x1 = cx + Math.cos(angle) * hubR;
    const y1 = cy + Math.sin(angle) * hubR;
    const ctrlAngle = angle + 0.35;
    const qx = cx + Math.cos(ctrlAngle) * (bladeLen * 0.6);
    const qy = cy + Math.sin(ctrlAngle) * (bladeLen * 0.6);
    const x2 = cx + Math.cos(angle + 0.2) * bladeLen;
    const y2 = cy + Math.sin(angle + 0.2) * bladeLen;
    blades.push(
      svgEl("path", {
        d: `M ${fmtNum(x1)} ${fmtNum(y1)} Q ${fmtNum(qx)} ${fmtNum(qy)} ${fmtNum(x2)} ${fmtNum(y2)}`,
        fill: "none",
        stroke: "var(--rack-enclosure-fan-blade)",
        "stroke-width": fmtNum(Math.max(1.4, r * 0.12)),
        "stroke-linecap": "round",
      }),
    );
  }

  const parts = [
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r),
      fill: "var(--rack-enclosure-fan-shroud)",
      "fill-opacity": 0.85,
      stroke: "var(--rack-enclosure-bezel-stroke)",
      "stroke-width": 1.4,
    }),
    ...blades,
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.72),
      fill: "none",
      stroke: "var(--rack-enclosure-fan-blade)",
      "stroke-width": 0.8,
      "stroke-opacity": 0.65,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(r * 0.45),
      fill: "none",
      stroke: "var(--rack-enclosure-fan-blade)",
      "stroke-width": 0.8,
      "stroke-opacity": 0.65,
    }),
    svgEl("circle", {
      cx: fmtNum(cx),
      cy: fmtNum(cy),
      r: fmtNum(hubR),
      fill: "var(--rack-enclosure-bezel)",
      stroke: "var(--rack-enclosure-fan-blade)",
      "stroke-width": 1,
    }),
  ];

  return svgEl(
    "g",
    {
      "data-enclosure-fan": "true",
      "data-tooltip": tooltip,
      role: "img",
      "aria-label": tooltip,
      "pointer-events": "all",
    },
    parts.join(""),
  );
}

function renderEnclosureFans(params: {
  readonly fans: EnclosureFanSpec;
  readonly innerX: number;
  readonly innerY: number;
  readonly innerW: number;
  readonly innerH: number;
  readonly sideFace?: SideFace;
}): string {
  const { fans, innerX, innerY, innerW, innerH, sideFace } = params;
  const count = Math.max(1, Math.min(12, Math.round(fans.count)));
  const rawDiameter = fans.diameterMm ?? 120;
  const placement = fans.placement ?? "distributed";
  const tooltip = formatFanTooltip(fans);

  const cols =
    placement === "top" || placement === "bottom"
      ? Math.min(count, Math.max(1, Math.floor(innerW / Math.max(36, rawDiameter * 0.65))))
      : placement === "front" || placement === "rear"
        ? 1
        : Math.min(
            count,
            Math.max(1, Math.ceil(Math.sqrt((count * innerW) / Math.max(1, innerH)))),
          );
  const rows = Math.max(1, Math.ceil(count / cols));

  const cellW = innerW / cols;
  const cellH =
    placement === "top" || placement === "bottom"
      ? Math.min(innerH / Math.max(1, rows), rawDiameter + 16)
      : innerH / rows;
  const radius = Math.max(8, Math.min(rawDiameter / 2, cellW * 0.42, cellH * 0.42));

  let originX = innerX;
  let spanW = innerW;
  let originY = innerY;
  let spanH = innerH;

  if (placement === "top") {
    spanH = Math.min(innerH, rows * (radius * 2 + 12));
    originY = innerY + 6;
  } else if (placement === "bottom") {
    spanH = Math.min(innerH, rows * (radius * 2 + 12));
    originY = innerY + innerH - spanH - 6;
  } else if (placement === "center") {
    spanH = Math.min(innerH, rows * (radius * 2 + 14));
    originY = innerY + (innerH - spanH) / 2;
  } else if (placement === "front" || placement === "rear") {
    const bandW = Math.min(innerW, radius * 2 + 16);
    spanW = bandW;
    const isLeftBand =
      (sideFace === "left" && placement === "rear") ||
      (sideFace === "right" && placement === "front");
    const isRightBand =
      (sideFace === "left" && placement === "front") ||
      (sideFace === "right" && placement === "rear");
    if (isLeftBand) {
      originX = innerX + 6;
    } else if (isRightBand) {
      originX = innerX + innerW - bandW - 6;
    } else {
      originX = innerX + (innerW - bandW) / 2;
    }
  }

  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const itemsInRow = row === rows - 1 ? count - row * cols : cols;
    const rowCellW = spanW / itemsInRow;
    const cx = originX + rowCellW * (col + 0.5);
    const cy = originY + (spanH / rows) * (row + 0.5);
    parts.push(renderFanCutout(cx, cy, radius, tooltip));
  }

  return parts.join("");
}

function renderDoorHardware(params: {
  readonly widthMm: number;
  readonly heightMm: number;
  readonly bezelMm: number;
  readonly isDoor: boolean;
  readonly panel: EnclosurePanelSpec;
}): string {
  const { widthMm, heightMm, bezelMm, isDoor, panel } = params;
  const parts: string[] = [];
  const midY = heightMm / 2;

  if (isDoor && panel.hingeSide === "split") {
    const seamX = widthMm / 2;
    parts.push(
      svgEl("rect", {
        x: fmtNum(seamX - 4),
        y: 0,
        width: 8,
        height: fmtNum(heightMm),
        fill: "var(--rack-enclosure-bezel)",
        stroke: "var(--rack-enclosure-bezel-stroke)",
        "stroke-width": 0.9,
      }),
      svgEl("line", {
        x1: fmtNum(seamX),
        y1: 0,
        x2: fmtNum(seamX),
        y2: fmtNum(heightMm),
        stroke: "var(--rack-enclosure-bezel-stroke)",
        "stroke-width": 1.2,
      }),
      // Dual handles flanking the split seam
      svgEl("rect", {
        x: fmtNum(seamX - 11),
        y: fmtNum(midY - 18),
        width: 4.5,
        height: 36,
        rx: 2,
        fill: "var(--rack-enclosure-handle)",
        stroke: "var(--rack-enclosure-handle-stroke)",
        "stroke-width": 0.8,
      }),
      svgEl("rect", {
        x: fmtNum(seamX + 6.5),
        y: fmtNum(midY - 18),
        width: 4.5,
        height: 36,
        rx: 2,
        fill: "var(--rack-enclosure-handle)",
        stroke: "var(--rack-enclosure-handle-stroke)",
        "stroke-width": 0.8,
      }),
    );
    if (panel.lockable) {
      parts.push(
        svgEl("circle", {
          cx: fmtNum(seamX + 8.75),
          cy: fmtNum(midY + 24),
          r: 3,
          fill: "var(--rack-enclosure-handle)",
          stroke: "var(--rack-enclosure-handle-stroke)",
          "stroke-width": 0.9,
        }),
      );
    }
    return parts.join("");
  }

  if (isDoor) {
    const hingeSide = panel.hingeSide ?? "left";
    const hingeX = hingeSide === "right" ? widthMm - 3 : 3;
    const handleX =
      hingeSide === "right" ? Math.max(8, bezelMm * 0.55) : widthMm - Math.max(8, bezelMm * 0.55);

    // Top & bottom hinge pins
    for (const hy of [Math.min(36, heightMm * 0.15), Math.max(heightMm - 36, heightMm * 0.85)]) {
      parts.push(
        svgEl("rect", {
          x: fmtNum(hingeX - 2.5),
          y: fmtNum(hy - 8),
          width: 5,
          height: 16,
          rx: 1.5,
          fill: "var(--rack-enclosure-handle)",
          stroke: "var(--rack-enclosure-handle-stroke)",
          "stroke-width": 0.8,
        }),
      );
    }

    // Handle bar
    parts.push(
      svgEl("rect", {
        x: fmtNum(handleX - 2.5),
        y: fmtNum(midY - 18),
        width: 5,
        height: 36,
        rx: 2,
        fill: "var(--rack-enclosure-handle)",
        stroke: "var(--rack-enclosure-handle-stroke)",
        "stroke-width": 0.8,
      }),
    );

    if (panel.lockable) {
      parts.push(
        svgEl("circle", {
          cx: fmtNum(handleX),
          cy: fmtNum(midY + 25),
          r: 3.2,
          fill: "var(--rack-enclosure-handle)",
          stroke: "var(--rack-enclosure-handle-stroke)",
          "stroke-width": 0.9,
        }),
      );
    }
  } else if (panel.lockable) {
    // Flush top-center latch & keyhole on lockable side panel
    const cx = widthMm / 2;
    parts.push(
      svgEl("rect", {
        x: fmtNum(cx - 14),
        y: 8,
        width: 28,
        height: 8,
        rx: 2,
        fill: "var(--rack-enclosure-handle)",
        stroke: "var(--rack-enclosure-handle-stroke)",
        "stroke-width": 0.8,
      }),
      svgEl("circle", {
        cx: fmtNum(cx),
        cy: 22,
        r: 2.8,
        fill: "var(--rack-enclosure-handle)",
        stroke: "var(--rack-enclosure-handle-stroke)",
        "stroke-width": 0.8,
      }),
    );
  }

  return parts.join("");
}

export function renderEnclosureSurface(params: {
  readonly face: EnclosureFaceKey;
  readonly panel: EnclosurePanelSpec;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly defIds: EnclosureDefIds;
  readonly isDoor: boolean;
  readonly sideFace?: SideFace;
}): string {
  const { face, panel, widthMm, heightMm, defIds, isDoor, sideFace } = params;
  if (panel.material === "open") {
    return "";
  }

  const opacity = resolveOpacity(panel);
  const customColor = resolveSafeColor(panel.color);
  const bezelMm = Math.min(20, widthMm * 0.1, heightMm * 0.1);
  const innerX = bezelMm;
  const innerY = bezelMm;
  const innerW = Math.max(0, widthMm - bezelMm * 2);
  const innerH = Math.max(0, heightMm - bezelMm * 2);
  const parts: string[] = [];

  if (panel.material === "solid") {
    parts.push(
      svgEl("rect", {
        x: 0,
        y: 0,
        width: fmtNum(widthMm),
        height: fmtNum(heightMm),
        rx: 3,
        fill: customColor ?? "var(--rack-enclosure-solid)",
        "fill-opacity": fmtNum(opacity),
        stroke: "var(--rack-enclosure-bezel-stroke)",
        "stroke-width": 1.6,
      }),
      svgEl("rect", {
        x: 8,
        y: 8,
        width: fmtNum(Math.max(0, widthMm - 16)),
        height: fmtNum(Math.max(0, heightMm - 16)),
        rx: 2,
        fill: "none",
        stroke: "var(--rack-enclosure-solid-bevel)",
        "stroke-width": 1.2,
      }),
    );
    // Corner fasteners
    const inset = 14;
    const fasteners: readonly (readonly [number, number])[] = [
      [inset, inset],
      [widthMm - inset, inset],
      [inset, heightMm - inset],
      [widthMm - inset, heightMm - inset],
    ];
    for (const [fx, fy] of fasteners) {
      parts.push(
        svgEl("circle", {
          cx: fmtNum(fx),
          cy: fmtNum(fy),
          r: 2.2,
          fill: "var(--rack-enclosure-solid-bevel)",
          stroke: "var(--rack-enclosure-bezel-stroke)",
          "stroke-width": 0.7,
        }),
      );
    }
  } else if (panel.material === "perforated") {
    if (customColor) {
      parts.push(
        svgEl("rect", {
          x: fmtNum(innerX),
          y: fmtNum(innerY),
          width: fmtNum(innerW),
          height: fmtNum(innerH),
          fill: customColor,
          "fill-opacity": fmtNum(opacity * 0.35),
        }),
      );
    }
    parts.push(
      svgEl("rect", {
        x: fmtNum(innerX),
        y: fmtNum(innerY),
        width: fmtNum(innerW),
        height: fmtNum(innerH),
        fill: `url(#${defIds.perfPatternId})`,
        "fill-opacity": fmtNum(opacity),
      }),
      renderPerimeterBezel({
        widthMm,
        heightMm,
        bezelMm,
        fill: customColor ?? "var(--rack-enclosure-bezel)",
        stroke: "var(--rack-enclosure-bezel-stroke)",
      }),
    );
  } else if (panel.material === "mesh") {
    if (customColor) {
      parts.push(
        svgEl("rect", {
          x: fmtNum(innerX),
          y: fmtNum(innerY),
          width: fmtNum(innerW),
          height: fmtNum(innerH),
          fill: customColor,
          "fill-opacity": fmtNum(opacity * 0.28),
        }),
      );
    }
    parts.push(
      svgEl("rect", {
        x: fmtNum(innerX),
        y: fmtNum(innerY),
        width: fmtNum(innerW),
        height: fmtNum(innerH),
        fill: `url(#${defIds.meshPatternId})`,
        "fill-opacity": fmtNum(opacity),
      }),
      // Diagonal brace ribs
      svgEl("line", {
        x1: fmtNum(innerX),
        y1: fmtNum(innerY),
        x2: fmtNum(innerX + innerW),
        y2: fmtNum(innerY + innerH),
        stroke: "var(--rack-enclosure-bezel-stroke)",
        "stroke-width": 1.2,
        "stroke-opacity": 0.35,
      }),
      svgEl("line", {
        x1: fmtNum(innerX + innerW),
        y1: fmtNum(innerY),
        x2: fmtNum(innerX),
        y2: fmtNum(innerY + innerH),
        stroke: "var(--rack-enclosure-bezel-stroke)",
        "stroke-width": 1.2,
        "stroke-opacity": 0.35,
      }),
      renderPerimeterBezel({
        widthMm,
        heightMm,
        bezelMm,
        fill: customColor ?? "var(--rack-enclosure-bezel)",
        stroke: "var(--rack-enclosure-bezel-stroke)",
      }),
    );
  } else if (panel.material === "glass") {
    parts.push(
      svgEl("rect", {
        x: fmtNum(innerX),
        y: fmtNum(innerY),
        width: fmtNum(innerW),
        height: fmtNum(innerH),
        fill: customColor ?? "var(--rack-enclosure-glass-tint)",
        "fill-opacity": fmtNum(opacity),
      }),
      svgEl("rect", {
        x: fmtNum(innerX),
        y: fmtNum(innerY),
        width: fmtNum(innerW),
        height: fmtNum(innerH),
        fill: `url(#${defIds.glassGradientId})`,
      }),
      svgEl("line", {
        x1: fmtNum(innerX + 6),
        y1: fmtNum(innerY + 6),
        x2: fmtNum(innerX + Math.min(innerW - 6, 90)),
        y2: fmtNum(innerY + 6),
        stroke: "var(--rack-enclosure-glass-sheen)",
        "stroke-width": 1.5,
        "stroke-opacity": 0.55,
      }),
      renderPerimeterBezel({
        widthMm,
        heightMm,
        bezelMm,
        fill: "var(--rack-enclosure-bezel)",
        stroke: "var(--rack-enclosure-bezel-stroke)",
      }),
    );
  } else if (panel.material === "acrylic") {
    parts.push(
      svgEl("rect", {
        x: fmtNum(innerX),
        y: fmtNum(innerY),
        width: fmtNum(innerW),
        height: fmtNum(innerH),
        fill: customColor ?? "var(--rack-enclosure-acrylic-tint)",
        "fill-opacity": fmtNum(opacity),
      }),
      svgEl("rect", {
        x: fmtNum(innerX),
        y: fmtNum(innerY),
        width: fmtNum(innerW),
        height: fmtNum(innerH),
        fill: `url(#${defIds.acrylicGradientId})`,
      }),
      renderPerimeterBezel({
        widthMm,
        heightMm,
        bezelMm: Math.max(8, bezelMm * 0.65),
        fill: "var(--rack-enclosure-solid-bevel)",
        stroke: "var(--rack-enclosure-bezel-stroke)",
      }),
    );
    // Corner grommets
    const gInset = bezelMm + 10;
    const grommets: readonly (readonly [number, number])[] = [
      [gInset, gInset],
      [widthMm - gInset, gInset],
      [gInset, heightMm - gInset],
      [widthMm - gInset, heightMm - gInset],
    ];
    for (const [gx, gy] of grommets) {
      parts.push(
        svgEl("circle", {
          cx: fmtNum(gx),
          cy: fmtNum(gy),
          r: 3,
          fill: "var(--rack-enclosure-bezel)",
          stroke: "var(--rack-enclosure-handle)",
          "stroke-width": 0.9,
        }),
      );
    }
  }

  parts.push(renderDoorHardware({ widthMm, heightMm, bezelMm, isDoor, panel }));

  if (panel.fans && panel.fans.count > 0) {
    parts.push(
      renderEnclosureFans({
        fans: panel.fans,
        innerX: innerX + 4,
        innerY: innerY + 4,
        innerW: Math.max(20, innerW - 8),
        innerH: Math.max(20, innerH - 8),
        ...(sideFace !== undefined ? { sideFace } : {}),
      }),
    );
  }

  const tooltip = formatEnclosureTooltip(face, panel);
  return svgEl(
    "g",
    {
      "data-enclosure-face": face,
      "data-enclosure-material": panel.material,
      ...(panel.hingeSide ? { "data-enclosure-hinge": panel.hingeSide } : {}),
      "data-tooltip": tooltip,
      role: "img",
      "aria-label": tooltip,
      "pointer-events": "all",
    },
    parts.join(""),
  );
}

/**
 * Top panel cap strip rendered along the top edge of every visible view
 * inside `g[data-layer="enclosure-panels"]`.
 */
export function renderTopPanelCapStrip(params: {
  readonly panel: EnclosurePanelSpec;
  readonly widthMm: number;
}): string {
  const { panel, widthMm } = params;
  if (panel.material === "open") {
    return "";
  }
  const capH = 6;
  const customColor = resolveSafeColor(panel.color);
  const fill =
    customColor ??
    (panel.material === "glass"
      ? "var(--rack-enclosure-glass-tint)"
      : panel.material === "acrylic"
        ? "var(--rack-enclosure-acrylic-tint)"
        : "var(--rack-enclosure-solid)");
  const parts: string[] = [
    svgEl("rect", {
      x: 0,
      y: fmtNum(-capH),
      width: fmtNum(widthMm),
      height: fmtNum(capH),
      rx: 1.5,
      fill,
      "fill-opacity": fmtNum(resolveOpacity(panel)),
      stroke: "var(--rack-enclosure-bezel-stroke)",
      "stroke-width": 1.1,
    }),
  ];

  if (panel.fans && panel.fans.count > 0) {
    const count = Math.min(12, Math.max(1, Math.round(panel.fans.count)));
    const fanW = Math.min(panel.fans.diameterMm ?? 120, (widthMm * 0.75) / count);
    const span = widthMm * 0.8;
    const startX = (widthMm - span) / 2;
    for (let i = 0; i < count; i++) {
      const cx = startX + (span / count) * (i + 0.5);
      parts.push(
        svgEl("rect", {
          x: fmtNum(cx - fanW / 2),
          y: fmtNum(-capH - 2),
          width: fmtNum(fanW),
          height: 3,
          rx: 1,
          fill: "var(--rack-enclosure-fan-shroud)",
          stroke: "var(--rack-enclosure-fan-blade)",
          "stroke-width": 0.7,
        }),
      );
    }
  }

  const tooltip = formatEnclosureTooltip("topPanel", panel);
  return svgEl(
    "g",
    {
      "data-enclosure-face": "topPanel",
      "data-enclosure-material": panel.material,
      "data-tooltip": tooltip,
      role: "img",
      "aria-label": tooltip,
      "pointer-events": "all",
    },
    parts.join(""),
  );
}

/**
 * Slim door edge profile strip rendered along the FRONT / REAR vertical edges
 * of `left` and `right` side views inside `g[data-layer="enclosure-doors"]`.
 */
export function renderDoorEdgeProfile(params: {
  readonly face: "frontDoor" | "rearDoor";
  readonly panel: EnclosurePanelSpec;
  readonly edgeX: number;
  readonly heightMm: number;
}): string {
  const { face, panel, edgeX, heightMm } = params;
  if (panel.material === "open") {
    return "";
  }
  const customColor = resolveSafeColor(panel.color);
  const fill =
    customColor ??
    (panel.material === "glass"
      ? "var(--rack-enclosure-glass-tint)"
      : panel.material === "acrylic"
        ? "var(--rack-enclosure-acrylic-tint)"
        : "var(--rack-enclosure-bezel)");
  const tooltip = formatEnclosureTooltip(face, panel);

  return svgEl(
    "g",
    {
      "data-enclosure-face": face,
      "data-enclosure-edge": "true",
      "data-enclosure-material": panel.material,
      "data-tooltip": tooltip,
      role: "img",
      "aria-label": tooltip,
      "pointer-events": "all",
    },
    svgEl("rect", {
      x: fmtNum(edgeX),
      y: 0,
      width: 6,
      height: fmtNum(heightMm),
      rx: 1.5,
      fill,
      "fill-opacity": fmtNum(Math.max(0.55, resolveOpacity(panel))),
      stroke: "var(--rack-enclosure-bezel-stroke)",
      "stroke-width": 1,
    }),
  );
}

function formatCabinetEntryTooltip(entry: ResolvedCabinetEntry): string {
  const title = entry.spec.label ?? entry.id;
  return `${title} \u2022 ${entry.edge} \u2022 ${entry.kind} \u2022 ${entry.purpose}`;
}

function renderEntryCollarGeometry(params: {
  readonly entry: ResolvedCabinetEntry;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly horizontal: boolean;
}): string {
  const { entry, x, y, width, height, horizontal } = params;
  const rx = entry.kind === "grommet" || entry.kind === "conduit" ? 2.5 : 1.2;
  const strokeDash = entry.kind === "knockout" ? "2.5 1.5" : undefined;
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(width),
      height: fmtNum(height),
      rx: fmtNum(rx),
      fill: "var(--rack-hw-fill)",
      stroke: "var(--rack-enclosure-bezel-stroke)",
      "stroke-width": 1,
      ...(strokeDash ? { "stroke-dasharray": strokeDash } : {}),
    }),
    svgEl("rect", {
      x: fmtNum(x + 1.2),
      y: fmtNum(y + 1.2),
      width: fmtNum(Math.max(2, width - 2.4)),
      height: fmtNum(Math.max(2, height - 2.4)),
      rx: fmtNum(Math.max(0.6, rx - 0.8)),
      fill: entry.kind === "grommet" ? "var(--rack-enclosure-bezel)" : "var(--rack-hw-recess)",
      "fill-opacity": entry.kind === "grommet" ? 0.65 : 0.9,
    }),
  ];

  if (entry.kind === "brush") {
    const span = horizontal ? width - 4 : height - 4;
    const count = Math.min(24, Math.max(2, Math.floor(span / 3.5)));
    if (count > 0 && span > 2) {
      const step = span / (count + 1);
      for (let i = 1; i <= count; i++) {
        if (horizontal) {
          const tx = x + 2 + i * step;
          parts.push(
            svgEl("line", {
              x1: fmtNum(tx),
              y1: fmtNum(y + 1.2),
              x2: fmtNum(tx),
              y2: fmtNum(y + height - 1.2),
              stroke: "var(--rack-hw-detail)",
              "stroke-width": 0.7,
              "stroke-opacity": 0.85,
            }),
          );
        } else {
          const ty = y + 2 + i * step;
          parts.push(
            svgEl("line", {
              x1: fmtNum(x + 1.2),
              y1: fmtNum(ty),
              x2: fmtNum(x + width - 1.2),
              y2: fmtNum(ty),
              stroke: "var(--rack-hw-detail)",
              "stroke-width": 0.7,
              "stroke-opacity": 0.85,
            }),
          );
        }
      }
    }
  } else if (entry.kind === "conduit") {
    if (horizontal) {
      parts.push(
        svgEl("line", {
          x1: fmtNum(x),
          y1: fmtNum(y - 1),
          x2: fmtNum(x),
          y2: fmtNum(y + height + 1),
          stroke: "var(--rack-hw-stroke)",
          "stroke-width": 1.3,
        }),
        svgEl("line", {
          x1: fmtNum(x + width),
          y1: fmtNum(y - 1),
          x2: fmtNum(x + width),
          y2: fmtNum(y + height + 1),
          stroke: "var(--rack-hw-stroke)",
          "stroke-width": 1.3,
        }),
      );
    } else {
      parts.push(
        svgEl("line", {
          x1: fmtNum(x - 1),
          y1: fmtNum(y),
          x2: fmtNum(x + width + 1),
          y2: fmtNum(y),
          stroke: "var(--rack-hw-stroke)",
          "stroke-width": 1.3,
        }),
        svgEl("line", {
          x1: fmtNum(x - 1),
          y1: fmtNum(y + height),
          x2: fmtNum(x + width + 1),
          y2: fmtNum(y + height),
          stroke: "var(--rack-hw-stroke)",
          "stroke-width": 1.3,
        }),
      );
    }
  }

  if (entry.purpose === "power") {
    parts.push(
      svgEl("circle", {
        cx: fmtNum(x + width - 2.6),
        cy: fmtNum(y + height / 2),
        r: 1.2,
        fill: "var(--rack-port-power)",
      }),
    );
  }

  return parts.join("");
}

/**
 * Renders cabinet cable entry/exit openings (brush, grommet, knockout, conduit)
 * on front, rear, and side elevation views using theme-adaptive tokens and zero duplicate IDs.
 */
export function renderCabinetCableEntries(params: {
  readonly entries: readonly ResolvedCabinetEntry[];
  readonly face: ElevationFace;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly frontTrunkX?: number;
  readonly rearTrunkX?: number;
}): string {
  const { entries, face, widthMm, heightMm, frontTrunkX, rearTrunkX } = params;
  if (entries.length === 0) {
    return "";
  }

  const isSide = face === "left" || face === "right";
  const parts: string[] = [];

  for (const entry of entries) {
    let x: number;
    let y: number;
    let w: number;
    let h: number;
    let horizontal: boolean;

    if (isSide) {
      if (entry.side !== face) {
        continue;
      }
      const defaultFrontX = face === "left" ? widthMm - 40 : 40;
      const defaultRearX = face === "left" ? 40 : widthMm - 40;
      const fX = frontTrunkX ?? defaultFrontX;
      const rX = rearTrunkX ?? defaultRearX;
      const anchorX =
        entry.face === "front"
          ? fX
          : entry.face === "rear"
            ? rX
            : entry.purpose === "power"
              ? rX
              : fX;

      if (entry.edge === "top" || entry.edge === "bottom") {
        w = Math.min(Math.max(16, entry.widthMm * 0.65), 48);
        h = 6;
        x = Math.min(Math.max(2, anchorX - w / 2), Math.max(2, widthMm - w - 2));
        y = entry.edge === "top" ? -4 : heightMm - 2;
        horizontal = true;
      } else if (entry.edge === "rear") {
        w = 6;
        h = Math.min(Math.max(14, entry.widthMm * 0.65), 40);
        x = face === "left" ? -4 : widthMm - 2;
        y = Math.min(Math.max(2, entry.centerY - h / 2), Math.max(2, heightMm - h - 2));
        horizontal = false;
      } else {
        // Side panel entry opening (left edge on left view, right edge on right view)
        w = Math.min(Math.max(14, entry.widthMm * 0.55), 36);
        h = Math.max(10, entry.maxY - entry.minY);
        x = Math.min(Math.max(4, anchorX - w / 2), Math.max(4, widthMm - w - 4));
        y = Math.min(Math.max(2, entry.centerY - h / 2), Math.max(2, heightMm - h - 2));
        horizontal = true;
      }
    } else {
      if (entry.face !== "both" && entry.face !== face) {
        continue;
      }
      if (entry.edge === "rear" && face !== "rear") {
        continue;
      }

      if (entry.edge === "top" || entry.edge === "bottom") {
        w = Math.max(10, entry.maxX - entry.minX);
        h = 6;
        x = entry.minX;
        y = entry.edge === "top" ? -4 : heightMm - 2;
        horizontal = true;
      } else if (entry.edge === "left" || entry.edge === "right") {
        w = 6;
        h = Math.max(10, entry.maxY - entry.minY);
        x = entry.edge === "left" ? -4 : widthMm - 2;
        y = entry.minY;
        horizontal = false;
      } else {
        w = Math.max(12, entry.maxX - entry.minX);
        h = 8;
        x = entry.minX;
        y = Math.min(Math.max(2, entry.centerY - h / 2), Math.max(2, heightMm - h - 2));
        horizontal = true;
      }
    }

    const tooltip = formatCabinetEntryTooltip(entry);
    parts.push(
      svgEl(
        "g",
        {
          class: "rack-cabinet-entry",
          "data-cabinet-entry": sanitizeSvgId(entry.id),
          "data-entry-edge": entry.edge,
          "data-entry-kind": entry.kind,
          "data-entry-purpose": entry.purpose,
          "data-tooltip": tooltip,
          role: "img",
          "aria-label": tooltip,
          "pointer-events": "all",
        },
        renderEntryCollarGeometry({ entry, x, y, width: w, height: h, horizontal }),
      ),
    );
  }

  return parts.join("");
}
