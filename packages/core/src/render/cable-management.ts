import { isValidColor } from "../dsl/validators.js";
import { computeExternalExitBadgeDimensions } from "../router/entries.js";
import {
  CLEAR_OPENING_MM,
  cableStrokeWidthMm,
  PANEL_WIDTH_MM,
  rackHeightMm,
  sideChannelWidthMm,
  U_HEIGHT_MM,
  uToTopYMm,
} from "../standards.js";
import type {
  CableManagementItem,
  CableManagementKind,
  CableTiePoint,
  ExternalExitMarker,
  RackSpec,
  RoutedSegment,
  SlackLoopPlacement,
  SlackRoutingMethod,
  ViewFace,
} from "../types.js";
import { escapeXml, fmtNum, isSafeSvgPathD, sanitizeSvgId, svgEl } from "./svg-escape.js";

const RAIL_WIDTH_MM = (PANEL_WIDTH_MM - CLEAR_OPENING_MM) / 2;

export const HOVER_FADE_HW_KINDS: ReadonlySet<CableManagementKind> = new Set([
  "brush-passthrough",
  "finger-duct",
  "d-ring",
]);

export function isHoverFadeHardwareKind(kind: CableManagementKind): boolean {
  return HOVER_FADE_HW_KINDS.has(kind);
}

function hardwareKindDisplayName(kind: CableManagementKind): string {
  switch (kind) {
    case "brush-passthrough":
      return "Brush Passthrough";
    case "finger-duct":
      return "Finger Duct";
    case "d-ring":
      return "D-Ring Manager";
    case "vertical-duct":
      return "Vertical Duct";
    case "pdu-0u":
      return "0U PDU";
    case "rails-cma":
      return "Cable Management Arm";
    case "lighting":
      return "Rack Lighting";
    case "velcro":
      return "Velcro Tie";
    case "zip-tie":
      return "Zip Tie";
    case "lacing-bar":
      return "Lacing Bar";
    case "slack-spool":
      return "Slack Spool";
  }
}

export function formatHardwareTooltip(item: CableManagementItem, face: ViewFace): string {
  const kindName = hardwareKindDisplayName(item.kind);
  const title = item.label ? `${item.label.trim()} \u2014 ${kindName}` : kindName;
  const details: string[] = [];

  if (item.kind === "vertical-duct" || item.kind === "pdu-0u") {
    details.push(`${item.side ?? "right"} side, ${face}`);
  } else if (item.uStart !== undefined) {
    const uHeight = item.uHeight ?? 1;
    const uRange =
      uHeight > 1 ? `U${item.uStart}\u2013U${item.uStart + uHeight - 1}` : `U${item.uStart}`;
    details.push(`${uRange}, ${face}`);
  } else {
    details.push(face);
  }

  if (item.areaMm2 !== undefined) {
    details.push(`${fmtNum(item.areaMm2)} mm\u00b2`);
  }

  return `${title} (${details.join(" \u2022 ")})`;
}

function renderMountingScrews(panelLeft: number, yTop: number, heightMm: number): string[] {
  const leftX = panelLeft + RAIL_WIDTH_MM / 2;
  const rightX = panelLeft + PANEL_WIDTH_MM - RAIL_WIDTH_MM / 2;
  const dy = Math.min(8, heightMm * 0.28);
  const ys = heightMm >= 18 ? [yTop + dy, yTop + heightMm - dy] : [yTop + heightMm / 2];
  const parts: string[] = [];
  for (const cy of ys) {
    parts.push(
      svgEl("circle", {
        cx: fmtNum(leftX),
        cy: fmtNum(cy),
        r: 1.35,
        fill: "var(--rack-hw-detail)",
        "fill-opacity": 0.75,
      }),
      svgEl("circle", {
        cx: fmtNum(rightX),
        cy: fmtNum(cy),
        r: 1.35,
        fill: "var(--rack-hw-detail)",
        "fill-opacity": 0.75,
      }),
    );
  }
  return parts;
}

