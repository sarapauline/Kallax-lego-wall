import {
  CUBBY_INSERTS,
  KALLAX_CONSTANTS,
  KALLAX_MODELS,
  cubbyKey,
  getCubbyState,
  getUnitDimensions,
  getUnitGrid,
  getUnitTopYCm,
} from "../data/kallax.ts";
import type {
  CubbyInsertType,
  CubbyTier,
  FitSeverity,
  DimensionsCm,
  FitResult,
  KallaxUnitInstance,
  LegoSet,
  PlacedSet,
  WallConfig,
} from "../types/planner.ts";

/** Mantine badge color per fit severity, shared by catalog, inspector, shopping. */
export const FIT_BADGE_COLORS: Record<FitSeverity, string> = {
  perfect: "green",
  tight: "yellow",
  overhang: "orange",
  blocked: "red",
  "too-large": "red",
};

export function getEffectiveSetDims(
  set: LegoSet,
  options?: { sideways?: boolean; useAltOrientation?: boolean },
): DimensionsCm {
  const base = options?.useAltOrientation && set.altDims ? set.altDims : set.dims;
  if (options?.sideways) {
    return {
      width: base.depth,
      depth: base.width,
      height: base.height,
    };
  }
  return { ...base };
}

/**
 * Available dims for a set in `tier` of a cubby with `insert`.
 *
 * Tier is the fit-height input, matching how rendering and occupancy
 * already treat it: "top"/"bottom" get one half-height glass-shelf
 * tier ((33.5 − 0.6) / 2 = 16.4 cm), "full" spans the whole cubby
 * (33.5 cm for a glass shelf — the shelf thickness is not deducted
 * from a set that spans both tiers; glass-door/riser height
 * reductions still apply). Width/depth reductions are insert-only.
 *
 * Stale combinations (a "full" set left in a cubby that gained a
 * glass shelf, or a "top" set in an open cubby — from an insert
 * change before tier normalization, or an imported/saved wall)
 * evaluate by their tier label. Omitting `tier` defaults to the
 * tier the insert implies: a half tier for glass-shelf, else full.
 */
export function getCubbyAvailableDims(
  insert: CubbyInsertType,
  tier: CubbyTier = CUBBY_INSERTS[insert].splitsHorizontally ? "bottom" : "full",
): DimensionsCm {
  const spec = CUBBY_INSERTS[insert];
  const width = Number((KALLAX_CONSTANTS.CUBBY_INNER_W - spec.widthReductionCm).toFixed(1));
  const depth = Number((KALLAX_CONSTANTS.CUBBY_INNER_D - spec.depthReductionCm).toFixed(1));
  const height =
    tier === "full"
      ? KALLAX_CONSTANTS.CUBBY_INNER_H - (spec.splitsHorizontally ? 0 : spec.heightReductionCm)
      : (KALLAX_CONSTANTS.CUBBY_INNER_H - KALLAX_CONSTANTS.GLASS_SHELF_THICKNESS) / 2;
  return { width, depth, height: Number(height.toFixed(1)) };
}

/**
 * Tier a placed set should carry after its cubby's insert changes, so
 * the UI stops creating stale tier/insert combinations. "full" →
 * "bottom" preserves the rendered position (a full set sits on the
 * cubby floor, like a bottom-tier set); half tiers collapse to
 * "full" when the shelf goes away.
 */
export function normalizeTierForInsert(tier: CubbyTier, insert: CubbyInsertType): CubbyTier {
  if (!CUBBY_INSERTS[insert].splitsHorizontally) return "full";
  return tier === "full" ? "bottom" : tier;
}

type FitMaker = (
  severity: FitResult["severity"],
  fits: boolean,
  label: string,
  detail: string,
  suggestion?: string,
) => FitResult;

/** Binds the dims/clearances shared by every outcome of one evaluation. */
function fitMaker(
  effectiveDims: DimensionsCm,
  clearanceW: number,
  clearanceH: number,
  clearanceD: number,
): FitMaker {
  return (severity, fits, label, detail, suggestion) => ({
    severity,
    fits,
    effectiveDims,
    clearanceW,
    clearanceH,
    clearanceD,
    label,
    detail,
    ...(suggestion ? { suggestion } : {}),
  });
}

