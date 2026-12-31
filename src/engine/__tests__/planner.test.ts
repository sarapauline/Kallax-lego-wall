import { describe, expect, it } from "vitest";
import { CUBBY_INSERTS, computeSpanCm, getUnitDimensions } from "../../data/kallax.ts";
import { findSetById, PRESEEDED_LEGO_SETS } from "../../data/legoCatalog.ts";
import { PRESET_LAYOUTS } from "../../data/presets.ts";
import type {
  CubbyInsertType,
  CubbyTier,
  KallaxUnitInstance,
  PlacedSet,
  WallConfig,
} from "../../types/planner.ts";
import { autoArrangeSets } from "../autoLayout.ts";
import {
  evaluatePlacedSet,
  evaluateSetInCubby,
  evaluateSetOnTop,
  findNearestNonOverlappingX,
  findOpenXForNewUnit,
  getCubbyAvailableDims,
  normalizeTierForInsert,
  remapUnitAfterRotation,
  trySmartRotateUnit,
  unitsOverlap,
} from "../fit.ts";
import { scoreWallLayout } from "../scoring.ts";
import { buildShoppingList, parseLegoCsv } from "../shoppingList.ts";

describe("Kallax geometry", () => {
  it("matches official IKEA outer dimensions closely", () => {
    expect(computeSpanCm(1)).toBeCloseTo(41.9, 1);
    expect(computeSpanCm(2)).toBeCloseTo(76.8, 1);
    expect(computeSpanCm(3)).toBeCloseTo(111.7, 1);
    expect(computeSpanCm(4)).toBeCloseTo(146.6, 1);
    expect(computeSpanCm(5)).toBeCloseTo(181.5, 1);
  });

  it("swaps width and height when rotated and adds underframe height", () => {
    const vertical = getUnitDimensions({ modelId: "2x4", rotated: false, mountMode: "floor" });
    const horiz = getUnitDimensions({ modelId: "2x4", rotated: true, mountMode: "underframe" });
    expect(horiz.widthCm).toBe(vertical.frameHeightCm);
    expect(horiz.frameHeightCm).toBe(vertical.widthCm);
    expect(horiz.legHeightCm).toBe(18);
  });
});

describe("Fit engine", () => {
  const unit = PRESET_LAYOUTS[0].state.units[0]; // u-left
  const wall = PRESET_LAYOUTS[0].state.wall;

  it("detects clean fit for Bonsai Tree inside open cubby", () => {
    const bonsai = PRESEEDED_LEGO_SETS.find((s) => s.id === "bonsai-10281")!;
    const res = evaluateSetInCubby(bonsai, unit, 0, 1);
    expect(res.severity).toBe("perfect");
    expect(res.fits).toBe(true);
  });

  it("detects too-large for Titanic inside cubby", () => {
    const titanic = PRESEEDED_LEGO_SETS.find((s) => s.id === "titanic-10294")!;
    const res = evaluateSetInCubby(titanic, unit, 0, 1);
    expect(res.severity).toBe("too-large");
    expect(res.fits).toBe(false);
  });

  it("detects glass-shelf half-tier height limit", () => {
    const boutique = PRESEEDED_LEGO_SETS.find((s) => s.id === "boutique-hotel-10297")!;
    // u-left row 1 col 0 is glass-shelf
    const res = evaluateSetInCubby(boutique, unit, 1, 0);
    expect(res.severity).toBe("too-large");
  });

  it("marks drawers cubby as blocked", () => {
    const r2d2 = PRESEEDED_LEGO_SETS.find((s) => s.id === "r2d2-75379")!;
    // u-left row 3 col 0 is drawers
    const res = evaluateSetInCubby(r2d2, unit, 3, 0);
    expect(res.severity).toBe("blocked");
  });

  it("checks top-shelf depth overhang for Millennium Falcon", () => {
    const falcon = PRESEEDED_LEGO_SETS.find((s) => s.id === "falcon-ucs-75192")!;
    const centerUnit = PRESET_LAYOUTS[0].state.units[1];
    const res = evaluateSetOnTop(falcon, centerUnit, wall, 31);
    expect(res.severity).toBe("overhang");
  });
});

