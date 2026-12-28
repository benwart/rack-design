import {
  type CableCategory,
  type ExitDirection,
  getPortStandard,
  type PortConnector,
  type PortCoord,
  type PortRotationDeg,
  type ViewFace,
} from "@rack-design/core";
import {
  buildPortOverlay,
  formatConnectorStandardHint,
  formatOverlayJson,
  formatOverlayYaml,
  type NormalizedPoint,
  type NumberingMode,
  stampPortGrid,
} from "./annotator-core.js";

interface ZensicalObservable {
  subscribe(callback: () => void): void;
}

declare global {
  interface Window {
    document$?: ZensicalObservable;
  }
}

const MOUNTED_ATTR = "data-annotator-mounted";

export const CONNECTORS: readonly PortConnector[] = [
  "rj45",
  "sfp+",
  "sfp",
  "sfp28",
  "qsfp",
  "qsfp+",
  "qsfp28",
  "qsfp-dd",
  "lc",
  "sc",
  "hdmi",
  "displayport",
  "smpte-311m",
  "opticalcon",
  "vga",
  "usb-a",
  "usb-c",
  "sata",
  "mini-sas",
  "xlr-3",
  "xlr-4",
  "xlr-5",
  "trs",
  "trs-3-5",
  "ts",
  "rca",
  "speakon",
  "db25",
  "phoenix",
  "ethercon",
  "powercon-20a",
  "powercon-true1",
  "c8",
  "c13",
  "c14",
  "c19",
  "c20",
  "nema-5-15",
  "nema-5-20",
  "nema-l5-30",
  "usp-rps",
  "dc-barrel",
  "dc-terminal",
  "sma",
  "bnc",
  "micro-bnc",
  "din-1-0-2-3",
  "db9",
  "console",
  "other",
];

export const CATEGORIES: readonly CableCategory[] = ["data", "power", "video", "audio", "lighting"];
export const ROTATIONS: readonly PortRotationDeg[] = [0, 90, 180, 270];
const FACES: readonly ViewFace[] = ["front", "rear"];
const EXIT_DIRS: readonly ExitDirection[] = ["out", "up", "down", "left", "right"];

function createLabeledField(labelText: string, control: HTMLElement): HTMLLabelElement {
  const label = document.createElement("label");
  label.className = "rack-annotator-field";
  const span = document.createElement("span");
  span.textContent = labelText;
  label.append(span, control);
  return label;
}

function createSelect<T extends string>(options: readonly T[], initial: T): HTMLSelectElement {
  const select = document.createElement("select");
  for (const opt of options) {
    const el = document.createElement("option");
    el.value = opt;
    el.textContent = opt;
    if (opt === initial) {
      el.selected = true;
    }
    select.append(el);
  }
  return select;
}

function createNumberInput(initial: number, min: number, max: number): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "number";
  input.value = String(initial);
  input.min = String(min);
  input.max = String(max);
  return input;
}

