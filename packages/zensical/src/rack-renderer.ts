import {
  type Diagnostic,
  renderRack,
  SUPPORTED_DSL_VERSIONS,
  type SvgLayerName,
  type ViewMode,
} from "@rack-design/core";
import {
  applyFadedLabels,
  LAYER_TOGGLES,
  normalizeScheme,
  normalizeYamlText,
  parseInitialView,
  resolveActiveDslVersion,
  resolveDslVersionTarget,
  resolveFadedLabelKeys,
  resolveTooltipText,
  stripInteractiveSvgTitles,
  VIEW_MODES,
} from "./renderer-core.js";

interface ZensicalObservable {
  subscribe(callback: () => void): void;
}

declare global {
  interface Window {
    document$?: ZensicalObservable;
  }
}

const RENDERED_ATTR = "data-rack-rendered";
const SCHEME_ATTR = "data-md-color-scheme";

function getActiveScheme(): "slate" | "default" {
  return normalizeScheme(document.body?.getAttribute(SCHEME_ATTR));
}

function parseSvgSafe(svgText: string): SVGSVGElement | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    return null;
  }
  const root = doc.documentElement;
  if (root?.tagName.toLowerCase() !== "svg") {
    return null;
  }
  return document.importNode(root, true) as unknown as SVGSVGElement;
}

function renderDiagnosticsPanel(container: HTMLElement, diagnostics: readonly Diagnostic[]): void {
  if (diagnostics.length === 0) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }

  const list = document.createElement("ul");
  list.className = "rack-diagnostics-list";

  for (const diag of diagnostics) {
    const item = document.createElement("li");
    item.className = `rack-diag rack-diag--${diag.severity}`;

    const badge = document.createElement("span");
    badge.className = "rack-diag-badge";
    badge.textContent = diag.severity.toUpperCase();

    const code = document.createElement("code");
    code.className = "rack-diag-code";
    code.textContent = diag.code;

    const msg = document.createElement("span");
    msg.className = "rack-diag-msg";
    const loc =
      diag.line !== undefined
        ? ` (line ${diag.line}${diag.column !== undefined ? `:${diag.column}` : ""})`
        : "";
    msg.textContent = `${diag.message}${loc}`;

    item.append(badge, code, msg);
    list.append(item);
  }

  container.replaceChildren(list);
  container.hidden = false;
}

