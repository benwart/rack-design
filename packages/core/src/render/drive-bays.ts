import { getPortEffectiveDimensions } from "../port-standards.js";
import type {
  DriveBayArraySpec,
  DriveBayFormFactor,
  DriveBayOrientation,
  DriveBaySlotSpec,
  DriveInterface,
  DriveMediaType,
  ResolvedPort,
  StorageDriveSpec,
  ViewFace,
} from "../types.js";
import { fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

const MEDIA_LABELS: Readonly<Record<DriveMediaType, string>> = {
  hdd: "HDD",
  ssd: "SSD",
  nvme: "NVMe",
  sas: "SAS",
  sata: "SATA",
  empty: "Empty",
};

const VERTICAL_PADDING_MM = 2;
const SIDE_PADDING_MM = 4;
const PORT_MARGIN_MM = 4;

interface PhysicalBaySize {
  readonly widthMm: number;
  readonly heightMm: number;
}

export function formatFormFactor(ff: DriveBayFormFactor): string {
  return ff === "m.2" ? "M.2" : `${ff}"`;
}

function physicalBaySize(
  formFactor: DriveBayFormFactor,
  orientation: DriveBayOrientation,
): PhysicalBaySize {
  if (formFactor === "m.2") {
    return orientation === "vertical"
      ? { widthMm: 10, heightMm: 32 }
      : { widthMm: 32, heightMm: 10 };
  }
  if (formFactor === "2.5") {
    return orientation === "vertical"
      ? { widthMm: 18, heightMm: 74 }
      : { widthMm: 74, heightMm: 18 };
  }
  return orientation === "vertical"
    ? { widthMm: 27, heightMm: 105 }
    : { widthMm: 105, heightMm: 27 };
}

export interface DriveBayGrid {
  readonly rows: number;
  readonly cols: number;
  readonly orientation: DriveBayOrientation;
}

export function formatDriveMediaLabel(media: DriveMediaType): string {
  return MEDIA_LABELS[media];
}

export function formatDriveBayTooltip(params: {
  readonly deviceLabel: string;
  readonly bay: number;
  readonly formFactor: DriveBayFormFactor;
  readonly face: ViewFace;
  readonly populated: boolean;
  readonly media?: DriveMediaType;
  readonly capacity?: string;
  readonly slotLabel?: string;
  readonly driveSlug?: string;
  readonly driveName?: string;
  readonly driveInterface?: DriveInterface;
  readonly speedGbps?: number;
  readonly pcieGen?: number;
  readonly pcieLanes?: number;
  readonly adapter?: string;
  readonly supportedInterfaces?: readonly DriveInterface[];
  readonly acceptedFormFactors?: readonly DriveBayFormFactor[];
  readonly hotSwap?: boolean;
}): string {
  const bayHead = params.slotLabel ? `Bay ${params.bay}: ${params.slotLabel}` : `Bay ${params.bay}`;
  const hotSwapHint = params.hotSwap ? ", hot-swap" : "";
  if (!params.populated || params.media === "empty") {
    const ffLabel =
      params.acceptedFormFactors && params.acceptedFormFactors.length > 0
        ? params.acceptedFormFactors.map(formatFormFactor).join("/")
        : formatFormFactor(params.formFactor);
    const ifaceHint =
      params.supportedInterfaces && params.supportedInterfaces.length > 0
        ? `, ${params.supportedInterfaces.map((i) => i.toUpperCase()).join("/")}`
        : "";
    return `${params.deviceLabel} \u2014 ${bayHead} (${ffLabel} Empty${ifaceHint}${hotSwapHint}, ${params.face})`;
  }
  const mediaText = params.media ? formatDriveMediaLabel(params.media) : "Drive";
  const specText = params.capacity ? `${mediaText} \u2013 ${params.capacity}` : mediaText;
  const ffLabel = formatFormFactor(params.formFactor);
  const parts: string[] = [
    `${params.deviceLabel} \u2014 ${bayHead} (${ffLabel} ${specText}${hotSwapHint}, ${params.face})`,
  ];
  const driveDesc = params.driveName ?? params.driveSlug;
  if (driveDesc) {
    parts.push(driveDesc);
  }
  const busSpecs: string[] = [];
  if (params.driveInterface) {
    busSpecs.push(params.driveInterface.toUpperCase());
  }
  if (params.speedGbps !== undefined) {
    busSpecs.push(`${params.speedGbps} Gbps`);
  }
  if (params.pcieGen !== undefined || params.pcieLanes !== undefined) {
    const gen = params.pcieGen !== undefined ? `Gen${params.pcieGen}` : "";
    const lanes = params.pcieLanes !== undefined ? `x${params.pcieLanes}` : "";
    busSpecs.push(`PCIe ${[gen, lanes].filter(Boolean).join(" ")}`);
  }
  if (busSpecs.length > 0) {
    parts.push(busSpecs.join(", "));
  }
  if (params.adapter) {
    parts.push(`Adapter: ${params.adapter}`);
  }
  return parts.join(" \u2022 ");
}

export function resolveDriveBayGrid(spec: DriveBayArraySpec, uHeight: number): DriveBayGrid {
  const orientation: DriveBayOrientation =
    spec.orientation ??
    (spec.formFactor === "2.5" && uHeight >= 2 && spec.count >= 12 ? "vertical" : "horizontal");

  if (spec.rows !== undefined && spec.cols !== undefined) {
    return { rows: spec.rows, cols: spec.cols, orientation };
  }
  if (spec.rows !== undefined) {
    return { rows: spec.rows, cols: Math.ceil(spec.count / spec.rows), orientation };
  }
  if (spec.cols !== undefined) {
    return { rows: Math.ceil(spec.count / spec.cols), cols: spec.cols, orientation };
  }

  if (orientation === "vertical") {
    const uPerRow = spec.formFactor === "3.5" ? 3 : spec.formFactor === "m.2" ? 1 : 2;
    const rows = Math.max(1, Math.floor(uHeight / uPerRow));
    return { rows, cols: Math.ceil(spec.count / rows), orientation };
  }

  if (spec.formFactor === "m.2" || spec.formFactor === "3.5") {
    const cols = Math.min(spec.count, 4);
    return { rows: Math.ceil(spec.count / cols), cols, orientation };
  }

  // Horizontal 2.5" SFF: max 5 columns across a 19" rack so front ports fit to one side
  const maxCols = 5;
  const rows = Math.ceil(spec.count / maxCols);
  const cols = Math.min(maxCols, Math.ceil(spec.count / rows));
  return { rows, cols, orientation };
}

interface Interval {
  readonly start: number;
  readonly end: number;
}

/**
 * Computes the widest contiguous horizontal span inside [minX, maxX] that does not
 * collide with any rendered port on the same face inside the bay vertical band.
 */
export function findFreeHorizontalSpan(
  minX: number,
  maxX: number,
  bayTopY: number,
  bayBottomY: number,
  ports: readonly ResolvedPort[],
): Interval {
  const blocked: Interval[] = [];
  for (const port of ports) {
    const dims = getPortEffectiveDimensions(port.connector ?? "rj45", port.rotationDeg ?? 0);
    const pTop = port.yMm - dims.heightMm / 2 - 2;
    const pBot = port.yMm + dims.heightMm / 2 + 2;
    if (pBot < bayTopY || pTop > bayBottomY) {
      continue;
    }
    const pLeft = Math.max(minX, port.xMm - dims.widthMm / 2 - PORT_MARGIN_MM);
    const pRight = Math.min(maxX, port.xMm + dims.widthMm / 2 + PORT_MARGIN_MM);
    if (pRight > pLeft) {
      blocked.push({ start: pLeft, end: pRight });
    }
  }

  if (blocked.length === 0) {
    return { start: minX, end: maxX };
  }

  blocked.sort((a, b) => a.start - b.start);
  const merged: Interval[] = [];
  for (const b of blocked) {
    const prev = merged[merged.length - 1];
    if (prev && b.start <= prev.end) {
      merged[merged.length - 1] = { start: prev.start, end: Math.max(prev.end, b.end) };
    } else {
      merged.push(b);
    }
  }

  const free: Interval[] = [];
  let cursor = minX;
  for (const b of merged) {
    if (b.start > cursor) {
      free.push({ start: cursor, end: b.start });
    }
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < maxX) {
    free.push({ start: cursor, end: maxX });
  }

  let best: Interval = { start: minX, end: minX };
  for (const span of free) {
    if (span.end - span.start > best.end - best.start) {
      best = span;
    }
  }
  return best;
}

function renderHorizontalBayBody(
  x: number,
  y: number,
  w: number,
  h: number,
  populated: boolean,
): string {
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.2,
      fill: populated ? "var(--rack-bay-bg)" : "var(--rack-bay-empty-bg)",
      stroke: populated ? "var(--rack-bay-stroke)" : "var(--rack-bay-empty-stroke)",
      "stroke-width": 0.9,
      "stroke-dasharray": populated ? undefined : "2.2 1.4",
    }),
  ];

  if (!populated) {
    if (w >= 12 && h >= 10) {
      parts.push(
        svgEl("rect", {
          x: fmtNum(x + 2.5),
          y: fmtNum(y + 2.5),
          width: fmtNum(w - 5),
          height: fmtNum(h - 5),
          rx: 0.6,
          fill: "none",
          stroke: "var(--rack-bay-empty-stroke)",
          "stroke-width": 0.5,
          "stroke-opacity": 0.6,
        }),
      );
    }
    return parts.join("");
  }

  // Left release latch handle
  const latchW = Math.min(Math.max(4.5, w * 0.16), 9);
  parts.push(
    svgEl("rect", {
      x: fmtNum(x + 1.2),
      y: fmtNum(y + 1.4),
      width: fmtNum(latchW),
      height: fmtNum(Math.max(2, h - 2.8)),
      rx: 0.8,
      fill: "var(--rack-bay-latch)",
    }),
  );

  // Release button accent tab on latch
  const accentH = Math.min(5, Math.max(2.2, h * 0.28));
  parts.push(
    svgEl("rect", {
      x: fmtNum(x + 2),
      y: fmtNum(y + (h - accentH) / 2),
      width: fmtNum(Math.max(1.8, latchW - 2.2)),
      height: fmtNum(accentH),
      rx: 0.5,
      fill: "var(--rack-bay-accent)",
    }),
  );

  // Ventilation perforation rows in caddy body
  const ventLeft = x + latchW + 3.2;
  const ventRight = x + w - 5.5;
  const ventW = ventRight - ventLeft;
  if (ventW >= 6 && h >= 10) {
    const slotRows = h >= 18 ? 3 : 2;
    const slotH = 1.4;
    const bandH = h - 6;
    const stepY = slotRows > 1 ? (bandH - slotH) / (slotRows - 1) : 0;
    const topVentY = y + 3;
    const dashLen = ventW >= 24 ? "3.5 2.2" : "2.2 1.8";
    for (let r = 0; r < slotRows; r++) {
      const ly = topVentY + r * stepY + slotH / 2;
      parts.push(
        svgEl("line", {
          x1: fmtNum(ventLeft),
          y1: fmtNum(ly),
          x2: fmtNum(ventRight),
          y2: fmtNum(ly),
          stroke: "var(--rack-bay-vent)",
          "stroke-width": fmtNum(slotH),
          "stroke-dasharray": dashLen,
          "stroke-linecap": "round",
        }),
      );
    }
  }

  // Activity / status LED on right side
  if (w >= 14 && h >= 8) {
    parts.push(
      svgEl("circle", {
        cx: fmtNum(x + w - 2.8),
        cy: fmtNum(y + 3.2),
        r: 1.15,
        fill: "var(--rack-bay-led)",
      }),
    );
  }

  return parts.join("");
}

