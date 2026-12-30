import type { LegoSet, LegoSilhouette, LegoTheme } from "../types/planner.ts";

export const THEME_COLORS: Record<LegoTheme, string> = {
  "Star Wars": "#3d4856",
  "Icons & Modulars": "#b75d43",
  Botanicals: "#4d7c5f",
  "Technic & Cars": "#c44536",
  "Ideas & Architecture": "#3f6e8c",
  "Harry Potter": "#7b4b5c",
  "Art & Wall": "#476a96",
  "BrickHeadz & Mini": "#c68b2e",
};

/** Theme order is THEME_COLORS key order. */
export const LEGO_THEMES = Object.keys(THEME_COLORS) as LegoTheme[];

/**
 * Curated pre-seeded catalog of popular Lego display sets with approximate
 * real-world display dimensions (W × D × H in cm), grouped by theme; the
 * grouping injects each set's theme.
 *
 * One tuple row per set so the catalog reads as a table:
 * [id, setNumber, name, pieces, [W, D, H], primary, accent, silhouette,
 *  flags, notes, alt?]
 * flags is a space-separated string: "top" = preferTop, "side" =
 * canTurnSideways. It is deliberately untyped - a typo'd flag is
 * silently ignored, so check spelling when editing rows. alt, present
 * only on Saturn V, is [[W, D, H], label] for the alternate orientation.
 * The whole table sits under one oxfmt-ignore: rows run ~200 chars and
 * the formatter would otherwise explode each row one field per line.
 */
type SetRow = [
  id: string,
  setNumber: string,
  name: string,
  pieces: number,
  dims: [number, number, number],
  primaryColor: string,
  accentColor: string,
  silhouette: LegoSilhouette,
  flags: string,
  notes: string,
  alt?: [[number, number, number], string],
];

function themed(theme: LegoTheme, rows: SetRow[]): LegoSet[] {
  return rows.map(
    ([
      id,
      setNumber,
      name,
      pieces,
      dims,
      primaryColor,
      accentColor,
      silhouette,
      flags,
      notes,
      alt,
    ]) => {
      const flag = flags.split(" ");
      return {
        id,
        setNumber,
        name,
        theme,
        pieces,
        dims: { width: dims[0], depth: dims[1], height: dims[2] },
        ...(alt
          ? {
              altDims: { width: alt[0][0], depth: alt[0][1], height: alt[0][2] },
              altLabel: alt[1],
            }
          : {}),
        primaryColor,
        accentColor,
        silhouette,
        ...(flag.includes("top") ? { preferTop: true } : {}),
        ...(flag.includes("side") ? { canTurnSideways: true } : {}),
        notes,
      };
    },
  );
}

