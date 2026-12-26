import type { SvgLayerName, ViewMode } from "@rack-design/core";

export interface LayerToggleDef {
  readonly layer: SvgLayerName;
  readonly label: string;
  readonly colorVar: string;
}

export const VIEW_MODES: readonly { readonly mode: ViewMode; readonly label: string }[] = [
  { mode: "front", label: "Front" },
  { mode: "rear", label: "Rear" },
  { mode: "side-by-side", label: "Side-by-Side" },
];

export const LAYER_TOGGLES: readonly LayerToggleDef[] = [
  { layer: "labels", label: "Labels", colorVar: "--rack-cat-labels" },
  { layer: "cables-data", label: "Data", colorVar: "--rack-cat-data" },
  { layer: "cables-power", label: "Power", colorVar: "--rack-cat-power" },
  { layer: "cables-av", label: "AV", colorVar: "--rack-cat-av" },
  { layer: "cable-management", label: "Cable Mgmt", colorVar: "--rack-cat-mgmt" },
  { layer: "rails-cma", label: "Rails/CMA", colorVar: "--rack-cat-cma" },
  { layer: "accessories", label: "Accessories", colorVar: "--rack-cat-accessories" },
  { layer: "diagnostics", label: "Diagnostics", colorVar: "--rack-cat-diag" },
];

export function normalizeScheme(raw: string | null | undefined): "slate" | "default" {
  return raw === "slate" ? "slate" : "default";
}

export function parseInitialView(raw: string | null | undefined): ViewMode {
  if (raw === "front" || raw === "rear" || raw === "side-by-side") {
    return raw;
  }
  return "side-by-side";
}

export function normalizeYamlText(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\r\n/g, "\n").trim();
}

export function resolveTooltipText(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

export interface RemovableTitleNode {
  readonly textContent: string | null;
  readonly parentNode?: unknown;
  remove(): void;
}

export interface QueryableRoot {
  getAttribute?(name: string): string | null;
  setAttribute?(name: string, value: string): void;
  querySelectorAll(selector: string): Iterable<RemovableTitleNode>;
}

/**
 * Strips all native SVG <title> elements inside the mounted interactive SVG
 * (including the root rack-name <title>) while preserving the root title text
 * on aria-label so browsers never show delayed native tooltips over the UI.
 */
export function stripInteractiveSvgTitles(root: QueryableRoot): number {
  let removed = 0;
  for (const titleEl of root.querySelectorAll("title")) {
    if (titleEl.parentNode === root) {
      const titleText = resolveTooltipText(titleEl.textContent);
      if (titleText && !resolveTooltipText(root.getAttribute?.("aria-label"))) {
        root.setAttribute?.("aria-label", titleText);
      }
    }
    titleEl.remove();
    removed += 1;
  }
  return removed;
}