function renderVerticalBayBody(
  x: number,
  y: number,
  w: number,
  h: number,
  populated: boolean,
): string {
  const parts: string[] = [
    svgEl("rect", {
      x: fmtNum(x),
      y: fmtNum(y),
      width: fmtNum(w),
      height: fmtNum(h),
      rx: 1.0,
      fill: populated ? "var(--rack-bay-bg)" : "var(--rack-bay-empty-bg)",
      stroke: populated ? "var(--rack-bay-stroke)" : "var(--rack-bay-empty-stroke)",
      "stroke-width": 0.85,
      "stroke-dasharray": populated ? undefined : "2.0 1.4",
    }),
  ];

  if (!populated) {
    if (w >= 7 && h >= 14) {
      parts.push(
        svgEl("rect", {
          x: fmtNum(x + 2),
          y: fmtNum(y + 2.5),
          width: fmtNum(w - 4),
          height: fmtNum(h - 5),
          rx: 0.5,
          fill: "none",
          stroke: "var(--rack-bay-empty-stroke)",
          "stroke-width": 0.5,
          "stroke-opacity": 0.6,
        }),
      );
    }
    return parts.join("");
  }

  // Bottom release latch handle
  const latchH = Math.min(Math.max(5.5, h * 0.16), 10);
  parts.push(
    svgEl("rect", {
      x: fmtNum(x + 1.2),
      y: fmtNum(y + h - latchH - 1.2),
      width: fmtNum(Math.max(2, w - 2.4)),
      height: fmtNum(latchH),
      rx: 0.7,
      fill: "var(--rack-bay-latch)",
    }),
  );

  // Release accent tab
  const accentW = Math.min(5, Math.max(2.2, w * 0.4));
  parts.push(
    svgEl("rect", {
      x: fmtNum(x + (w - accentW) / 2),
      y: fmtNum(y + h - latchH + 0.8),
      width: fmtNum(accentW),
      height: fmtNum(Math.max(1.8, latchH - 3.6)),
      rx: 0.5,
      fill: "var(--rack-bay-accent)",
    }),
  );

  // Top status LED
  if (w >= 6 && h >= 14) {
    parts.push(
      svgEl("circle", {
        cx: fmtNum(x + w / 2),
        cy: fmtNum(y + 3.2),
        r: 1.05,
        fill: "var(--rack-bay-led)",
      }),
    );
  }

  // Vertical ventilation perforation lines
  const ventTop = y + 6.2;
  const ventBot = y + h - latchH - 3.0;
  if (ventBot - ventTop >= 8 && w >= 6) {
    const cols = w >= 11 ? 2 : 1;
    const xStep = cols === 2 ? w / 3 : w / 2;
    for (let c = 0; c < cols; c++) {
      const lx = cols === 2 ? x + xStep * (c + 1) : x + w / 2;
      parts.push(
        svgEl("line", {
          x1: fmtNum(lx),
          y1: fmtNum(ventTop),
          x2: fmtNum(lx),
          y2: fmtNum(ventBot),
          stroke: "var(--rack-bay-vent)",
          "stroke-width": 1.2,
          "stroke-dasharray": "2.6 2.0",
          "stroke-linecap": "round",
        }),
      );
    }
  }

  return parts.join("");
}

