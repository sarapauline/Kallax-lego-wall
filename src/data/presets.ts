import type {
  CubbyInsertType,
  KallaxFinishId,
  KallaxModelId,
  KallaxUnitInstance,
  MountMode,
  PlacedSet,
  PresetLayout,
  WallConfig,
  WallPaintId,
  WallPaintSpec,
} from "../types/planner.ts";
import { CUBBY_INSERTS } from "./kallax.ts";

/**
 * Wall paints as tuple rows: [id, name, surface, surfaceNight,
 * baseboard, floor, textMuted]. The fromEntries cast gives up the
 * compile-time every-id-present guarantee (row ids are still checked
 * against the WallPaintId union).
 */
type PaintRow = [
  id: WallPaintId,
  name: string,
  surface: string,
  surfaceNight: string,
  baseboard: string,
  floor: string,
  textMuted: string,
];

// oxfmt-ignore
const PAINT_ROWS: PaintRow[] = [
  ["plaster", "Warm Plaster", "#f3eee6", "#1f1d1b", "#e2dcd2", "#d8c8b4", "#74685a"],
  ["gallery", "Gallery White", "#f7f7f5", "#1b1d20", "#e5e5e1", "#dcd0be", "#686c70"],
  ["sage", "Muted Sage", "#dfe6de", "#1b231e", "#cdd4cb", "#d2c2ad", "#5a685b"],
  ["sand", "Soft Sand", "#ebe1d0", "#231f19", "#dcd0bc", "#cbb598", "#73634f"],
  ["terracotta", "Terracotta Mist", "#ead8ce", "#251c19", "#dcc8bc", "#c9b39d", "#7b5e50"],
  ["slate", "Soft Slate", "#d9e0e5", "#171c22", "#c7d0d6", "#cabca9", "#53606c"],
];

export const WALL_PAINTS = Object.fromEntries(
  PAINT_ROWS.map(([id, name, surface, surfaceNight, baseboard, floor, textMuted]) => [
    id,
    { id, name, surface, surfaceNight, baseboard, floor, textMuted } satisfies WallPaintSpec,
  ]),
) as Record<WallPaintId, WallPaintSpec>;

export const WALL_PAINT_LIST: WallPaintSpec[] = Object.values(WALL_PAINTS);

/**
 * Preset units encode their cubby grid as one string per row, top row
 * first, one character per cubby: o=open, g=glass door, s=glass shelf,
 * r=riser, d=drawers, c=cabinet door. LED state is not encoded: in
 * every preset cubby the LED is on exactly when the insert allows
 * display, so it derives from the insert.
 */
const INSERT_BY_CHAR: Record<string, CubbyInsertType> = {
  o: "open",
  g: "glass-door",
  s: "glass-shelf",
  r: "riser",
  d: "drawers",
  c: "cabinet-door",
};

function unit(
  id: string,
  modelId: KallaxModelId,
  finishId: KallaxFinishId,
  rotated: boolean,
  mountMode: MountMode,
  xCm: number,
  yCm: number,
  grid: string[],
): KallaxUnitInstance {
  const cubbies: KallaxUnitInstance["cubbies"] = {};
  grid.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      const insert = INSERT_BY_CHAR[ch];
      cubbies[`${r}-${c}`] = { insert, ledOn: CUBBY_INSERTS[insert].allowsDisplay };
    });
  });
  return { id, modelId, finishId, rotated, mountMode, xCm, yCm, cubbies };
}

function cubby(
  setId: string,
  unitId: string,
  row: number,
  col: number,
  tier: "full" | "bottom" | "top" = "full",
): PlacedSet {
  return { setId, target: { kind: "cubby", unitId, row, col, tier } };
}

function top(setId: string, unitId: string, offsetXCm: number): PlacedSet {
  return { setId, target: { kind: "top", unitId, offsetXCm } };
}

/**
 * Preset builder: state name and activePresetId derive from the preset
 * id/name, preferredFinish from the units' finish, and the wall view
 * flags take their defaults (dimensions shown, guides/night off).
 */
function preset(input: {
  id: string;
  name: string;
  wall: Pick<WallConfig, "widthCm" | "heightCm" | "baseboardHeightCm" | "paintId" | "ledWarmth">;
  units: KallaxUnitInstance[];
  placedSets: PlacedSet[];
}): PresetLayout {
  return {
    id: input.id,
    name: input.name,
    state: {
      name: input.name,
      wall: {
        ...input.wall,
        showDimensions: true,
        showCenterGuide: false,
        nightPreview: false,
      },
      units: input.units,
      placedSets: input.placedSets,
      customSets: [],
      preferredFinish: input.units[0].finishId,
      activePresetId: input.id,
    },
  };
}

