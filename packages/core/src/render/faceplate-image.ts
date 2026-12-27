import { validateImageHref } from "../dsl/validators.js";
import type { ViewFace } from "../types.js";
import { fmtNum, sanitizeSvgId, svgEl } from "./svg-escape.js";

export interface FaceplateImageParams {
  readonly face: ViewFace;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly allowHttpsImages: boolean;
  readonly clipIdSeed: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly rx?: number;
}

export function resolveValidatedFaceplateHref(params: {
  readonly face: ViewFace;
  readonly imageHref?: string;
  readonly rearImageHref?: string;
  readonly allowHttpsImages: boolean;
}): string | undefined {
  const rawHref = params.face === "rear" ? params.rearImageHref : params.imageHref;
  if (!rawHref) {
    return undefined;
  }
  const check = validateImageHref(rawHref, params.allowHttpsImages);
  return check.ok ? check.value : undefined;
}

export function renderClippedFaceplateImage(params: FaceplateImageParams): string | undefined {
  const href = resolveValidatedFaceplateHref(params);
  if (!href) {
    return undefined;
  }
  const clipId = sanitizeSvgId(params.clipIdSeed);
  const rx = params.rx ?? 1.5;
  return [
    svgEl(
      "defs",
      {},
      svgEl(
        "clipPath",
        { id: clipId },
        svgEl("rect", {
          x: fmtNum(params.xMm),
          y: fmtNum(params.yMm),
          width: fmtNum(params.widthMm),
          height: fmtNum(params.heightMm),
          rx: fmtNum(rx),
        }),
      ),
    ),
    svgEl("image", {
      href,
      x: fmtNum(params.xMm),
      y: fmtNum(params.yMm),
      width: fmtNum(params.widthMm),
      height: fmtNum(params.heightMm),
      preserveAspectRatio: "xMidYMid meet",
      "clip-path": `url(#${clipId})`,
    }),
  ].join("");
}