export function evaluateSetInCubby(
  set: LegoSet,
  unit: KallaxUnitInstance,
  row: number,
  col: number,
  options?: { sideways?: boolean; useAltOrientation?: boolean; tier?: CubbyTier },
): FitResult {
  const cubby = getCubbyState(unit, row, col);
  const spec = CUBBY_INSERTS[cubby.insert];
  const tier = options?.tier ?? (spec.splitsHorizontally ? "bottom" : "full");
  const effectiveDims = getEffectiveSetDims(set, options);
  const availableDims = getCubbyAvailableDims(cubby.insert, tier);

  const clearanceW = Number((availableDims.width - effectiveDims.width).toFixed(1));
  const clearanceH = Number((availableDims.height - effectiveDims.height).toFixed(1));
  const clearanceD = Number((availableDims.depth - effectiveDims.depth).toFixed(1));
  const result = fitMaker(effectiveDims, clearanceW, clearanceH, clearanceD);

  if (!spec.allowsDisplay) {
    return result(
      "blocked",
      false,
      "Storage insert",
      `This cubby has a ${spec.name.toLowerCase()} installed.`,
      "Switch cubby insert to Open, Glass Door, or 2-Tier Glass Shelf.",
    );
  }

  if (clearanceW < 0 || clearanceH < 0) {
    const tooWide = clearanceW < 0;
    const tooTall = clearanceH < 0;
    const reason =
      tooWide && tooTall
        ? `Exceeds opening by ${Math.abs(clearanceW).toFixed(1)} cm W and ${Math.abs(
            clearanceH,
          ).toFixed(1)} cm H.`
        : tooWide
          ? `Too wide by ${Math.abs(clearanceW).toFixed(1)} cm.`
          : `Too tall by ${Math.abs(clearanceH).toFixed(1)} cm.`;

    let suggestion = "Place on top of a Kallax unit instead.";
    if (cubby.insert === "glass-shelf" && tier !== "full") {
      suggestion = "Remove the glass shelf divider for full 33.5 cm height, or place on top.";
    } else if (cubby.insert === "riser") {
      suggestion = "Remove the acrylic riser for full 33.5 cm height.";
    } else if (cubby.insert === "glass-door" && clearanceW >= -1.7 && clearanceH >= -1.7) {
      suggestion = "Switch from Glass Door to Open cubby—it will fit cleanly!";
    } else if (set.canTurnSideways && !options?.sideways) {
      const alt = getEffectiveSetDims(set, { ...options, sideways: true });
      if (alt.width <= availableDims.width && alt.height <= availableDims.height) {
        suggestion = "Turn set sideways in the inspector to fit this cubby.";
      }
    }

    return result("too-large", false, "Too large", reason, suggestion);
  }

  if (clearanceD < 0) {
    const overhang = Math.abs(clearanceD).toFixed(1);
    return result(
      "overhang",
      true,
      `Overhangs ${overhang} cm`,
      cubby.insert === "glass-door"
        ? `Too deep for a glass door by ${overhang} cm (door won't close).`
        : `Fits width/height, but projects ${overhang} cm past the front edge.`,
      cubby.insert === "glass-door"
        ? "Remove the glass door or place this set on top of a unit."
        : "Fine for an angled shelf display—or place on top of a unit for safety.",
    );
  }

  const tightMargin =
    clearanceW < KALLAX_CONSTANTS.BREATHING_MARGIN_CM ||
    clearanceH < KALLAX_CONSTANTS.BREATHING_MARGIN_CM;

  if (tightMargin) {
    const minDim = Math.min(clearanceW, clearanceH);
    return result(
      "tight",
      true,
      "Tight fit",
      `Fits inside, with only ${minDim.toFixed(1)} cm clearance on the narrowest side.`,
      cubby.insert === "glass-door"
        ? "Consider an Open cubby for easier dusting and breathing room."
        : "Safe to display—slide in carefully from the front.",
    );
  }

  return result(
    "perfect",
    true,
    "Clean fit",
    `${clearanceW.toFixed(1)} cm side · ${clearanceH.toFixed(1)} cm top · ${clearanceD.toFixed(
      1,
    )} cm depth spare.`,
  );
}

