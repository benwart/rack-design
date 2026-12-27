import {
  type Diagnostic,
  parseRackYaml,
  renderRack,
  SUPPORTED_DSL_VERSIONS,
  type SvgLayerName,
  type ViewMode,
} from "@rack-design/core";
import {
  applyFadedLabels,
  applyLayerVisibilityToSvg,
  isValidViewMode,
  LAYER_GROUPS,
  LAYER_TOGGLES,
  normalizeScheme,
  normalizeYamlText,
  parseInitialView,
  renderDiagnosticAdmonitions,
  resolveActiveDslVersion,
  resolveDslVersionTarget,
  resolveFadedLabelKeys,
  resolveTooltipText,
  stripInteractiveSvgTitles,
  VIEW_GROUPS,
  VIEW_MODES,
  type ViewModeDef,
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
  renderDiagnosticAdmonitions<Element>(container, diagnostics, document);
}

function createViewIcon(def: ViewModeDef): HTMLSpanElement {
  const icon = document.createElement("span");
  icon.className = "rack-view-ico";
  icon.setAttribute("aria-hidden", "true");
  icon.style.gridTemplateColumns = `repeat(${def.cols}, 1fr)`;
  for (let i = 0; i < def.panes; i += 1) {
    icon.append(document.createElement("span"));
  }
  return icon;
}

