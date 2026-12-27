import {
  type Diagnostic,
  type DiagnosticSeverity,
  type DslVersionDescriptor,
  SUPPORTED_DSL_VERSIONS,
  type SvgLayerName,
  type ViewMode,
} from "@rack-design/core";

export type ViewGroupId = "single" | "multi" | "stacked";

export interface ViewModeDef {
  readonly mode: ViewMode;
  readonly label: string;
  readonly group: ViewGroupId;
  readonly cols: number;
  readonly panes: number;
}

export type LayerGroupId = "cables" | "hardware" | "overlay";

export interface LayerToggleDef {
  readonly layer: SvgLayerName;
  readonly label: string;
  readonly group: LayerGroupId;
  readonly colorVar: string;
}

export const VIEW_GROUPS: readonly { readonly id: ViewGroupId; readonly label: string }[] = [
  { id: "single", label: "Single Face" },
  { id: "multi", label: "Multi-Column" },
  { id: "stacked", label: "Full-Width Stacked" },
];

export const VIEW_MODES: readonly ViewModeDef[] = [
  { mode: "front", label: "Front", group: "single", cols: 1, panes: 1 },
  { mode: "rear", label: "Rear", group: "single", cols: 1, panes: 1 },
  { mode: "left", label: "Left", group: "single", cols: 1, panes: 1 },
  { mode: "right", label: "Right", group: "single", cols: 1, panes: 1 },
  { mode: "side-by-side", label: "Side-by-Side", group: "multi", cols: 2, panes: 2 },
  { mode: "4-wide", label: "4-Wide", group: "multi", cols: 4, panes: 4 },
  { mode: "2x2", label: "2x2", group: "multi", cols: 2, panes: 4 },
  { mode: "1x2", label: "1x2 Stacked", group: "stacked", cols: 1, panes: 2 },
  { mode: "1x4", label: "1x4 Stacked", group: "stacked", cols: 1, panes: 4 },
];

const VALID_VIEW_MODES: ReadonlySet<string> = new Set(VIEW_MODES.map((entry) => entry.mode));

export const LAYER_GROUPS: readonly { readonly id: LayerGroupId; readonly label: string }[] = [
  { id: "cables", label: "Cables" },
  { id: "hardware", label: "Hardware" },
  { id: "overlay", label: "Overlay" },
];

export const LAYER_TOGGLES: readonly LayerToggleDef[] = [
  { layer: "cables-data", label: "Data", group: "cables", colorVar: "--rack-cat-data" },
  { layer: "cables-power", label: "Power", group: "cables", colorVar: "--rack-cat-power" },
  { layer: "cables-video", label: "Video", group: "cables", colorVar: "--rack-cat-video" },
  { layer: "cables-audio", label: "Audio", group: "cables", colorVar: "--rack-cat-audio" },
  { layer: "cables-lighting", label: "Lighting", group: "cables", colorVar: "--rack-cat-lighting" },
  {
    layer: "cable-management",
    label: "Cable Mgmt",
    group: "hardware",
    colorVar: "--rack-cat-mgmt",
  },
  { layer: "rails-cma", label: "Rails/CMA", group: "hardware", colorVar: "--rack-cat-cma" },
  {
    layer: "accessories",
    label: "Accessories",
    group: "hardware",
    colorVar: "--rack-cat-accessories",
  },
  { layer: "enclosure-panels", label: "Panels", group: "hardware", colorVar: "--rack-cat-panels" },
  { layer: "enclosure-doors", label: "Doors", group: "hardware", colorVar: "--rack-cat-doors" },
  { layer: "labels", label: "Labels", group: "overlay", colorVar: "--rack-cat-labels" },
  { layer: "diagnostics", label: "Diagnostics", group: "overlay", colorVar: "--rack-cat-diag" },
];

export function normalizeScheme(raw: string | null | undefined): "slate" | "default" {
  return raw === "slate" ? "slate" : "default";
}

export function isValidViewMode(raw: string | null | undefined): raw is ViewMode {
  const trimmed = raw?.trim();
  return trimmed !== undefined && VALID_VIEW_MODES.has(trimmed);
}

export function parseInitialView(
  raw: string | null | undefined,
  specView?: ViewMode | null,
): ViewMode {
  const trimmed = raw?.trim();
  if (trimmed && VALID_VIEW_MODES.has(trimmed)) {
    return trimmed as ViewMode;
  }
  if (specView && VALID_VIEW_MODES.has(specView)) {
    return specView;
  }
  return "side-by-side";
}