describe("Tier-aware fit", () => {
  const wall = PRESET_LAYOUTS[0].state.wall;
  const unitWith = (insert: CubbyInsertType): KallaxUnitInstance => ({
    id: "u-tier",
    modelId: "2x2",
    finishId: "white",
    rotated: false,
    mountMode: "floor",
    xCm: 0,
    yCm: 0,
    cubbies: { "0-0": { insert, ledOn: false } },
  });
  const setById = (id: string) => PRESEEDED_LEGO_SETS.find((s) => s.id === id)!;
  const verdict = (setId: string, insert: CubbyInsertType, tier: CubbyTier) =>
    evaluateSetInCubby(setById(setId), unitWith(insert), 0, 0, { tier });

  it("gives half tiers 16.4 cm and full tier the whole cubby height", () => {
    expect(getCubbyAvailableDims("glass-shelf", "top")).toEqual({
      width: 33,
      depth: 38.5,
      height: 16.4,
    });
    expect(getCubbyAvailableDims("glass-shelf", "bottom").height).toBe(16.4);
    expect(getCubbyAvailableDims("glass-shelf", "full").height).toBe(33.5);
    // Non-split inserts: full keeps the insert's height reduction.
    expect(getCubbyAvailableDims("open", "full").height).toBe(33.5);
    expect(getCubbyAvailableDims("glass-door", "full")).toEqual({
      width: 31.8,
      depth: 37,
      height: 31.8,
    });
    expect(getCubbyAvailableDims("riser", "full").height).toBe(26.5);
    // Stale half tiers in non-split cubbies evaluate by their label.
    expect(getCubbyAvailableDims("open", "top").height).toBe(16.4);
    expect(getCubbyAvailableDims("glass-door", "bottom").height).toBe(16.4);
    expect(getCubbyAvailableDims("riser", "top").height).toBe(16.4);
    // Omitting tier defaults to the tier the insert implies.
    expect(getCubbyAvailableDims("glass-shelf").height).toBe(16.4);
    expect(getCubbyAvailableDims("open").height).toBe(33.5);
  });

  it("fits a tall set spanning both glass-shelf tiers, but not in one tier", () => {
    // Boutique Hotel is 32 cm tall: spans both tiers, fits neither alone.
    expect(verdict("boutique-hotel-10297", "glass-shelf", "full").severity).toBe("tight");
    expect(verdict("boutique-hotel-10297", "glass-shelf", "full").fits).toBe(true);
    expect(verdict("boutique-hotel-10297", "glass-shelf", "top").severity).toBe("too-large");
    expect(verdict("boutique-hotel-10297", "glass-shelf", "bottom").severity).toBe("too-large");
    // Bonsai Tree (18 cm) likewise only fits spanning.
    expect(verdict("bonsai-10281", "glass-shelf", "full").severity).toBe("perfect");
    expect(verdict("bonsai-10281", "glass-shelf", "bottom").fits).toBe(false);
    // A short set still fits a single tier.
    expect(verdict("trench-run-75329", "glass-shelf", "top").fits).toBe(true);
  });

  it("evaluates stale half tiers in non-split cubbies at half height", () => {
    expect(verdict("bonsai-10281", "open", "full").severity).toBe("perfect");
    expect(verdict("bonsai-10281", "open", "top").severity).toBe("too-large");
    expect(verdict("bonsai-10281", "open", "bottom").severity).toBe("too-large");
    // Orchid (30 cm) fits behind a glass door at full height only.
    expect(verdict("orchid-10311", "glass-door", "full").fits).toBe(true);
    expect(verdict("orchid-10311", "glass-door", "top").fits).toBe(false);
    // Minifigure stand (18 cm) fits on a riser at full height only.
    expect(verdict("minifig-frame-24", "riser", "full").fits).toBe(true);
    expect(verdict("minifig-frame-24", "riser", "bottom").fits).toBe(false);
  });

  it("threads the placed set's tier through evaluatePlacedSet", () => {
    const boutique = setById("boutique-hotel-10297");
    const spanning: PlacedSet = {
      setId: boutique.id,
      target: { kind: "cubby", unitId: "u-tier", row: 0, col: 0, tier: "full" },
    };
    expect(evaluatePlacedSet(spanning, boutique, [unitWith("glass-shelf")], wall).fits).toBe(true);
    const staleTop: PlacedSet = {
      setId: "bonsai-10281",
      target: { kind: "cubby", unitId: "u-tier", row: 0, col: 0, tier: "top" },
    };
    expect(
      evaluatePlacedSet(staleTop, setById("bonsai-10281"), [unitWith("open")], wall).severity,
    ).toBe("too-large");
  });

  it("normalizes tiers when a cubby's insert changes", () => {
    expect(normalizeTierForInsert("full", "glass-shelf")).toBe("bottom");
    expect(normalizeTierForInsert("top", "glass-shelf")).toBe("top");
    expect(normalizeTierForInsert("bottom", "glass-shelf")).toBe("bottom");
    for (const insert of ["open", "glass-door", "riser", "drawers", "cabinet-door"] as const) {
      expect(normalizeTierForInsert("top", insert)).toBe("full");
      expect(normalizeTierForInsert("bottom", insert)).toBe("full");
      expect(normalizeTierForInsert("full", insert)).toBe("full");
    }
  });

  it("auto-arranges into tier-consistent cubbies that fit", () => {
    const state = PRESET_LAYOUTS[0].state;
    const ids = [
      "bonsai-10281",
      "trench-run-75329",
      "brickheadz-duo",
      "speed-champions-963",
      "vader-helmet-75304",
      "r2d2-75379",
      "boutique-hotel-10297",
      "dagobah-75330",
    ];
    for (const placed of autoArrangeSets(state, ids)) {
      if (placed.target.kind !== "cubby") continue;
      const unit = state.units.find((u) => u.id === placed.target.unitId)!;
      const insert = unit.cubbies[`${placed.target.row}-${placed.target.col}`]?.insert ?? "open";
      if (CUBBY_INSERTS[insert].splitsHorizontally) {
        expect(placed.target.tier).not.toBe("full");
      } else {
        expect(placed.target.tier).toBe("full");
      }
      const set = findSetById(placed.setId, state.customSets)!;
      expect(evaluatePlacedSet(placed, set, state.units, state.wall).fits).toBe(true);
    }
  });
});