function mountRackWidget(sourceEl: HTMLElement, yamlSource: string): void {
  const explicitViewAttr = sourceEl.getAttribute("data-rack-view");
  const specDefaultView = isValidViewMode(explicitViewAttr)
    ? undefined
    : parseRackYaml(yamlSource).spec?.view;
  let activeView: ViewMode = parseInitialView(explicitViewAttr, specDefaultView);
  const hiddenLayers = new Set<SvgLayerName>();
  let openPopover: "view" | "layers" | null = null;

  const widget = document.createElement("div");
  widget.className = "rack-widget";
  widget.setAttribute(RENDERED_ATTR, "true");
  widget.setAttribute(SCHEME_ATTR, getActiveScheme());

  const toolbar = document.createElement("div");
  toolbar.className = "rack-toolbar";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Rack diagram controls");

  const viewPopover = document.createElement("div");
  viewPopover.className = "rack-popover";

  const viewTrigger = document.createElement("button");
  viewTrigger.type = "button";
  viewTrigger.className = "rack-btn rack-dropdown-btn";
  viewTrigger.dataset.toolbarTrigger = "view";
  viewTrigger.setAttribute("aria-haspopup", "menu");
  viewTrigger.setAttribute("aria-expanded", "false");

  const viewMenu = document.createElement("div");
  viewMenu.className = "rack-popover-menu rack-view-menu";
  viewMenu.setAttribute("role", "menu");
  viewMenu.setAttribute("aria-label", "Select rack view");
  viewMenu.hidden = true;

  viewPopover.append(viewTrigger, viewMenu);

  const layerPopover = document.createElement("div");
  layerPopover.className = "rack-popover";

  const layerTrigger = document.createElement("button");
  layerTrigger.type = "button";
  layerTrigger.className = "rack-btn rack-dropdown-btn";
  layerTrigger.dataset.toolbarTrigger = "layers";
  layerTrigger.setAttribute("aria-haspopup", "menu");
  layerTrigger.setAttribute("aria-expanded", "false");

  const layerMenu = document.createElement("div");
  layerMenu.className = "rack-popover-menu rack-layer-menu";
  layerMenu.setAttribute("role", "menu");
  layerMenu.setAttribute("aria-label", "Toggle diagram layers");
  layerMenu.hidden = true;

  layerPopover.append(layerTrigger, layerMenu);

  const exceptionChips = document.createElement("div");
  exceptionChips.className = "rack-exception-chips";
  exceptionChips.hidden = true;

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
  const layerButtons = new Map<SvgLayerName, HTMLButtonElement>();

  const setOpenPopover = (next: "view" | "layers" | null): void => {
    openPopover = next;
    const viewOpen = openPopover === "view";
    const layerOpen = openPopover === "layers";
    viewMenu.hidden = !viewOpen;
    viewTrigger.classList.toggle("is-active", viewOpen);
    viewTrigger.setAttribute("aria-expanded", String(viewOpen));
    layerMenu.hidden = !layerOpen;
    layerTrigger.classList.toggle("is-active", layerOpen);
    layerTrigger.setAttribute("aria-expanded", String(layerOpen));
  };

  const syncViewTrigger = (): void => {
    const activeDef = VIEW_MODES.find((entry) => entry.mode === activeView) ?? VIEW_MODES[0];
    if (!activeDef) {
      return;
    }
    const labelSpan = document.createElement("span");
    labelSpan.textContent = activeDef.label;
    const caret = document.createElement("span");
    caret.className = "rack-caret";
    caret.setAttribute("aria-hidden", "true");
    caret.textContent = "\u25be";
    viewTrigger.replaceChildren(createViewIcon(activeDef), labelSpan, caret);
  };

  const applyLayerVisibility = (): void => {
    const svg = stage.querySelector("svg");
    if (!svg) {
      return;
    }
    applyLayerVisibilityToSvg(svg, hiddenLayers);
  };

  const syncLayerUi = (): void => {
    const hiddenCount = hiddenLayers.size;
    const labelSpan = document.createElement("span");
    labelSpan.textContent = hiddenCount > 0 ? `Layers (${hiddenCount} off)` : "Layers";
    const caret = document.createElement("span");
    caret.className = "rack-caret";
    caret.setAttribute("aria-hidden", "true");
    caret.textContent = "\u25be";
    layerTrigger.replaceChildren(labelSpan, caret);

    for (const [layer, btn] of layerButtons.entries()) {
      const visible = !hiddenLayers.has(layer);
      btn.classList.toggle("is-off", !visible);
      btn.setAttribute("aria-checked", String(visible));
    }

    if (hiddenCount === 0) {
      exceptionChips.replaceChildren();
      exceptionChips.hidden = true;
      return;
    }

    const chipNodes: HTMLElement[] = [];
    for (const def of LAYER_TOGGLES) {
      if (!hiddenLayers.has(def.layer)) {
        continue;
      }
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "rack-exception-chip";
      chip.dataset.layerException = def.layer;
      chip.setAttribute("aria-label", `Restore ${def.label} layer`);
      chip.setAttribute("title", `Click to show ${def.label}`);
      chip.style.setProperty("--rack-layer-color", `var(${def.colorVar})`);

      const dot = document.createElement("span");
      dot.className = "rack-layer-dot";
      dot.setAttribute("aria-hidden", "true");

      const text = document.createElement("span");
      text.className = "rack-exception-label";
      text.textContent = def.label;

      const close = document.createElement("span");
      close.className = "rack-exception-close";
      close.setAttribute("aria-hidden", "true");
      close.textContent = "\u00d7";

      chip.append(dot, text, close);
      chip.addEventListener("click", () => {
        hiddenLayers.delete(def.layer);
        syncLayerUi();
        applyLayerVisibility();
      });
      chipNodes.push(chip);
    }

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "rack-btn-ghost";
    resetBtn.dataset.layerReset = "true";
    resetBtn.textContent = "Reset";
    resetBtn.addEventListener("click", () => {
      hiddenLayers.clear();
      syncLayerUi();
      applyLayerVisibility();
    });
    chipNodes.push(resetBtn);

    exceptionChips.replaceChildren(...chipNodes);
    exceptionChips.hidden = false;
  };

  const renderCurrent = (): void => {
    syncViewTrigger();
    for (const [mode, btn] of viewButtons.entries()) {
      const active = mode === activeView;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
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

  viewTrigger.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpenPopover(openPopover === "view" ? null : "view");
  });

  layerTrigger.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpenPopover(openPopover === "layers" ? null : "layers");
  });

  for (const group of VIEW_GROUPS) {
    const heading = document.createElement("div");
    heading.className = "rack-menu-section";
    heading.textContent = group.label;
    viewMenu.append(heading);

    const grid = document.createElement("div");
    grid.className = "rack-view-grid";
    for (const def of VIEW_MODES.filter((entry) => entry.group === group.id)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rack-view-option";
      btn.dataset.view = def.mode;
      btn.setAttribute("role", "menuitemradio");
      btn.setAttribute("aria-checked", String(def.mode === activeView));

      const labelSpan = document.createElement("span");
      labelSpan.textContent = def.label;
      btn.append(createViewIcon(def), labelSpan);
      btn.addEventListener("click", () => {
        setOpenPopover(null);
        if (activeView !== def.mode) {
          activeView = def.mode;
          renderCurrent();
        }
      });
      viewButtons.set(def.mode, btn);
      grid.append(btn);
    }
    viewMenu.append(grid);
  }

  for (const group of LAYER_GROUPS) {
    const heading = document.createElement("div");
    heading.className = "rack-menu-section";
    heading.textContent = group.label;
    layerMenu.append(heading);

    const grid = document.createElement("div");
    grid.className = "rack-layer-grid";
    for (const def of LAYER_TOGGLES.filter((entry) => entry.group === group.id)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rack-layer-option";
      btn.dataset.layerToggle = def.layer;
      btn.setAttribute("role", "menuitemcheckbox");
      btn.setAttribute("aria-checked", "true");
      btn.style.setProperty("--rack-layer-color", `var(${def.colorVar})`);

      const chk = document.createElement("span");
      chk.className = "rack-chk-box";
      chk.setAttribute("aria-hidden", "true");

      const dot = document.createElement("span");
      dot.className = "rack-layer-dot";
      dot.setAttribute("aria-hidden", "true");

      const labelSpan = document.createElement("span");
      labelSpan.textContent = def.label;

      btn.append(chk, dot, labelSpan);
      btn.addEventListener("click", () => {
        if (hiddenLayers.has(def.layer)) {
          hiddenLayers.delete(def.layer);
        } else {
          hiddenLayers.add(def.layer);
        }
        syncLayerUi();
        applyLayerVisibility();
      });
      layerButtons.set(def.layer, btn);
      grid.append(btn);
    }
    layerMenu.append(grid);
  }

  const layerFooter = document.createElement("div");
  layerFooter.className = "rack-popover-footer";

  const showAllBtn = document.createElement("button");
  showAllBtn.type = "button";
  showAllBtn.className = "rack-btn-ghost";
  showAllBtn.textContent = "Show all";
  showAllBtn.addEventListener("click", () => {
    hiddenLayers.clear();
    syncLayerUi();
    applyLayerVisibility();
  });

  const doneBtn = document.createElement("button");
  doneBtn.type = "button";
  doneBtn.className = "rack-btn-ghost";
  doneBtn.textContent = "Done";
  doneBtn.addEventListener("click", () => {
    setOpenPopover(null);
  });

  layerFooter.append(showAllBtn, doneBtn);
  layerMenu.append(layerFooter);

  const onDocumentClick = (event: MouseEvent): void => {
    if (!widget.isConnected) {
      document.removeEventListener("click", onDocumentClick);
      return;
    }
    if (openPopover === null) {
      return;
    }
    const target = event.target as Node | null;
    if (target && (viewPopover.contains(target) || layerPopover.contains(target))) {
      return;
    }
    setOpenPopover(null);
  };
  document.addEventListener("click", onDocumentClick);

  widget.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && openPopover !== null) {
      const triggerToFocus = openPopover === "view" ? viewTrigger : layerTrigger;
      setOpenPopover(null);
      triggerToFocus.focus();
    }
  });

  syncLayerUi();
  toolbar.append(viewPopover, layerPopover, exceptionChips, schemaBadge);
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