export function renderBrushPassthrough(params: {
  readonly item: CableManagementItem;
  readonly face: ViewFace;
  readonly panelLeft: number;
  readonly yTop: number;
  readonly heightMm: number;
  readonly fill: string;
  readonly scopeId?: string;
}): string {
  const { item, face, panelLeft, yTop, heightMm, fill, scopeId } = params;
  const hwKey = sanitizeSvgId(`${item.id}_${face}`);
  const hwSvgId = scopeId ? sanitizeSvgId(`${scopeId}_${item.id}_${face}`) : hwKey;
  const tooltip = formatHardwareTooltip(item, face);
  const clearLeft = panelLeft + RAIL_WIDTH_MM;

  const apX = clearLeft + 4;
  const apW = CLEAR_OPENING_MM - 8;
  const apPadY = Math.max(5.5, Math.min(9.5, heightMm * 0.22));
  const apY = yTop + apPadY;
  const apH = Math.max(10, heightMm - apPadY * 2);
  const midY = apY + apH / 2;

  // Compact single <path> for fine vertical bristles (top and bottom rows meeting at center split)
  const bristleGap = 0.7;
  const topStart = apY + 1;
  const topEnd = midY - bristleGap;
  const botStart = midY + bristleGap;
  const botEnd = apY + apH - 1;
  const pitch = 5;
  const bristleCmds: string[] = [];
  for (let bx = apX + 3.5; bx <= apX + apW - 3.5; bx += pitch) {
    const xStr = fmtNum(bx);
    bristleCmds.push(
      `M ${xStr} ${fmtNum(topStart)} V ${fmtNum(topEnd)} M ${xStr} ${fmtNum(botStart)} V ${fmtNum(botEnd)}`,
    );
  }

  const parts: string[] = [
    svgEl("rect", {
      class: "rack-brush-bezel",
      x: fmtNum(panelLeft + 1),
      y: fmtNum(yTop + 1),
      width: fmtNum(PANEL_WIDTH_MM - 2),
      height: fmtNum(heightMm - 2),
      rx: 2,
      fill,
      stroke: "var(--rack-hw-stroke)",
      "stroke-width": 1,
    }),
    ...renderMountingScrews(panelLeft, yTop, heightMm),
    svgEl("rect", {
      class: "rack-brush-aperture",
      x: fmtNum(apX),
      y: fmtNum(apY),
      width: fmtNum(apW),
      height: fmtNum(apH),
      rx: 2.5,
      fill: "var(--rack-hw-recess)",
      stroke: "var(--rack-hw-detail)",
      "stroke-width": 0.8,
    }),
    svgEl("path", {
      class: "rack-brush-bristles",
      d: bristleCmds.join(" "),
      fill: "none",
      stroke: "var(--rack-hw-detail-subtle)",
      "stroke-width": 0.7,
      "stroke-opacity": 0.8,
    }),
    svgEl("line", {
      class: "rack-brush-split",
      x1: fmtNum(apX + 2),
      y1: fmtNum(midY),
      x2: fmtNum(apX + apW - 2),
      y2: fmtNum(midY),
      stroke: "var(--rack-hw-detail)",
      "stroke-width": 0.85,
      "stroke-opacity": 0.65,
    }),
  ];

  return svgEl(
    "g",
    {
      id: hwSvgId,
      class: "rack-hw rack-hw-brush-passthrough",
      "data-hw-kind": item.kind,
      "data-hw-key": hwKey,
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export function renderFingerDuct(params: {
  readonly item: CableManagementItem;
  readonly face: ViewFace;
  readonly panelLeft: number;
  readonly yTop: number;
  readonly heightMm: number;
  readonly fill: string;
  readonly scopeId?: string;
}): string {
  const { item, face, panelLeft, yTop, heightMm, fill, scopeId } = params;
  const hwKey = sanitizeSvgId(`${item.id}_${face}`);
  const hwSvgId = scopeId ? sanitizeSvgId(`${scopeId}_${item.id}_${face}`) : hwKey;
  const tooltip = formatHardwareTooltip(item, face);
  const clearLeft = panelLeft + RAIL_WIDTH_MM;

  const chX = clearLeft + 2;
  const chW = CLEAR_OPENING_MM - 4;
  const toothH = Math.min(7.5, Math.max(4.5, heightMm * 0.19));
  const troughY = yTop + toothH + 2;
  const troughH = Math.max(8, heightMm - (toothH + 2) * 2);

  // Compact single <path> for evenly-spaced top and bottom comb/finger slots
  const pitch = 18;
  const slotW = 7;
  const topOuterY = yTop + 1.5;
  const topInnerY = troughY;
  const botOuterY = yTop + heightMm - 1.5;
  const botInnerY = troughY + troughH;
  const combCmds: string[] = [];

  for (let sx = chX + 6; sx + slotW <= chX + chW - 6; sx += pitch) {
    const x1 = fmtNum(sx);
    const x2 = fmtNum(sx + slotW);
    combCmds.push(
      `M ${x1} ${fmtNum(topOuterY)} V ${fmtNum(topInnerY)} H ${x2} V ${fmtNum(topOuterY)}`,
      `M ${x1} ${fmtNum(botOuterY)} V ${fmtNum(botInnerY)} H ${x2} V ${fmtNum(botOuterY)}`,
    );
  }

  const parts: string[] = [
    svgEl("rect", {
      class: "rack-finger-duct-body",
      x: fmtNum(panelLeft + 1),
      y: fmtNum(yTop + 1),
      width: fmtNum(PANEL_WIDTH_MM - 2),
      height: fmtNum(heightMm - 2),
      rx: 2,
      fill,
      stroke: "var(--rack-hw-stroke)",
      "stroke-width": 1,
    }),
    ...renderMountingScrews(panelLeft, yTop, heightMm),
    svgEl("rect", {
      class: "rack-finger-duct-trough",
      x: fmtNum(chX),
      y: fmtNum(troughY),
      width: fmtNum(chW),
      height: fmtNum(troughH),
      rx: 1.5,
      fill: "var(--rack-hw-recess)",
      stroke: "var(--rack-hw-detail-subtle)",
      "stroke-width": 0.7,
    }),
    svgEl("path", {
      class: "rack-finger-duct-comb",
      d: combCmds.join(" "),
      fill: "var(--rack-hw-recess)",
      stroke: "var(--rack-hw-detail)",
      "stroke-width": 0.75,
      "stroke-opacity": 0.85,
    }),
  ];

  return svgEl(
    "g",
    {
      id: hwSvgId,
      class: "rack-hw rack-hw-finger-duct",
      "data-hw-kind": item.kind,
      "data-hw-key": hwKey,
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export function renderDRing(params: {
  readonly item: CableManagementItem;
  readonly face: ViewFace;
  readonly panelLeft: number;
  readonly yTop: number;
  readonly heightMm: number;
  readonly fill: string;
  readonly scopeId?: string;
}): string {
  const { item, face, panelLeft, yTop, heightMm, fill, scopeId } = params;
  const hwKey = sanitizeSvgId(`${item.id}_${face}`);
  const hwSvgId = scopeId ? sanitizeSvgId(`${scopeId}_${item.id}_${face}`) : hwKey;
  const tooltip = formatHardwareTooltip(item, face);
  const clearLeft = panelLeft + RAIL_WIDTH_MM;
  const midY = yTop + heightMm / 2;

  const barH = Math.min(10, Math.max(7, heightMm * 0.24));
  const barY = midY - barH / 2;
  const earH = Math.min(heightMm - 6, 26);
  const earY = midY - earH / 2;

  // 5 evenly-spaced open D-ring wire loops across the clear opening
  const ringCount = 5;
  const ringW = 22;
  const ringH = Math.min(26, Math.max(16, heightMm - 10));
  const r = 3.5;
  const gapHalf = 3;
  const ringTop = midY - ringH / 2;
  const ringBot = midY + ringH / 2;
  const loopCmds: string[] = [];

  for (let i = 0; i < ringCount; i++) {
    const cx = clearLeft + ((i + 0.5) * CLEAR_OPENING_MM) / ringCount;
    const xL = cx - ringW / 2;
    const xR = cx + ringW / 2;
    // Open-top rounded D-ring silhouette (open interior so cables read cleanly through)
    loopCmds.push(
      `M ${fmtNum(cx - gapHalf)} ${fmtNum(ringTop)} ` +
        `H ${fmtNum(xL + r)} Q ${fmtNum(xL)} ${fmtNum(ringTop)} ${fmtNum(xL)} ${fmtNum(ringTop + r)} ` +
        `V ${fmtNum(ringBot - r)} Q ${fmtNum(xL)} ${fmtNum(ringBot)} ${fmtNum(xL + r)} ${fmtNum(ringBot)} ` +
        `H ${fmtNum(xR - r)} Q ${fmtNum(xR)} ${fmtNum(ringBot)} ${fmtNum(xR)} ${fmtNum(ringBot - r)} ` +
        `V ${fmtNum(ringTop + r)} Q ${fmtNum(xR)} ${fmtNum(ringTop)} ${fmtNum(xR - r)} ${fmtNum(ringTop)} ` +
        `H ${fmtNum(cx + gapHalf)}`,
    );
  }

  const parts: string[] = [
    // Transparent full-slot hover target so pointer/focus reliably hits the D-ring manager
    svgEl("rect", {
      x: fmtNum(panelLeft + 1),
      y: fmtNum(yTop + 1),
      width: fmtNum(PANEL_WIDTH_MM - 2),
      height: fmtNum(heightMm - 2),
      fill: "none",
      "pointer-events": "all",
    }),
    // Left and right mounting ears
    svgEl("rect", {
      class: "rack-d-ring-ear",
      x: fmtNum(panelLeft + 1),
      y: fmtNum(earY),
      width: fmtNum(RAIL_WIDTH_MM - 1),
      height: fmtNum(earH),
      rx: 1.5,
      fill,
      stroke: "var(--rack-hw-stroke)",
      "stroke-width": 0.9,
    }),
    svgEl("rect", {
      class: "rack-d-ring-ear",
      x: fmtNum(panelLeft + PANEL_WIDTH_MM - RAIL_WIDTH_MM),
      y: fmtNum(earY),
      width: fmtNum(RAIL_WIDTH_MM - 1),
      height: fmtNum(earH),
      rx: 1.5,
      fill,
      stroke: "var(--rack-hw-stroke)",
      "stroke-width": 0.9,
    }),
    // Slim horizontal mounting bar
    svgEl("rect", {
      class: "rack-d-ring-bar",
      x: fmtNum(panelLeft + 1),
      y: fmtNum(barY),
      width: fmtNum(PANEL_WIDTH_MM - 2),
      height: fmtNum(barH),
      rx: 1.5,
      fill,
      stroke: "var(--rack-hw-stroke)",
      "stroke-width": 1,
    }),
    ...renderMountingScrews(panelLeft, earY, earH),
    // Open D-ring wire loops
    svgEl("path", {
      class: "rack-d-ring-loops",
      d: loopCmds.join(" "),
      fill: "none",
      stroke: "var(--rack-hw-detail)",
      "stroke-width": 1.5,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  ];

  return svgEl(
    "g",
    {
      id: hwSvgId,
      class: "rack-hw rack-hw-d-ring",
      "data-hw-kind": item.kind,
      "data-hw-key": hwKey,
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export function renderVerticalDuct(params: {
  readonly rack: RackSpec;
  readonly item: CableManagementItem;
  readonly face: ViewFace;
  readonly x: number;
  readonly width: number;
  readonly ductTopY: number;
  readonly ductHeight: number;
  readonly fill: string;
  readonly badgeX: number;
  readonly scopeId?: string;
}): string {
  const { item, face, x, width, ductTopY, ductHeight, fill, badgeX, scopeId } = params;
  const side = item.side ?? "right";
  const hwKey = sanitizeSvgId(`${item.id}_${face}`);
  const hwSvgId = scopeId ? sanitizeSvgId(`${scopeId}_${item.id}_${face}`) : hwKey;
  const tooltip = formatHardwareTooltip(item, face);

  const toothW = Math.min(4.5, Math.max(2.5, width * 0.16));
  const innerInset = 2;
  const channelX = side === "left" ? x + innerInset : x + toothW + 1;
  const channelW = Math.max(4, width - toothW - innerInset - 1);

  // Subtle evenly-spaced inner comb/finger teeth along the rack-facing edge
  const pitch = 14.8;
  const slotH = 5.5;
  const rackEdgeX = side === "left" ? x + width - 0.8 : x + 0.8;
  const toothTipX = side === "left" ? rackEdgeX - toothW : rackEdgeX + toothW;
  const combCmds: string[] = [];

  for (let sy = ductTopY + 6; sy + slotH <= ductTopY + ductHeight - 6; sy += pitch) {
    const y1 = fmtNum(sy);
    const y2 = fmtNum(sy + slotH);
    combCmds.push(
      `M ${fmtNum(rackEdgeX)} ${y1} H ${fmtNum(toothTipX)} V ${y2} H ${fmtNum(rackEdgeX)}`,
    );
  }

  const parts: string[] = [
    svgEl("rect", {
      class: "rack-vertical-duct-body",
      x: fmtNum(x),
      y: ductTopY,
      width: fmtNum(width),
      height: fmtNum(ductHeight),
      rx: 3,
      fill,
      stroke: "var(--rack-hw-stroke)",
      "stroke-width": 1.2,
    }),
    svgEl("rect", {
      class: "rack-vertical-duct-channel",
      x: fmtNum(channelX),
      y: fmtNum(ductTopY + 3),
      width: fmtNum(channelW),
      height: fmtNum(Math.max(4, ductHeight - 6)),
      rx: 1.5,
      fill: "var(--rack-hw-recess)",
      "fill-opacity": 0.7,
    }),
  ];

  if (combCmds.length > 0) {
    parts.push(
      svgEl("path", {
        class: "rack-vertical-duct-comb",
        d: combCmds.join(" "),
        fill: "none",
        stroke: "var(--rack-hw-detail)",
        "stroke-width": 0.8,
        "stroke-opacity": 0.75,
      }),
    );
  }

  if (item.label) {
    let stripLeft = x;
    let stripRight = x + width;
    if (side === "left") {
      // Center rotated label inside the unobstructed left strip clear of U-position badges
      const clearRight = Math.min(x + width - toothW - 1, badgeX - 2);
      if (clearRight > x + 6) {
        stripRight = clearRight;
      } else {
        stripLeft = Math.max(2, badgeX - 10);
        stripRight = Math.max(stripLeft + 6, badgeX - 2);
      }
    } else {
      stripLeft = x + toothW + 1;
    }
    const stripWidth = Math.max(6, stripRight - stripLeft);
    const cx = (stripLeft + stripRight) / 2;
    const cy = ductTopY + ductHeight / 2;
    const maxLabelSpan = Math.max(0, ductHeight - 12);

    if (maxLabelSpan >= 10) {
      const approxCharW = (fs: number): number => fs * 0.56;
      let fontSize = Math.min(9, Math.max(6, stripWidth * 0.65));
      const trimmed = item.label.trim();
      if (trimmed.length * approxCharW(fontSize) > maxLabelSpan) {
        fontSize = Math.max(6, maxLabelSpan / Math.max(1, trimmed.length * 0.56));
      }
      const maxChars = Math.max(1, Math.floor(maxLabelSpan / approxCharW(fontSize)));
      const displayLabel =
        trimmed.length > maxChars
          ? maxChars >= 2
            ? `${trimmed.slice(0, maxChars - 1)}\u2026`
            : trimmed.slice(0, 1)
          : trimmed;

      parts.push(
        svgEl(
          "text",
          {
            x: fmtNum(cx),
            y: fmtNum(cy),
            transform: `rotate(-90, ${fmtNum(cx)}, ${fmtNum(cy)})`,
            "text-anchor": "middle",
            "dominant-baseline": "central",
            "font-size": fmtNum(fontSize),
            "font-weight": "600",
            fill: "var(--rack-hw-text)",
            "pointer-events": "none",
          },
          escapeXml(displayLabel),
        ),
      );
    }
  }

  return svgEl(
    "g",
    {
      id: hwSvgId,
      class: "rack-hw rack-hw-vertical-duct",
      "data-hw-kind": item.kind,
      "data-hw-key": hwKey,
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export function renderHardwareLabelOverlay(
  rack: RackSpec,
  item: CableManagementItem,
  face: ViewFace,
  hidden = false,
): string {
  if (!isHoverFadeHardwareKind(item.kind) || !item.label || item.label.trim().length === 0) {
    return "";
  }
  const panelLeft = sideChannelWidthMm(rack.widthMm);
  const uStart = item.uStart ?? 1;
  const uHeight = item.uHeight ?? 1;
  const yTop = uToTopYMm(rack.uTotal, uStart, uHeight);
  const label = item.label.trim();
  const fontSize = 8.5;
  const padX = 5;
  const pillH = 12;
  const maxPillW = CLEAR_OPENING_MM - 8;
  const estTextW = Math.max(18, label.length * fontSize * 0.57);
  const pillW = Math.min(maxPillW, Math.ceil((estTextW + padX * 2) * 10) / 10);
  const pillX = panelLeft + RAIL_WIDTH_MM + 4;
  const pillY = yTop + 2.2;
  const labelKey = sanitizeSvgId(`${item.id}_${face}`);

  const maxChars = Math.max(3, Math.floor((pillW - padX * 2) / (fontSize * 0.57)));
  const displayLabel =
    label.length > maxChars ? `${label.slice(0, Math.max(1, maxChars - 1))}\u2026` : label;

  const parts = [
    svgEl("rect", {
      x: fmtNum(pillX),
      y: fmtNum(pillY),
      width: fmtNum(pillW),
      height: fmtNum(pillH),
      rx: 2.5,
      fill: "var(--rack-label-bg, #0f172a)",
      stroke: "var(--rack-label-border, #64748b)",
      "stroke-width": 0.75,
    }),
    svgEl(
      "text",
      {
        x: fmtNum(pillX + padX),
        y: fmtNum(pillY + pillH / 2),
        "dominant-baseline": "central",
        "font-size": fmtNum(fontSize),
        "font-weight": "600",
        fill: "var(--rack-label-text, #f8fafc)",
      },
      escapeXml(displayLabel),
    ),
  ];

  return svgEl(
    "g",
    {
      class: "rack-device-label rack-hw-label",
      "data-label-for": labelKey,
      "data-hw-id": sanitizeSvgId(item.id),
      "data-hw-kind": item.kind,
      "pointer-events": "none",
      display: hidden ? "none" : undefined,
    },
    parts.join(""),
  );
}

interface PathSegmentBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

function parseSvgPathSegments(d: string): readonly PathSegmentBox[] {
  const tokens = d.match(/[MmLlHhVvQqCc]|-?\d+(?:\.\d+)?/g);
  if (!tokens) {
    return [];
  }
  const boxes: PathSegmentBox[] = [];
  let cmd = "";
  let x = 0;
  let y = 0;
  let i = 0;

  const nextNum = (): number => {
    const val = Number(tokens[i]);
    i += 1;
    return Number.isFinite(val) ? val : 0;
  };

  const pushBox = (x0: number, y0: number, x1: number, y1: number): void => {
    boxes.push({
      minX: Math.min(x0, x1),
      maxX: Math.max(x0, x1),
      minY: Math.min(y0, y1),
      maxY: Math.max(y0, y1),
    });
  };

  while (i < tokens.length) {
    const tok = tokens[i] ?? "";
    if (/^[MmLlHhVvQqCc]$/.test(tok)) {
      cmd = tok;
      i += 1;
      continue;
    }
    if (cmd === "M" || cmd === "m") {
      const nx = cmd === "m" ? x + nextNum() : nextNum();
      const ny = cmd === "m" ? y + nextNum() : nextNum();
      x = nx;
      y = ny;
      cmd = cmd === "m" ? "l" : "L";
    } else if (cmd === "L" || cmd === "l") {
      const nx = cmd === "l" ? x + nextNum() : nextNum();
      const ny = cmd === "l" ? y + nextNum() : nextNum();
      pushBox(x, y, nx, ny);
      x = nx;
      y = ny;
    } else if (cmd === "H" || cmd === "h") {
      const nx = cmd === "h" ? x + nextNum() : nextNum();
      pushBox(x, y, nx, y);
      x = nx;
    } else if (cmd === "V" || cmd === "v") {
      const ny = cmd === "v" ? y + nextNum() : nextNum();
      pushBox(x, y, x, ny);
      y = ny;
    } else if (cmd === "Q" || cmd === "q") {
      const cx = cmd === "q" ? x + nextNum() : nextNum();
      const cy = cmd === "q" ? y + nextNum() : nextNum();
      const nx = cmd === "q" ? x + nextNum() : nextNum();
      const ny = cmd === "q" ? y + nextNum() : nextNum();
      boxes.push({
        minX: Math.min(x, cx, nx),
        maxX: Math.max(x, cx, nx),
        minY: Math.min(y, cy, ny),
        maxY: Math.max(y, cy, ny),
      });
      x = nx;
      y = ny;
    } else if (cmd === "C" || cmd === "c") {
      const c1x = cmd === "c" ? x + nextNum() : nextNum();
      const c1y = cmd === "c" ? y + nextNum() : nextNum();
      const c2x = cmd === "c" ? x + nextNum() : nextNum();
      const c2y = cmd === "c" ? y + nextNum() : nextNum();
      const nx = cmd === "c" ? x + nextNum() : nextNum();
      const ny = cmd === "c" ? y + nextNum() : nextNum();
      boxes.push({
        minX: Math.min(x, c1x, c2x, nx),
        maxX: Math.max(x, c1x, c2x, nx),
        minY: Math.min(y, c1y, c2y, ny),
        maxY: Math.max(y, c1y, c2y, ny),
      });
      x = nx;
      y = ny;
    } else {
      i += 1;
    }
  }
  return boxes;
}

export function findCrossedPassthroughLabelKeys(
  rack: RackSpec,
  face: ViewFace,
  segment: RoutedSegment,
): readonly string[] {
  const keys = new Set<string>();
  const panelLeft = sideChannelWidthMm(rack.widthMm);
  const panelRight = panelLeft + PANEL_WIDTH_MM;

  const facePassthroughs = rack.hardware.filter((hw) => {
    if (!isHoverFadeHardwareKind(hw.kind)) {
      return false;
    }
    const hwFace = hw.face ?? "front";
    return hwFace === "both" || hwFace === face;
  });

  if (facePassthroughs.length === 0) {
    return [];
  }

  const passthroughById = new Map<string, CableManagementItem>(
    facePassthroughs.map((hw) => [hw.id, hw]),
  );

  for (const marker of segment.portalMarkers) {
    if (marker.face === face && passthroughById.has(marker.portalId)) {
      keys.add(sanitizeSvgId(`${marker.portalId}_${face}`));
    }
  }

  const segBoxes = parseSvgPathSegments(segment.svgPathD);
  if (segBoxes.length > 0) {
    for (const hw of facePassthroughs) {
      const yTop = uToTopYMm(rack.uTotal, hw.uStart ?? 1, hw.uHeight ?? 1);
      const yBot = yTop + (hw.uHeight ?? 1) * U_HEIGHT_MM;
      const intersects = segBoxes.some(
        (box) =>
          box.maxX >= panelLeft && box.minX <= panelRight && box.maxY >= yTop && box.minY <= yBot,
      );
      if (intersects) {
        keys.add(sanitizeSvgId(`${hw.id}_${face}`));
      }
    }
  }

  return [...keys].sort();
}

export function resolveHardwareFill(item: CableManagementItem): string {
  if (item.color && isValidColor(item.color)) {
    return item.color;
  }
  if (item.kind === "lighting") {
    return "var(--rack-accessory-fill)";
  }
  if (item.kind === "rails-cma") {
    return "var(--rack-cma-fill)";
  }
  return "var(--rack-hw-fill)";
}

export function verticalDuctFrame(
  rack: RackSpec,
  item: CableManagementItem,
): {
  readonly x: number;
  readonly width: number;
  readonly ductTopY: number;
  readonly ductHeight: number;
} {
  const channelW = sideChannelWidthMm(rack.widthMm);
  const rackH = rackHeightMm(rack.uTotal);
  const side = item.side ?? "right";
  return {
    x: side === "left" ? 8 : rack.widthMm - channelW + 8,
    width: Math.max(12, channelW - 16),
    ductTopY: 8,
    ductHeight: rackH - 16,
  };
}

export function renderLacingBar(params: {
  readonly item: CableManagementItem;
  readonly face: ViewFace;
  readonly panelLeft: number;
  readonly yTop: number;
  readonly heightMm: number;
  readonly scopeId?: string;
}): string {
  const { item, face, panelLeft, yTop, heightMm, scopeId } = params;
  const hwKey = sanitizeSvgId(`${item.id}_${face}`);
  const hwSvgId = scopeId ? sanitizeSvgId(`${scopeId}_${item.id}_${face}`) : hwKey;
  const tooltip = formatHardwareTooltip(item, face);
  const clearLeft = panelLeft + RAIL_WIDTH_MM;
  const midY = yTop + heightMm / 2;
  const barH = Math.min(7, Math.max(4.5, heightMm * 0.16));
  const barY = midY - barH / 2;
  const earH = Math.min(heightMm - 8, 22);
  const earY = midY - earH / 2;

  // Evenly spaced low-contrast tie-down slots along the lacing bar
  const slotW = 10;
  const slotH = Math.max(2, barH - 2.6);
  const slotY = midY - slotH / 2;
  const slotPitch = 28;
  const slotParts: string[] = [];
  for (let sx = clearLeft + 14; sx + slotW <= clearLeft + CLEAR_OPENING_MM - 14; sx += slotPitch) {
    slotParts.push(
      svgEl("rect", {
        x: fmtNum(sx),
        y: fmtNum(slotY),
        width: fmtNum(slotW),
        height: fmtNum(slotH),
        rx: 1,
        fill: "var(--rack-hw-recess)",
        "fill-opacity": 0.85,
      }),
    );
  }

  const parts: string[] = [
    // Transparent hover hit area across the slot
    svgEl("rect", {
      x: fmtNum(panelLeft + 1),
      y: fmtNum(yTop + 2),
      width: fmtNum(PANEL_WIDTH_MM - 2),
      height: fmtNum(heightMm - 4),
      fill: "none",
      "pointer-events": "all",
    }),
    // Mounting ears on left and right rails
    svgEl("rect", {
      class: "rack-lacing-bar-ear",
      x: fmtNum(panelLeft + 1),
      y: fmtNum(earY),
      width: fmtNum(RAIL_WIDTH_MM - 1),
      height: fmtNum(earH),
      rx: 1.5,
      fill: "var(--rack-lacing-bar-fill)",
      "fill-opacity": 0.55,
      stroke: "var(--rack-lacing-bar-stroke)",
      "stroke-width": 0.8,
      "stroke-opacity": 0.7,
    }),
    svgEl("rect", {
      class: "rack-lacing-bar-ear",
      x: fmtNum(panelLeft + PANEL_WIDTH_MM - RAIL_WIDTH_MM),
      y: fmtNum(earY),
      width: fmtNum(RAIL_WIDTH_MM - 1),
      height: fmtNum(earH),
      rx: 1.5,
      fill: "var(--rack-lacing-bar-fill)",
      "fill-opacity": 0.55,
      stroke: "var(--rack-lacing-bar-stroke)",
      "stroke-width": 0.8,
      "stroke-opacity": 0.7,
    }),
    // Slim horizontal lacing bar
    svgEl("rect", {
      class: "rack-lacing-bar-rod",
      x: fmtNum(panelLeft + 1),
      y: fmtNum(barY),
      width: fmtNum(PANEL_WIDTH_MM - 2),
      height: fmtNum(barH),
      rx: 1.5,
      fill: "var(--rack-lacing-bar-fill)",
      "fill-opacity": 0.6,
      stroke: "var(--rack-lacing-bar-stroke)",
      "stroke-width": 0.85,
      "stroke-opacity": 0.75,
    }),
    ...renderMountingScrews(panelLeft, earY, earH),
    ...slotParts,
  ];

  return svgEl(
    "g",
    {
      id: hwSvgId,
      class: "rack-hw rack-hw-lacing-bar",
      "data-hw-kind": item.kind,
      "data-hw-key": hwKey,
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

export function renderSlackSpool(params: {
  readonly rack: RackSpec;
  readonly item: CableManagementItem;
  readonly face: ViewFace;
  readonly panelLeft: number;
  readonly yTop: number;
  readonly heightMm: number;
  readonly scopeId?: string;
}): string {
  const { rack, item, face, panelLeft, yTop, heightMm, scopeId } = params;
  const hwKey = sanitizeSvgId(`${item.id}_${face}`);
  const hwSvgId = scopeId ? sanitizeSvgId(`${scopeId}_${item.id}_${face}`) : hwKey;
  const tooltip = formatHardwareTooltip(item, face);

  const isSideMounted = item.side === "left" || item.side === "right";
  const parts: string[] = [];

  if (isSideMounted) {
    const channelW = sideChannelWidthMm(rack.widthMm);
    const cx = item.side === "left" ? channelW / 2 : rack.widthMm - channelW / 2;
    const cy = item.uStart !== undefined ? yTop + heightMm / 2 : rackHeightMm(rack.uTotal) / 2;
    const outerR = Math.min(20, Math.max(10, channelW * 0.28));
    const innerR = outerR * 0.55;
    parts.push(
      svgEl("circle", {
        class: "rack-slack-spool-drum",
        cx: fmtNum(cx),
        cy: fmtNum(cy),
        r: fmtNum(outerR),
        fill: "var(--rack-slack-fill)",
        stroke: "var(--rack-slack-stroke)",
        "stroke-width": 1.0,
        "stroke-opacity": 0.6,
        "stroke-dasharray": "4 2",
      }),
      svgEl("circle", {
        class: "rack-slack-spool-hub",
        cx: fmtNum(cx),
        cy: fmtNum(cy),
        r: fmtNum(innerR),
        fill: "var(--rack-hw-fill)",
        "fill-opacity": 0.65,
        stroke: "var(--rack-hw-stroke)",
        "stroke-width": 0.9,
      }),
    );
  } else {
    const clearLeft = panelLeft + RAIL_WIDTH_MM;
    const midY = yTop + heightMm / 2;
    const barH = Math.min(8, Math.max(5, heightMm * 0.2));
    const spoolR = Math.min(16, Math.max(9, heightMm * 0.34));
    const spoolXs = [clearLeft + CLEAR_OPENING_MM * 0.28, clearLeft + CLEAR_OPENING_MM * 0.72];

    parts.push(
      svgEl("rect", {
        x: fmtNum(panelLeft + 1),
        y: fmtNum(yTop + 1),
        width: fmtNum(PANEL_WIDTH_MM - 2),
        height: fmtNum(heightMm - 2),
        fill: "none",
        "pointer-events": "all",
      }),
      svgEl("rect", {
        class: "rack-slack-spool-bar",
        x: fmtNum(panelLeft + 1),
        y: fmtNum(midY - barH / 2),
        width: fmtNum(PANEL_WIDTH_MM - 2),
        height: fmtNum(barH),
        rx: 1.5,
        fill: "var(--rack-hw-fill)",
        "fill-opacity": 0.55,
        stroke: "var(--rack-hw-stroke)",
        "stroke-width": 0.9,
      }),
      ...renderMountingScrews(panelLeft, yTop, heightMm),
      ...spoolXs.flatMap((sx) => [
        svgEl("circle", {
          class: "rack-slack-spool-drum",
          cx: fmtNum(sx),
          cy: fmtNum(midY),
          r: fmtNum(spoolR),
          fill: "var(--rack-slack-fill)",
          stroke: "var(--rack-slack-stroke)",
          "stroke-width": 1.0,
          "stroke-opacity": 0.65,
          "stroke-dasharray": "4 2",
        }),
        svgEl("circle", {
          class: "rack-slack-spool-hub",
          cx: fmtNum(sx),
          cy: fmtNum(midY),
          r: fmtNum(spoolR * 0.45),
          fill: "var(--rack-hw-fill)",
          "fill-opacity": 0.75,
          stroke: "var(--rack-hw-stroke)",
          "stroke-width": 0.85,
        }),
      ]),
    );
  }

  return svgEl(
    "g",
    {
      id: hwSvgId,
      class: "rack-hw rack-hw-slack-spool",
      "data-hw-kind": item.kind,
      "data-hw-key": hwKey,
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
    },
    parts.join(""),
  );
}

const MAX_TIE_DISPLAY_CABLES = 8;

function formatTieCableList(cableIds: readonly string[]): string {
  if (cableIds.length <= MAX_TIE_DISPLAY_CABLES) {
    return cableIds.join(", ");
  }
  const head = cableIds.slice(0, MAX_TIE_DISPLAY_CABLES).join(", ");
  return `${head}, +${cableIds.length - MAX_TIE_DISPLAY_CABLES} more`;
}

function formatCableTieTooltip(
  tiePoint: CableTiePoint,
  cableIds: readonly string[],
  anchored: boolean,
): string {
  const isVelcro = tiePoint.kind === "velcro";
  const cableList = formatTieCableList(cableIds);
  if (anchored) {
    const kindPrefix = isVelcro ? "Velcro" : "Zip-tie";
    const anchorTarget =
      tiePoint.anchorKind === "lacing-bar" || tiePoint.orientation === "vertical"
        ? "bar anchor"
        : "rail anchor";
    return cableList.length > 0
      ? `${kindPrefix} ${anchorTarget} - ${cableList}`
      : `${kindPrefix} ${anchorTarget}`;
  }
  const kindLabel = isVelcro ? "Velcro strap" : "Zip tie";
  if (cableIds.length >= 2) {
    const catLabel = tiePoint.categoryGroup ? `${tiePoint.categoryGroup} ` : "";
    return `${kindLabel} - ${cableIds.length} ${catLabel}cables (${cableList})`;
  }
  return cableList.length > 0 ? `${kindLabel} - ${cableList}` : kindLabel;
}

export function renderCableTiePoint(tiePoint: CableTiePoint, fallbackCableId?: string): string {
  const isVelcro = tiePoint.kind === "velcro";
  const orientation = tiePoint.orientation ?? "horizontal";
  const isHorizontal = orientation === "horizontal";
  const spanMm = Math.max(6, tiePoint.spanMm ?? (isVelcro ? 8 : 7));
  const halfSpan = spanMm / 2;
  const cableIds =
    tiePoint.cableIds && tiePoint.cableIds.length > 0
      ? tiePoint.cableIds
      : fallbackCableId !== undefined
        ? [fallbackCableId]
        : [];
  const anchored = tiePoint.anchored === true;
  const tooltip = formatCableTieTooltip(tiePoint, cableIds, anchored);
  const thickness = isVelcro ? 3.4 : 2.0;
  const halfThick = thickness / 2;
  const parts: string[] = [];

  if (isVelcro) {
    // Main hook-and-loop wrap band
    parts.push(
      svgEl("rect", {
        class: "rack-tie-band",
        x: fmtNum(isHorizontal ? tiePoint.xMm - halfSpan : tiePoint.xMm - halfThick),
        y: fmtNum(isHorizontal ? tiePoint.yMm - halfThick : tiePoint.yMm - halfSpan),
        width: fmtNum(isHorizontal ? spanMm : thickness),
        height: fmtNum(isHorizontal ? thickness : spanMm),
        rx: 1.2,
        fill: "var(--rack-velcro-bg)",
        "fill-opacity": 0.92,
        stroke: "var(--rack-velcro-stroke)",
        "stroke-width": 0.65,
      }),
    );

    // Subtle overlap buckle fold tab near the trailing end
    const tabLen = Math.min(2.8, spanMm * 0.28);
    const tabThick = thickness + 0.7;
    if (isHorizontal) {
      parts.push(
        svgEl("rect", {
          class: "rack-tie-buckle",
          x: fmtNum(tiePoint.xMm + halfSpan - tabLen - 0.8),
          y: fmtNum(tiePoint.yMm - tabThick / 2),
          width: fmtNum(tabLen),
          height: fmtNum(tabThick),
          rx: 0.7,
          fill: "var(--rack-velcro-stroke)",
          "fill-opacity": 0.9,
        }),
      );
    } else {
      parts.push(
        svgEl("rect", {
          class: "rack-tie-buckle",
          x: fmtNum(tiePoint.xMm - tabThick / 2),
          y: fmtNum(tiePoint.yMm + halfSpan - tabLen - 0.8),
          width: fmtNum(tabThick),
          height: fmtNum(tabLen),
          rx: 0.7,
          fill: "var(--rack-velcro-stroke)",
          "fill-opacity": 0.9,
        }),
      );
    }
  } else {
    // Nylon zip-tie band + locking head block
    parts.push(
      svgEl("rect", {
        class: "rack-tie-band",
        x: fmtNum(isHorizontal ? tiePoint.xMm - halfSpan : tiePoint.xMm - halfThick),
        y: fmtNum(isHorizontal ? tiePoint.yMm - halfThick : tiePoint.yMm - halfSpan),
        width: fmtNum(isHorizontal ? spanMm : thickness),
        height: fmtNum(isHorizontal ? thickness : spanMm),
        rx: 0.4,
        fill: "var(--rack-hw-detail)",
        "fill-opacity": 0.9,
        stroke: "var(--rack-hw-stroke)",
        "stroke-width": 0.55,
      }),
    );
    const headLen = 2.2;
    const headThick = thickness + 1.4;
    if (isHorizontal) {
      parts.push(
        svgEl("rect", {
          class: "rack-tie-head",
          x: fmtNum(tiePoint.xMm + halfSpan - headLen + 0.5),
          y: fmtNum(tiePoint.yMm - headThick / 2),
          width: fmtNum(headLen),
          height: fmtNum(headThick),
          rx: 0.45,
          fill: "var(--rack-hw-stroke)",
        }),
      );
    } else {
      parts.push(
        svgEl("rect", {
          class: "rack-tie-head",
          x: fmtNum(tiePoint.xMm - headThick / 2),
          y: fmtNum(tiePoint.yMm + halfSpan - headLen + 0.5),
          width: fmtNum(headThick),
          height: fmtNum(headLen),
          rx: 0.45,
          fill: "var(--rack-hw-stroke)",
        }),
      );
    }
  }

  // Distinct compact saddle/anchor clip indicator when anchored to a rack rail or lacing bar
  if (anchored) {
    const clipSize = 2.4;
    parts.push(
      svgEl("rect", {
        class: "rack-tie-anchor",
        x: fmtNum(tiePoint.xMm - clipSize / 2),
        y: fmtNum(tiePoint.yMm - clipSize / 2),
        width: fmtNum(clipSize),
        height: fmtNum(clipSize),
        rx: 0.6,
        fill: "var(--rack-cable-halo)",
        stroke: isVelcro ? "var(--rack-velcro-stroke)" : "var(--rack-hw-stroke)",
        "stroke-width": 0.7,
      }),
    );
  }

  const sanitizedIds = cableIds.slice(0, MAX_TIE_DISPLAY_CABLES).map((id) => sanitizeSvgId(id));
  return svgEl(
    "g",
    {
      class: "rack-tie-point",
      "data-tie-kind": tiePoint.kind,
      "data-tie-orientation": orientation,
      "data-tie-span": fmtNum(spanMm),
      "data-tie-count": cableIds.length,
      "data-tie-anchored": anchored ? "true" : "false",
      ...(tiePoint.categoryGroup ? { "data-tie-category": tiePoint.categoryGroup } : {}),
      ...(cableIds.length === 1 && sanitizedIds[0] ? { "data-cable-id": sanitizedIds[0] } : {}),
      ...(sanitizedIds.length > 0 ? { "data-cable-ids": sanitizedIds.join(" ") } : {}),
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
      "pointer-events": "all",
    },
    parts.join(""),
  );
}

function formatSlackMethodLabel(method: SlackRoutingMethod | undefined): string {
  switch (method) {
    case "vertical-hairpin":
      return "Vertical hairpin";
    case "spool-racetrack":
      return "Spool wrap";
    case "lacing-fold":
      return "Lacing-bar fold";
    default:
      return "Routed slack";
  }
}

function buildFallbackStadiumPath(cx: number, cy: number, radiusMm: number): string {
  const ry = Math.min(12, Math.max(5, radiusMm * 0.3));
  const halfStraight = Math.max(4, ry * 0.8);
  const xL = cx - halfStraight;
  const xR = cx + halfStraight;
  const yT = cy - ry;
  const yB = cy + ry;
  return [
    `M ${fmtNum(xL)} ${fmtNum(yT)}`,
    `L ${fmtNum(xR)} ${fmtNum(yT)}`,
    `A ${fmtNum(ry)} ${fmtNum(ry)} 0 0 1 ${fmtNum(xR)} ${fmtNum(yB)}`,
    `L ${fmtNum(xL)} ${fmtNum(yB)}`,
    `A ${fmtNum(ry)} ${fmtNum(ry)} 0 0 1 ${fmtNum(xL)} ${fmtNum(yT)}`,
  ].join(" ");
}

export function renderSlackLoop(
  slackLoop: SlackLoopPlacement,
  cableId: string,
  cableStroke: string,
  odMm = 5.5,
): string {
  const method = slackLoop.method;
  const slackText =
    slackLoop.slackMm >= 1000
      ? `${fmtNum(slackLoop.slackMm / 1000)}m`
      : `${Math.round(slackLoop.slackMm)}mm`;
  const methodLabel = formatSlackMethodLabel(method);
  const passText =
    method === "vertical-hairpin"
      ? ""
      : ` \u2022 ${slackLoop.loopCount} ${slackLoop.loopCount === 1 ? "pass" : "passes"}`;
  const tooltip = `${methodLabel} \u2022 ${cableId} \u2022 ${slackText}${passText}`;

  const attrs: Record<string, string | number | undefined> = {
    class: "rack-slack-loop",
    "data-cable-id": sanitizeSvgId(cableId),
    ...(method ? { "data-slack-method": method } : {}),
    "data-slack-loops": slackLoop.loopCount,
    ...(slackLoop.visibleTurns !== undefined ? { "data-slack-turns": slackLoop.visibleTurns } : {}),
    ...(slackLoop.slotIndex !== undefined ? { "data-slack-slot": slackLoop.slotIndex } : {}),
    ...(slackLoop.hardwareId ? { "data-slack-hw": sanitizeSvgId(slackLoop.hardwareId) } : {}),
    "data-tooltip": tooltip,
    tabindex: "0",
    role: "img",
    "aria-label": tooltip,
    "pointer-events": "all",
  };

  // Vertical hairpin slack is already spliced continuously into `segment.svgPathD`.
  // Render only a clean transparent hover hit-target at the hairpin turnaround (zero extra stroke/text).
  if (method === "vertical-hairpin") {
    return svgEl(
      "g",
      attrs,
      svgEl("circle", {
        cx: fmtNum(slackLoop.xMm),
        cy: fmtNum(slackLoop.yMm),
        r: 6,
        fill: "transparent",
        stroke: "none",
      }),
    );
  }

  const rawPathD =
    slackLoop.svgPathD !== undefined
      ? slackLoop.svgPathD
      : buildFallbackStadiumPath(slackLoop.xMm, slackLoop.yMm, slackLoop.radiusMm);
  if (!isSafeSvgPathD(rawPathD)) {
    return "";
  }

  const coreWidth = cableStrokeWidthMm(odMm);
  const haloWidth = coreWidth + 2.6;
  const parts: string[] = [
    svgEl("path", {
      d: rawPathD,
      fill: "none",
      stroke: "var(--rack-cable-halo)",
      "stroke-width": fmtNum(haloWidth),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
    svgEl("path", {
      d: rawPathD,
      fill: "none",
      stroke: cableStroke,
      "stroke-width": fmtNum(coreWidth),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  ];

  return svgEl("g", attrs, parts.join(""));
}

function resolveExternalArrowGlyph(
  edge: ExternalExitMarker["edge"],
  flow: ExternalExitMarker["flow"],
): string {
  if (flow === "ingress") {
    switch (edge) {
      case "top":
        return "\u2193";
      case "bottom":
        return "\u2191";
      case "left":
        return "\u2192";
      case "right":
        return "\u2190";
      case "rear":
        return "\u2199";
    }
  }
  switch (edge) {
    case "top":
      return "\u2191";
    case "bottom":
      return "\u2193";
    case "left":
      return "\u2190";
    case "right":
      return "\u2192";
    case "rear":
      return "\u2197";
  }
}

export function renderExternalExitBadge(
  exit: ExternalExitMarker,
  cableId: string,
  cableStroke: string,
): string {
  const arrowGlyph = resolveExternalArrowGlyph(exit.edge, exit.flow);
  const rawLabel = exit.label.trim();
  const dims = computeExternalExitBadgeDimensions(rawLabel);
  const text = `${arrowGlyph} ${dims.shortLabel}`;
  const fontSize = dims.fontSizeMm;
  const pillH = dims.heightMm;
  const pillW = dims.widthMm;
  const rx = 2.2;
  const bx =
    exit.badgeXMm !== undefined && Number.isFinite(exit.badgeXMm) ? exit.badgeXMm : exit.xMm;
  const by =
    exit.badgeYMm !== undefined && Number.isFinite(exit.badgeYMm) ? exit.badgeYMm : exit.yMm;
  const x = bx - pillW / 2;
  const y = by - pillH / 2;
  const dirLabel =
    exit.flow === "ingress" ? "Ingress" : exit.flow === "egress" ? "Egress" : "External";
  const entryPart = exit.entryId ? `, ${exit.entryId}` : "";
  const tooltip = `${dirLabel} (${exit.edge}${entryPart}): ${rawLabel} \u2022 ${cableId}`;

  // Connect leader line from exact routed cable terminal to nearest point on pill's facing edge
  const isHorizontalEdge = exit.edge === "top" || exit.edge === "bottom" || exit.edge === "rear";
  let lx2 = bx;
  let ly2 = by;
  if (isHorizontalEdge && Math.abs(by - exit.yMm) > 0.5) {
    const padEdge = Math.min(rx + 1, pillW / 2);
    lx2 = Math.min(Math.max(exit.xMm, x + padEdge), x + pillW - padEdge);
    ly2 = by < exit.yMm ? y + pillH : y;
  } else if (!isHorizontalEdge && Math.abs(bx - exit.xMm) > 0.5) {
    const padEdge = Math.min(rx + 1, pillH / 2);
    lx2 = bx < exit.xMm ? x + pillW : x;
    ly2 = Math.min(Math.max(exit.yMm, y + padEdge), y + pillH - padEdge);
  }

  const parts: string[] = [];
  if (Math.hypot(lx2 - exit.xMm, ly2 - exit.yMm) > 0.5) {
    parts.push(
      svgEl("line", {
        x1: fmtNum(exit.xMm),
        y1: fmtNum(exit.yMm),
        x2: fmtNum(lx2),
        y2: fmtNum(ly2),
        stroke: "var(--rack-cable-halo)",
        "stroke-width": 1.8,
        "stroke-linecap": "round",
      }),
      svgEl("line", {
        x1: fmtNum(exit.xMm),
        y1: fmtNum(exit.yMm),
        x2: fmtNum(lx2),
        y2: fmtNum(ly2),
        stroke: cableStroke,
        "stroke-width": 0.9,
        "stroke-linecap": "round",
      }),
    );
  }

  parts.push(
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(pillW),
      height: fmtNum(pillH),
      rx,
      fill: "none",
      stroke: "var(--rack-cable-halo)",
      "stroke-width": 1.8,
    }),
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(pillW),
      height: fmtNum(pillH),
      rx,
      fill: "var(--rack-external-bg)",
      stroke: cableStroke,
      "stroke-width": 0.9,
    }),
    svgEl(
      "text",
      {
        x: fmtNum(bx),
        y: fmtNum(by),
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "font-size": fmtNum(fontSize),
        "font-weight": "600",
        fill: "var(--rack-external-text)",
        "pointer-events": "none",
      },
      escapeXml(text),
    ),
  );

  return svgEl(
    "g",
    {
      class: "rack-external-exit",
      "data-external-edge": exit.edge,
      ...(exit.flow ? { "data-external-flow": exit.flow } : {}),
      ...(exit.entryId ? { "data-entry-id": sanitizeSvgId(exit.entryId) } : {}),
      "data-cable-id": sanitizeSvgId(cableId),
      "data-tooltip": tooltip,
      tabindex: "0",
      role: "img",
      "aria-label": tooltip,
      "pointer-events": "all",
    },
    parts.join(""),
  );
}