export const PRESET_LAYOUTS: PresetLayout[] = [
  preset({
    id: "balanced-gallery",
    name: "Balanced Gallery Wall",
    wall: {
      widthCm: 413,
      heightCm: 255,
      baseboardHeightCm: 11,
      paintId: "plaster",
      ledWarmth: "warm",
    },
    units: [
      unit("u-left", "2x4", "oak", false, "underframe", 54.4, 29, ["go", "so", "og", "dc"]),
      unit("u-center", "2x4", "oak", true, "underframe", 133.2, 29, ["ooso", "cddc"]),
      unit("u-right", "2x4", "oak", false, "underframe", 281.8, 29, ["og", "or", "go", "cd"]),
    ],
    placedSets: [
      // Top skyline
      top("lighthouse-21335", "u-left", 26),
      top("titanic-10294", "u-center", 5.8),
      top("great-wave-31208", "u-right", 12.4),
      // Left tower
      cubby("vader-helmet-75304", "u-left", 0, 0),
      cubby("orchid-10311", "u-left", 0, 1),
      cubby("trench-run-75329", "u-left", 1, 0, "top"),
      cubby("brickheadz-duo", "u-left", 1, 0, "bottom"),
      cubby("boutique-hotel-10297", "u-left", 1, 1),
      cubby("r2d2-75379", "u-left", 2, 0),
      cubby("mando-helmet-75328", "u-left", 2, 1),
      // Center credenza top row
      cubby("aframe-cabin-21338", "u-center", 0, 0),
      cubby("bonsai-10281", "u-center", 0, 1),
      cubby("succulents-10309", "u-center", 0, 2, "bottom"),
      cubby("typewriter-21327", "u-center", 0, 2, "top"),
      cubby("jazz-club-10312", "u-center", 0, 3),
      // Right tower
      cubby("roses-10328", "u-right", 0, 0),
      cubby("sorting-hat-76429", "u-right", 0, 1),
      cubby("taj-mahal-21056", "u-right", 1, 0),
      cubby("minifig-frame-24", "u-right", 1, 1),
      cubby("retro-radio-10334", "u-right", 2, 0),
    ],
  }),
  preset({
    id: "collector-statement",
    name: "Collector's Statement Wall",
    wall: {
      widthCm: 360,
      heightCm: 255,
      baseboardHeightCm: 11,
      paintId: "sage",
      ledWarmth: "warm",
    },
    units: [
      unit("c-left", "1x4", "white", false, "floor", 58, 11, ["g", "o", "s", "d"]),
      unit("c-mid", "4x4", "white", false, "floor", 106.7, 11, ["oggo", "soor", "ooso", "cddc"]),
      unit("c-right", "1x4", "white", false, "floor", 260.1, 11, ["g", "o", "s", "d"]),
    ],
    placedSets: [
      top("saturn-v-21309", "c-mid", 23.3),
      cubby("vader-helmet-75304", "c-left", 0, 0),
      cubby("orchid-10311", "c-left", 1, 0),
      cubby("speed-champions-963", "c-left", 2, 0, "top"),
      cubby("brickheadz-duo", "c-left", 2, 0, "bottom"),
      cubby("mando-helmet-75328", "c-right", 0, 0),
      cubby("roses-10328", "c-right", 1, 0),
      cubby("trench-run-75329", "c-right", 2, 0, "bottom"),
      cubby("boutique-hotel-10297", "c-mid", 0, 0),
      cubby("r2d2-75379", "c-mid", 0, 1),
      cubby("sorting-hat-76429", "c-mid", 0, 2),
      cubby("jazz-club-10312", "c-mid", 0, 3),
      cubby("typewriter-21327", "c-mid", 1, 0, "bottom"),
      cubby("aframe-cabin-21338", "c-mid", 1, 1),
      cubby("bonsai-10281", "c-mid", 1, 2),
      cubby("minifig-frame-24", "c-mid", 1, 3),
      cubby("taj-mahal-21056", "c-mid", 2, 0),
      cubby("retro-radio-10334", "c-mid", 2, 3),
    ],
  }),
  preset({
    id: "cozy-nook",
    name: "Cozy Living Room Nook",
    wall: {
      widthCm: 250,
      heightCm: 245,
      baseboardHeightCm: 10,
      paintId: "sand",
      ledWarmth: "soft-amber",
    },
    units: [
      unit("n-base", "2x4", "walnut", true, "underframe", 51.7, 28, ["ogog", "dccd"]),
      unit("n-float", "1x3", "walnut", true, "wall-mounted", 69.2, 158, ["oso"]),
    ],
    placedSets: [
      top("concorde-10318", "n-base", 20.8),
      top("starry-night-21333", "n-float", 36.8),
      cubby("bonsai-10281", "n-base", 0, 0),
      cubby("vader-helmet-75304", "n-base", 0, 1),
      cubby("aframe-cabin-21338", "n-base", 0, 2),
      cubby("mando-helmet-75328", "n-base", 0, 3),
      cubby("orchid-10311", "n-float", 0, 0),
      cubby("brickheadz-duo", "n-float", 0, 1, "bottom"),
      cubby("speed-champions-963", "n-float", 0, 1, "top"),
      cubby("retro-radio-10334", "n-float", 0, 2),
    ],
  }),
];
