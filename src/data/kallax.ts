import type {
  CubbyInsertSpec,
  CubbyInsertType,
  CubbyState,
  KallaxFinishId,
  KallaxFinishSpec,
  KallaxModelId,
  KallaxModelSpec,
  KallaxUnitInstance,
} from "../types/planner.ts";

/** Real-world IKEA Kallax geometry constants (cm) */
export const KALLAX_CONSTANTS = {
  CUBBY_INNER_W: 33.5,
  CUBBY_INNER_H: 33.5,
  CUBBY_INNER_D: 39.0,
  OUTER_FRAME: 4.2,
  INNER_DIVIDER: 1.4,
  GLASS_SHELF_THICKNESS: 0.6,
  UNDERFRAME_HEIGHT: 18.0,
  RISER_HEIGHT: 7.0,
  BREATHING_MARGIN_CM: 2.0,
} as const;

/**
 * Spec tables: one tuple row per entry, converted to Records below.
 * Only fields that vary are authored; the rest derive:
 * - models: grid size parses from the id ("2x4" = 2 cols x 4 rows
 *   upright); name, article hint (via computeSpanCm) and canRotate
 *   derive from it; load limits are the constant 13 kg/cubby, 25 kg
 *   top. Flags: "underframe" = canUseUnderframe, "wall" =
 *   canWallMount. canWallMount stays authored per model - more than
 *   one rule fits eight models, so no inferred rule is encoded.
 * - finishes: shortName is the capitalized id unless the row gives
 *   one (Black, Sage).
 * - inserts: behavior booleans are exact functions of the id (storage
 *   inserts don't display; only the glass shelf splits; glass door
 *   and the storage inserts keep dust out).
 * Flag strings are deliberately untyped - a typo'd flag is silently
 * ignored. The fromEntries casts also give up the compile-time
 * guarantee that every id is present (row ids are still checked
 * against the id unions); a missing row would surface as an undefined
 * spec at runtime instead of a type error. Tables sit under
 * oxfmt-ignore so each row stays on one line.
 */
type ModelRow = [id: KallaxModelId, flags: string, priceEstimateUsd: number, notes: string];

// oxfmt-ignore
const MODEL_ROWS: ModelRow[] = [
  ["1x3", "wall", 49.99, "Great as a slim flanking column or floating wall shelf."],
  ["1x4", "underframe wall", 59.99, "Horizontal credenza base for long sets like Titanic or Concorde."],
  ["2x2", "underframe wall", 49.99, "Compact anchor unit; easy to pair with 2×4s or wall-mount."],
  ["2x3", "underframe wall", 69.99, "Ideal waist-high display counter for tall UCS sets on top."],
  ["2x4", "underframe", 79.99, "The gold-standard Lego display unit—versatile vertical or horizontal."],
  ["3x4", "underframe", 119.99, "Generous mid-scale centerpiece with balanced odd-column symmetry."],
  ["4x4", "underframe", 159.99, "Statement gallery block; anchor top rail into two wall studs."],
  ["5x5", "", 249.99, "Massive 25-cubby collector wall; check ceiling clearance for top sets."],
];

export const KALLAX_MODELS = Object.fromEntries(
  MODEL_ROWS.map(([id, flags, priceEstimateUsd, recommendedNotes]) => {
    const [cols, rows] = id.split("x").map(Number);
    const flag = flags.split(" ");
    const spec: KallaxModelSpec = {
      id,
      name: `KALLAX ${cols}×${rows}`,
      articleHint: `${Math.round(computeSpanCm(cols))} × ${Math.round(computeSpanCm(rows))} cm`,
      cols,
      rows,
      canRotate: cols !== rows,
      canUseUnderframe: flag.includes("underframe"),
      canWallMount: flag.includes("wall"),
      priceEstimateUsd,
      maxLoadPerCubbyKg: 13,
      maxTopLoadKg: 25,
      recommendedNotes,
    };
    return [id, spec];
  }),
) as Record<KallaxModelId, KallaxModelSpec>;

export const KALLAX_MODEL_LIST: KallaxModelSpec[] = [
  KALLAX_MODELS["2x4"],
  KALLAX_MODELS["4x4"],
  KALLAX_MODELS["3x4"],
  KALLAX_MODELS["2x3"],
  KALLAX_MODELS["2x2"],
  KALLAX_MODELS["1x4"],
  KALLAX_MODELS["1x3"],
  KALLAX_MODELS["5x5"],
];

type FinishRow = [
  id: KallaxFinishId,
  name: string,
  shortName: string,
  frameColor: string,
  frameEdge: string,
  innerColor: string,
  backShadow: string,
  grainOpacity: number,
];

// oxfmt-ignore
const FINISH_ROWS: FinishRow[] = [
  ["white", "Matte White", "", "#f7f5f1", "#ded8cf", "#f0ece5", "rgba(40, 34, 28, 0.08)", 0],
  ["oak", "White Stained Oak Effect", "", "#cbb08c", "#9d805c", "#bfa27c", "rgba(56, 40, 22, 0.14)", 0.18],
  ["birch", "Light Birch Effect", "", "#e1cfb4", "#baa282", "#d6c2a5", "rgba(62, 48, 30, 0.12)", 0.12],
  ["walnut", "Walnut Effect", "", "#6e513b", "#4a3525", "#5e4431", "rgba(24, 16, 10, 0.24)", 0.22],
  ["black-brown", "Black-Brown", "Black", "#312e2b", "#1f1d1a", "#282522", "rgba(10, 9, 8, 0.35)", 0.08],
  ["grey-green", "Dark Grey-Green", "Sage", "#56635b", "#3e4942", "#4b5750", "rgba(20, 26, 22, 0.24)", 0.04],
];

