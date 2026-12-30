import Papa from "papaparse";
import {
  CUBBY_INSERTS,
  KALLAX_FINISHES,
  KALLAX_MODELS,
  getCubbyState,
  getUnitGrid,
} from "../data/kallax.ts";
import { findSetById } from "../data/legoCatalog.ts";
import type {
  CubbyInsertType,
  FitSeverity,
  KallaxFinishId,
  KallaxModelId,
  LegoSet,
  PlannerState,
} from "../types/planner.ts";
import { evaluatePlacedSet } from "./fit.ts";

export interface ShoppingLineItem {
  id: string;
  category: "Kallax Unit" | "Insert" | "Underframe" | "Lighting & Hardware";
  name: string;
  detail: string;
  quantity: number;
  unitPriceUsd: number;
  totalPriceUsd: number;
}

export interface PlacementRow {
  setId: string;
  setNumber: string;
  setName: string;
  location: string;
  fitLabel: string;
  severity: FitSeverity;
  notes: string;
}

export interface ShoppingListSummary {
  items: ShoppingLineItem[];
  totalEstimateUsd: number;
  totalLedCubbies: number;
  anchorBracketsNeeded: number;
  placements: PlacementRow[];
}

export function buildShoppingList(state: PlannerState): ShoppingListSummary {
  const items: ShoppingLineItem[] = [];

  // Aggregate Kallax units by model + finish
  const unitCounts = new Map<
    string,
    { modelId: KallaxModelId; finishId: KallaxFinishId; qty: number }
  >();
  const insertCounts = new Map<CubbyInsertType, number>();
  let underframeCount = 0;
  let totalLedCubbies = 0;
  let anchorBracketsNeeded = 0;

  for (const unit of state.units) {
    const key = `${unit.modelId}:${unit.finishId}`;
    const existing = unitCounts.get(key);
    if (existing) existing.qty++;
    else unitCounts.set(key, { modelId: unit.modelId, finishId: unit.finishId, qty: 1 });

    const model = KALLAX_MODELS[unit.modelId];
    if (unit.mountMode === "underframe" && model.canUseUnderframe) {
      underframeCount++;
    }
    const { cols, rows } = getUnitGrid(unit);
    anchorBracketsNeeded += cols >= 3 ? 2 : 1;
    if (unit.mountMode === "wall-mounted") {
      anchorBracketsNeeded += Math.max(2, cols);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const st = getCubbyState(unit, r, c);
        if (st.insert !== "open") {
          insertCounts.set(st.insert, (insertCounts.get(st.insert) ?? 0) + 1);
        }
        if (st.ledOn) totalLedCubbies++;
      }
    }
  }

  for (const { modelId, finishId, qty } of unitCounts.values()) {
    const model = KALLAX_MODELS[modelId];
    const finish = KALLAX_FINISHES[finishId];
    items.push({
      id: `unit-${modelId}-${finishId}`,
      category: "Kallax Unit",
      name: `${model.name} (${finish.shortName})`,
      detail: `${model.articleHint} · ${finish.name}`,
      quantity: qty,
      unitPriceUsd: model.priceEstimateUsd,
      totalPriceUsd: Number((model.priceEstimateUsd * qty).toFixed(2)),
    });
  }

  for (const [insertId, qty] of insertCounts.entries()) {
    const spec = CUBBY_INSERTS[insertId];
    items.push({
      id: `insert-${insertId}`,
      category: "Insert",
      name: spec.name,
      detail: spec.description,
      quantity: qty,
      unitPriceUsd: spec.priceEstimateUsd,
      totalPriceUsd: Number((spec.priceEstimateUsd * qty).toFixed(2)),
    });
  }

  if (underframeCount > 0) {
    items.push({
      id: "underframe-legs",
      category: "Underframe",
      name: "KALLAX Metal Underframe",
      detail: "Raises unit +18 cm off floor for a lighter credenza silhouette",
      quantity: underframeCount,
      unitPriceUsd: 35,
      totalPriceUsd: underframeCount * 35,
    });
  }

  if (totalLedCubbies > 0) {
    const kits = Math.max(1, Math.ceil(totalLedCubbies / 6));
    items.push({
      id: "led-strips",
      category: "Lighting & Hardware",
      name: "Warm LED Cubby Strip Kit (6-bar)",
      detail: `Covers ${totalLedCubbies} illuminated ${
        totalLedCubbies === 1 ? "cubby" : "cubbies"
      } with diffuser channels`,
      quantity: kits,
      unitPriceUsd: 32,
      totalPriceUsd: kits * 32,
    });
  }

  if (anchorBracketsNeeded > 0) {
    items.push({
      id: "wall-anchors",
      category: "Lighting & Hardware",
      name: "Anti-Tip Wall Anchors / Screws",
      detail: "IKEA includes L-brackets; match screws to wood studs or heavy drywall toggles",
      quantity: anchorBracketsNeeded,
      unitPriceUsd: 0,
      totalPriceUsd: 0,
    });
  }

  const totalEstimateUsd = Number(
    items.reduce((sum, item) => sum + item.totalPriceUsd, 0).toFixed(2),
  );

  // Build placement rows
  const placements: PlacementRow[] = state.placedSets
    .map((placed) => {
      const set = findSetById(placed.setId, state.customSets);
      if (!set) return null;
      const unitIndex = state.units.findIndex((u) => u.id === placed.target.unitId);
      const unit = state.units[unitIndex];
      const unitLabel = unit
        ? `${KALLAX_MODELS[unit.modelId].name} #${unitIndex + 1}`
        : "Removed unit";
      const fit = evaluatePlacedSet(placed, set, state.units, state.wall);
      const location =
        placed.target.kind === "top"
          ? `${unitLabel} — Top shelf`
          : `${unitLabel} — Row ${placed.target.row + 1}, Col ${placed.target.col + 1}${
              placed.target.tier !== "full" ? ` (${placed.target.tier} tier)` : ""
            }`;
      return {
        setId: set.id,
        setNumber: set.setNumber,
        setName: set.name,
        location,
        fitLabel: fit.label,
        severity: fit.severity,
        notes: fit.detail,
      };
    })
    .filter((row): row is PlacementRow => row !== null);

  return {
    items,
    totalEstimateUsd,
    totalLedCubbies,
    anchorBracketsNeeded,
    placements,
  };
}