function mountRackWidget(sourceEl: HTMLElement, yamlSource: string): void {
  let activeView: ViewMode = parseInitialView(sourceEl.getAttribute("data-rack-view"));
  const hiddenLayers = new Set<SvgLayerName>();

  const widget = document.createElement("div");
  widget.className = "rack-widget";
  widget.setAttribute(RENDERED_ATTR, "true");
  widget.setAttribute(SCHEME_ATTR, getActiveScheme());

  const toolbar = document.createElement("div");
  toolbar.className = "rack-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Rack diagram controls");

  const viewGroup = document.createElement("div");
  viewGroup.className = "rack-toolbar-group rack-view-group";

  const layerGroup = document.createElement("div");
  layerGroup.className = "rack-toolbar-group rack-layer-group";

  const schemaBadge = document.createElement("span");
  schemaBadge.className = "rack-schema-badge";
  schemaBadge.hidden = true;

  const stage = document.createElement("div");
  stage.className = "rack-stage";

  const tooltip = document.createElement("div");
  tooltip.className = "rack-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;

  const hideTooltip = (): void => {
    tooltip.hidden = true;
    tooltip.textContent = "";
  };

  const positionTooltip = (clientX: number, clientY: number): void => {
    const rect = stage.getBoundingClientRect();
    const relX = clientX - rect.left + stage.scrollLeft;
    const relY = clientY - rect.top + stage.scrollTop;
    const tipWidth = tooltip.offsetWidth || 160;
    const tipHeight = tooltip.offsetHeight || 28;
    const maxX = Math.max(8, stage.scrollWidth - tipWidth - 8);
    const x = Math.min(Math.max(8, relX + 12), maxX);
    const y = relY - tipHeight - 10 >= 4 ? relY - tipHeight - 10 : relY + 14;
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  };

  const showTooltipForEl = (targetEl: Element, clientX?: number, clientY?: number): void => {
    const text = resolveTooltipText(targetEl.getAttribute("data-tooltip"));
    if (!text) {
      hideTooltip();
      return;
    }
    tooltip.textContent = text;
    tooltip.hidden = false;
    if (clientX !== undefined && clientY !== undefined) {
      positionTooltip(clientX, clientY);
    } else {
      const targetRect = targetEl.getBoundingClientRect();
      positionTooltip(targetRect.left + targetRect.width / 2, targetRect.top);
    }
  };

  let activeFadedKeySig = "";

  const setFadedLabels = (nextKeys: ReadonlySet<string>): void => {
    const nextSig = [...nextKeys].sort().join("|");
    if (activeFadedKeySig === nextSig) {
      return;
    }
    activeFadedKeySig = nextSig;
    const svg = stage.querySelector("svg");
    if (!svg) {
      return;
    }
    applyFadedLabels(svg, nextKeys);
  };

  const resolveKeysForTarget = (target: EventTarget | null): ReadonlySet<string> =>
    resolveFadedLabelKeys(target as Element | null, (el) => stage.contains(el as unknown as Node));

  stage.addEventListener("pointerover", (event) => {
    setFadedLabels(resolveKeysForTarget(event.target));
    const el = (event.target as Element | null)?.closest?.("[data-tooltip]");
    if (el && stage.contains(el)) {
      showTooltipForEl(el, event.clientX, event.clientY);
    }
  });

  stage.addEventListener("pointermove", (event) => {
    if (tooltip.hidden) {
      return;
    }
    const el = (event.target as Element | null)?.closest?.("[data-tooltip]");
    if (el && stage.contains(el)) {
      showTooltipForEl(el, event.clientX, event.clientY);
    } else {
      hideTooltip();
    }
  });

  stage.addEventListener("pointerout", (event) => {
    setFadedLabels(resolveKeysForTarget(event.relatedTarget));
    const related = (event.relatedTarget as Element | null)?.closest?.("[data-tooltip]");
    if (!related || !stage.contains(related)) {
      hideTooltip();
    }
  });

  stage.addEventListener("focusin", (event) => {
    setFadedLabels(resolveKeysForTarget(event.target));
    const el = (event.target as Element | null)?.closest?.("[data-tooltip]");
    if (el && stage.contains(el)) {
      showTooltipForEl(el);
    }
  });

  stage.addEventListener("focusout", (event) => {
    setFadedLabels(resolveKeysForTarget(event.relatedTarget));
    hideTooltip();
  });

  const diagPanel = document.createElement("div");
  diagPanel.className = "rack-diagnostics";
  diagPanel.hidden = true;

  const viewButtons = new Map<ViewMode, HTMLButtonElement>();

  const applyLayerVisibility = (): void => {
    const svg = stage.querySelector("svg");
    if (!svg) {
      return;
    }
    for (const toggle of LAYER_TOGGLES) {
      const group = svg.querySelector(`g[data-layer="${toggle.layer}"]`);
      if (!group) {
        continue;
      }
      if (hiddenLayers.has(toggle.layer)) {
        group.setAttribute("display", "none");
      } else {
        group.removeAttribute("display");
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
  };

  const renderCurrent = (): void => {
    for (const [mode, btn] of viewButtons.entries()) {
      const active = mode === activeView;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }

    const result = renderRack(yamlSource, {
      view: activeView,
      hiddenLayers: [...hiddenLayers],
    });

    if (!result.ok || !result.svg) {
      schemaBadge.hidden = true;
      const errBox = document.createElement("div");
      errBox.className = "rack-error";
      errBox.textContent = "Failed to render rack diagram. See diagnostics below.";
      stage.replaceChildren(errBox);
      renderDiagnosticsPanel(diagPanel, result.diagnostics);
      return;
    }

    if (result.spec?.schemaVersion) {
      schemaBadge.textContent = `DSL v${result.spec.schemaVersion}`;
      schemaBadge.setAttribute("title", `Rack DSL schema version ${result.spec.schemaVersion}`);
      schemaBadge.hidden = false;
    } else {
      schemaBadge.hidden = true;
    }

    const svgNode = parseSvgSafe(result.svg);
    if (!svgNode) {
      const errBox = document.createElement("div");
      errBox.className = "rack-error";
      errBox.textContent = "SVG parser error while mounting diagram.";
      stage.replaceChildren(errBox);
      return;
    }

    stripInteractiveSvgTitles(svgNode);
    stage.replaceChildren(svgNode, tooltip);
    activeFadedKeySig = "";
    hideTooltip();
    applyLayerVisibility();
    renderDiagnosticsPanel(diagPanel, result.diagnostics);
  };

  for (const def of VIEW_MODES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rack-btn rack-view-btn";
    btn.dataset.view = def.mode;
    btn.textContent = def.label;
    btn.addEventListener("click", () => {
      if (activeView !== def.mode) {
        activeView = def.mode;
        renderCurrent();
      }
    });
    viewButtons.set(def.mode, btn);
    viewGroup.append(btn);
  }

  for (const def of LAYER_TOGGLES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rack-btn rack-layer-btn is-active";
    btn.dataset.layerToggle = def.layer;
    btn.setAttribute("aria-pressed", "true");
    btn.style.setProperty("--rack-layer-color", `var(${def.colorVar})`);

    const swatch = document.createElement("span");
    swatch.className = "rack-btn-swatch";
    swatch.setAttribute("aria-hidden", "true");

    const labelSpan = document.createElement("span");
    labelSpan.textContent = def.label;

    btn.append(swatch, labelSpan);
    btn.addEventListener("click", () => {
      if (hiddenLayers.has(def.layer)) {
        hiddenLayers.delete(def.layer);
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");
      } else {
        hiddenLayers.add(def.layer);
        btn.classList.remove("is-active");
        btn.setAttribute("aria-pressed", "false");
      }
      applyLayerVisibility();
    });
    layerGroup.append(btn);
  }

  toolbar.append(viewGroup, layerGroup, schemaBadge);
  widget.append(toolbar, stage, diagPanel);

  // Replace the outer wrapper cleanly so Zensical's copy button never pollutes the widget
  const highlightParent = sourceEl.closest(".highlight");
  const targetToReplace = highlightParent?.contains(sourceEl) ? highlightParent : sourceEl;
  targetToReplace.replaceWith(widget);

  renderCurrent();
}

function findUnrenderedRackBlocks(): HTMLElement[] {
  const candidates = new Set<HTMLElement>();

  // superfences fence_div_format emits <div class="rack">...</div>
  for (const el of document.querySelectorAll<HTMLElement>("div.rack, pre.rack")) {
    if (el.getAttribute(RENDERED_ATTR) !== "true") {
      candidates.add(el);
    }
  }

  // Fallback for standard fenced code blocks: <pre><code class="language-rack">
  for (const code of document.querySelectorAll<HTMLElement>("pre > code.language-rack")) {
    const pre = code.parentElement;
    if (pre && pre.getAttribute(RENDERED_ATTR) !== "true") {
      candidates.add(pre);
    }
  }

  return [...candidates];
}

export function renderAllRackBlocks(): void {
  const blocks = findUnrenderedRackBlocks();
  for (const block of blocks) {
    if (block.getAttribute(RENDERED_ATTR) === "true") {
      continue;
    }
    const codeEl = block.querySelector("code");
    const yamlSource = normalizeYamlText(codeEl ? codeEl.textContent : block.textContent);
    if (yamlSource.length === 0) {
      continue;
    }
    block.setAttribute(RENDERED_ATTR, "true");
    mountRackWidget(block, yamlSource);
  }
}

let themeObserverAttached = false;

function syncAllWidgetSchemes(): void {
  const scheme = getActiveScheme();
  for (const widget of document.querySelectorAll<HTMLElement>(".rack-widget")) {
    widget.setAttribute(SCHEME_ATTR, scheme);
  }
}

function attachThemeObserver(): void {
  if (themeObserverAttached || !document.body) {
    return;
  }
  themeObserverAttached = true;
  const observer = new MutationObserver(() => {
    syncAllWidgetSchemes();
  });
  observer.observe(document.body, {
    attributes: true,
    attributeFilter: [SCHEME_ATTR],
  });
}

const VERSION_PICKER_MOUNTED_ATTR = "data-dsl-version-mounted";
let versionPickerSeq = 0;

export function mountAllDslVersionPickers(): void {
  const containers = document.querySelectorAll<HTMLElement>("[data-dsl-version-picker]");
  for (const container of containers) {
    if (container.getAttribute(VERSION_PICKER_MOUNTED_ATTR) === "true") {
      continue;
    }
    const active = resolveActiveDslVersion(
      window.location.pathname,
      container.getAttribute("data-dsl-version"),
      SUPPORTED_DSL_VERSIONS,
    );
    if (!active) {
      continue;
    }

    const selectId = `rack-dsl-version-select-${versionPickerSeq}`;
    versionPickerSeq += 1;

    const label = document.createElement("label");
    label.className = "rack-dsl-version-label";
    label.setAttribute("for", selectId);
    label.textContent = "DSL Schema";

    const select = document.createElement("select");
    select.id = selectId;
    select.className = "rack-dsl-version-select";
    select.setAttribute("aria-label", "Select Rack DSL schema version");

    for (const entry of SUPPORTED_DSL_VERSIONS) {
      const option = document.createElement("option");
      option.value = entry.version;
      option.textContent = entry.label;
      if (entry.version === active.version) {
        option.selected = true;
      }
      select.append(option);
    }

    select.addEventListener("change", () => {
      const selected = SUPPORTED_DSL_VERSIONS.find((entry) => entry.version === select.value);
      if (!selected || selected.version === active.version) {
        return;
      }
      const targetUrl = resolveDslVersionTarget(
        window.location.pathname,
        active.path,
        selected.path,
      );
      if (targetUrl && targetUrl !== window.location.pathname) {
        window.location.assign(targetUrl);
      }
    });

    container.setAttribute(VERSION_PICKER_MOUNTED_ATTR, "true");
    container.replaceChildren(label, select);
  }
}

function initRackRenderer(): void {
  attachThemeObserver();
  mountAllDslVersionPickers();
  renderAllRackBlocks();
}

if (typeof window !== "undefined") {
  if (window.document$ && typeof window.document$.subscribe === "function") {
    window.document$.subscribe(() => {
      initRackRenderer();
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initRackRenderer, { once: true });
  } else {
    initRackRenderer();
  }
}
