import type { SvgLayerName, ViewMode } from "@rack-design/core";

export interface LayerToggleDef {
  readonly layer: SvgLayerName;
  readonly label: string;
}

export const VIEW_MODES: readonly { readonly mode: ViewMode; readonly label: string }[] = [
  { mode: "front", label: "Front" },
  { mode: "rear", label: "Rear" },
  { mode: "side-by-side", label: "Side-by-Side" },
];

export const LAYER_TOGGLES: readonly LayerToggleDef[] = [
  { layer: "cables-data", label: "Data" },
  { layer: "cables-power", label: "Power" },
  { layer: "cables-av", label: "AV" },
  { layer: "cable-management", label: "Cable Mgmt" },
  { layer: "rails-cma", label: "Rails/CMA" },
  { layer: "accessories", label: "Accessories" },
  { layer: "diagnostics", label: "Diagnostics" },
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
