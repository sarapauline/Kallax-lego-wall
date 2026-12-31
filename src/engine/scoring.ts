import { CUBBY_INSERTS, getCubbyState, getUnitDimensions, getUnitGrid } from "../data/kallax.ts";
import { findSetById } from "../data/legoCatalog.ts";
import type {
  CoachingTip,
  PlannerState,
  ScoreMetric,
  WallScoreBreakdown,
} from "../types/planner.ts";
import { evaluatePlacedSet } from "./fit.ts";

export function scoreWallLayout(state: PlannerState): WallScoreBreakdown {
  const fitCounts = {
    perfect: 0,
    tight: 0,
    overhang: 0,
    tooLarge: 0,
  };

  let totalDisplaySlots = 0;
  let usedDisplaySlots = 0;
  let dustProtectedSlots = 0;
  let ledLitSlots = 0;
  let weightedMassX = 0;
  let totalMass = 0;
  let themeAdjacencyHits = 0;
  let themeAdjacencyPairs = 0;

  const cubbyThemeMap = new Map<string, string>();
  let storageCubbies = 0;

  for (const unit of state.units) {
    const dims = getUnitDimensions(unit);
    const { cols, rows } = getUnitGrid(unit);
    const unitCenterX = unit.xCm + dims.widthCm / 2;
    const unitMass = cols * rows * 1.4;
    weightedMassX += unitCenterX * unitMass;
    totalMass += unitMass;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const st = getCubbyState(unit, r, c);
        const spec = CUBBY_INSERTS[st.insert];
        if (!spec.allowsDisplay) {
          storageCubbies++;
          continue;
        }
        const slots = spec.splitsHorizontally ? 2 : 1;
        totalDisplaySlots += slots;
        if (spec.dustProtected) dustProtectedSlots += slots;
        if (st.ledOn) ledLitSlots += slots;
      }
    }
  }

  for (const placed of state.placedSets) {
    const set = findSetById(placed.setId, state.customSets);
    if (!set) continue;
    const fit = evaluatePlacedSet(placed, set, state.units, state.wall);
    if (fit.severity === "perfect") fitCounts.perfect++;
    else if (fit.severity === "tight") fitCounts.tight++;
    else if (fit.severity === "overhang") fitCounts.overhang++;
    else fitCounts.tooLarge++;

    const unit = state.units.find((u) => u.id === placed.target.unitId);
    if (unit) {
      const dims = getUnitDimensions(unit);
      if (placed.target.kind === "cubby") {
        usedDisplaySlots++;
        const { cols } = getUnitGrid(unit);
        const colW = dims.widthCm / cols;
        const setX = unit.xCm + (placed.target.col + 0.5) * colW;
        weightedMassX += setX;
        totalMass += 1;
        cubbyThemeMap.set(`${unit.id}:${placed.target.row}:${placed.target.col}`, set.theme);
      } else {
        const setX = unit.xCm + placed.target.offsetXCm + fit.effectiveDims.width / 2;
        weightedMassX += setX * 1.8;
        totalMass += 1.8;
      }
    }
  }

  // Check horizontal theme pairing within each unit
  for (const unit of state.units) {
    const { cols, rows } = getUnitGrid(unit);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = cubbyThemeMap.get(`${unit.id}:${r}:${c}`);
        const b = cubbyThemeMap.get(`${unit.id}:${r}:${c + 1}`);
        if (a && b) {
          themeAdjacencyPairs++;
          if (a === b) themeAdjacencyHits++;
        }
      }
    }
  }

  // 1. Fit & Clearance (35 pts)
  const placedCount = state.placedSets.length;
  const fitRatio =
    placedCount === 0
      ? 0.5
      : (fitCounts.perfect * 1 + fitCounts.tight * 0.85 + fitCounts.overhang * 0.65) / placedCount;
  const fitScore = Math.round(fitRatio * 35);

  // 2. Balance & Symmetry (25 pts)
  const wallCenter = state.wall.widthCm / 2;
  const centerOfMass = totalMass > 0 ? weightedMassX / totalMass : wallCenter;
  const offsetRatio = Math.min(
    1,
    Math.abs(centerOfMass - wallCenter) / (state.wall.widthCm * 0.35),
  );
  const balanceScore = state.units.length === 0 ? 0 : Math.round((1 - offsetRatio) * 25);

  // 3. Breathing Room (20 pts) — ideal display occupancy is 60%–85%
  const occupancy = totalDisplaySlots > 0 ? Math.min(1, usedDisplaySlots / totalDisplaySlots) : 0;
  let breathingRatio = 0.6;
  if (totalDisplaySlots === 0) {
    breathingRatio = 0;
  } else if (occupancy >= 0.55 && occupancy <= 0.88) {
    breathingRatio = 1;
  } else if (occupancy < 0.55) {
    breathingRatio = 0.5 + (occupancy / 0.55) * 0.45;
  } else {
    breathingRatio = Math.max(0.55, 1 - (occupancy - 0.88) * 2.4);
  }
  const breathingScore = Math.round(breathingRatio * 20);

  // 4. Lighting & Protection (20 pts)
  const ledRatio = totalDisplaySlots > 0 ? Math.min(1, ledLitSlots / totalDisplaySlots) : 0;
  const dustRatio =
    totalDisplaySlots > 0 ? Math.min(1, dustProtectedSlots / Math.max(1, usedDisplaySlots)) : 0;
  const polishRaw =
    totalDisplaySlots === 0
      ? 0
      : ledRatio * 0.6 + Math.min(1, dustRatio * 1.4) * 0.25 + (storageCubbies > 0 ? 0.15 : 0);
  const polishScore = Math.round(Math.min(1, polishRaw) * 20);

  const total = Math.max(0, Math.min(100, fitScore + balanceScore + breathingScore + polishScore));

  const grade: WallScoreBreakdown["grade"] =
    total >= 90
      ? "Museum-Grade"
      : total >= 78
        ? "Curated"
        : total >= 65
          ? "Balanced"
          : total >= 45
            ? "Needs Tuning"
            : "Work in Progress";

  const metrics: ScoreMetric[] = [
    {
      id: "fit",
      label: "Fit & Clearance",
      score: fitScore,
      max: 35,
      summary:
        fitCounts.tooLarge > 0
          ? `${fitCounts.tooLarge} set(s) exceed available space`
          : fitCounts.overhang > 0
            ? `${fitCounts.overhang} depth/edge overhang(s) to watch`
            : placedCount === 0
              ? "Drag sets onto the wall to validate fit"
              : "All placed sets fit cleanly",
    },
    {
      id: "balance",
      label: "Wall Symmetry",
      score: balanceScore,
      max: 25,
      summary:
        Math.abs(centerOfMass - wallCenter) < 8
          ? "Centered harmoniously across the wall"
          : `Weighted slightly ${centerOfMass < wallCenter ? "left" : "right"} (${Math.abs(
              centerOfMass - wallCenter,
            ).toFixed(0)} cm off center)`,
    },
    {
      id: "breathing",
      label: "Breathing Room",
      score: breathingScore,
      max: 20,
      summary:
        totalDisplaySlots === 0
          ? "Add a Kallax unit to begin"
          : `${usedDisplaySlots} of ${totalDisplaySlots} display slots filled (${Math.round(
              occupancy * 100,
            )}%)`,
    },
    {
      id: "polish",
      label: "Lighting & Dust Care",
      score: polishScore,
      max: 20,
      summary: `${ledLitSlots}/${totalDisplaySlots} slots LED-lit · ${storageCubbies} storage ${
        storageCubbies === 1 ? "cubby" : "cubbies"
      }`,
    },
  ];

  const tips: CoachingTip[] = [];

  if (fitCounts.tooLarge > 0) {
    tips.push({
      id: "fix-too-large",
      tone: "warn",
      title: `${fitCounts.tooLarge} set${fitCounts.tooLarge === 1 ? "" : "s"} too large for current spot`,
      detail: "Click the red-flagged set to move it on top of a Kallax unit or remove a divider.",
    });
  }

  if (fitCounts.overhang > 0) {
    tips.push({
      id: "overhang-note",
      tone: "info",
      title: `${fitCounts.overhang} set${fitCounts.overhang === 1 ? "" : "s"} overhang slightly`,
      detail:
        "Angled display stands or top-shelf placement work great for deep UCS ships and Concorde.",
    });
  }

  if (storageCubbies === 0 && state.units.length > 0) {
    tips.push({
      id: "add-drawers",
      tone: "info",
      title: "Reserve bottom cubbies for closed storage",
      detail:
        "Adding 2-drawer or door inserts along the bottom row hides manuals and grounds the wall visually.",
    });
  }

  if (totalDisplaySlots > 0 && occupancy > 0.9) {
    tips.push({
      id: "negative-space",
      tone: "info",
      title: "Leave 15–25% open cubbies for a gallery look",
      detail:
        "A couple of lightly styled or empty cubbies prevent visual clutter and draw the eye to hero sets.",
    });
  }

  if (ledLitSlots < totalDisplaySlots * 0.5 && state.units.length > 0) {
    tips.push({
      id: "try-led",
      tone: "info",
      title: "Add warm LED strip lighting",
      detail:
        "Toggle LED lights on display cubbies, then try Night Preview to inspect the evening glow.",
    });
  }

  if (themeAdjacencyPairs > 0 && themeAdjacencyHits > 0) {
    tips.push({
      id: "theme-rhythm",
      tone: "positive",
      title: "Strong visual cohesion",
      detail: `${themeAdjacencyHits} adjacent cubby pair(s) share the same theme for intentional rhythm.`,
    });
  }

  if (tips.length === 0 && total >= 85) {
    tips.push({
      id: "great-wall",
      tone: "positive",
      title: "Well-balanced display plan",
      detail: "Ready to open the Shopping List and double-check wall stud spacing before mounting.",
    });
  }

  return {
    total,
    grade,
    metrics,
    tips,
    fitCounts,
  };
}
