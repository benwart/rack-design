import { describe, expect, it } from "vitest";
import { parseRackYaml } from "../../src/dsl/index.js";
import { MAX_INSTALLED_MODULES, MAX_MODULE_BAYS } from "../../src/dsl/validators.js";

describe("DSL dual-face module bays, bay range shorthand, and 48-bay cap", () => {
  it("parses moduleBays with face: both cleanly", () => {
    const result = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    moduleBays:
      - id: ks-1
        widthMm: 15
        heightMm: 22
        face: both
      - id: ks-2
        widthMm: 15
        face: front
      - id: ks-3
        widthMm: 15
        face: rear
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    const bays = result.spec?.devices[0]?.moduleBays;
    expect(bays?.map((b) => [b.id, b.face])).toEqual([
      ["ks-1", "both"],
      ["ks-2", "front"],
      ["ks-3", "rear"],
    ]);
  });

  it("rejects invalid module bay face values", () => {
    const result = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    moduleBays:
      - id: ks-1
        widthMm: 15
        face: sideways
`);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((d) => d.code === "INVALID_FACE")).toBe(true);
  });

  it("expands same-prefix bay range shorthand (bay: ks-1..ks-12)", () => {
    const result = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bay: ks-1..ks-12
        slug: keystone-cat6-rj45
        name: Cat6 Jack
        formFactor: keystone
`);
    expect(result.ok).toBe(true);
    expect(result.diagnostics).toEqual([]);
    const modules = result.spec?.devices[0]?.modules ?? [];
    expect(modules).toHaveLength(12);
    expect(modules.map((m) => m.bay)).toEqual(Array.from({ length: 12 }, (_, i) => `ks-${i + 1}`));
    expect(modules.every((m) => m.slug === "keystone-cat6-rj45")).toBe(true);
    expect(modules.every((m) => m.name === "Cat6 Jack")).toBe(true);
    expect(modules.every((m) => m.formFactor === "keystone")).toBe(true);
  });

  it("expands short right-hand range shorthand (bays: ks-1..12)", () => {
    const result = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..12
        slug: keystone-cat6a-rj45
`);
    expect(result.ok).toBe(true);
    const modules = result.spec?.devices[0]?.modules ?? [];
    expect(modules).toHaveLength(12);
    expect(modules.map((m) => m.bay)).toEqual(Array.from({ length: 12 }, (_, i) => `ks-${i + 1}`));
  });

  it("preserves zero-padding in bay ranges (bays: ks-01..ks-04 and ks-09..12)", () => {
    const result = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-01..ks-04
        slug: keystone-blank
      - bays: ks-09..12
        slug: keystone-blank
`);
    expect(result.ok).toBe(true);
    const modules = result.spec?.devices[0]?.modules ?? [];
    expect(modules.map((m) => m.bay)).toEqual([
      "ks-01",
      "ks-02",
      "ks-03",
      "ks-04",
      "ks-09",
      "ks-10",
      "ks-11",
      "ks-12",
    ]);
  });

  it("expands pure numeric ranges up to 48 (bays: 1..48)", () => {
    const result = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: 1..48
        slug: keystone-cat6-rj45
`);
    expect(result.ok).toBe(true);
    const modules = result.spec?.devices[0]?.modules ?? [];
    expect(modules).toHaveLength(48);
    expect(modules[0]?.bay).toBe("1");
    expect(modules[47]?.bay).toBe("48");
  });

  it("rejects entries specifying both bay and bays with INVALID_MODULE_BAY_RANGE", () => {
    const result = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bay: ks-1
        bays: ks-1..ks-4
        slug: keystone-blank
`);
    expect(result.ok).toBe(false);
    expect(result.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);
  });

  it("rejects descending ranges, mismatched prefixes, malformed ranges, and baySpan > 1 on ranges", () => {
    const descending = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-12..ks-1
        slug: keystone-blank
`);
    expect(descending.ok).toBe(false);
    expect(descending.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);

    const mismatched = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..bay-4
        slug: keystone-blank
`);
    expect(mismatched.ok).toBe(false);
    expect(mismatched.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);

    const chained = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..ks-2..ks-3
        slug: keystone-blank
`);
    expect(chained.ok).toBe(false);
    expect(chained.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);

    const unsafeInt = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-99999999999999999999..ks-99999999999999999999
        slug: keystone-blank
`);
    expect(unsafeInt.ok).toBe(false);
    expect(unsafeInt.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);

    const tooLongId = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ${"a".repeat(63)}1..${"a".repeat(63)}10
        slug: keystone-blank