// oxfmt-ignore
export const PRESEEDED_LEGO_SETS: LegoSet[] = [
  // Botanicals (natural cubby stars!)
  ...themed("Botanicals", [
    ["bonsai-10281", "10281", "Bonsai Tree", 878, [21, 20, 18], "#d9a6b5", "#6f4e37", "bonsai", "side", "Serene cubby centerpiece; pairs nicely with warm LED light."],
    ["orchid-10311", "10311", "Orchid", 608, [24, 19, 30], "#f3f0ec", "#50785a", "orchid", "side", "Graceful vertical silhouette—adjust stems slightly under glass door."],
    ["roses-10328", "10328", "Bouquet of Roses", 822, [20, 18, 31], "#a42e38", "#466c49", "bouquet", "", "Measured in a ~16 cm vase; trim stems slightly to give top breathing room."],
    ["succulents-10309", "10309", "Succulents Trio", 771, [24, 17, 13], "#6d9575", "#b88276", "bonsai", "side", "Low profile—ideal for a half-height glass shelf divider tier."],
  ]),
  // Icons & Modulars
  ...themed("Icons & Modulars", [
    ["boutique-hotel-10297", "10297", "Boutique Hotel", 3066, [26, 26, 32], "#d9b48a", "#6d8c80", "modular", "", "Modular buildings sit neatly inside open cubbies (tight top margin)."],
    ["jazz-club-10312", "10312", "Jazz Club", 2899, [26, 26, 30], "#9c3b36", "#d1a858", "modular", "", "Fits standard open Kallax cubbies cleanly on a 32×32 baseplate."],
    ["retro-radio-10334", "10334", "Retro Radio", 906, [23, 11, 27], "#4f8d88", "#d6c8ad", "retro", "", "Shallow depth leaves room in front or works beautifully with risers."],
    ["typewriter-21327", "21327", "Typewriter", 2079, [27, 26, 12], "#8ca490", "#2f2e2c", "retro", "", "Wide, low silhouette—fantastic on a glass shelf divider tier!"],
    ["titanic-10294", "10294", "RMS Titanic", 9090, [135, 16, 44], "#2d3035", "#b84435", "titanic", "top", "Hero skyline piece! Spans almost an entire 2×4 horizontal or 4×4 top."],
    ["concorde-10318", "10318", "Concorde", 2083, [105, 43, 15], "#f0eee9", "#354c6b", "plane", "top", "Super wide and slightly deeper than Kallax (39 cm) on top stand."],
  ]),
  // Star Wars
  ...themed("Star Wars", [
    ["falcon-ucs-75192", "75192", "Millennium Falcon UCS", 7541, [84, 56, 21], "#9c9a95", "#7e3b36", "falcon", "top", "Needs top-of-shelf space and overhangs 39 cm Kallax depth (use angled stand)."],
    ["atat-ucs-75313", "75313", "AT-AT UCS", 6785, [69, 24, 62], "#a9adb0", "#50565c", "walker", "top", "Check ceiling height when placing on top of a 147 cm tall Kallax!"],
    ["vader-helmet-75304", "75304", "Darth Vader Helmet", 834, [15, 14, 20], "#26282c", "#5b6169", "helmet", "", "Iconic dust-free showcase piece inside a glass-door cubby."],
    ["mando-helmet-75328", "75328", "Mandalorian Helmet", 584, [11, 12, 18], "#8b9196", "#2b2f33", "helmet", "", "Compact helmet that pairs great with Darth Vader on an acrylic riser."],
    ["r2d2-75379", "75379", "R2-D2", 1050, [16, 11, 24], "#e9ecef", "#356396", "droid", "", "Ideal cubby proportion with generous breathing room all around."],
    ["trench-run-75329", "75329", "Death Star Trench Run", 665, [22, 15, 10], "#7c8187", "#35393d", "diorama", "", "Low diorama plate—fits beautifully on a glass shelf divider tier!"],
    ["dagobah-75330", "75330", "Dagobah Jedi Training", 1000, [29, 17, 16], "#53694f", "#7c6b4d", "diorama", "", "Fits tightly on a 2-tier glass shelf or comfortably in an open cubby."],
    ["xwing-play-75301", "75301", "Luke's X-Wing Fighter", 474, [28, 31, 10], "#dfe2e4", "#c85b42", "ship", "side", "S-foils folded fits cleanly; lower wing stand adds dramatic height."],
  ]),
  // Technic & Cars
  ...themed("Technic & Cars", [
    ["ferrari-sp3-42143", "42143", "Ferrari Daytona SP3", 3778, [59, 25, 14], "#b82925", "#242426", "car", "top", "1:8 supercar—display on top of Kallax or wall-mount vertically."],
    ["porsche-911-10295", "10295", "Porsche 911 Turbo/Targa", 1458, [16, 35, 10], "#edeae2", "#3e4246", "car", "side", "Fits nose-out inside a Kallax cubby (35 cm deep!) or sideways? Check W×D."],
    ["speed-champions-963", "76916", "Porsche 963 Speed Champ.", 280, [17, 8, 5], "#cc3c35", "#f2f1ed", "car", "side", "Compact racer—stack on a 2-tier glass divider or acrylic riser."],
    ["mclaren-f1-42141", "42141", "McLaren F1 Race Car", 1434, [65, 27, 13], "#e36e24", "#2b6294", "car", "top", "Long low top-shelf accent with bold papaya pop."],
  ]),
  // Ideas & Architecture
  ...themed("Ideas & Architecture", [
    ["saturn-v-21309", "21309", "NASA Apollo Saturn V", 1969, [100, 17, 18], "#eeece7", "#222428", "rocket", "top", "Toggle horizontal cradle vs vertical launch pad orientation!", [[17, 17, 100], "Vertical launch"]],
    ["aframe-cabin-21338", "21338", "A-Frame Cabin", 2082, [29, 22, 24], "#8c5c3e", "#5c754d", "cabin", "", "Warm woodland tones look gorgeous against Oak or White Kallax."],
    ["lighthouse-21335", "21335", "Motorized Lighthouse", 2065, [25, 25, 54], "#f0ece5", "#465866", "tower", "top", "54 cm tall—dramatic vertical bookend on top of a Kallax unit."],
    ["pyramid-giza-21058", "21058", "Great Pyramid of Giza", 1476, [35, 32, 20], "#dfd0ad", "#5c929c", "pyramid", "", "Slightly wider (35 cm) than inner cubby (33.5 cm)—great on top or angled!"],
    ["taj-mahal-21056", "21056", "Taj Mahal", 2022, [23, 23, 20], "#f5f1ea", "#c9b38a", "pyramid", "", "Perfect square museum fit inside a Kallax cubby."],
  ]),
  // Harry Potter
  ...themed("Harry Potter", [
    ["hogwarts-grounds-76419", "76419", "Hogwarts Castle & Grounds", 2660, [35, 25, 21], "#b5a080", "#5c705f", "castle", "", "35 cm wide: showcase on top of Kallax (1.5 cm too wide for inner cubby)."],
    ["rivendell-10316", "10316", "LOTR: Rivendell", 6167, [72, 50, 39], "#c49a6c", "#587c5d", "castle", "top", "Centerpiece top-of-shelf diorama; overhangs front of 39 cm Kallax by ~11 cm."],
    ["sorting-hat-76429", "76429", "Talking Sorting Hat", 561, [19, 19, 24], "#6e4c36", "#a8814a", "helmet", "", "Neat cubby fit with generous margins on all sides."],
  ]),
  // Art & Wall
  ...themed("Art & Wall", [
    ["starry-night-21333", "21333", "Vincent van Gogh Starry Night", 2316, [38, 12, 28], "#335887", "#d9b74c", "frame", "top", "38 cm wide—sits wonderfully on top leaning against the wall (or hang above!)."],
    ["great-wave-31208", "31208", "Hokusai — The Great Wave", 1810, [52, 4, 39], "#3e698d", "#d9cfa8", "frame", "top", "Classic top-shelf backdrop or wall-mount directly above the Kallax bank."],
  ]),
  // BrickHeadz & Mini
  ...themed("BrickHeadz & Mini", [
    ["brickheadz-duo", "40621", "BrickHeadz Display Pair", 274, [14, 8, 10], "#d68d43", "#46627f", "figures", "", "Designed for glass shelf 2-tier cubbies or acrylic stepped risers."],
    ["minifig-frame-24", "CUSTOM", "Minifigure Stand (24 figs)", 24, [26, 10, 18], "#2d3035", "#dfb53c", "figures", "", "Great on an acrylic riser inside a glass-door cubby."],
  ]),
];

export function getAllSets(customSets: LegoSet[]): LegoSet[] {
  return [...PRESEEDED_LEGO_SETS, ...customSets];
}

export function findSetById(id: string, customSets: LegoSet[]): LegoSet | undefined {
  return PRESEEDED_LEGO_SETS.find((s) => s.id === id) ?? customSets.find((s) => s.id === id);
}
