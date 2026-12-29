import { describe, expect, it } from "vitest";
import { computeSideBundleTies, renderRack } from "../../src/index.js";
import { sampleSvgPathCrossingsAtY } from "../../src/router/ties.js";

async function readDocFile(repoRelativePath: string): Promise<string> {
  const fsModuleId = "node:fs";
  const fsMod = (await import(fsModuleId)) as {
    readFileSync: (filePath: string, encoding: string) => string;
  };
  return fsMod.readFileSync(repoRelativePath, "utf8");
}

async function loadExampleRackBlocks(): Promise<readonly string[]> {
  const md = await readDocFile("docs/examples.md");
  return [...md.matchAll(/```rack\n([\s\S]*?)```/g)].map((match) => match[1] ?? "");
}

interface ParsedStraightSeg {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

interface ParsedSideTie {
  readonly kind: string;
  readonly orientation: string;
  readonly spanMm: number;
  readonly count: number;
  readonly anchored: boolean;
  readonly category: string;
  readonly cableIds: readonly string[];
  readonly bandX: number;
  readonly bandY: number;
  readonly bandWidth: number;
  readonly bandHeight: number;
}

/**
 * Parse straight line segments (L/H/V) from an SVG path `d` attribute.
 * Curves (Q/C/A) advance the pen without emitting straight segments, so any tie
 * checked against these segments is guaranteed to sit on a genuine straight run.
 */
function parseStraightSegmentsFromSvgPath(d: string): readonly ParsedStraightSeg[] {
  const tokens = d.match(/[MmLlHhVvQqCcAaZz]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return [];

  const segs: ParsedStraightSeg[] = [];
  let cmd = "";
  let x = 0;
  let y = 0;
  let i = 0;

  const nextNum = (): number => {
    const val = Number(tokens[i]);
    i += 1;
    return Number.isFinite(val) ? val : 0;
  };

  while (i < tokens.length) {
    const tok = tokens[i] ?? "";
    if (/^[MmLlHhVvQqCcAaZz]$/.test(tok)) {
      cmd = tok;
      i += 1;
      continue;
    }
    if (cmd === "M" || cmd === "m") {
      const nx = cmd === "m" ? x + nextNum() : nextNum();
      const ny = cmd === "m" ? y + nextNum() : nextNum();
      x = nx;
      y = ny;
      cmd = cmd === "m" ? "l" : "L";
    } else if (cmd === "L" || cmd === "l") {
      const nx = cmd === "l" ? x + nextNum() : nextNum();
      const ny = cmd === "l" ? y + nextNum() : nextNum();
      segs.push({ x1: x, y1: y, x2: nx, y2: ny });
      x = nx;
      y = ny;
    } else if (cmd === "H" || cmd === "h") {
      const nx = cmd === "h" ? x + nextNum() : nextNum();
      segs.push({ x1: x, y1: y, x2: nx, y2: y });
      x = nx;
    } else if (cmd === "V" || cmd === "v") {
      const ny = cmd === "v" ? y + nextNum() : nextNum();
      segs.push({ x1: x, y1: y, x2: x, y2: ny });
      y = ny;
    } else if (cmd === "Q" || cmd === "q") {
      nextNum();
      nextNum();
      const nx = cmd === "q" ? x + nextNum() : nextNum();
      const ny = cmd === "q" ? y + nextNum() : nextNum();
      x = nx;
      y = ny;
    } else if (cmd === "C" || cmd === "c") {
      nextNum();
      nextNum();
      nextNum();
      nextNum();
      const nx = cmd === "c" ? x + nextNum() : nextNum();
      const ny = cmd === "c" ? y + nextNum() : nextNum();
      x = nx;
      y = ny;
    } else if (cmd === "A" || cmd === "a") {
      nextNum();
      nextNum();
      nextNum();
      nextNum();
      nextNum();
      const nx = cmd === "a" ? x + nextNum() : nextNum();
      const ny = cmd === "a" ? y + nextNum() : nextNum();
      x = nx;
      y = ny;
    } else {
      i += 1;
    }
  }
  return segs;
}

function extractSideCablesBySanitizedId(
  svg: string,
): ReadonlyMap<string, readonly ParsedStraightSeg[]> {
  const result = new Map<string, ParsedStraightSeg[]>();
  const cableGroupRe =
    /<g\s+data-side-cable="true"[^>]*data-cable-id="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g;
  for (const match of svg.matchAll(cableGroupRe)) {
    const cableId = match[1] ?? "";
    const inner = match[2] ?? "";
    const pathMatch = inner.match(/<path\s+d="([^"]+)"/);
    if (!pathMatch) continue;
    const segs = parseStraightSegmentsFromSvgPath(pathMatch[1] ?? "");
    const existing = result.get(cableId) ?? [];
    existing.push(...segs);
    result.set(cableId, existing);
  }
  return result;
}

function extractRenderedTies(svg: string): readonly ParsedSideTie[] {
  const ties: ParsedSideTie[] = [];
  const tieRe = /<g\s+class="rack-tie-point"([^>]*)>([\s\S]*?)<\/g>/g;
  for (const match of svg.matchAll(tieRe)) {
    const attrs = match[1] ?? "";
    const inner = match[2] ?? "";
    const attr = (name: string): string => {
      const m = attrs.match(new RegExp(`${name}="([^"]*)"`));
      return m?.[1] ?? "";
    };
    const bandMatch = inner.match(
      /<rect\s+class="rack-tie-band"\s+x="([^"]+)"\s+y="([^"]+)"\s+width="([^"]+)"\s+height="([^"]+)"/,
    );
    if (!bandMatch) continue;
    const rawIds = attr("data-cable-ids").trim();
    const cableIds = rawIds.length > 0 ? rawIds.split(/\s+/) : [];
    ties.push({
      kind: attr("data-tie-kind"),
      orientation: attr("data-tie-orientation"),
      spanMm: Number(attr("data-tie-span")),
      count: Number(attr("data-tie-count")),
      anchored: attr("data-tie-anchored") === "true",
      category: attr("data-tie-category"),
      cableIds,
      bandX: Number(bandMatch[1]),
      bandY: Number(bandMatch[2]),
      bandWidth: Number(bandMatch[3]),
      bandHeight: Number(bandMatch[4]),
    });
  }
  return ties;
}

function countVerticalLegsInsideBand(
  segs: readonly ParsedStraightSeg[],
  xMin: number,
  xMax: number,
  yCenter: number,
): number {
  const xs: number[] = [];
  for (const seg of segs) {
    if (Math.abs(seg.x1 - seg.x2) > 0.1) continue;
    const x = (seg.x1 + seg.x2) / 2;
    const yLo = Math.min(seg.y1, seg.y2);
    const yHi = Math.max(seg.y1, seg.y2);
    if (x >= xMin - 0.5 && x <= xMax + 0.5 && yCenter >= yLo - 0.5 && yCenter <= yHi + 0.5) {
      if (!xs.some((prev) => Math.abs(prev - x) <= 0.5)) {
        xs.push(x);
      }
    }
  }
  return xs.length;
}

function hasVerticalSegmentAt(
  segs: readonly ParsedStraightSeg[],
  xMin: number,
  xMax: number,
  yCenter: number,
): boolean {
  return countVerticalLegsInsideBand(segs, xMin, xMax, yCenter) > 0;
}

function extractFrontRearCablesBySanitizedId(
  svg: string,
): ReadonlyMap<string, readonly ParsedStraightSeg[]> {
  const result = new Map<string, ParsedStraightSeg[]>();
  const cableGroupRe =
    /<g[^>]*data-cable-id="([^"]+)"[^>]*data-cable-category="[^"]+"[^>]*>([\s\S]*?)<\/g>/g;
  for (const match of svg.matchAll(cableGroupRe)) {
    const cableId = match[1] ?? "";
    const inner = match[2] ?? "";
    const pathMatch = inner.match(/<path\s+d="([^"]+)"/);
    if (!pathMatch) continue;
    const segs = parseStraightSegmentsFromSvgPath(pathMatch[1] ?? "");
    const existing = result.get(cableId) ?? [];
    existing.push(...segs);
    result.set(cableId, existing);
  }
  return result;
}

