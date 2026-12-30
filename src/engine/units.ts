import type { DimensionsCm, MeasurementUnit } from "../types/planner.ts";

const CM_PER_INCH = 2.54;

export function cmToIn(cm: number): number {
  return cm / CM_PER_INCH;
}

export function formatLength(cm: number, unit: MeasurementUnit, decimals?: number): string {
  if (unit === "in") {
    const val = cmToIn(cm);
    return `${val.toFixed(decimals ?? 1)}"`;
  }
  const d = decimals ?? (Math.abs(cm - Math.round(cm)) < 0.05 ? 0 : 1);
  return `${cm.toFixed(d)} cm`;
}

export function formatDims(dims: DimensionsCm, unit: MeasurementUnit): string {
  if (unit === "in") {
    return `${cmToIn(dims.width).toFixed(1)} × ${cmToIn(dims.depth).toFixed(1)} × ${cmToIn(
      dims.height,
    ).toFixed(1)}"`;
  }
  const fmt = (n: number) =>
    Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1);
  return `${fmt(dims.width)} × ${fmt(dims.depth)} × ${fmt(dims.height)} cm`;
}

export function formatSignedMargin(cm: number, unit: MeasurementUnit): string {
  const prefix = cm >= 0 ? "+" : "−";
  const abs = Math.abs(cm);
  if (unit === "in") {
    return `${prefix}${cmToIn(abs).toFixed(1)}"`;
  }
  return `${prefix}${abs.toFixed(1)} cm`;
}