export function exportShoppingListMarkdown(state: PlannerState): string {
  const summary = buildShoppingList(state);
  const lines: string[] = [
    `# ${state.name} — IKEA Kallax & Lego Wall Plan`,
    "",
    `- **Wall dimensions**: ${state.wall.widthCm} × ${state.wall.heightCm} cm`,
    `- **Kallax units**: ${state.units.length}`,
    `- **Placed Lego sets**: ${summary.placements.length}`,
    `- **Estimated hardware & IKEA subtotal**: ~$${summary.totalEstimateUsd.toFixed(2)} USD`,
    "",
    "## Shopping List",
    "",
    "| Qty | Item | Category | Est. Price |",
    "| --- | --- | --- | --- |",
    ...summary.items.map(
      (i) => `| ${i.quantity} | ${i.name} | ${i.category} | $${i.totalPriceUsd.toFixed(2)} |`,
    ),
    "",
    "## Safety & Mounting Checklist",
    "",
    `- Locate wall studs (typically 40.6 cm / 16" OC in North America).`,
    `- Use ${summary.anchorBracketsNeeded}+ anti-tip brackets anchored into studs or rated toggle bolts.`,
    "- Mount Kallax underframes or level feet on uneven floors before loading glass doors or Lego.",
    "",
    "## Placement Checklist",
    "",
    "| Set # | Set Name | Location | Fit Status |",
    "| --- | --- | --- | --- |",
    ...summary.placements.map(
      (p) => `| ${p.setNumber} | ${p.setName} | ${p.location} | ${p.fitLabel} |`,
    ),
    "",
  ];
  return lines.join("\n");
}

/**
 * Parses a Rebrickable-style or simple custom CSV into custom LegoSet entries.
 * Supports headers like: Set Number,Name,Quantity,Theme,Parts,Width,Depth,Height
 */
export function parseLegoCsv(csvText: string): LegoSet[] {
  // PapaParse tokenizes (quoted newlines, "" escapes, BOM, ;/tab delimiters); array
  // mode keeps the index-based header matching below, duplicate headers included.
  const { data: rows } = Papa.parse<string[]>(csvText, { skipEmptyLines: "greedy" });
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  // Candidate order is priority order: "name" must beat the "set" in "Set Number",
  // which the old header-first scan matched first (imported sets were named by number).
  const findCol = (candidates: string[]) =>
    candidates.map((c) => headers.findIndex((h) => h.includes(c))).find((i) => i >= 0) ?? -1;

  const numIdx = findCol(["set num", "set_num", "set number", "number", "id"]);
  const nameIdx = findCol(["name", "title", "set"]);
  const partsIdx = findCol(["part", "piece", "qty"]);
  const wIdx = findCol(["width", "w_cm"]);
  const dIdx = findCol(["depth", "d_cm", "length"]);
  const hIdx = findCol(["height", "h_cm"]);

  const results: LegoSet[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i].map((c) => c.trim());
    const rawNum = (numIdx >= 0 ? cols[numIdx] : undefined) || `CSV-${i}`;
    const rawName = nameIdx >= 0 ? cols[nameIdx] : rawNum;
    if (!rawName) continue;

    const pieces =
      partsIdx >= 0 ? Math.max(10, Number.parseInt(cols[partsIdx] ?? "300", 10) || 300) : 400;
    const width =
      wIdx >= 0 && Number.parseFloat(cols[wIdx]) > 0
        ? Number.parseFloat(cols[wIdx])
        : pieces > 2500
          ? 48
          : 24;
    const depth =
      dIdx >= 0 && Number.parseFloat(cols[dIdx]) > 0
        ? Number.parseFloat(cols[dIdx])
        : pieces > 2500
          ? 28
          : 18;
    const height =
      hIdx >= 0 && Number.parseFloat(cols[hIdx]) > 0
        ? Number.parseFloat(cols[hIdx])
        : pieces > 2500
          ? 32
          : 20;

    results.push({
      id: `csv-${rawNum.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${i}`,
      setNumber: rawNum.replace(/-\d+$/, ""),
      name: rawName,
      theme: "Ideas & Architecture",
      pieces,
      dims: { width, depth, height },
      primaryColor: "#6d8196",
      accentColor: "#d39b59",
      silhouette: width > 34 ? "ship" : "generic",
      preferTop: width > 33.5 || height > 33.5,
      notes:
        wIdx < 0
          ? "Estimated size from CSV piece count—edit dimensions if exact fit matters."
          : "Imported from CSV.",
      isCustom: true,
    });
  }

  return results;
}