export interface ToggleableElement {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

export interface LayerQueryableRoot {
  querySelectorAll(selector: string): Iterable<ToggleableElement>;
}

/**
 * Applies layer visibility toggles (including `enclosure-panels` and
 * `enclosure-doors`) directly onto the live mounted SVG without re-rendering.
 */
export function applyLayerVisibilityToSvg(
  svg: LayerQueryableRoot,
  hiddenLayers: ReadonlySet<SvgLayerName>,
): void {
  for (const toggle of LAYER_TOGGLES) {
    const hide = hiddenLayers.has(toggle.layer);
    for (const group of svg.querySelectorAll(`g[data-layer="${toggle.layer}"]`)) {
      if (hide) {
        group.setAttribute("display", "none");
      } else {
        group.removeAttribute("display");
      }
    }
  }
  const hideHwLabels = hiddenLayers.has("cable-management");
  for (const hwLabel of svg.querySelectorAll(".rack-hw-label")) {
    if (hideHwLabels) {
      hwLabel.setAttribute("display", "none");
    } else {
      hwLabel.removeAttribute("display");
    }
  }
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
export interface HoverableElement {
  closest?(selector: string): HoverableElement | null;
  getAttribute(name: string): string | null;
}

export interface LabelNode {
  getAttribute(name: string): string | null;
  classList: {
    toggle(token: string, force?: boolean): boolean;
  };
}

export interface LabelQueryableRoot {
  querySelectorAll(selector: string): Iterable<LabelNode>;
}

const HOVER_FADE_SELECTOR =
  "[data-device-key], [data-hw-key], [data-label-target], [data-crossed-labels]";

/**
 * Resolves all overlay label keys (`data-label-for` values) that should fade
 * when hovering/focusing a device, passthrough hardware, portal grommet, or
 * cable crossing through one or more passthrough U-slots.
 */
export function resolveFadedLabelKeys(
  target: HoverableElement | null | undefined,
  containsFn?: (el: HoverableElement) => boolean,
): ReadonlySet<string> {
  const keys = new Set<string>();
  const matched = target?.closest?.(HOVER_FADE_SELECTOR);
  if (!matched || (containsFn && !containsFn(matched))) {
    return keys;
  }
  for (const attr of ["data-device-key", "data-hw-key", "data-label-target"]) {
    const val = matched.getAttribute(attr)?.trim();
    if (val) {
      keys.add(val);
    }
  }
  const crossed = matched.getAttribute("data-crossed-labels")?.trim();
  if (crossed) {
    for (const part of crossed.split(/\s+/)) {
      if (part.length > 0) {
        keys.add(part);
      }
    }
  }
  return keys;
}

/**
 * Toggles hover-fade classes (`is-faded` and `rack-label-faded`) on all
 * overlay label pills (`rack-device-label` / `rack-hw-label`).
 */
export function applyFadedLabels(svg: LabelQueryableRoot, fadedKeys: ReadonlySet<string>): void {
  for (const labelEl of svg.querySelectorAll(".rack-device-label, .rack-hw-label")) {
    const labelFor = labelEl.getAttribute("data-label-for");
    const matches = labelFor !== null && fadedKeys.has(labelFor);
    labelEl.classList.toggle("is-faded", matches);
    labelEl.classList.toggle("rack-label-faded", matches);
  }
}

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

const SAFE_RELATIVE_DOCS_PATH_PATTERN = /^\/[a-zA-Z0-9._/-]*$/;

/** Validates that a docs navigation path is a safe same-origin relative path. */
export function isSafeRelativeDocsPath(path: string): boolean {
  if (path.length === 0 || path.length > 256) {
    return false;
  }
  if (!SAFE_RELATIVE_DOCS_PATH_PATTERN.test(path)) {
    return false;
  }
  if (path.startsWith("//") || path.includes("..") || path.includes("//")) {
    return false;
  }
  return true;
}

function normalizeTrailingSlash(path: string): string {
  return path.endsWith("/") ? path : `${path}/`;
}

/**
 * Resolves the active DSL version descriptor for a docs page from an explicit
 * `data-dsl-version` attribute, the current pathname, or the latest entry.
 */
export function resolveActiveDslVersion(
  pathname: string,
  explicitVersion?: string | null,
  versions: readonly DslVersionDescriptor[] = SUPPORTED_DSL_VERSIONS,
): DslVersionDescriptor | undefined {
  if (versions.length === 0) {
    return undefined;
  }
  const trimmedExplicit = explicitVersion?.trim();
  if (trimmedExplicit) {
    const byExplicit = versions.find((entry) => entry.version === trimmedExplicit);
    if (byExplicit) {
      return byExplicit;
    }
  }
  const normalizedPath = normalizeTrailingSlash(pathname);
  const byPath = versions.find((entry) =>
    normalizedPath.endsWith(normalizeTrailingSlash(entry.path)),
  );
  if (byPath) {
    return byPath;
  }
  return versions.find((entry) => entry.latest) ?? versions[0];
}

/**
 * Resolves a safe relative navigation URL when switching DSL documentation versions,
 * preserving any site mount prefix (such as `/rack-design` on GitHub Pages).
 */
export function resolveDslVersionTarget(
  currentPathname: string,
  currentVersionPath: string,
  targetVersionPath: string,
): string | null {
  if (!isSafeRelativeDocsPath(targetVersionPath) || !isSafeRelativeDocsPath(currentVersionPath)) {
    return null;
  }
  const normalizedCurrent = normalizeTrailingSlash(currentPathname);
  const normalizedFrom = normalizeTrailingSlash(currentVersionPath);
  const normalizedTo = normalizeTrailingSlash(targetVersionPath);

  if (normalizedCurrent.endsWith(normalizedFrom)) {
    const prefix = normalizedCurrent.slice(0, normalizedCurrent.length - normalizedFrom.length);
    const candidate = `${prefix}${normalizedTo}`;
    return isSafeRelativeDocsPath(candidate) ? candidate : null;
  }
  return normalizedTo;
}

const SVG_NS = "http://www.w3.org/2000/svg";

const DIAGNOSTIC_SEVERITY_META: Readonly<
  Record<DiagnosticSeverity, { readonly label: string; readonly iconPath: string }>
> = {
  error: {
    label: "Error",
    iconPath:
      "M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
  },
  warning: {
    label: "Warning",
    iconPath:
      "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  },
  info: {
    label: "Info",
    iconPath:
      "M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
  },
};

export interface DiagnosticElementNode<TChild = unknown> {
  textContent: string | null;
  setAttribute(name: string, value: string): void;
  append(...nodes: TChild[]): void;
}

export interface DiagnosticContainerNode<TChild = unknown> {
  hidden: boolean;
  replaceChildren(...nodes: TChild[]): void;
}

export interface DiagnosticDomFactory<TNode extends DiagnosticElementNode<TNode>> {
  createElement(tagName: string): TNode;
  createElementNS(namespaceURI: string, qualifiedName: string): TNode;
}

function createDiagnosticIcon<TNode extends DiagnosticElementNode<TNode>>(
  severity: DiagnosticSeverity,
  factory: DiagnosticDomFactory<TNode>,
): TNode {
  const svg = factory.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "rd-diag-icon");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "16");
  svg.setAttribute("height", "16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const path = factory.createElementNS(SVG_NS, "path");
  path.setAttribute("fill", "currentColor");
  path.setAttribute("d", DIAGNOSTIC_SEVERITY_META[severity].iconPath);
  svg.append(path);
  return svg;
}

function formatDiagnosticMessage(diag: Diagnostic): string {
  const loc =
    diag.line !== undefined
      ? ` (line ${diag.line}${diag.column !== undefined ? `:${diag.column}` : ""})`
      : "";
  return `${diag.message}${loc}`;
}

/**
 * Renders rack diagnostics as GitHub-style admonitions using safe DOM APIs
 * (`textContent` only, never `innerHTML`).
 */
export function renderDiagnosticAdmonitions<TNode extends DiagnosticElementNode<TNode>>(
  container: DiagnosticContainerNode<TNode>,
  diagnostics: readonly Diagnostic[],
  factory: DiagnosticDomFactory<TNode>,
): void {
  if (diagnostics.length === 0) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }

  const list = factory.createElement("div");
  list.setAttribute("class", "rd-diag-list");

  for (const diag of diagnostics) {
    const meta = DIAGNOSTIC_SEVERITY_META[diag.severity];

    const admonition = factory.createElement("div");
    admonition.setAttribute("class", `rd-diag-admonition rd-diag-${diag.severity}`);
    admonition.setAttribute("data-diag-severity", diag.severity);
    admonition.setAttribute("data-diag-code", diag.code);

    const header = factory.createElement("div");
    header.setAttribute("class", "rd-diag-header");

    const severityEl = factory.createElement("span");
    severityEl.setAttribute("class", "rd-diag-severity");

    const labelEl = factory.createElement("span");
    labelEl.setAttribute("class", "rd-diag-severity-label");
    labelEl.textContent = meta.label;

    severityEl.append(createDiagnosticIcon(diag.severity, factory), labelEl);

    const codeEl = factory.createElement("code");
    codeEl.setAttribute("class", "rd-diag-code");
    codeEl.textContent = diag.code;

    header.append(severityEl, codeEl);

    const msgEl = factory.createElement("p");
    msgEl.setAttribute("class", "rd-diag-message");
    msgEl.textContent = formatDiagnosticMessage(diag);

    admonition.append(header, msgEl);
    list.append(admonition);
  }

  container.replaceChildren(list);
  container.hidden = false;
}
