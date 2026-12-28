import {
  type CableCategory,
  type ExitDirection,
  getPortEffectiveDimensions,
  getPortStandard,
  PANEL_WIDTH_MM,
  type PortConnector,
  type PortCoord,
  type PortOverlay,
  type PortRotationDeg,
  U_HEIGHT_MM,
  type ViewFace,
} from "@rack-design/core";

export type NumberingMode = "sequential" | "odd-even";

export interface NormalizedPoint {
  readonly nx: number;
  readonly ny: number;
}

export interface StampGridInput {
  readonly first: NormalizedPoint;
  readonly last: NormalizedPoint;
  readonly rows: number;
  readonly cols: number;
  readonly uHeight: number;
  readonly prefix: string;
  readonly startIndex: number;
  readonly numbering: NumberingMode;
  readonly face: ViewFace;
  readonly connector: PortConnector;
  readonly category: CableCategory;
  readonly exitDir: ExitDirection;
  readonly rotationDeg?: PortRotationDeg;
}

const VALID_ROTATIONS = new Set<number>([0, 90, 180, 270]);

function normalizeRotationDeg(rotationDeg?: PortRotationDeg): PortRotationDeg {
  if (rotationDeg !== undefined && VALID_ROTATIONS.has(rotationDeg)) {
    return rotationDeg;
  }
  return 0;
}

export function formatConnectorStandardHint(
  connector: PortConnector,
  rotationDeg: PortRotationDeg = 0,
): string {
  const spec = getPortStandard(connector);
  const rot = normalizeRotationDeg(rotationDeg);
  const dims = getPortEffectiveDimensions(connector, rot);
  const rotSuffix = rot !== 0 ? ` @ ${rot}\u00b0` : "";
  return `${dims.widthMm} \u00d7 ${dims.heightMm} mm${rotSuffix} (${spec.standard})`;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function sanitizePrefix(prefix: string): string {
  const cleaned = prefix.replace(/[^a-zA-Z0-9_-]/g, "");
  return cleaned.length > 0 ? cleaned : "p";
}

export function sanitizeSlug(slug: string): string {
  const cleaned = slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.length > 0 ? cleaned.slice(0, 64) : "custom-device";
}

export function stampPortGrid(input: StampGridInput): PortCoord[] {
  const rows = Math.max(1, Math.min(8, Math.floor(input.rows)));
  const cols = Math.max(1, Math.min(64, Math.floor(input.cols)));
  const uHeight = Math.max(1, Math.min(48, Math.floor(input.uHeight)));
  const startIndex = Math.max(0, Math.floor(input.startIndex));
  const prefix = sanitizePrefix(input.prefix);
  const rotationDeg = normalizeRotationDeg(input.rotationDeg);

  const x0 = clamp01(input.first.nx);
  const y0 = clamp01(input.first.ny);
  const x1 = clamp01(input.last.nx);
  const y1 = clamp01(input.last.ny);

  const panelHeightMm = uHeight * U_HEIGHT_MM;
  const ports: PortCoord[] = [];

  for (let r = 0; r < rows; r++) {
    const ty = rows === 1 ? 0 : r / (rows - 1);
    const ny = round(y0 + (y1 - y0) * ty, 4);
    const dyMm = round(ny * panelHeightMm, 2);

    for (let c = 0; c < cols; c++) {
      const tx = cols === 1 ? 0 : c / (cols - 1);
      const nx = round(x0 + (x1 - x0) * tx, 4);
      const dxMm = round(nx * PANEL_WIDTH_MM, 2);

      const portNum =
        input.numbering === "odd-even" && rows >= 2
          ? startIndex + c * rows + r
          : startIndex + r * cols + c;

      ports.push({
        portId: `${prefix}${portNum}`,
        face: input.face,
        connector: input.connector,
        category: input.category,
        dxMm,
        dyMm,
        nx,
        ny,
        exitDir: input.exitDir,
        ...(rotationDeg !== 0 ? { rotationDeg } : {}),
      });
    }
  }

  return ports;
}

export function buildPortOverlay(
  slug: string,
  uHeight: number,
  ports: readonly PortCoord[],
): PortOverlay {
  return {
    slug: sanitizeSlug(slug),
    uHeight: Math.max(1, Math.min(48, Math.floor(uHeight))),
    ports,
  };
}

export function formatOverlayYaml(overlay: PortOverlay): string {
  const lines: string[] = [`slug: ${overlay.slug}`, `uHeight: ${overlay.uHeight}`, "ports:"];

  for (const p of overlay.ports) {
    lines.push(`  - portId: ${p.portId}`);
    lines.push(`    face: ${p.face}`);
    if (p.connector) {
      lines.push(`    connector: ${p.connector}`);
    }
    if (p.category) {
      lines.push(`    category: ${p.category}`);
    }
    if (p.dxMm !== undefined) {
      lines.push(`    dxMm: ${p.dxMm}`);
    }
    if (p.dyMm !== undefined) {
      lines.push(`    dyMm: ${p.dyMm}`);
    }
    if (p.nx !== undefined) {
      lines.push(`    nx: ${p.nx}`);
    }
    if (p.ny !== undefined) {
      lines.push(`    ny: ${p.ny}`);
    }
    if (p.exitDir) {
      lines.push(`    exitDir: ${p.exitDir}`);
    }
    if (p.rotationDeg !== undefined && p.rotationDeg !== 0) {
      lines.push(`    rotationDeg: ${p.rotationDeg}`);
    }
  }

  return `${lines.join("\n")}\n`;
}

export function formatOverlayJson(overlay: PortOverlay): string {
  return `${JSON.stringify(overlay, null, 2)}\n`;
}
