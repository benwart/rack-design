import { describe, expect, it } from "vitest";
import { computeSideBundleTies, renderRack } from "../../src/index.js";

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

function hasVerticalSegmentAt(
  segs: readonly ParsedStraightSeg[],
  xMin: number,
  xMax: number,
  yCenter: number,
): boolean {
  for (const seg of segs) {
    if (Math.abs(seg.x1 - seg.x2) > 0.1) continue;
    const x = (seg.x1 + seg.x2) / 2;
    const yLo = Math.min(seg.y1, seg.y2);
    const yHi = Math.max(seg.y1, seg.y2);
    if (x >= xMin - 0.5 && x <= xMax + 0.5 && yCenter >= yLo - 0.5 && yCenter <= yHi + 0.5) {
      return true;
    }
  }
  return false;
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

    // At U6, all 5 cables from the rear 5-cable bundle must be wrapped together in one wide bundle strap
    const expectedRearBundle = [
      "rd-c-av-sdi-rtr-sw",
      "rd-c-av-xlr-wless",
      "rd-c-av-dmx-truss",
      "rd-c-av-sacn-io",
      "rd-c-av-foh-ext",
    ];
    const wideBundle = multiCableBundles.find((t) =>
      expectedRearBundle.every((id) => t.cableIds.includes(id)),
    );
    expect(wideBundle).toBeDefined();
    expect(wideBundle?.spanMm ?? 0).toBeGreaterThan(25);

    // Rear U10 (xlr-wless + dmx-truss) and U2 (foh-ext + aes50-stage) bundles are also preserved in left view
    expect(
      multiCableBundles.some(
        (t) => t.cableIds.includes("rd-c-av-xlr-wless") && t.cableIds.includes("rd-c-av-dmx-truss"),
      ),
    ).toBe(true);
    expect(
      multiCableBundles.some(
        (t) => t.cableIds.includes("rd-c-av-foh-ext") && t.cableIds.includes("rd-c-av-aes50-stage"),
      ),
    ).toBe(true);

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

    // Every tie in left and right views must physically intersect EVERY referenced cable's actual rendered vertical segment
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

        for (const cableId of tie.cableIds) {
          const segs = sideCables.get(cableId);
          expect(segs, `${label} tie references missing side cable ${cableId}`).toBeDefined();
          expect(
            hasVerticalSegmentAt(segs ?? [], xMin, xMax, tieCenterY),
            `${label} orphan tie at y=${tieCenterY} x=[${xMin},${xMax}] has no vertical segment for ${cableId}`,
          ).toBe(true);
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

  it("maintains zero orphan side-view ties across every example in docs/examples.md", async () => {
    const blocks = await loadExampleRackBlocks();
    expect(blocks.length).toBeGreaterThan(0);

    for (let idx = 0; idx < blocks.length; idx++) {
      const yaml = blocks[idx] ?? "";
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

        for (const tie of ties) {
          const tieCenterY = tie.bandY + tie.bandHeight / 2;
          const xMin = tie.bandX;
          const xMax = tie.bandX + tie.bandWidth;
          expect(Number.isFinite(tie.bandX)).toBe(true);
          expect(Number.isFinite(tie.bandY)).toBe(true);
          expect(tie.spanMm).toBeGreaterThan(0);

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
        }
      }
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
});