describe("Non-overlapping placement & collision-aware smart rotation", () => {
  const baseWall: WallConfig = {
    widthCm: 300,
    heightCm: 245,
    baseboardHeightCm: 8,
    paintId: "plaster",
    ledWarmth: "warm",
    showDimensions: true,
    showCenterGuide: false,
    nightPreview: false,
  };

  const makeUnit = (
    id: string,
    modelId: KallaxUnitInstance["modelId"],
    xCm: number,
    overrides: Partial<KallaxUnitInstance> = {},
  ): KallaxUnitInstance => ({
    id,
    modelId,
    finishId: "white",
    rotated: false,
    mountMode: "floor",
    xCm,
    yCm: 8,
    cubbies: {},
    ...overrides,
  });

  it("allows 0 cm touching adjacency and clamps overlapping drags flush beside neighbors", () => {
    const fixed = makeUnit("u1", "2x4", 100); // spans 100..176.8
    const fixedW = getUnitDimensions(fixed).widthCm;

    // Exact flush touching on the right edge (0 cm gap) is valid and not blocked
    const flushRight = findNearestNonOverlappingX(
      makeUnit("u2", "2x4", 100 + fixedW),
      [fixed],
      300,
    );
    expect(flushRight).not.toBeNull();
    expect(flushRight!.wasBlocked).toBe(false);
    expect(flushRight!.xCm).toBeCloseTo(100 + fixedW, 1);

    // Dragging right on top of `fixed` gets clamped flush with zero overlap
    const overlapping = findNearestNonOverlappingX(makeUnit("u2", "2x4", 120), [fixed], 300);
    expect(overlapping).not.toBeNull();
    expect(overlapping!.wasBlocked).toBe(true);
    expect(unitsOverlap(fixed, makeUnit("u2", "2x4", overlapping!.xCm))).toBe(false);
  });

  it("places newly added units without overlapping existing units and expands wall only when full", () => {
    const u1 = makeUnit("u1", "4x4", 10); // 10..156.6
    const u2 = makeUnit("u2", "4x4", 160); // 160..306.6 on 310 cm wall
    const spot = findOpenXForNewUnit(makeUnit("u3", "2x4", 0), [u1, u2], 310);
    const placed = makeUnit("u3", "2x4", spot.xCm);
    expect(unitsOverlap(placed, u1)).toBe(false);
    expect(unitsOverlap(placed, u2)).toBe(false);
    expect(spot.requiredWallWidthCm).toBeGreaterThan(310);
  });

  it("auto-nudges a rotating unit to avoid overlap and reports clear fit reason when blocked", () => {
    const left = makeUnit("u1", "2x4", 0); // 0..76.8
    const right = makeUnit("u2", "2x4", 80); // 80..156.8

    // Rotating `left` horizontal (146.6 cm wide) beside `right` on a 320 cm wall nudges cleanly past `right`
    const roomyWall = { ...baseWall, widthCm: 320 };
    const res = trySmartRotateUnit(left, [left, right], roomyWall);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.nudged).toBe(true);
      const rotatedLeft = { ...left, rotated: true, xCm: res.xCm, yCm: res.yCm };
      expect(unitsOverlap(rotatedLeft, right)).toBe(false);
    }

    // On a tight 180 cm wall with `right` at x=80, rotating `left` (needs 146.6 cm) cannot fit
    const tightWall = { ...baseWall, widthCm: 180 };
    const blocked = trySmartRotateUnit(left, [left, right], tightWall);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.reason).toContain("needs 147 cm wide");
    }
  });

  it("remaps cubby inserts and placed sets losslessly across vertical <-> horizontal rotation", () => {
    const unit = makeUnit("u1", "2x4", 20, {
      cubbies: {
        "3-1": { insert: "drawers", ledOn: false },
        "0-0": { insert: "glass-door", ledOn: true },
      },
    });
    const placedSets: PlacedSet[] = [
      {
        setId: "bonsai-10281",
        target: { kind: "cubby", unitId: "u1", row: 2, col: 1, tier: "full" },
      },
      { setId: "titanic-10294", target: { kind: "top", unitId: "u1", offsetXCm: 60 } },
    ];

    const rotatedOnce = remapUnitAfterRotation(unit, placedSets, () => 25);
    expect(rotatedOnce.cubbies["1-3"]).toEqual({ insert: "drawers", ledOn: false });
    expect(rotatedOnce.cubbies["0-0"]).toEqual({ insert: "glass-door", ledOn: true });
    expect(rotatedOnce.placedSets[0].target).toEqual({
      kind: "cubby",
      unitId: "u1",
      row: 1,
      col: 2,
      tier: "full",
    });

    // Round-tripping back to vertical restores exact original cubby and set indices
    const horizUnit: KallaxUnitInstance = { ...unit, rotated: true, cubbies: rotatedOnce.cubbies };
    const rotatedBack = remapUnitAfterRotation(horizUnit, rotatedOnce.placedSets, () => 25);
    expect(rotatedBack.cubbies["3-1"]).toEqual({ insert: "drawers", ledOn: false });
    expect(rotatedBack.placedSets[0].target).toEqual({
      kind: "cubby",
      unitId: "u1",
      row: 2,
      col: 1,
      tier: "full",
    });
  });
});