export interface RenderDriveBaysParams {
  readonly deviceId: string;
  readonly deviceLabel: string;
  readonly uHeight: number;
  readonly face: ViewFace;
  readonly clearLeftX: number;
  readonly clearRightX: number;
  readonly deviceTopY: number;
  readonly deviceHeightMm: number;
  readonly driveBays: DriveBayArraySpec;
  readonly facePorts: readonly ResolvedPort[];
  readonly resolveStorageDrive?: (slug: string) => StorageDriveSpec | undefined;
  readonly arrayIndex?: number;
}

export function renderDriveBayArray(params: RenderDriveBaysParams): string {
  const targetFace: ViewFace = params.driveBays.face ?? "front";
  if (targetFace !== params.face) {
    return "";
  }

  const hasExplicitBox =
    params.driveBays.dxMm !== undefined ||
    params.driveBays.dyMm !== undefined ||
    params.driveBays.widthMm !== undefined ||
    params.driveBays.heightMm !== undefined;

  let spanStart: number;
  let availW: number;
  let bayTopY: number;
  let availH: number;

  if (hasExplicitBox) {
    const deviceBottomY = params.deviceTopY + params.deviceHeightMm;
    const rawLeft = params.clearLeftX + (params.driveBays.dxMm ?? 0);
    const rawTop = params.deviceTopY + (params.driveBays.dyMm ?? 0);
    const rawRight =
      params.driveBays.widthMm !== undefined
        ? rawLeft + params.driveBays.widthMm
        : params.clearRightX;
    const rawBottom =
      params.driveBays.heightMm !== undefined ? rawTop + params.driveBays.heightMm : deviceBottomY;

    const clampedLeft = Math.max(params.clearLeftX, Math.min(params.clearRightX, rawLeft));
    const clampedRight = Math.max(clampedLeft, Math.min(params.clearRightX, rawRight));
    const clampedTop = Math.max(params.deviceTopY, Math.min(deviceBottomY, rawTop));
    const clampedBottom = Math.max(clampedTop, Math.min(deviceBottomY, rawBottom));

    spanStart = clampedLeft;
    availW = clampedRight - clampedLeft;
    bayTopY = clampedTop;
    availH = clampedBottom - clampedTop;
    if (availW < 8 || availH < 6) {
      return "";
    }
  } else {
    bayTopY = params.deviceTopY + VERTICAL_PADDING_MM;
    const bayBottomY = params.deviceTopY + params.deviceHeightMm - VERTICAL_PADDING_MM;
    availH = bayBottomY - bayTopY;
    if (availH < 8) {
      return "";
    }

    const span = findFreeHorizontalSpan(
      params.clearLeftX + SIDE_PADDING_MM,
      params.clearRightX - SIDE_PADDING_MM,
      bayTopY,
      bayBottomY,
      params.facePorts,
    );
    spanStart = span.start;
    availW = span.end - span.start;
    if (availW < 16) {
      return "";
    }
  }

  const grid = resolveDriveBayGrid(params.driveBays, params.uHeight);
  const gapX = grid.cols >= 16 ? 1.0 : 2.0;
  const gapY = grid.rows >= 3 ? 1.8 : 2.0;

  const target = physicalBaySize(params.driveBays.formFactor, grid.orientation);
  const maxCellW = (availW - gapX * (grid.cols - 1)) / grid.cols;
  const maxCellH = (availH - gapY * (grid.rows - 1)) / grid.rows;
  const cellW = Math.min(target.widthMm, maxCellW);
  const cellH = Math.min(target.heightMm, maxCellH);
  if (cellW < 4 || cellH < 6) {
    return "";
  }

  const totalH = grid.rows * cellH + gapY * (grid.rows - 1);
  const startY = bayTopY + (availH - totalH) / 2;

  const slotByBay = new Map<number, DriveBaySlotSpec>();
  for (const slot of params.driveBays.slots ?? []) {
    slotByBay.set(slot.bay, slot);
  }

  const defaultMedia = params.driveBays.media;
  const arraySuffix =
    params.arrayIndex !== undefined && params.arrayIndex > 0 ? `_a${params.arrayIndex}` : "";
  const bayGroups: string[] = [];

  for (let i = 0; i < params.driveBays.count; i++) {
    const bayNum = i + 1;
    const row = Math.floor(i / grid.cols);
    const col = i % grid.cols;
    const x = spanStart + col * (cellW + gapX);
    const y = startY + row * (cellH + gapY);

    const slot = slotByBay.get(bayNum);
    const driveSlug =
      slot?.drive !== undefined
        ? typeof slot.drive === "string"
          ? slot.drive
          : slot.drive.slug
        : undefined;
    const inlineDrive = slot?.drive && typeof slot.drive === "object" ? slot.drive : undefined;
    const catalogDrive =
      driveSlug && params.resolveStorageDrive ? params.resolveStorageDrive(driveSlug) : undefined;
    const driveInterface = inlineDrive?.interface ?? catalogDrive?.interface;
    const speedGbps = inlineDrive?.speedGbps ?? catalogDrive?.speedGbps;
    const pcieGen = inlineDrive?.pcieGen ?? catalogDrive?.pcieGen;
    const pcieLanes = inlineDrive?.pcieLanes ?? catalogDrive?.pcieLanes;
    const adapter = slot?.adapter ?? inlineDrive?.adapter;

    const media: DriveMediaType | undefined = slot?.media ?? catalogDrive?.media ?? defaultMedia;
    const populated = slot?.populated ?? (slot?.drive !== undefined ? true : media !== "empty");
    const effectiveMedia: DriveMediaType | undefined = populated ? media : "empty";

    const tooltip = formatDriveBayTooltip({
      deviceLabel: params.deviceLabel,
      bay: bayNum,
      formFactor: params.driveBays.formFactor,
      face: params.face,
      populated,
      ...(effectiveMedia !== undefined ? { media: effectiveMedia } : {}),
      ...(slot?.capacity !== undefined ? { capacity: slot.capacity } : {}),
      ...(slot?.label !== undefined ? { slotLabel: slot.label } : {}),
      ...(driveSlug !== undefined ? { driveSlug } : {}),
      ...(inlineDrive?.name !== undefined
        ? { driveName: inlineDrive.name }
        : catalogDrive?.name !== undefined
          ? { driveName: catalogDrive.name }
          : {}),
      ...(driveInterface !== undefined ? { driveInterface } : {}),
      ...(speedGbps !== undefined ? { speedGbps } : {}),
      ...(pcieGen !== undefined ? { pcieGen } : {}),
      ...(pcieLanes !== undefined ? { pcieLanes } : {}),
      ...(adapter !== undefined ? { adapter } : {}),
      ...(params.driveBays.supportedInterfaces !== undefined
        ? { supportedInterfaces: params.driveBays.supportedInterfaces }
        : {}),
      ...(params.driveBays.acceptedFormFactors !== undefined
        ? { acceptedFormFactors: params.driveBays.acceptedFormFactors }
        : {}),
      ...(params.driveBays.hotSwap !== undefined ? { hotSwap: params.driveBays.hotSwap } : {}),
    });

    const bodySvg =
      grid.orientation === "vertical"
        ? renderVerticalBayBody(x, y, cellW, cellH, populated)
        : renderHorizontalBayBody(x, y, cellW, cellH, populated);

    bayGroups.push(
      svgEl(
        "g",
        {
          "data-drive-bay": sanitizeSvgId(`${params.deviceId}_bay_${bayNum}${arraySuffix}`),
          "data-bay-index": bayNum,
          "data-form-factor": params.driveBays.formFactor,
          "data-populated": String(populated),
          "data-media": effectiveMedia ?? "drive",
          "data-drive-slug": driveSlug ? sanitizeSvgId(driveSlug) : undefined,
          "data-tooltip": tooltip,
          tabindex: "0",
          role: "img",
          "aria-label": tooltip,
        },
        bodySvg,
      ),
    );
  }

  return svgEl(
    "g",
    {
      "data-drive-bay-array": sanitizeSvgId(`${params.deviceId}_${params.face}${arraySuffix}`),
      "data-form-factor": params.driveBays.formFactor,
    },
    bayGroups.join(""),
  );
}