export const KALLAX_FINISHES = Object.fromEntries(
  FINISH_ROWS.map(
    ([id, name, shortName, frameColor, frameEdge, innerColor, backShadow, grainOpacity]) => [
      id,
      {
        id,
        name,
        shortName: shortName || id[0].toUpperCase() + id.slice(1),
        frameColor,
        frameEdge,
        innerColor,
        backShadow,
        grainOpacity,
      } satisfies KallaxFinishSpec,
    ],
  ),
) as Record<KallaxFinishId, KallaxFinishSpec>;

export const KALLAX_FINISH_LIST: KallaxFinishSpec[] = Object.values(KALLAX_FINISHES);

type InsertRow = [
  id: CubbyInsertType,
  name: string,
  shortName: string,
  priceEstimateUsd: number,
  reductionsCm: [number, number, number],
  description: string,
];

// oxfmt-ignore
const INSERT_ROWS: InsertRow[] = [
  ["open", "Open Cubby", "Open", 0, [0, 0, 0], "Full 33.5 × 33.5 × 39 cm clearance for larger modulars and dioramas."],
  ["glass-door", "Glass Door Insert", "Glass", 25, [1.7, 1.7, 2], "Keeps dust off prized sets; reduces opening slightly to ~31.8 × 31.8 × 37 cm."],
  ["glass-shelf", "Glass Shelf Divider", "2-Tier", 15, [0.5, 0.6, 0.5], "Splits cubby into two ~16.2 cm tiers—ideal for cars, helmets, or dioramas."],
  ["riser", "Acrylic Stepped Riser", "Riser", 14, [0.5, 7, 0.5], "Adds tiered height for minifigures, BrickHeadz, and small vignettes."],
  ["drawers", "Insert with 2 Drawers", "Drawers", 25, [0, 0, 0], "Hides spare bricks, instruction manuals, and sorting trays cleanly."],
  ["cabinet-door", "Insert with Door", "Door", 20, [0, 0, 0], "Closed cabinet front for boxes and visual breathing room."],
];

export const CUBBY_INSERTS = Object.fromEntries(
  INSERT_ROWS.map(([id, name, shortName, priceEstimateUsd, reductions, description]) => [
    id,
    {
      id,
      name,
      shortName,
      description,
      priceEstimateUsd,
      widthReductionCm: reductions[0],
      heightReductionCm: reductions[1],
      depthReductionCm: reductions[2],
      allowsDisplay: id !== "drawers" && id !== "cabinet-door",
      splitsHorizontally: id === "glass-shelf",
      dustProtected: id === "glass-door" || id === "drawers" || id === "cabinet-door",
    } satisfies CubbyInsertSpec,
  ]),
) as Record<CubbyInsertType, CubbyInsertSpec>;

export const CUBBY_INSERT_LIST: CubbyInsertSpec[] = Object.values(CUBBY_INSERTS);

export function cubbyKey(row: number, col: number): string {
  return `${row}-${col}`;
}

export function getCubbyState(unit: KallaxUnitInstance, row: number, col: number): CubbyState {
  return unit.cubbies[cubbyKey(row, col)] ?? { insert: "open", ledOn: false };
}

export function getUnitGrid(unit: Pick<KallaxUnitInstance, "modelId" | "rotated">): {
  cols: number;
  rows: number;
} {
  const model = KALLAX_MODELS[unit.modelId];
  if (unit.rotated && model.canRotate) {
    return { cols: model.rows, rows: model.cols };
  }
  return { cols: model.cols, rows: model.rows };
}

export function computeSpanCm(count: number): number {
  return Number(
    (
      count * KALLAX_CONSTANTS.CUBBY_INNER_W +
      (count - 1) * KALLAX_CONSTANTS.INNER_DIVIDER +
      2 * KALLAX_CONSTANTS.OUTER_FRAME
    ).toFixed(1),
  );
}

/** Outer frame width, height, depth (cm), plus total occupied height including underframe */
export function getUnitDimensions(
  unit: Pick<KallaxUnitInstance, "modelId" | "rotated" | "mountMode">,
): {
  widthCm: number;
  frameHeightCm: number;
  depthCm: number;
  legHeightCm: number;
} {
  const { cols, rows } = getUnitGrid(unit);
  const widthCm = computeSpanCm(cols);
  const frameHeightCm = computeSpanCm(rows);
  const model = KALLAX_MODELS[unit.modelId];
  const legHeightCm =
    unit.mountMode === "underframe" && model.canUseUnderframe
      ? KALLAX_CONSTANTS.UNDERFRAME_HEIGHT
      : 0;
  return {
    widthCm,
    frameHeightCm,
    depthCm: KALLAX_CONSTANTS.CUBBY_INNER_D,
    legHeightCm,
  };
}

/** Y coordinate from floor (cm) of the very top surface of the unit */
export function getUnitTopYCm(unit: KallaxUnitInstance): number {
  const dims = getUnitDimensions(unit);
  return unit.yCm + dims.frameHeightCm;
}

/** Returns cubby rect relative to the top-left corner of the unit frame (cm) */
export function getCubbyLocalRect(
  row: number,
  col: number,
): { x: number; y: number; width: number; height: number } {
  const step = KALLAX_CONSTANTS.CUBBY_INNER_W + KALLAX_CONSTANTS.INNER_DIVIDER;
  return {
    x: KALLAX_CONSTANTS.OUTER_FRAME + col * step,
    y: KALLAX_CONSTANTS.OUTER_FRAME + row * step,
    width: KALLAX_CONSTANTS.CUBBY_INNER_W,
    height: KALLAX_CONSTANTS.CUBBY_INNER_H,
  };
}