`);
    expect(tooLongId.ok).toBe(false);
    expect(tooLongId.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);

    const baySpanTwo = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..ks-4
        baySpan: 2
        slug: keystone-blank
`);
    expect(baySpanTwo.ok).toBe(false);
    expect(baySpanTwo.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);

    const baySpanOne = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..ks-2
        baySpan: 1
        slug: keystone-blank
`);
    expect(baySpanOne.ok).toBe(true);
    expect(baySpanOne.spec?.devices[0]?.modules).toHaveLength(2);
  });

  it("blocks range explosion and cumulative > 48 without DoS", () => {
    const explosion = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..ks-999999
        slug: keystone-blank
`);
    expect(explosion.ok).toBe(false);
    expect(explosion.diagnostics.some((d) => d.code === "MAX_INSTALLED_MODULES_EXCEEDED")).toBe(
      true,
    );

    const cumulativeRanges = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..ks-30
        slug: keystone-blank
      - bays: ks-31..ks-49
        slug: keystone-blank
`);
    expect(cumulativeRanges.ok).toBe(false);
    expect(
      cumulativeRanges.diagnostics.some((d) => d.code === "MAX_INSTALLED_MODULES_EXCEEDED"),
    ).toBe(true);

    const cumulativeRangePlusSingle = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: ks-1..ks-48
        slug: keystone-blank
      - bay: ks-49
        slug: keystone-blank
`);
    expect(cumulativeRangePlusSingle.ok).toBe(false);
    expect(
      cumulativeRangePlusSingle.diagnostics.some(
        (d) => d.code === "MAX_INSTALLED_MODULES_EXCEEDED",
      ),
    ).toBe(true);
  });

  it("enforces the 48-bay and 48-installed-module caps accurately", () => {
    expect(MAX_MODULE_BAYS).toBe(48);
    expect(MAX_INSTALLED_MODULES).toBe(48);

    const ok48 = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-48
    uStart: 1
    uHeight: 2
    moduleBays:
${Array.from({ length: 48 }, (_, i) => `      - id: ks-${i + 1}\n        widthMm: 15\n        face: both`).join("\n")}
    modules:
      - bays: ks-1..ks-48
        slug: keystone-cat6-rj45
`);
    expect(ok48.ok).toBe(true);
    expect(ok48.spec?.devices[0]?.moduleBays).toHaveLength(48);
    expect(ok48.spec?.devices[0]?.modules).toHaveLength(48);

    const fail49Bays = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-49
    uStart: 1
    uHeight: 2
    moduleBays:
${Array.from({ length: 49 }, (_, i) => `      - id: ks-${i + 1}\n        widthMm: 15`).join("\n")}
`);
    expect(fail49Bays.ok).toBe(false);
    expect(fail49Bays.diagnostics.some((d) => d.code === "MAX_MODULE_BAYS_EXCEEDED")).toBe(true);

    const fail49Modules = parseRackYaml(`
uTotal: 4
devices:
  - id: pp-49
    uStart: 1
    uHeight: 2
    modules:
      - bays: ks-1..ks-49
        slug: keystone-cat6-rj45
`);
    expect(fail49Modules.ok).toBe(false);
    expect(fail49Modules.diagnostics.some((d) => d.code === "MAX_INSTALLED_MODULES_EXCEEDED")).toBe(
      true,
    );
  });

  it("rejects oversized adversarial bay range strings in linear time without ReDoS", () => {
    const adversarial = `${"a".repeat(50_000)}..1`;
    const yaml = `
uTotal: 4
devices:
  - id: pp-1
    uStart: 1
    uHeight: 1
    modules:
      - bays: "${adversarial}"
        slug: keystone-blank
`;
    const startedAt = Date.now();
    const res = parseRackYaml(yaml);
    const elapsedMs = Date.now() - startedAt;

    expect(res.ok).toBe(false);
    expect(res.diagnostics.some((d) => d.code === "INVALID_MODULE_BAY_RANGE")).toBe(true);
    expect(elapsedMs).toBeLessThan(100);
  });
});