export function evaluateSetOnTop(
  set: LegoSet,
  unit: KallaxUnitInstance,
  wall: WallConfig,
  offsetXCm: number,
  options?: { sideways?: boolean; useAltOrientation?: boolean },
): FitResult {
  const unitDims = getUnitDimensions(unit);
  const topY = getUnitTopYCm(unit);
  const effectiveDims = getEffectiveSetDims(set, options);
  const ceilingClearance = Number((wall.heightCm - topY).toFixed(1));

  const overhangLeft = Math.max(0, -offsetXCm);
  const overhangRight = Math.max(0, offsetXCm + effectiveDims.width - unitDims.widthCm);
  const clearanceW = Number((unitDims.widthCm - effectiveDims.width).toFixed(1));
  const clearanceH = Number((ceilingClearance - effectiveDims.height).toFixed(1));
  const clearanceD = Number((unitDims.depthCm - effectiveDims.depth).toFixed(1));
  const result = fitMaker(effectiveDims, clearanceW, clearanceH, clearanceD);

  if (clearanceH < 0) {
    return result(
      "too-large",
      false,
      "Hits ceiling",
      `Needs ${Math.abs(clearanceH).toFixed(1)} cm more ceiling height above this unit.`,
      set.altDims
        ? "Switch to horizontal orientation in the inspector."
        : "Place on top of a lower Kallax unit (like a horizontal 2×4).",
    );
  }

  if (overhangLeft > 2 || overhangRight > 2) {
    const excess = Math.max(overhangLeft, overhangRight).toFixed(1);
    return result(
      "overhang",
      true,
      `Overhangs ${excess} cm`,
      clearanceW < 0
        ? `Set is ${Math.abs(clearanceW).toFixed(1)} cm wider than this unit top.`
        : `Slightly off the edge by ${excess} cm—slide toward center.`,
      clearanceW < 0
        ? "Center across two adjacent equal-height units or move to a wider Kallax."
        : "Drag horizontally to center it on the unit top.",
    );
  }

  if (clearanceD < 0) {
    return result(
      "overhang",
      true,
      `Depth +${Math.abs(clearanceD).toFixed(1)} cm`,
      `Extends ${Math.abs(clearanceD).toFixed(1)} cm past the 39 cm Kallax depth.`,
      "Common for UCS sets—use an angled display stand or center carefully.",
    );
  }

  if (clearanceH < 6) {
    return result(
      "tight",
      true,
      "Low ceiling",
      `${clearanceH.toFixed(1)} cm below ceiling—visual fit is a little snug.`,
    );
  }

  return result(
    "perfect",
    true,
    "Hero fit",
    `Clear on top with ${clearanceH.toFixed(1)} cm ceiling room and ${clearanceD.toFixed(
      1,
    )} cm depth spare.`,
  );
}

export function evaluatePlacedSet(
  placed: PlacedSet,
  set: LegoSet,
  units: KallaxUnitInstance[],
  wall: WallConfig,
): FitResult {
  const unit = units.find((u) => u.id === placed.target.unitId);
  if (!unit) {
    return fitMaker(set.dims, 0, 0, 0)(
      "too-large",
      false,
      "Missing unit",
      "The Kallax unit holding this set was removed.",
    );
  }

  if (placed.target.kind === "cubby") {
    return evaluateSetInCubby(set, unit, placed.target.row, placed.target.col, {
      sideways: placed.sideways,
      useAltOrientation: placed.useAltOrientation,
      tier: placed.target.tier,
    });
  }

  return evaluateSetOnTop(set, unit, wall, placed.target.offsetXCm, {
    sideways: placed.sideways,
    useAltOrientation: placed.useAltOrientation,
  });
}

export function isCubbySlotOccupied(
  placedSets: PlacedSet[],
  unitId: string,
  row: number,
  col: number,
  tier: CubbyTier,
  excludeSetId?: string,
): PlacedSet | undefined {
  return placedSets.find((p) => {
    if (p.setId === excludeSetId) return false;
    if (p.target.kind !== "cubby") return false;
    if (p.target.unitId !== unitId || p.target.row !== row || p.target.col !== col) return false;
    if (tier === "full" || p.target.tier === "full") return true;
    return p.target.tier === tier;
  });
}