function extractCablePathsBySanitizedId(
  svg: string,
  sideView: boolean,
): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, string[]>();
  const cableGroupRe = sideView
    ? /<g\s+data-side-cable="true"[^>]*data-cable-id="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g
    : /<g[^>]*data-cable-id="([^"]+)"[^>]*data-cable-category="[^"]+"[^>]*>([\s\S]*?)<\/g>/g;
  for (const match of svg.matchAll(cableGroupRe)) {
    const cableId = match[1] ?? "";
    const inner = match[2] ?? "";
    const pathMatch = inner.match(/<path\s+d="([^"]+)"/);
    if (!pathMatch) continue;
    const d = pathMatch[1] ?? "";
    const existing = result.get(cableId) ?? [];
    existing.push(d);
    result.set(cableId, existing);
  }
  return result;
}

function assertZeroNonMemberPathIntrusions(
  label: string,
  ties: readonly ParsedSideTie[],
  cablePathsById: ReadonlyMap<string, readonly string[]>,
): void {
  for (const tie of ties) {
    if (tie.orientation !== "horizontal") continue;
    const tieCenterY = tie.bandY + tie.bandHeight / 2;
    const xMin = tie.bandX;
    const xMax = tie.bandX + tie.bandWidth;
    const memberSet = new Set(tie.cableIds);

    for (const [otherId, paths] of cablePathsById.entries()) {
      if (memberSet.has(otherId)) continue;
      for (const d of paths) {
        const crossings = sampleSvgPathCrossingsAtY(d, tieCenterY);
        const intruding = crossings.find((cx) => cx >= xMin - 0.1 && cx <= xMax + 0.1);
        expect(
          intruding,
          `${label} tie [${tie.cableIds.join(",")}] at y=${tieCenterY.toFixed(2)} x=[${xMin.toFixed(2)},${xMax.toFixed(2)}] has non-member ${otherId} crossing at x=${intruding?.toFixed(2)}`,
        ).toBeUndefined();
      }
    }
  }
}