function mountAnnotator(root: HTMLElement): void {
  root.setAttribute(MOUNTED_ATTR, "true");

  let activeObjectUrl: string | null = null;
  let firstPoint: NormalizedPoint | null = null;
  let stampedPorts: PortCoord[] = [];
  let outputFormat: "yaml" | "json" = "yaml";

  const revokeImageUrl = (): void => {
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
  };

  window.addEventListener("pagehide", revokeImageUrl);
  window.addEventListener("beforeunload", revokeImageUrl);

  const wrapper = document.createElement("div");
  wrapper.className = "rack-annotator";

  // Controls bar
  const controls = document.createElement("div");
  controls.className = "rack-annotator-controls";

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/png,image/jpeg,image/webp";

  const slugInput = document.createElement("input");
  slugInput.type = "text";
  slugInput.value = "my-switch-24p";
  slugInput.maxLength = 64;

  const uHeightInput = createNumberInput(1, 1, 12);
  const rowsInput = createNumberInput(2, 1, 8);
  const colsInput = createNumberInput(12, 1, 64);

  const prefixInput = document.createElement("input");
  prefixInput.type = "text";
  prefixInput.value = "eth";
  prefixInput.maxLength = 16;

  const startIndexInput = createNumberInput(1, 0, 512);
  const numberingSelect = createSelect<NumberingMode>(["odd-even", "sequential"], "odd-even");
  const faceSelect = createSelect<ViewFace>(FACES, "front");
  const connectorSelect = document.createElement("select");
  for (const conn of CONNECTORS) {
    const spec = getPortStandard(conn);
    const opt = document.createElement("option");
    opt.value = conn;
    opt.textContent = `${conn} (${spec.widthMm}\u00d7${spec.heightMm} mm)`;
    if (conn === "rj45") {
      opt.selected = true;
    }
    connectorSelect.append(opt);
  }
  const rotationSelect = document.createElement("select");
  for (const deg of ROTATIONS) {
    const opt = document.createElement("option");
    opt.value = String(deg);
    opt.textContent = `${deg}\u00b0`;
    if (deg === 0) {
      opt.selected = true;
    }
    rotationSelect.append(opt);
  }
  const categorySelect = createSelect<CableCategory>(CATEGORIES, "data");
  const exitSelect = createSelect<ExitDirection>(EXIT_DIRS, "out");

  controls.append(
    createLabeledField("Local Image (PNG/JPEG/WebP)", fileInput),
    createLabeledField("Device Slug", slugInput),
    createLabeledField("U Height", uHeightInput),
    createLabeledField("Rows", rowsInput),
    createLabeledField("Cols", colsInput),
    createLabeledField("Prefix", prefixInput),
    createLabeledField("Start #", startIndexInput),
    createLabeledField("Numbering", numberingSelect),
    createLabeledField("Face", faceSelect),
    createLabeledField("Connector", connectorSelect),
    createLabeledField("Rotation", rotationSelect),
    createLabeledField("Category", categorySelect),
    createLabeledField("Exit Dir", exitSelect),
  );

  // Status + action buttons
  const actionRow = document.createElement("div");
  actionRow.className = "rack-annotator-actions";

  const statusText = document.createElement("span");
  statusText.className = "rack-annotator-status";
  statusText.textContent =
    "Click two points on the canvas (first port center, then last port center) to stamp a port array.";

  const dimsHint = document.createElement("span");
  dimsHint.className = "rack-annotator-dims";
  const updateDimsHint = (): void => {
    const conn = connectorSelect.value as PortConnector;
    const rot = Number(rotationSelect.value) as PortRotationDeg;
    dimsHint.textContent = `Standard size: ${formatConnectorStandardHint(conn, rot)}`;
  };
  updateDimsHint();
  connectorSelect.addEventListener("change", updateDimsHint);
  rotationSelect.addEventListener("change", updateDimsHint);

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "rack-btn";
  clearBtn.textContent = "Clear Ports";

  const yamlBtn = document.createElement("button");
  yamlBtn.type = "button";
  yamlBtn.className = "rack-btn is-active";
  yamlBtn.textContent = "YAML";

  const jsonBtn = document.createElement("button");
  jsonBtn.type = "button";
  jsonBtn.className = "rack-btn";
  jsonBtn.textContent = "JSON";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "rack-btn";
  copyBtn.textContent = "Copy Overlay";

  const downloadBtn = document.createElement("button");
  downloadBtn.type = "button";
  downloadBtn.className = "rack-btn";
  downloadBtn.textContent = "Download";

  actionRow.append(statusText, dimsHint, clearBtn, yamlBtn, jsonBtn, copyBtn, downloadBtn);

  // Interactive canvas area
  const canvasBox = document.createElement("div");
  canvasBox.className = "rack-annotator-canvas";
  canvasBox.setAttribute("role", "button");
  canvasBox.setAttribute("tabindex", "0");
  canvasBox.setAttribute("aria-label", "Device faceplate stamping canvas");

  const imgEl = document.createElement("img");
  imgEl.className = "rack-annotator-img";
  imgEl.alt = "Loaded device faceplate";
  imgEl.hidden = true;

  const placeholder = document.createElement("div");
  placeholder.className = "rack-annotator-placeholder";
  placeholder.textContent =
    "19-inch Faceplate Canvas (load a local photo above, or click directly here to stamp ports)";

  const markersLayer = document.createElement("div");
  markersLayer.className = "rack-annotator-markers";

  canvasBox.append(placeholder, imgEl, markersLayer);

  // Output area
  const outputPre = document.createElement("pre");
  outputPre.className = "rack-annotator-output";
  const outputCode = document.createElement("code");
  outputPre.append(outputCode);

  const renderOutput = (): void => {
    const overlay = buildPortOverlay(
      slugInput.value,
      Number(uHeightInput.value) || 1,
      stampedPorts,
    );
    outputCode.textContent =
      outputFormat === "yaml" ? formatOverlayYaml(overlay) : formatOverlayJson(overlay);
  };

  const renderMarkers = (): void => {
    const nodes: HTMLElement[] = [];

    if (firstPoint) {
      const anchor = document.createElement("span");
      anchor.className = "rack-annotator-dot rack-annotator-dot--pending";
      anchor.style.left = `${firstPoint.nx * 100}%`;
      anchor.style.top = `${firstPoint.ny * 100}%`;
      anchor.title = "First port anchor";
      nodes.push(anchor);
    }

    for (const p of stampedPorts) {
      const dot = document.createElement("span");
      dot.className = "rack-annotator-dot";
      dot.style.left = `${(p.nx ?? 0) * 100}%`;
      dot.style.top = `${(p.ny ?? 0) * 100}%`;
      dot.title = p.portId;
      nodes.push(dot);
    }

    markersLayer.replaceChildren(...nodes);
  };

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) {
      return;
    }
    revokeImageUrl();
    activeObjectUrl = URL.createObjectURL(file);
    imgEl.src = activeObjectUrl;
    imgEl.hidden = false;
    placeholder.hidden = true;
    statusText.textContent = `Loaded ${file.name} locally (never uploaded). Click first & last port.`;
  });

  canvasBox.addEventListener("click", (event) => {
    const rect = canvasBox.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const point: NormalizedPoint = {
      nx: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      ny: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };

    if (!firstPoint) {
      firstPoint = point;
      statusText.textContent = "First port set. Now click the last port center to stamp the array.";
      renderMarkers();
      return;
    }

    const batch = stampPortGrid({
      first: firstPoint,
      last: point,
      rows: Number(rowsInput.value) || 1,
      cols: Number(colsInput.value) || 1,
      uHeight: Number(uHeightInput.value) || 1,
      prefix: prefixInput.value,
      startIndex: Number(startIndexInput.value) || 1,
      numbering: numberingSelect.value as NumberingMode,
      face: faceSelect.value as ViewFace,
      connector: connectorSelect.value as PortConnector,
      category: categorySelect.value as CableCategory,
      exitDir: exitSelect.value as ExitDirection,
      rotationDeg: Number(rotationSelect.value) as PortRotationDeg,
    });

    stampedPorts = [...stampedPorts, ...batch];
    firstPoint = null;
    statusText.textContent = `Stamped ${batch.length} ports (${stampedPorts.length} total).`;
    renderMarkers();
    renderOutput();
  });

  clearBtn.addEventListener("click", () => {
    firstPoint = null;
    stampedPorts = [];
    statusText.textContent = "Cleared all stamped ports.";
    renderMarkers();
    renderOutput();
  });

  yamlBtn.addEventListener("click", () => {
    outputFormat = "yaml";
    yamlBtn.classList.add("is-active");
    jsonBtn.classList.remove("is-active");
    renderOutput();
  });

  jsonBtn.addEventListener("click", () => {
    outputFormat = "json";
    jsonBtn.classList.add("is-active");
    yamlBtn.classList.remove("is-active");
    renderOutput();
  });

  copyBtn.addEventListener("click", async () => {
    const text = outputCode.textContent ?? "";
    try {
      await navigator.clipboard.writeText(text);
      statusText.textContent = `Copied ${outputFormat.toUpperCase()} overlay to clipboard.`;
    } catch {
      statusText.textContent = "Clipboard unavailable; select and copy the text below.";
    }
  });

  downloadBtn.addEventListener("click", () => {
    const overlay = buildPortOverlay(
      slugInput.value,
      Number(uHeightInput.value) || 1,
      stampedPorts,
    );
    const content =
      outputFormat === "yaml" ? formatOverlayYaml(overlay) : formatOverlayJson(overlay);
    const mime =
      outputFormat === "yaml" ? "text/yaml;charset=utf-8" : "application/json;charset=utf-8";
    const ext = outputFormat === "yaml" ? "yaml" : "json";
    const blobUrl = URL.createObjectURL(new Blob([content], { type: mime }));
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = `${overlay.slug}.overlay.${ext}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  });

  slugInput.addEventListener("input", renderOutput);
  uHeightInput.addEventListener("input", renderOutput);

  wrapper.append(controls, actionRow, canvasBox, outputPre);
  root.replaceChildren(wrapper);
  renderOutput();
}

export function initAnnotator(): void {
  const root = document.getElementById("rack-annotator-root");
  if (!root || root.getAttribute(MOUNTED_ATTR) === "true") {
    return;
  }
  mountAnnotator(root);
}

if (typeof window !== "undefined") {
  if (window.document$ && typeof window.document$.subscribe === "function") {
    window.document$.subscribe(() => {
      initAnnotator();
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAnnotator, { once: true });
  } else {
    initAnnotator();
  }
}
