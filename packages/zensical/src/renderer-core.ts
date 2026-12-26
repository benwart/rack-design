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

export interface RemovableNode {
  remove(): void;
}

export interface QueryableRoot {
  querySelectorAll(selector: string): Iterable<RemovableNode>;
}

/**
 * Strips native SVG <title> children from elements handled by the interactive
 * floating tooltip so browsers do not display duplicate tooltips on hover.
 */
export function stripInteractiveSvgTitles(root: QueryableRoot): number {
  let removed = 0;
  for (const titleEl of root.querySelectorAll("[data-tooltip] > title")) {
    titleEl.remove();
    removed += 1;
  }
  return removed;
}