/** Check if two Kallax units physically overlap on the wall elevation */
export function unitsOverlap(a: KallaxUnitInstance, b: KallaxUnitInstance): boolean {
  if (a.id === b.id) return false;
  const da = getUnitDimensions(a);
  const db = getUnitDimensions(b);
  const aLeft = a.xCm;
  const aRight = a.xCm + da.widthCm;
  const aBottom = a.yCm - da.legHeightCm;
  const aTop = a.yCm + da.frameHeightCm;

  const bLeft = b.xCm;
  const bRight = b.xCm + db.widthCm;
  const bBottom = b.yCm - db.legHeightCm;
  const bTop = b.yCm + db.frameHeightCm;

  const eps = 0.5;
  return (
    aLeft < bRight - eps && aRight > bLeft + eps && aBottom < bTop - eps && aTop > bBottom + eps
  );
}

const OVERLAP_EPS = 0.5;

function unitsOverlapVertically(a: KallaxUnitInstance, b: KallaxUnitInstance): boolean {
  const da = getUnitDimensions(a);
  const db = getUnitDimensions(b);
  const aBottom = a.yCm - da.legHeightCm;
  const aTop = a.yCm + da.frameHeightCm;
  const bBottom = b.yCm - db.legHeightCm;
  const bTop = b.yCm + db.frameHeightCm;
  return aBottom < bTop - OVERLAP_EPS && aTop > bBottom + OVERLAP_EPS;
}

/** Compute the widest horizontal open span (cm) along the wall at candidate's vertical band */
export function getWidestOpenSpanCm(
  candidate: KallaxUnitInstance,
  others: KallaxUnitInstance[],
  wallWidthCm: number,
): number {
  const occupied = others
    .filter((o) => o.id !== candidate.id && unitsOverlapVertically(candidate, o))
    .map((o) => {
      const d = getUnitDimensions(o);
      return [Math.max(0, o.xCm), Math.min(wallWidthCm, o.xCm + d.widthCm)] as [number, number];
    })
    .filter(([l, r]) => r > l)
    .sort((a, b) => a[0] - b[0]);

  const merged: Array<[number, number]> = [];
  for (const seg of occupied) {
    const prev = merged[merged.length - 1];
    if (!prev || seg[0] > prev[1]) {
      merged.push([seg[0], seg[1]]);
    } else {
      prev[1] = Math.max(prev[1], seg[1]);
    }
  }

  let cursor = 0;
  let widest = 0;
  for (const [l, r] of merged) {
    widest = Math.max(widest, l - cursor);
    cursor = Math.max(cursor, r);
  }
  widest = Math.max(widest, wallWidthCm - cursor);
  return Number(widest.toFixed(1));
}

export interface NonOverlapResult {
  xCm: number;
  wasBlocked: boolean;
}

/**
 * Find the nearest horizontal xCm within [0, wallWidthCm - widthCm] where `candidate`
 * does not overlap any vertically colliding unit in `others`.
 * Touching adjacency (0 cm gap) is allowed. Returns null if no valid slot fits on the wall.
 */