function normalizeTieSignature(tie: ParsedSideTie): string {
  const yCenter = Math.round((tie.bandY + tie.bandHeight / 2) * 100) / 100;
  const sortedIds = [...tie.cableIds].sort().join(",");
  return `${yCenter.toFixed(2)}|${tie.anchored ? "anchor" : "bundle"}|${tie.category}|${sortedIds}`;
}

describe("Side-view cable bundle congruence and zero orphan anchors", () => {
  it("renders bundle-wide ties in cable-ties layer for Church AV 12U left view with zero orphan anchors on HDMI or any cable", async () => {
    const blocks = await loadExampleRackBlocks();
    const churchAvYaml = blocks.find((block) => block.includes("Sanctuary Truss")) ?? "";
    expect(churchAvYaml.length).toBeGreaterThan(0);

    const rearRes = renderRack(churchAvYaml, { view: "rear" });
    const leftRes = renderRack(churchAvYaml, { view: "left" });
    const rightRes = renderRack(churchAvYaml, { view: "right" });
    expect(rearRes.ok).toBe(true);
    expect(leftRes.ok).toBe(true);
    expect(rightRes.ok).toBe(true);

    const leftSvg = leftRes.svg ?? "";

    // Ties must render in data-layer="cable-ties" above all cable layers, never nested inside data-side-cable
    const tiesLayerIdx = leftSvg.indexOf('data-layer="cable-ties"');
    const lastCableLayerIdx = Math.max(
      leftSvg.indexOf('data-layer="cables-data"'),
      leftSvg.indexOf('data-layer="cables-power"'),
      leftSvg.indexOf('data-layer="cables-video"'),
      leftSvg.indexOf('data-layer="cables-audio"'),
      leftSvg.indexOf('data-layer="cables-lighting"'),
    );
    expect(tiesLayerIdx).toBeGreaterThan(lastCableLayerIdx);

    const cableGroups = [...leftSvg.matchAll(/<g\s+data-side-cable="true"[^>]*>[\s\S]*?<\/g>/g)];
    for (const grp of cableGroups) {
      expect(grp[0]).not.toContain('class="rack-tie-point"');
    }

    // Left view must have bundle-wide multi-cable straps spanning bundled cables (not isolated 8mm 1-cable straps)
    const leftTies = extractRenderedTies(leftSvg);
    expect(leftTies.length).toBeGreaterThanOrEqual(2);

    const multiCableBundles = leftTies.filter((t) => t.count >= 2 && !t.anchored);
    expect(multiCableBundles.length).toBeGreaterThanOrEqual(2);

    // Rear view horizontal ties on the left corridor must match left side-view ties 1-to-1
    // (both multi-cable bundles and anchored single-cable ties, including rd-c-av-hdmi-multiview)
    const rearSvg = rearRes.svg ?? "";
    const rearLeftTies = extractRenderedTies(rearSvg).filter(
      (t) => t.orientation === "horizontal" && t.bandX + t.bandWidth / 2 < 400,
    );
    const rearSignatures = rearLeftTies.map(normalizeTieSignature).sort();
    const leftSignatures = leftTies.map(normalizeTieSignature).sort();
    expect(leftSignatures).toEqual(rearSignatures);

    // Mid-rack (U5-U6) 2-cable and 5-cable bundles must remain TWO separate bundles (not merged into 7)
    const midRackBundles = multiCableBundles.filter((t) => {
      const y = t.bandY + t.bandHeight / 2;
      return y >= 260 && y <= 330;
    });
    expect(midRackBundles).toHaveLength(2);
    expect(midRackBundles.map((t) => [...t.cableIds].sort()).sort()).toEqual([
      [
        "rd-c-av-dmx-truss",
        "rd-c-av-foh-ext",
        "rd-c-av-sacn-io",
        "rd-c-av-sdi-rtr-sw",
        "rd-c-av-xlr-wless",
      ],
      ["rd-c-av-sdi-io-rtr", "rd-c-av-xlr-pgmaud"],
    ]);

    // At U2 (y=466.73), only the canonical 2-cable bundle (foh-ext + aes50-stage) exists — no phantom SDI bundle
    const u2Bundles = multiCableBundles.filter(
      (t) => Math.abs(t.bandY + t.bandHeight / 2 - 466.73) < 0.5,
    );
    expect(u2Bundles).toHaveLength(1);
    expect([...(u2Bundles[0]?.cableIds ?? [])].sort()).toEqual([
      "rd-c-av-aes50-stage",
      "rd-c-av-foh-ext",
    ]);

    // At U10 (y=111.13), 2-cable bundle + HDMI multiview anchor only — no phantom sdi-io-rtr anchor
    const u10Ties = leftTies.filter((t) => Math.abs(t.bandY + t.bandHeight / 2 - 111.13) < 0.5);
    expect(u10Ties.map((t) => [...t.cableIds].sort()).sort()).toEqual([
      ["rd-c-av-dmx-truss", "rd-c-av-xlr-wless"],
      ["rd-c-av-hdmi-multiview"],
    ]);

    // rd-c-av-hdmi-multiview anchors must exist in BOTH rear and left views at matching Y stations
    const rearHdmiAnchors = rearLeftTies
      .filter((t) => t.anchored && t.cableIds.includes("rd-c-av-hdmi-multiview"))
      .map(normalizeTieSignature)
      .sort();
    const leftHdmiAnchors = leftTies
      .filter((t) => t.anchored && t.cableIds.includes("rd-c-av-hdmi-multiview"))
      .map(normalizeTieSignature)
      .sort();
    expect(rearHdmiAnchors.length).toBeGreaterThanOrEqual(2);
    expect(leftHdmiAnchors).toEqual(rearHdmiAnchors);

    // No cable may be split across two different ties at the same Y station
    const seenCableAtY = new Set<string>();
    for (const tie of leftTies) {
      const yKey = Math.round((tie.bandY + tie.bandHeight / 2) * 10);
      for (const id of tie.cableIds) {
        const key = `${yKey}:${id}`;
        expect(seenCableAtY.has(key), `cable ${id} split across two ties at y=${yKey / 10}`).toBe(
          false,
        );
        seenCableAtY.add(key);
      }
    }

    // Slack U-loop leg-level congruence: for every tie, the number of vertical legs of each cable
    // inside the tie band in LEFT view must match REAR view (never wrapping both hairpin legs when rear wraps 1)
    const rearCables = extractFrontRearCablesBySanitizedId(rearSvg);
    const leftCables = extractSideCablesBySanitizedId(leftSvg);
    const rearBySig = new Map(rearLeftTies.map((t) => [normalizeTieSignature(t), t]));
    for (const leftTie of leftTies) {
      const sig = normalizeTieSignature(leftTie);
      const rearTie = rearBySig.get(sig);
      expect(rearTie, `missing matching rear tie for ${sig}`).toBeDefined();
      if (!rearTie) continue;
      const rearCenterY = rearTie.bandY + rearTie.bandHeight / 2;
      const leftCenterY = leftTie.bandY + leftTie.bandHeight / 2;
      for (const cableId of leftTie.cableIds) {
        const rearLegCount = countVerticalLegsInsideBand(
          rearCables.get(cableId) ?? [],
          rearTie.bandX,
          rearTie.bandX + rearTie.bandWidth,
          rearCenterY,
        );
        const leftLegCount = countVerticalLegsInsideBand(
          leftCables.get(cableId) ?? [],
          leftTie.bandX,
          leftTie.bandX + leftTie.bandWidth,
          leftCenterY,
        );
        expect(
          leftLegCount,
          `leg count mismatch for ${cableId} at ${sig}: rear=${rearLegCount}, left=${leftLegCount}`,
        ).toBe(rearLegCount);
        expect(leftLegCount, `${cableId} at ${sig} must have exactly 1 tied leg`).toBe(1);
      }
    }

    // Explicitly verify that hairpin cables crossing mid-rack bundles with 2 legs (sdi-rtr-sw, sdi-io-rtr)
    // keep their untied return leg strictly OUTSIDE the velcro bundle bands
    for (const hairpinId of ["rd-c-av-sdi-rtr-sw", "rd-c-av-sdi-io-rtr"] as const) {
      const bundleTie = midRackBundles.find((t) => t.cableIds.includes(hairpinId));
      expect(bundleTie).toBeDefined();
      const tieY = (bundleTie?.bandY ?? 0) + (bundleTie?.bandHeight ?? 0) / 2;
      const allLegsAtY = countVerticalLegsInsideBand(
        leftCables.get(hairpinId) ?? [],
        0,
        1000,
        tieY,
      );
      expect(allLegsAtY, `${hairpinId} has 2 vertical legs at y=${tieY}`).toBe(2);
      const tiedLegsAtY = countVerticalLegsInsideBand(
        leftCables.get(hairpinId) ?? [],
        bundleTie?.bandX ?? 0,
        (bundleTie?.bandX ?? 0) + (bundleTie?.bandWidth ?? 0),
        tieY,
      );
      expect(tiedLegsAtY, `${hairpinId} wraps only 1 leg inside velcro tie`).toBe(1);
    }

    // Strict geometric check: ZERO non-member cable paths (including curved arcs) may pass through
    // any horizontal tie strap's [xMin..xMax] at yMm in REAR, LEFT, or RIGHT views
    assertZeroNonMemberPathIntrusions(
      "Church AV rear",
      rearLeftTies,
      extractCablePathsBySanitizedId(rearSvg, false),
    );
    assertZeroNonMemberPathIntrusions(
      "Church AV left",
      leftTies,
      extractCablePathsBySanitizedId(leftSvg, true),
    );
    assertZeroNonMemberPathIntrusions(
      "Church AV right",
      extractRenderedTies(rightRes.svg ?? ""),
      extractCablePathsBySanitizedId(rightRes.svg ?? "", true),
    );

    // Every tie in left and right views must physically intersect EVERY referenced cable's actual rendered vertical segment
    // AND must NOT cross any non-member cable's vertical segment at that Y
    for (const [label, svg] of [
      ["left", leftSvg],
      ["right", rightRes.svg ?? ""],
    ] as const) {
      const sideCables = extractSideCablesBySanitizedId(svg);
      const ties = extractRenderedTies(svg);
      for (const tie of ties) {
        const tieCenterY = tie.bandY + tie.bandHeight / 2;
        const xMin = tie.bandX;
        const xMax = tie.bandX + tie.bandWidth;
        expect(Number.isFinite(tie.bandX), `${label} tie finite x`).toBe(true);
        expect(Number.isFinite(tie.bandY), `${label} tie finite y`).toBe(true);
        expect(tie.cableIds.length, `${label} tie has cableIds`).toBeGreaterThan(0);

        const memberSet = new Set(tie.cableIds);
        for (const cableId of tie.cableIds) {
          const segs = sideCables.get(cableId);
          expect(segs, `${label} tie references missing side cable ${cableId}`).toBeDefined();
          expect(
            hasVerticalSegmentAt(segs ?? [], xMin, xMax, tieCenterY),
            `${label} orphan tie at y=${tieCenterY} x=[${xMin},${xMax}] has no vertical segment for ${cableId}`,
          ).toBe(true);
        }

        for (const [otherId, segs] of sideCables.entries()) {
          if (memberSet.has(otherId)) continue;
          expect(
            hasVerticalSegmentAt(segs, xMin, xMax, tieCenterY),
            `${label} tie at y=${tieCenterY} x=[${xMin},${xMax}] crosses non-member cable ${otherId}`,
          ).toBe(false);
        }
      }
    }
  });

  it("keeps data and power cables in separate adjacent side-view groups and never mixes them in a tie", () => {
    const yaml = `
schemaVersion: "2.2.0"
name: Side View Category Grouping
uTotal: 12
widthMm: 800
depthMm: 900
usableDepthMm: 720
devices:
  - id: sw-top
    uStart: 12
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
  - id: sw-bot
    uStart: 1
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
  - id: srv-top
    uStart: 10
    uHeight: 2
    face: front
    slug: generic-server-2u
  - id: pdu-bot
    uStart: 2
    uHeight: 1
    face: rear
    slug: generic-pdu-1u
hardware:
  - id: velcro-l
    kind: velcro
    face: both
    side: left
  - id: velcro-r
    kind: velcro
    face: both
    side: right
cables:
  - id: d1
    type: cat6
    from: sw-top:eth1
    to: sw-bot:eth1
  - id: d2
    type: cat6
    from: sw-top:eth2
    to: sw-bot:eth2
  - id: d3
    type: cat6
    from: sw-top:eth3
    to: sw-bot:eth3
  - id: p1
    type: power-ac
    from: pdu-bot:out1
    to: srv-top:psu1
  - id: p2
    type: power-ac
    from: pdu-bot:out2
    to: srv-top:psu2
`;
    const leftRes = renderRack(yaml, { view: "left" });
    const rightRes = renderRack(yaml, { view: "right" });
    expect(leftRes.ok).toBe(true);
    expect(rightRes.ok).toBe(true);

    const leftTies = extractRenderedTies(leftRes.svg ?? "");
    const rightTies = extractRenderedTies(rightRes.svg ?? "");

    // Left view has 3 data cables -> bundle ties of count 3, category data
    const dataBundles = leftTies.filter((t) => t.category === "data" && t.count === 3);
    expect(dataBundles.length).toBeGreaterThanOrEqual(2);
    for (const tie of dataBundles) {
      expect(tie.anchored).toBe(false);
      expect(tie.spanMm).toBeGreaterThanOrEqual(15);
    }

    // Right view has 2 power cables -> bundle ties of count 2, category power
    const powerBundles = rightTies.filter((t) => t.category === "power" && t.count === 2);
    expect(powerBundles.length).toBeGreaterThanOrEqual(1);
    for (const tie of powerBundles) {
      expect(tie.anchored).toBe(false);
    }

    // Never mix power and data in any tie
    for (const tie of [...leftTies, ...rightTies]) {
      if (tie.category === "power") {
        expect(tie.cableIds.every((id) => id.startsWith("rd-p"))).toBe(true);
      } else {
        expect(tie.cableIds.every((id) => id.startsWith("rd-d"))).toBe(true);
      }
    }
  });

  it("omits floating single-cable ties in open side-view space and horizontal-only rear-exit runs", () => {
    const yaml = `
schemaVersion: "2.2.0"
name: Single Cable Open Side Space
uTotal: 10
widthMm: 800
depthMm: 1000
usableDepthMm: 800
devices:
  - id: sw-top
    uStart: 10
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
  - id: sw-bot
    uStart: 1
    uHeight: 1
    face: front
    slug: generic-switch-24p-poe
  - id: srv-mid
    uStart: 5
    uHeight: 2
    face: front
    slug: generic-server-2u
hardware:
  - id: velcro-l
    kind: velcro
    face: both
    side: left
cables:
  - id: solo-vert
    type: cat6
    from: sw-top:eth1
    to: sw-bot:eth1
  - id: horiz-rear
    type: cat6
    from: srv-mid:nic1
    to:
      external: true
      label: Rear Wall
      exit: rear
    length: 3m
    lengthMode: custom
`;
    const leftRes = renderRack(yaml, { view: "left" });
    expect(leftRes.ok).toBe(true);
    const leftTies = extractRenderedTies(leftRes.svg ?? "");
    // Neither the lone open-space vertical cable nor the horizontal rear-exit cable should get floating ties
    expect(leftTies).toEqual([]);
  });

  it("maintains zero orphan side-view ties and exact bundle congruence across every example in docs/examples.md", async () => {
    const blocks = await loadExampleRackBlocks();
    expect(blocks.length).toBeGreaterThan(0);

    for (let idx = 0; idx < blocks.length; idx++) {
      const yaml = blocks[idx] ?? "";
      const widthMatch = yaml.match(/widthMm:\s*(\d+)/);
      const halfWidth = widthMatch ? Number(widthMatch[1]) / 2 : 300;
      const frontRes = renderRack(yaml, { view: "front" });
      const rearRes = renderRack(yaml, { view: "rear" });
      expect(frontRes.ok, `example #${idx + 1} (front) failed`).toBe(true);
      expect(rearRes.ok, `example #${idx + 1} (rear) failed`).toBe(true);

      const frontRearHorizontalTies = [
        ...extractRenderedTies(frontRes.svg ?? ""),
        ...extractRenderedTies(rearRes.svg ?? ""),
      ].filter((t) => t.orientation === "horizontal");

      for (const face of ["left", "right"] as const) {
        const res = renderRack(yaml, { view: face });
        expect(res.ok, `example #${idx + 1} (${face}) failed to render`).toBe(true);
        const svg = res.svg ?? "";
        const sideCables = extractSideCablesBySanitizedId(svg);
        const ties = extractRenderedTies(svg);

        // No tie should be nested inside a data-side-cable group
        const cableGroups = [...svg.matchAll(/<g\s+data-side-cable="true"[^>]*>[\s\S]*?<\/g>/g)];
        for (const grp of cableGroups) {
          expect(grp[0], `example #${idx + 1} (${face}) has tie inside cable group`).not.toContain(
            'class="rack-tie-point"',
          );
        }

        const expectedSideTies = frontRearHorizontalTies.filter((t) => {
          const cx = t.bandX + t.bandWidth / 2;
          return face === "left" ? cx < halfWidth : cx >= halfWidth;
        });
        expect(
          ties.map(normalizeTieSignature).sort(),
          `example #${idx + 1} (${face}) tie signature mismatch vs front/rear`,
        ).toEqual(expectedSideTies.map(normalizeTieSignature).sort());

        for (const tie of ties) {
          const tieCenterY = tie.bandY + tie.bandHeight / 2;
          const xMin = tie.bandX;
          const xMax = tie.bandX + tie.bandWidth;
          expect(Number.isFinite(tie.bandX)).toBe(true);
          expect(Number.isFinite(tie.bandY)).toBe(true);
          expect(tie.spanMm).toBeGreaterThan(0);

          const memberSet = new Set(tie.cableIds);
          for (const cableId of tie.cableIds) {
            const segs = sideCables.get(cableId);
            expect(
              segs,
              `example #${idx + 1} (${face}) tie references missing cable ${cableId}`,
            ).toBeDefined();
            expect(
              hasVerticalSegmentAt(segs ?? [], xMin, xMax, tieCenterY),
              `example #${idx + 1} (${face}) orphan tie at y=${tieCenterY} x=[${xMin},${xMax}] for ${cableId}`,
            ).toBe(true);
          }

          for (const [otherId, segs] of sideCables.entries()) {
            if (memberSet.has(otherId)) continue;
            expect(
              hasVerticalSegmentAt(segs, xMin, xMax, tieCenterY),
              `example #${idx + 1} (${face}) tie at y=${tieCenterY} x=[${xMin},${xMax}] crosses non-member cable ${otherId}`,
            ).toBe(false);
          }
        }

        assertZeroNonMemberPathIntrusions(
          `example #${idx + 1} (${face})`,
          ties,
          extractCablePathsBySanitizedId(svg, true),
        );
      }

      assertZeroNonMemberPathIntrusions(
        `example #${idx + 1} (front)`,
        extractRenderedTies(frontRes.svg ?? ""),
        extractCablePathsBySanitizedId(frontRes.svg ?? "", false),
      );
      assertZeroNonMemberPathIntrusions(
        `example #${idx + 1} (rear)`,
        extractRenderedTies(rearRes.svg ?? ""),
        extractCablePathsBySanitizedId(rearRes.svg ?? "", false),
      );
    }
  });

  it("guards non-finite coordinates, separates mixed power/data on the same trunk, and enforces physical rail anchor reach", () => {
    const ties = computeSideBundleTies({
      uTotal: 10,
      totalHeightMm: 444.5,
      zones: [
        {
          trunkFace: "rear",
          pinchKind: "velcro",
          minX: 0,
          maxX: 110,
          anchorXs: [100],
          lacingBarBands: [],
        },
      ],
      legs: [
        {
          cableId: "bad-nan",
          category: "data",
          odMm: 6,
          straightSegments: [{ x1: Number.NaN, y1: 10, x2: Number.NaN, y2: 400 }],
        },
        {
          cableId: "d1",
          category: "data",
          odMm: 6,
          straightSegments: [{ x1: 40, y1: 10, x2: 40, y2: 420 }],
        },
        {
          cableId: "d2",
          category: "data",
          odMm: 6,
          straightSegments: [{ x1: 46, y1: 10, x2: 46, y2: 420 }],
        },
        {
          cableId: "p1",
          category: "power",
          odMm: 8,
          straightSegments: [{ x1: 52, y1: 10, x2: 52, y2: 420 }],
        },
        {
          cableId: "p2",
          category: "power",
          odMm: 8,
          straightSegments: [{ x1: 60, y1: 10, x2: 60, y2: 420 }],
        },
        {
          cableId: "solo-floating",
          category: "data",
          odMm: 6,
          straightSegments: [{ x1: 80, y1: 10, x2: 80, y2: 420 }],
        },
        {
          cableId: "solo-rail",
          category: "data",
          odMm: 6,
          straightSegments: [{ x1: 96, y1: 10, x2: 96, y2: 420 }],
        },
      ],
    });

    expect(ties.length).toBeGreaterThan(0);
    expect(ties.some((t) => t.cableIds.includes("bad-nan"))).toBe(false);
    expect(ties.some((t) => t.cableIds.includes("solo-floating"))).toBe(false);
    expect(
      ties.some(
        (t) => t.cableIds.join(",") === "solo-rail" && t.anchored && t.anchorKind === "rail",
      ),
    ).toBe(true);
    expect(ties.some((t) => t.categoryGroup === "data" && t.cableIds.join(",") === "d1,d2")).toBe(
      true,
    );
    expect(ties.some((t) => t.categoryGroup === "power" && t.cableIds.join(",") === "p1,p2")).toBe(
      true,
    );
    for (const tie of ties) {
      expect(Number.isFinite(tie.xMm)).toBe(true);
      expect(Number.isFinite(tie.yMm)).toBe(true);
      expect(tie.spanMm).toBeGreaterThan(0);
    }
  });

  it("projects canonical front/rear bundles and single anchors 1-to-1 at the leg level without merging distinct bundles", () => {
    const ties = computeSideBundleTies({
      uTotal: 12,
      totalHeightMm: 533.4,
      side: "left",
      rackWidthMm: 800,
      zones: [
        {
          trunkFace: "rear",
          pinchKind: "velcro",
          minX: 0,
          maxX: 110,
          anchorXs: [97],
          lacingBarBands: [],
        },
      ],
      legs: [
        // Bundle A: c1 + c2
        {
          cableId: "c1",
          category: "audio",
          odMm: 6,
          corridorX: 35,
          straightSegments: [{ x1: 80, y1: 50, x2: 80, y2: 400 }],
        },
        {
          cableId: "c2",
          category: "video",
          odMm: 7,
          corridorX: 44,
          straightSegments: [{ x1: 73, y1: 50, x2: 73, y2: 400 }],
        },
        // Untied return leg of c2 (hairpin)
        {
          cableId: "c2",
          category: "video",
          odMm: 7,
          corridorX: 150,
          straightSegments: [{ x1: 20, y1: 50, x2: 20, y2: 400 }],
        },
        // Bundle B: c3 + c4 (separated from Bundle A)
        {
          cableId: "c3",
          category: "data",
          odMm: 6,
          corridorX: 60,
          straightSegments: [{ x1: 58, y1: 50, x2: 58, y2: 400 }],
        },
        {
          cableId: "c4",
          category: "data",
          odMm: 6,
          corridorX: 66,
          straightSegments: [{ x1: 52, y1: 50, x2: 52, y2: 400 }],
        },
        // Anchored solo cable c5
        {
          cableId: "c5",
          category: "video",
          odMm: 6.5,
          corridorX: 155,
          straightSegments: [{ x1: 12, y1: 50, x2: 12, y2: 300 }],
        },
      ],
      canonicalTies: [
        {
          kind: "velcro",
          orientation: "horizontal",
          xMm: Number.NaN,
          yMm: 200,
          spanMm: 10,
          face: "rear",
          side: "left",
          categoryGroup: "data",
          cableIds: ["c1", "c2"],
          anchored: false,
        },
        {
          kind: "velcro",
          orientation: "horizontal",
          xMm: 40,
          yMm: 200,
          spanMm: 16,
          face: "rear",
          side: "left",
          categoryGroup: "data",
          cableIds: ["c1", "c2"],
          anchored: false,
        },
        {
          kind: "velcro",
          orientation: "horizontal",
          xMm: 63,
          yMm: 200,
          spanMm: 14,
          face: "rear",
          side: "left",
          categoryGroup: "data",
          cableIds: ["c3", "c4"],
          anchored: false,
        },
        {
          kind: "velcro",
          orientation: "horizontal",
          xMm: 155,
          yMm: 120,
          spanMm: 9,
          face: "rear",
          side: "left",
          categoryGroup: "data",
          cableIds: ["c5"],
          anchored: true,
          anchorKind: "rail",
        },
        // Right-side tie must be ignored in left view
        {
          kind: "velcro",
          orientation: "horizontal",
          xMm: 720,
          yMm: 200,
          spanMm: 10,
          face: "rear",
          side: "right",
          categoryGroup: "power",
          cableIds: ["p1"],
          anchored: true,
          anchorKind: "rail",
        },
      ],
    });

    expect(ties).toHaveLength(3);
    const bundleA = ties.find((t) => t.cableIds.join(",") === "c1,c2");
    const bundleB = ties.find((t) => t.cableIds.join(",") === "c3,c4");
    const anchorC5 = ties.find((t) => t.cableIds.join(",") === "c5");
    expect(bundleA).toBeDefined();
    expect(bundleB).toBeDefined();
    expect(anchorC5).toBeDefined();
    // Bundle A must wrap only c1 (x=80) and c2's tied leg (x=73), NOT c2's return leg (x=20)
    expect(bundleA?.xMm).toBeGreaterThan(70);
    expect(bundleA?.spanMm).toBeLessThan(20);
    // Anchor on c5 must sit directly on c5's leg (x=12)
    expect(anchorC5?.anchored).toBe(true);
    expect(anchorC5?.xMm).toBe(12);
  });

  it("bounds CPU time on 560-cable asymmetric enclosure.cableEntries racks and guards non-finite targetY", () => {
    expect(sampleSvgPathCrossingsAtY("M 0 0 L 10 10", Number.NaN)).toEqual([]);
    expect(sampleSvgPathCrossingsAtY("M 0 0 L 10 10", Number.POSITIVE_INFINITY)).toEqual([]);

    const lines: string[] = [
      'schemaVersion: "2.2.0"',
      "name: Asymmetric 560-Cable Stress Rack",
      "uTotal: 60",
      "widthMm: 800",
      "depthMm: 1000",
      "usableDepthMm: 800",
      "enclosure:",
      "  cableEntries:",
      "    - id: entry-l-bot",
      "      edge: bottom",
      "      side: left",
      "      face: rear",
      "      kind: grommet",
      "      purpose: any",
      "    - id: entry-r-bot",
      "      edge: bottom",
      "      side: right",
      "      face: rear",
      "      kind: grommet",
      "      purpose: any",
      "devices:",
      "  - id: pdu-top",
      "    uStart: 59",
      "    uHeight: 1",
      "    face: rear",
      "    slug: generic-pdu-1u",
      "  - id: sw-top",
      "    uStart: 58",
      "    uHeight: 1",
      "    face: rear",
      "    slug: generic-switch-24p-poe",
      "hardware:",
      "  - id: vd-l",
      "    kind: vertical-duct",
      "    face: rear",
      "    side: left",
      "  - id: vd-r",
      "    kind: vertical-duct",
      "    face: rear",
      "    side: right",
      "  - id: velcro-l",
      "    kind: velcro",
      "    face: rear",
      "    side: left",
      "  - id: velcro-r",
      "    kind: velcro",
      "    face: rear",
      "    side: right",
      "cables:",
    ];
    // 400 right-corridor power-ac cables + 160 alternating cat6/power-ac left-corridor cables
    for (let i = 0; i < 400; i++) {
      const port = (i % 8) + 1;
      lines.push(
        `  - id: r-${i}`,
        "    type: power-ac",
        `    from: pdu-top:out${port}`,
        "    to:",
        "      external: true",
        `      label: Feed R${i}`,
        "      exit: bottom",
        "      entryId: entry-r-bot",
      );
    }
    for (let i = 0; i < 160; i++) {
      const isPower = i % 2 === 1;
      const from = isPower ? `pdu-top:out${(i % 8) + 1}` : `sw-top:eth${(i % 24) + 1}`;
      lines.push(
        `  - id: l-${i}`,
        `    type: ${isPower ? "power-ac" : "cat6"}`,
        `    from: ${from}`,
        "    to:",
        "      external: true",
        `      label: Feed L${i}`,
        "      exit: bottom",
        "      entryId: entry-l-bot",
      );
    }

    const yaml = lines.join("\n");
    const t0 = Date.now();
    const res = renderRack(yaml, { view: "rear" });
    const elapsedMs = Date.now() - t0;

    expect(res.ok).toBe(true);
    expect(elapsedMs).toBeLessThan(500);
  });
});
