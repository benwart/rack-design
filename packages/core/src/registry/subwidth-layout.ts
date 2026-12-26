import { CLEAR_OPENING_MM, PANEL_WIDTH_MM } from "../standards.js";
import type { DeviceMetadata, DeviceMountKitSpec, DevicePlacement } from "../types.js";

export const RAIL_WIDTH_MM = (PANEL_WIDTH_MM - CLEAR_OPENING_MM) / 2;

export interface ResolvedDeviceHorizontalSpan {
  readonly isSubWidth: boolean;
  /** Effective chassis width in mm (PANEL_WIDTH_MM for full-width, or device/metadata widthMm). */
  readonly widthMm: number;
  /** Offset of chassis left edge inside [0, CLEAR_OPENING_MM] (0 for full-width). */
  readonly xStartMm: number;
  /** Offset of chassis right edge inside [0, CLEAR_OPENING_MM] (CLEAR_OPENING_MM for full-width). */
  readonly xEndMm: number;
  /** Absolute SVG X of the rendered chassis body left edge. */
  readonly bodyXMm: number;
  /** Effective mountKit if configured on the placement or metadata. */
  readonly mountKit?: DeviceMountKitSpec;
  /** Whether this device (or its mountKit) reserves the full 19" U width. */
  readonly spansFullWidth: boolean;
}

export function resolveDeviceHorizontalSpan(
  device: DevicePlacement,
  panelLeftMm: number,
  metadata?: DeviceMetadata,
): ResolvedDeviceHorizontalSpan {
  const effectiveWidthMm = device.widthMm ?? metadata?.widthMm;
  const mountKit = device.mountKit ?? metadata?.mountKit;

  if (effectiveWidthMm === undefined) {
    return {
      isSubWidth: false,
      widthMm: PANEL_WIDTH_MM,
      xStartMm: 0,
      xEndMm: CLEAR_OPENING_MM,
      bodyXMm: Number(panelLeftMm.toFixed(3)),
      ...(mountKit !== undefined ? { mountKit } : {}),
      spansFullWidth: true,
    };
  }

  let xStartMm: number;
  if (device.xOffsetMm !== undefined) {
    xStartMm = device.xOffsetMm;
  } else if (device.align === "center") {
    xStartMm = (CLEAR_OPENING_MM - effectiveWidthMm) / 2;
  } else if (device.align === "right") {
    xStartMm = CLEAR_OPENING_MM - effectiveWidthMm;
  } else {
    xStartMm = 0;
  }

  const xEndMm = xStartMm + effectiveWidthMm;
  const bodyXMm = panelLeftMm + RAIL_WIDTH_MM + xStartMm;

  const spansFullWidth =
    mountKit?.spansFullWidth !== undefined
      ? mountKit.spansFullWidth
      : mountKit?.style === "extended-ear";

  return {
    isSubWidth: true,
    widthMm: Number(effectiveWidthMm.toFixed(3)),
    xStartMm: Number(xStartMm.toFixed(3)),
    xEndMm: Number(xEndMm.toFixed(3)),
    bodyXMm: Number(bodyXMm.toFixed(3)),
    ...(mountKit !== undefined ? { mountKit } : {}),
    spansFullWidth,
  };
}