export function findNearestNonOverlappingX(
  candidate: KallaxUnitInstance,
  others: KallaxUnitInstance[],
  wallWidthCm: number,
): NonOverlapResult | null {
  const dims = getUnitDimensions(candidate);
  const maxX = wallWidthCm - dims.widthCm;
  if (maxX < -0.05) return null;
  const clampedMaxX = Math.max(0, maxX);
  const desiredX = Math.max(0, Math.min(clampedMaxX, candidate.xCm));

  const blockers = others.filter(
    (o) => o.id !== candidate.id && unitsOverlapVertically(candidate, o),
  );

  // Blocked open intervals for candidate.xCm: (oLeft - candW + eps, oRight - eps)
  const blockedIntervals: Array<[number, number]> = blockers
    .map((o) => {
      const od = getUnitDimensions(o);
      const start = o.xCm - dims.widthCm + OVERLAP_EPS;
      const end = o.xCm + od.widthCm - OVERLAP_EPS;
      return [start, end] as [number, number];
    })
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const merged: Array<[number, number]> = [];
  for (const [s, e] of blockedIntervals) {
    const prev = merged[merged.length - 1];
    if (!prev || s > prev[1]) {
      merged.push([s, e]);
    } else {
      prev[1] = Math.max(prev[1], e);
    }
  }

  // Subtract merged blocked intervals from [0, clampedMaxX]
  const validIntervals: Array<[number, number]> = [];
  let cursor = 0;
  for (const [bs, be] of merged) {
    if (bs > cursor) {
      validIntervals.push([cursor, Math.min(clampedMaxX, bs)]);
    }
    cursor = Math.max(cursor, be);
    if (cursor > clampedMaxX) break;
  }
  if (cursor <= clampedMaxX) {
    validIntervals.push([cursor, clampedMaxX]);
  }

  // Filter out degenerate intervals where start > end + tiny rounding slack
  const usable = validIntervals.filter(([s, e]) => e >= s - 0.01);
  if (usable.length === 0) return null;

  // Check if desiredX already lies cleanly inside a valid interval
  for (const [s, e] of usable) {
    if (desiredX >= s - 0.01 && desiredX <= e + 0.01) {
      return { xCm: Number(Math.max(s, Math.min(e, desiredX)).toFixed(1)), wasBlocked: false };
    }
  }

  // Pick nearest valid endpoint across all usable intervals (snapping flush to neighbor edges)
  let bestX = usable[0][0];
  let bestDist = Infinity;
  for (const [s, e] of usable) {
    // Clamp candidate positions onto clean neighbor flush positions when close
    const pts = [s, e];
    for (const rawPt of pts) {
      const pt = Math.max(0, Math.min(clampedMaxX, rawPt));
      // Snap back to exact flush if rawPt is at a blocker boundary (within OVERLAP_EPS)
      let snapped = pt;
      for (const o of blockers) {
        const od = getUnitDimensions(o);
        if (Math.abs(pt - (o.xCm + od.widthCm)) <= OVERLAP_EPS + 0.1) {
          snapped = o.xCm + od.widthCm;
        } else if (Math.abs(pt - (o.xCm - dims.widthCm)) <= OVERLAP_EPS + 0.1) {
          snapped = o.xCm - dims.widthCm;
        }
      }
      snapped = Math.max(0, Math.min(clampedMaxX, snapped));
      const testUnit: KallaxUnitInstance = { ...candidate, xCm: snapped };
      if (blockers.some((o) => unitsOverlap(testUnit, o))) continue;
      const dist = Math.abs(snapped - desiredX);
      if (dist < bestDist) {
        bestDist = dist;
        bestX = snapped;
      }
    }
  }

  if (!Number.isFinite(bestDist)) return null;
  return { xCm: Number(bestX.toFixed(1)), wasBlocked: true };
}

/** Find a guaranteed non-overlapping X slot for adding or duplicating a unit */
export function findOpenXForNewUnit(
  candidate: KallaxUnitInstance,
  existingUnits: KallaxUnitInstance[],
  wallWidthCm: number,
  preferredXCm?: number,
): { xCm: number; requiredWallWidthCm: number } {
  const dims = getUnitDimensions(candidate);
  const rightMost = existingUnits.reduce(
    (max, u) => Math.max(max, u.xCm + getUnitDimensions(u).widthCm),
    0,
  );

  // 1. Try preferred spot (e.g. right next to duplicated unit) or just right of existing units
  const initialX =
    preferredXCm !== undefined
      ? preferredXCm
      : existingUnits.length === 0
        ? Math.max(0, (wallWidthCm - dims.widthCm) / 2)
        : rightMost + 2;

  const fitOnCurrentWall = findNearestNonOverlappingX(
    { ...candidate, xCm: initialX },
    existingUnits,
    wallWidthCm,
  );
  if (fitOnCurrentWall) {
    return { xCm: fitOnCurrentWall.xCm, requiredWallWidthCm: wallWidthCm };
  }

  // 2. No open space on current wall: expand wall cleanly to place right of rightmost unit
  const expandedX = Number((rightMost + 2).toFixed(1));
  return {
    xCm: expandedX,
    requiredWallWidthCm: Math.max(wallWidthCm, Math.ceil(expandedX + dims.widthCm + 10)),
  };
}

/**
 * Transpose cubby configs and keep placed sets in-bounds when toggling `rotated`
 * on an asymmetric Kallax unit. Using (r, c) -> (c, r) is its own inverse so toggling
 * vertical <-> horizontal preserves every cubby and set losslessly.
 */
