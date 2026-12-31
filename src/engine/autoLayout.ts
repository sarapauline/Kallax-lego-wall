import {
  CUBBY_INSERTS,
  getCubbyState,
  getUnitDimensions,
  getUnitGrid,
  getUnitTopYCm,
} from "../data/kallax.ts";
import { findSetById } from "../data/legoCatalog.ts";
import type { LegoSet, PlacedSet, PlannerState } from "../types/planner.ts";
import { evaluateSetInCubby, evaluateSetOnTop } from "./fit.ts";

interface CubbySlotCandidate {
  unitId: string;
  row: number;
  col: number;
  tier: "full" | "bottom" | "top";
  worldX: number;
  worldY: number;
  splitsHorizontally: boolean;
}

/**
 * Automatically arranges a collection of Lego sets across the current Kallax units.
 * - Places hero/wide/tall sets on top of units first, centered harmoniously.
 * - Places short sets on 2-tier glass-shelf inserts when available.
 * - Groups sets by theme and favors eye-level rows for focal builds.
 */
export function autoArrangeSets(state: PlannerState, setIds: string[]): PlacedSet[] {
  const sets = setIds
    .map((id) => findSetById(id, state.customSets))
    .filter((s): s is LegoSet => Boolean(s));

  if (state.units.length === 0 || sets.length === 0) return [];

  // Deduplicate keeping order
  const uniqueSets = [...new Map(sets.map((s) => [s.id, s])).values()];

  // Sort sets so top-only heroes go first (widest first), then theme-clustered cubby sets
  const heroSets = uniqueSets
    .filter((s) => s.preferTop || s.dims.width > 33.5 || s.dims.height > 33.5)
    .sort((a, b) => b.dims.width - a.dims.width);

  const cubbyCandidatesSets = uniqueSets
    .filter((s) => !heroSets.some((h) => h.id === s.id))
    .sort((a, b) => {
      // Short sets first so 2-tier shelves get used well, then theme grouping
      const shortA = a.dims.height <= 16.0 ? 0 : 1;
      const shortB = b.dims.height <= 16.0 ? 0 : 1;
      if (shortA !== shortB) return shortA - shortB;
      if (a.theme !== b.theme) return a.theme.localeCompare(b.theme);
      return b.dims.height - a.dims.height;
    });

  const placed: PlacedSet[] = [];

  // Track occupied horizontal ranges on top of each unit
  const topOccupied = new Map<string, Array<{ start: number; end: number }>>();
  const sortedUnitsByWidth = [...state.units].sort(
    (a, b) => getUnitDimensions(b).widthCm - getUnitDimensions(a).widthCm,
  );

  for (const set of heroSets) {
    let bestUnit: (typeof state.units)[number] | null = null;
    let bestOffset = 0;
    let bestRank = -999;

    for (const unit of sortedUnitsByWidth) {
      const dims = getUnitDimensions(unit);
      const ranges = topOccupied.get(unit.id) ?? [];
      const ceilingRoom = state.wall.heightCm - getUnitTopYCm(unit);
      if (ceilingRoom < set.dims.height) continue;

      // Try centered position first, then left/right gaps
      const tryOffsets = [
        Math.max(0, (dims.widthCm - set.dims.width) / 2),
        2,
        Math.max(0, dims.widthCm - set.dims.width - 2),
      ];

      for (const offset of tryOffsets) {
        const start = offset;
        const end = offset + set.dims.width;
        const collides = ranges.some((r) => start < r.end + 4 && end > r.start - 4);
        if (collides) continue;
        const fit = evaluateSetOnTop(set, unit, state.wall, offset);
        const rank =
          (fit.severity === "perfect"
            ? 40
            : fit.severity === "tight"
              ? 28
              : fit.severity === "overhang"
                ? 18
                : -50) +
          (ranges.length === 0 ? 12 : 0) -
          Math.abs(offset - (dims.widthCm - set.dims.width) / 2) * 0.2;
        if (rank > bestRank) {
          bestRank = rank;
          bestUnit = unit;
          bestOffset = Number(offset.toFixed(1));
        }
      }
    }

    if (bestUnit) {
      const ranges = topOccupied.get(bestUnit.id) ?? [];
      ranges.push({ start: bestOffset, end: bestOffset + set.dims.width });
      topOccupied.set(bestUnit.id, ranges);
      placed.push({
        setId: set.id,
        target: { kind: "top", unitId: bestUnit.id, offsetXCm: bestOffset },
      });
    } else if (sortedUnitsByWidth[0]) {
      // Fallback: center on widest unit even if it overhangs
      const fallback = sortedUnitsByWidth[0];
      const dims = getUnitDimensions(fallback);
      placed.push({
        setId: set.id,
        target: {
          kind: "top",
          unitId: fallback.id,
          offsetXCm: Number(((dims.widthCm - set.dims.width) / 2).toFixed(1)),
        },
      });
    }
  }

  // Build available cubby slots ordered from eye-level downward, left to right
  const slots: CubbySlotCandidate[] = [];
  for (const unit of state.units) {
    const dims = getUnitDimensions(unit);
    const { cols, rows } = getUnitGrid(unit);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const st = getCubbyState(unit, r, c);
        const spec = CUBBY_INSERTS[st.insert];
        if (!spec.allowsDisplay) continue;
        const worldX = unit.xCm + (c + 0.5) * (dims.widthCm / cols);
        const worldY = unit.yCm + dims.frameHeightCm - (r + 0.5) * (dims.frameHeightCm / rows);
        const slot = (tier: CubbySlotCandidate["tier"], dy: number) =>
          slots.push({
            unitId: unit.id,
            row: r,
            col: c,
            tier,
            worldX,
            worldY: worldY + dy,
            splitsHorizontally: spec.splitsHorizontally,
          });
        if (spec.splitsHorizontally) {
          slot("top", 8);
          slot("bottom", -8);
        } else {
          slot("full", 0);
        }
      }
    }
  }

  // Prefer eye level (~115-160 cm from floor)
  slots.sort((a, b) => {
    const eyeDistA = Math.abs(a.worldY - 135);
    const eyeDistB = Math.abs(b.worldY - 135);
    if (Math.abs(eyeDistA - eyeDistB) > 16) return eyeDistA - eyeDistB;
    return a.worldX - b.worldX;
  });

  const usedSlotKeys = new Set<string>();
  const slotKey = (s: CubbySlotCandidate) => `${s.unitId}:${s.row}:${s.col}:${s.tier}`;

  for (const set of cubbyCandidatesSets) {
    let bestSlot: CubbySlotCandidate | null = null;
    let bestSideways = false;
    let bestScore = -999;

    for (const slot of slots) {
      if (usedSlotKeys.has(slotKey(slot))) continue;
      const unit = state.units.find((u) => u.id === slot.unitId);
      if (!unit) continue;

      for (const sideways of set.canTurnSideways ? [false, true] : [false]) {
        const fit = evaluateSetInCubby(set, unit, slot.row, slot.col, {
          sideways,
          tier: slot.tier,
        });
        if (!fit.fits || fit.severity === "too-large" || fit.severity === "blocked") continue;

        let score = fit.severity === "perfect" ? 50 : fit.severity === "tight" ? 34 : 18;
        // Prefer half-tier slots for short sets so full cubbies remain open for tall sets!
        if (slot.splitsHorizontally && set.dims.height <= 16.0) score += 22;
        if (!slot.splitsHorizontally && set.dims.height <= 16.0) score -= 6;
        if (!sideways) score += 4;
        // Eye-level bonus
        score += Math.max(0, 14 - Math.abs(slot.worldY - 135) * 0.12);

        if (score > bestScore) {
          bestScore = score;
          bestSlot = slot;
          bestSideways = sideways;
        }
      }
    }

    if (bestSlot) {
      usedSlotKeys.add(slotKey(bestSlot));
      placed.push({
        setId: set.id,
        target: {
          kind: "cubby",
          unitId: bestSlot.unitId,
          row: bestSlot.row,
          col: bestSlot.col,
          tier: bestSlot.tier,
        },
        sideways: bestSideways || undefined,
      });
    } else {
      // Fall back to top of widest unit if all cubbies are filled
      const fallback = sortedUnitsByWidth[0];
      if (fallback) {
        const dims = getUnitDimensions(fallback);
        const ranges = topOccupied.get(fallback.id) ?? [];
        const lastEnd = ranges.reduce((m, r) => Math.max(m, r.end), 2);
        const offsetX = Math.min(
          Math.max(0, lastEnd + 4),
          Math.max(0, dims.widthCm - set.dims.width),
        );
        ranges.push({ start: offsetX, end: offsetX + set.dims.width });
        topOccupied.set(fallback.id, ranges);
        placed.push({
          setId: set.id,
          target: { kind: "top", unitId: fallback.id, offsetXCm: Number(offsetX.toFixed(1)) },
        });
      }
    }
  }

  return placed;
}