describe("Presets, scoring, auto-layout, and CSV", () => {
  it("scores the default Balanced Gallery Wall highly", () => {
    const score = scoreWallLayout(PRESET_LAYOUTS[0].state);
    expect(score.total).toBeGreaterThanOrEqual(85);
    expect(score.fitCounts.tooLarge).toBe(0);
  });

  it("scores all built-in presets with zero red errors", () => {
    for (const preset of PRESET_LAYOUTS) {
      const score = scoreWallLayout(preset.state);
      expect(score.fitCounts.tooLarge).toBe(0);
    }
  });

  it("auto-arranges a mixed set list without dropping any sets", () => {
    const state = PRESET_LAYOUTS[0].state;
    const ids = [
      "titanic-10294",
      "bonsai-10281",
      "vader-helmet-75304",
      "trench-run-75329",
      "r2d2-75379",
      "aframe-cabin-21338",
    ];
    const arranged = autoArrangeSets(state, ids);
    expect(arranged).toHaveLength(ids.length);
  });

  it("builds a complete shopping list and parses CSV rows", () => {
    const summary = buildShoppingList(PRESET_LAYOUTS[0].state);
    expect(summary.totalEstimateUsd).toBeGreaterThan(200);
    expect(summary.anchorBracketsNeeded).toBeGreaterThan(0);

    const parsed = parseLegoCsv(
      "Set Number,Name,Parts,Width,Depth,Height\n10305,Lion Knights Castle,4514,44,33,38",
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0].dims.width).toBe(44);
    expect(parsed[0].preferTop).toBe(true);
  });

  it("parses quoted newlines, escaped quotes, BOM, and semicolon CSVs", () => {
    const quoted = parseLegoCsv(
      'Set Number,Name,Parts\n10305,"Lion\nKnights ""Castle""",4514\n10306,Other Set,100',
    );
    expect(quoted.map((s) => [s.setNumber, s.name, s.pieces])).toEqual([
      ["10305", 'Lion\nKnights "Castle"', 4514],
      ["10306", "Other Set", 100],
    ]);
    expect(parseLegoCsv("\uFEFFSet Number;Name;Parts\n10305;Castle;4514")[0].name).toBe("Castle");
    // Duplicate headers: first match wins, as before PapaParse (array mode).
    expect(parseLegoCsv("Set Number,Name,Name,Parts\n1,First,Second,100")[0].name).toBe("First");
  });
});