export function remapUnitAfterRotation(
  unit: KallaxUnitInstance,
  placedSets: PlacedSet[],
  getSetWidth?: (setId: string) => number,
): { cubbies: KallaxUnitInstance["cubbies"]; placedSets: PlacedSet[] } {
  const { cols, rows } = getUnitGrid(unit);
  const nextUnit: KallaxUnitInstance = { ...unit, rotated: !unit.rotated };
  const nextDims = getUnitDimensions(nextUnit);

  if (cols === rows) {
    return { cubbies: unit.cubbies, placedSets };
  }

  const nextCubbies: KallaxUnitInstance["cubbies"] = {};
  for (const [key, value] of Object.entries(unit.cubbies)) {
    const [rStr, cStr] = key.split("-");
    const r = Number(rStr);
    const c = Number(cStr);
    if (!Number.isNaN(r) && !Number.isNaN(c)) {
      nextCubbies[cubbyKey(c, r)] = value;
    }
  }

  const nextPlacedSets = placedSets.map((p) => {
    if (p.target.unitId !== unit.id) return p;
    if (p.target.kind === "cubby") {
      return {
        ...p,
        target: {
          ...p.target,
          row: p.target.col,
          col: p.target.row,
        },
      };
    }
    // Top-placed set: keep centered/clamped inside new unit width
    const setW = getSetWidth ? getSetWidth(p.setId) : 20;
    const maxOffset = Math.max(0, nextDims.widthCm - setW);
    const clampedOffset =
      p.target.offsetXCm > maxOffset || p.target.offsetXCm < -6
        ? Number(((nextDims.widthCm - setW) / 2).toFixed(1))
        : p.target.offsetXCm;
    return {
      ...p,
      target: {
        ...p.target,
        offsetXCm: clampedOffset,
      },
    };
  });

  return { cubbies: nextCubbies, placedSets: nextPlacedSets };
}

export type SmartRotateResult =
  | { ok: true; xCm: number; yCm: number; nudged: boolean }
  | { ok: false; reason: string };

/**
 * Collision-aware rotation check: validates wall height & width, auto-nudges flush
 * to avoid overlapping neighbors, or returns a plain-English reason if rotation won't fit.
 */
export function trySmartRotateUnit(
  unit: KallaxUnitInstance,
  allUnits: KallaxUnitInstance[],
  wall: WallConfig,
): SmartRotateResult {
  const model = KALLAX_MODELS[unit.modelId];
  if (!model.canRotate) {
    return { ok: false, reason: `${model.name} is square and already symmetric.` };
  }

  const nextRotated = !unit.rotated;
  const candidate: KallaxUnitInstance = { ...unit, rotated: nextRotated };
  const candDims = getUnitDimensions(candidate);

  const nextY =
    unit.mountMode === "wall-mounted"
      ? Math.max(candDims.legHeightCm, Math.min(wall.heightCm - candDims.frameHeightCm, unit.yCm))
      : wall.baseboardHeightCm + candDims.legHeightCm;

  const totalHeightNeeded =
    unit.mountMode === "wall-mounted"
      ? candDims.frameHeightCm
      : wall.baseboardHeightCm + candDims.legHeightCm + candDims.frameHeightCm;

  if (totalHeightNeeded > wall.heightCm + 0.5) {
    return {
      ok: false,
      reason: `Can't rotate ${model.name} ${nextRotated ? "horizontal" : "vertical"}: needs ${Math.round(
        totalHeightNeeded,
      )} cm height, wall is ${Math.round(wall.heightCm)} cm tall.`,
    };
  }

  const others = allUnits.filter((u) => u.id !== unit.id);
  const candidateAtY: KallaxUnitInstance = { ...candidate, yCm: nextY };
  const resolved = findNearestNonOverlappingX(candidateAtY, others, wall.widthCm);

  if (!resolved) {
    const widestSpan = getWidestOpenSpanCm(candidateAtY, others, wall.widthCm);
    return {
      ok: false,
      reason: `Can't rotate ${model.name} ${nextRotated ? "horizontal" : "vertical"}: needs ${Math.round(
        candDims.widthCm,
      )} cm wide, widest open span is ${Math.round(widestSpan)} cm. Widen wall or move a unit.`,
    };
  }

  return {
    ok: true,
    xCm: resolved.xCm,
    yCm: Number(nextY.toFixed(1)),
    nudged: Math.abs(resolved.xCm - unit.xCm) > 0.5,
  };
}
