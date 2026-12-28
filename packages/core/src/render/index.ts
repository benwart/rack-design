export {
  findCrossedPassthroughLabelKeys,
  formatHardwareTooltip,
  HOVER_FADE_HW_KINDS,
  isHoverFadeHardwareKind,
  renderBrushPassthrough,
  renderDRing,
  renderFingerDuct,
  renderHardwareLabelOverlay,
  renderVerticalDuct,
} from "./cable-management.js";
export { composeRackSvg } from "./compose-svg.js";
export {
  findFreeHorizontalSpan,
  formatDriveBayTooltip,
  formatDriveMediaLabel,
  renderDriveBayArray,
  resolveDriveBayGrid,
} from "./drive-bays.js";
export type { EnclosureDefIds, EnclosureFaceKey } from "./enclosure.js";
export {
  buildEnclosureDefs,
  computeEnclosureScopeId,
  createEnclosureDefIds,
  formatEnclosureTooltip,
  formatFanTooltip,
  hasVisibleEnclosure,
  renderDoorEdgeProfile,
  renderEnclosureSurface,
  renderTopPanelCapStrip,
} from "./enclosure.js";
export {
  formatInstalledModuleTooltip,
  formatModuleBayTooltip,
  renderModuleBays,
} from "./module-bays.js";
export {
  formatInstalledCardTooltip,
  formatPcieSlotTooltip,
  renderPcieSlots,
} from "./pcie-slots.js";
export type { RenderStandardPortSvgOptions } from "./port-icons.js";
export { renderStandardPortSvg } from "./port-icons.js";
export {
  formatShelfItemTooltip,
  formatShelfTooltip,
  renderRackShelf,
} from "./shelves.js";
export type { SideViewGeometry, SideViewRenderBuckets } from "./side-view.js";
export {
  computeSideViewGeometry,
  renderSideRackFrame,
  renderSideULabels,
  renderSideViewContents,
  resolveDeviceDepthMm,
} from "./side-view.js";
export {
  escapeXml,
  fmtNum,
  isSafeSvgPathD,
  sanitizeSvgId,
  stripControlChars,
  svgAttr,
  svgEl,
} from "./svg-escape.js";
export { buildThemeStyle, resolveCableColorCss, THEME_PALETTE } from "./theme.js";
