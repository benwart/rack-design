import { cableCrossSectionAreaMm2, TIA_569_FILL_WARN_RATIO } from "../standards.js";
import type {
  ChannelFillSummary,
  Diagnostic,
  DiagnosticLocation,
  RackSide,
  ViewFace,
} from "../types.js";

export interface ChannelCableRef {
  readonly cableId: string;
  readonly odMm: number;
}

export interface ChannelUsage {
  readonly channelId: string;
  readonly face: ViewFace | "both";
  readonly side?: RackSide;
  readonly uStart?: number;
  readonly capacityAreaMm2: number;
  readonly cables: readonly ChannelCableRef[];
  readonly location?: DiagnosticLocation;
}

export interface ChannelFillOutput {
  readonly channelFills: readonly ChannelFillSummary[];
  readonly diagnostics: readonly Diagnostic[];
}

export function computeChannelFills(channels: readonly ChannelUsage[]): ChannelFillOutput {
  const sorted = [...channels].sort((a, b) =>
    a.channelId < b.channelId ? -1 : a.channelId > b.channelId ? 1 : 0,
  );

  const channelFills: ChannelFillSummary[] = [];
  const diagnostics: Diagnostic[] = [];

  for (const ch of sorted) {
    const uniqueCables = new Map<string, number>();
    for (const c of ch.cables) {
      if (!uniqueCables.has(c.cableId) && Number.isFinite(c.odMm) && c.odMm > 0) {
        uniqueCables.set(c.cableId, c.odMm);
      }
    }

    let usedAreaMm2 = 0;
    for (const odMm of uniqueCables.values()) {
      usedAreaMm2 += cableCrossSectionAreaMm2(odMm);
    }

    const capacity =
      Number.isFinite(ch.capacityAreaMm2) && ch.capacityAreaMm2 > 0 ? ch.capacityAreaMm2 : 0;
    const fillRatio = capacity > 0 ? usedAreaMm2 / capacity : 0;
    const exceedsWarning = fillRatio > TIA_569_FILL_WARN_RATIO;

    channelFills.push({
      channelId: ch.channelId,
      face: ch.face,
      ...(ch.side !== undefined ? { side: ch.side } : {}),
      ...(ch.uStart !== undefined ? { uStart: ch.uStart } : {}),
      cableCount: uniqueCables.size,
      usedAreaMm2,
      capacityAreaMm2: capacity,
      fillRatio,
      exceedsWarning,
    });

    if (exceedsWarning) {
      const pct = Math.round(fillRatio * 1000) / 10;
      const limitPct = Math.round(TIA_569_FILL_WARN_RATIO * 100);
      diagnostics.push({
        severity: "warning",
        code: "CHANNEL_FILL_EXCEEDED",
        message: `Channel "${ch.channelId}" fill ratio ${pct}% exceeds ANSI/TIA-569 ${limitPct}% limit (${uniqueCables.size} cables, ${Math.round(usedAreaMm2)}/${Math.round(capacity)} mm^2)`,
        ...(ch.location !== undefined ? { location: ch.location } : {}),
      });
    }
  }

  return { channelFills, diagnostics };
}
