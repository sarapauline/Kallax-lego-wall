import { ActionIcon, Badge, Button, Group, Paper, Text, Tooltip } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import {
  ArrowUpToLine,
  Check,
  Layers,
  Maximize2,
  Minus,
  Plus,
  RotateCw,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent, PointerEvent as ReactPointerEvent } from "react";
import {
  CUBBY_INSERTS,
  KALLAX_CONSTANTS,
  KALLAX_MODELS,
  getCubbyLocalRect,
  getCubbyState,
  getUnitDimensions,
  getUnitFinish,
  getUnitGrid,
  getUnitTopYCm,
} from "../data/kallax.ts";
import { findSetById } from "../data/legoCatalog.ts";
import { WALL_PAINTS } from "../data/presets.ts";
import {
  evaluatePlacedSet,
  evaluateSetInCubby,
  evaluateSetOnTop,
  findNearestNonOverlappingX,
  unitsOverlap,
} from "../engine/fit.ts";
import { formatLength } from "../engine/units.ts";
import type {
  FitSeverity,
  KallaxUnitInstance,
  MeasurementUnit,
  PlacedSet,
  PlacedTarget,
  PlannerState,
} from "../types/planner.ts";
import { LegoArtwork } from "./LegoArtwork.tsx";

export type SelectionState =
  | { kind: "none" }
  | { kind: "unit"; unitId: string }
  | { kind: "cubby"; unitId: string; row: number; col: number }
  | { kind: "set"; setId: string };

interface WallCanvasProps {
  state: PlannerState;
  measurementUnit: MeasurementUnit;
  selection: SelectionState;
  draggingSetId: string | null;
  onSelect: (sel: SelectionState) => void;
  onMoveUnit: (unitId: string, xCm: number, yCm: number, commit?: boolean) => void;
  onPlaceSet: (setId: string, target: PlacedTarget) => void;
  onDragSetEnd: () => void;
  onRotateUnit: (unitId: string) => void;
  onToggleUnitBase: (unitId: string) => void;
  onDeleteUnit: (unitId: string) => void;
  onMoveSetToTop: (setId: string) => void;
  onRemovePlacedSet: (setId: string) => void;
  onOpenInspector?: () => void;
}

const LED_COLORS = {
  warm: { bar: "#fff2c6", glow: "rgba(255, 214, 130, 0.58)", glowDay: "rgba(255, 218, 145, 0.24)" },
  neutral: {
    bar: "#f8fafc",
    glow: "rgba(232, 240, 255, 0.48)",
    glowDay: "rgba(230, 238, 252, 0.16)",
  },
  "soft-amber": {
    bar: "#ffd99a",
    glow: "rgba(255, 178, 86, 0.56)",
    glowDay: "rgba(255, 188, 108, 0.22)",
  },
};

const SEVERITY_COLORS: Record<FitSeverity, string> = {
  perfect: "#346c4c",
  tight: "#b8821d",
  overhang: "#c76822",
  blocked: "#a6342c",
  "too-large": "#a6342c",
};

interface ActiveUnitDrag {
  unitId: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  originXCm: number;
  originYCm: number;
  moved: boolean;
}

interface SnapGuide {
  xCm: number;
  flush: boolean;
}

interface BlockedGhost {
  attemptedXCm: number;
  validXCm: number;
  yCm: number;
  widthCm: number;
  frameHeightCm: number;
}

interface HoverTarget {
  target: PlacedTarget;
  severity: FitSeverity;
  label: string;
}

export function WallCanvas({
  state,
  measurementUnit,
  selection,
  draggingSetId,
  onSelect,
  onMoveUnit,
  onPlaceSet,
  onDragSetEnd,
  onRotateUnit,
  onToggleUnitBase,
  onDeleteUnit,
  onMoveSetToTop,
  onRemovePlacedSet,
  onOpenInspector,
}: WallCanvasProps) {
  // content-box excludes the viewport padding (68px across, 82px down), so the
  // -8/-4 in the auto-fit scale keep the old clientWidth-76/clientHeight-86 fit.
  const {
    ref: viewportRef,
    width: viewportWidth,
    height: viewportHeight,
  } = useElementSize<HTMLDivElement>({ box: "content-box" });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const justDraggedRef = useRef(false);
  const [manualPxPerCm, setManualPxPerCm] = useState(2.2);
  const [autoFit, setAutoFit] = useState(true);
  const [unitDrag, setUnitDrag] = useState<ActiveUnitDrag | null>(null);
  const [hoverTarget, setHoverTarget] = useState<HoverTarget | null>(null);
  const [internalDragSetId, setInternalDragSetId] = useState<string | null>(null);
  const [snapGuide, setSnapGuide] = useState<SnapGuide | null>(null);
  const [blockedGhost, setBlockedGhost] = useState<BlockedGhost | null>(null);

  const activeSetId = draggingSetId ?? internalDragSetId;
  const wallPaint = WALL_PAINTS[state.wall.paintId];
  const night = state.wall.nightPreview;
  const ledTone = LED_COLORS[state.wall.ledWarmth];

  // Auto-scale wall into the viewport; zoom buttons switch to manual scale.
  const fitScale = Math.max(
    1.1,
    Math.min(
      3.4,
      Math.min(
        Math.max(320, viewportWidth - 8) / state.wall.widthCm,
        Math.max(240, viewportHeight - 4) / state.wall.heightCm,
      ),
    ),
  );
  const pxPerCm = autoFit && viewportWidth > 0 ? fitScale : manualPxPerCm;

  const svgWidth = Math.round(state.wall.widthCm * pxPerCm);
  const svgHeight = Math.round(state.wall.heightCm * pxPerCm);

  // Overlapping units check (kept for legacy imported JSON plans)
  const overlappingUnitIds = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < state.units.length; i++) {
      for (let j = i + 1; j < state.units.length; j++) {
        if (unitsOverlap(state.units[i], state.units[j])) {
          set.add(state.units[i].id);
          set.add(state.units[j].id);
        }
      }
    }
    return set;
  }, [state.units]);

  // Helper: SVG Y from floor-based cm coordinate
  const yFromFloor = (floorYCm: number) => state.wall.heightCm - floorYCm;

  // Unit drag listeners (with pointerId guard, pointercancel/blur cleanup, and hard non-overlap)
  useEffect(() => {
    if (!unitDrag) return;
    const handleMove = (e: PointerEvent) => {
      if (e.pointerId !== unitDrag.pointerId) return;
      const dxCm = (e.clientX - unitDrag.startClientX) / pxPerCm;
      const dyCm = (unitDrag.startClientY - e.clientY) / pxPerCm;
      const unit = state.units.find((u) => u.id === unitDrag.unitId);
      if (!unit) return;
      const dims = getUnitDimensions(unit);
      const moved =
        Math.abs(e.clientX - unitDrag.startClientX) > 3 ||
        Math.abs(e.clientY - unitDrag.startClientY) > 3;
      if (!moved && !unitDrag.moved) return;

      let nextX = unitDrag.originXCm + dxCm;
      let nextY =
        unit.mountMode === "wall-mounted"
          ? unitDrag.originYCm + dyCm
          : state.wall.baseboardHeightCm + dims.legHeightCm;

      // Clamp to wall
      nextX = Math.max(0, Math.min(state.wall.widthCm - dims.widthCm, nextX));
      nextY = Math.max(dims.legHeightCm, Math.min(state.wall.heightCm - dims.frameHeightCm, nextY));

      // Smart horizontal snapping (adjacent flush 0 cm, 2 cm breathing gap, wall center)
      let snappedX = Math.round(nextX);
      let guide: SnapGuide | null = null;
      const snapThreshold = 4.5;

      for (const other of state.units) {
        if (other.id === unit.id) continue;
        const od = getUnitDimensions(other);
        const otherLeft = other.xCm;
        const otherRight = other.xCm + od.widthCm;
        if (Math.abs(nextX - otherRight) < snapThreshold) {
          snappedX = otherRight;
          guide = { xCm: otherRight, flush: true };
          break;
        }
        if (Math.abs(nextX + dims.widthCm - otherLeft) < snapThreshold) {
          snappedX = otherLeft - dims.widthCm;
          guide = { xCm: otherLeft, flush: true };
          break;
        }
        if (Math.abs(nextX - (otherRight + 2)) < snapThreshold) {
          snappedX = otherRight + 2;
          guide = { xCm: otherRight + 1, flush: false };
          break;
        }
        if (Math.abs(nextX + dims.widthCm - (otherLeft - 2)) < snapThreshold) {
          snappedX = otherLeft - 2 - dims.widthCm;
          guide = { xCm: otherLeft - 1, flush: false };
          break;
        }
      }

      if (guide === null) {
        const centerWall = state.wall.widthCm / 2;
        if (Math.abs(nextX + dims.widthCm / 2 - centerWall) < snapThreshold) {
          snappedX = centerWall - dims.widthCm / 2;
          guide = { xCm: centerWall, flush: false };
        }
      }

      // Hard 2D collision prevention: never allow units to overlap/hide one another
      const candidate: KallaxUnitInstance = { ...unit, xCm: snappedX, yCm: nextY };
      const others = state.units.filter((u) => u.id !== unit.id);
      const resolved = findNearestNonOverlappingX(candidate, others, state.wall.widthCm);

      let finalX = snappedX;
      if (resolved) {
        finalX = resolved.xCm;
        if (resolved.wasBlocked) {
          setBlockedGhost({
            attemptedXCm: Number(nextX.toFixed(1)),
            validXCm: resolved.xCm,
            yCm: Number(nextY.toFixed(1)),
            widthCm: dims.widthCm,
            frameHeightCm: dims.frameHeightCm,
          });
        } else {
          setBlockedGhost(null);
        }
      } else {
        // Wall has no non-overlapping slot for this drag; keep unit at last valid position
        finalX = unit.xCm;
        setBlockedGhost({
          attemptedXCm: Number(nextX.toFixed(1)),
          validXCm: unit.xCm,
          yCm: Number(nextY.toFixed(1)),
          widthCm: dims.widthCm,
          frameHeightCm: dims.frameHeightCm,
        });
      }

      setSnapGuide(guide);
      if (!unitDrag.moved) setUnitDrag({ ...unitDrag, moved: true });
      onMoveUnit(unit.id, Number(finalX.toFixed(1)), Number(nextY.toFixed(1)), false);
    };

    const finishDrag = (commit: boolean, revert = false) => {
      const unit = state.units.find((u) => u.id === unitDrag.unitId);
      if (unit && unitDrag.moved) {
        justDraggedRef.current = true;
        window.setTimeout(() => {
          justDraggedRef.current = false;
        }, 80);
        if (revert) {
          onMoveUnit(unit.id, unitDrag.originXCm, unitDrag.originYCm, false);
        } else if (commit) {
          onMoveUnit(unit.id, unit.xCm, unit.yCm, true);
        }
      }
      setSnapGuide(null);
      setBlockedGhost(null);
      setUnitDrag(null);
    };

    const handleUp = (e: PointerEvent) => {
      if (e.pointerId !== unitDrag.pointerId) return;
      finishDrag(true);
    };

    const handleCancel = () => {
      finishDrag(false, true);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("blur", handleCancel);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("blur", handleCancel);
    };
  }, [
    unitDrag,
    pxPerCm,
    state.units,
    state.wall.widthCm,
    state.wall.heightCm,
    state.wall.baseboardHeightCm,
    onMoveUnit,
  ]);

  const startUnitDrag = (e: ReactPointerEvent, unit: KallaxUnitInstance) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setUnitDrag({
      unitId: unit.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originXCm: unit.xCm,
      originYCm: unit.yCm,
      moved: false,
    });
  };

  // Convert client pointer to SVG wall cm coords
  const clientToWallCm = (
    clientX: number,
    clientY: number,
  ): { x: number; yFromFloor: number } | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * state.wall.widthCm;
    const ySvg = ((clientY - rect.top) / rect.height) * state.wall.heightCm;
    return { x, yFromFloor: state.wall.heightCm - ySvg };
  };

  // Hit-test where a dragged Lego set wants to land
  const computeDropTarget = (
    clientX: number,
    clientY: number,
    setId: string,
  ): HoverTarget | null => {
    const pt = clientToWallCm(clientX, clientY);
    if (!pt) return null;
    const set = findSetById(setId, state.customSets);
    if (!set) return null;

    // 1. Check cubby interiors first
    for (const unit of [...state.units].reverse()) {
      const dims = getUnitDimensions(unit);
      const { cols, rows } = getUnitGrid(unit);
      const unitTopY = getUnitTopYCm(unit);
      const localX = pt.x - unit.xCm;
      const localYFromTop = unitTopY - pt.yFromFloor;

      if (
        localX >= 0 &&
        localX <= dims.widthCm &&
        localYFromTop >= 0 &&
        localYFromTop <= dims.frameHeightCm
      ) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const rect = getCubbyLocalRect(r, c);
            if (
              localX >= rect.x &&
              localX <= rect.x + rect.width &&
              localYFromTop >= rect.y &&
              localYFromTop <= rect.y + rect.height
            ) {
              const st = getCubbyState(unit, r, c);
              const spec = CUBBY_INSERTS[st.insert];
              const tier: "full" | "bottom" | "top" = spec.splitsHorizontally
                ? localYFromTop < rect.y + rect.height / 2
                  ? "top"
                  : "bottom"
                : "full";
              const fit = evaluateSetInCubby(set, unit, r, c, tier);
              return {
                target: { kind: "cubby", unitId: unit.id, row: r, col: c, tier },
                severity: fit.severity,
                label: fit.label,
              };
            }
          }
        }
      }

      // 2. Check top-of-unit skyline zone (up to 48 cm above top surface)
      if (
        localX >= -8 &&
        localX <= dims.widthCm + 8 &&
        pt.yFromFloor >= unitTopY - 2 &&
        pt.yFromFloor <= unitTopY + Math.max(38, set.dims.height + 10)
      ) {
        const offsetXCm = Number(
          Math.max(
            -10,
            Math.min(dims.widthCm - set.dims.width + 10, localX - set.dims.width / 2),
          ).toFixed(1),
        );
        const fit = evaluateSetOnTop(set, unit, state.wall, offsetXCm);
        return {
          target: { kind: "top", unitId: unit.id, offsetXCm },
          severity: fit.severity,
          label: fit.label,
        };
      }
    }

    return null;
  };

  const handleSvgDragOver = (e: DragEvent<SVGSVGElement>) => {
    const rawId = activeSetId || e.dataTransfer.getData("text/lego-set-id");
    if (!rawId && !e.dataTransfer.types.includes("text/lego-set-id")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const id = rawId || "";
    if (!id) return;
    setHoverTarget(computeDropTarget(e.clientX, e.clientY, id));
  };

  const handleSvgDrop = (e: DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    const setId = activeSetId || e.dataTransfer.getData("text/lego-set-id");
    if (setId) {
      const drop = computeDropTarget(e.clientX, e.clientY, setId);
      if (drop) {
        onPlaceSet(setId, drop.target);
        onSelect({ kind: "set", setId });
      }
    }
    setHoverTarget(null);
    setInternalDragSetId(null);
    onDragSetEnd();
  };

  const handleSvgDragLeave = (e: DragEvent<SVGSVGElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setHoverTarget(null);
    }
  };

  // Render a single placed set inside a cubby or on top
  const renderPlacedSet = (placed: PlacedSet) => {
    const set = findSetById(placed.setId, state.customSets);
    if (!set) return null;
    const unit = state.units.find((u) => u.id === placed.target.unitId);
    if (!unit) return null;

    const fit = evaluatePlacedSet(placed, set, state.units, state.wall);
    const isSelected = selection.kind === "set" && selection.setId === set.id;
    const drawW = Math.max(8, fit.effectiveDims.width);
    const drawH = Math.max(5, fit.effectiveDims.height);
    const unitTopY = getUnitTopYCm(unit);

    let x = 0;
    let y = 0;
    let clipRect: { x: number; y: number; w: number; h: number } | null = null;

    if (placed.target.kind === "top") {
      x = unit.xCm + placed.target.offsetXCm;
      y = yFromFloor(unitTopY) - drawH;
    } else {
      const rect = getCubbyLocalRect(placed.target.row, placed.target.col);
      const cubbyX = unit.xCm + rect.x;
      const cubbyY = yFromFloor(unitTopY) + rect.y;
      const cubbyState = getCubbyState(unit, placed.target.row, placed.target.col);
      const insertSpec = CUBBY_INSERTS[cubbyState.insert];

      // If placed inside a storage cubby (drawers/door), render subtle warning chip instead of behind wood
      if (!insertSpec.allowsDisplay) {
        return (
          <g
            key={placed.setId}
            style={{ cursor: "pointer" }}
            onClick={(e) => {
              e.stopPropagation();
              onSelect({ kind: "set", setId: set.id });
            }}
          >
            <rect
              x={cubbyX + 3}
              y={cubbyY + 11}
              width={rect.width - 6}
              height={11}
              rx={2}
              fill="rgba(166, 52, 44, 0.92)"
            />
            <text
              x={cubbyX + rect.width / 2}
              y={cubbyY + 18.2}
              textAnchor="middle"
              fontSize="4.6"
              fontWeight="700"
              fill="#fff"
            >
              {set.name.slice(0, 14)} · Blocked
            </text>
          </g>
        );
      }

      clipRect = { x: cubbyX - 3, y: cubbyY - 3, w: rect.width + 6, h: rect.height + 6 };

      if (insertSpec.splitsHorizontally) {
        const halfH = (rect.height - KALLAX_CONSTANTS.GLASS_SHELF_THICKNESS) / 2;
        const slotBottomY = placed.target.tier === "top" ? cubbyY + halfH : cubbyY + rect.height;
        x = cubbyX + (rect.width - drawW) / 2;
        y = slotBottomY - drawH;
      } else {
        const riserLift = cubbyState.insert === "riser" ? KALLAX_CONSTANTS.RISER_HEIGHT : 0;
        x = cubbyX + (rect.width - drawW) / 2;
        y = cubbyY + rect.height - riserLift - drawH;
      }
    }

    const showStatusDot = fit.severity !== "perfect";

    return (
      <g
        key={placed.setId}
        role="button"
        aria-label={`${set.name} (${fit.label})`}
        style={{ cursor: "grab" }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect({ kind: "set", setId: set.id });
        }}
        onPointerDown={(e) => {
          // Stop unit drag when clicking directly on a Lego set
          e.stopPropagation();
        }}
      >
        {/* Subtle grounding shadow */}
        <ellipse
          cx={x + drawW / 2}
          cy={y + drawH}
          rx={drawW * 0.4}
          ry={Math.min(1.6, drawH * 0.08)}
          fill={night ? "rgba(0,0,0,0.48)" : "rgba(33,29,24,0.16)"}
        />

        {/* Selection highlight */}
        {isSelected && (
          <rect
            x={x - 1.6}
            y={y - 1.6}
            width={drawW + 3.2}
            height={drawH + 3.2}
            rx={2.2}
            fill="rgba(184, 88, 56, 0.12)"
            stroke="#b85838"
            strokeWidth={1.2}
            strokeDasharray="3 2"
          />
        )}

        {/* Set silhouette artwork */}
        <foreignObject
          x={x}
          y={y}
          width={drawW}
          height={drawH}
          style={{ overflow: clipRect ? "visible" : "visible", pointerEvents: "none" }}
        >
          <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "flex-end" }}>
            <LegoArtwork
              silhouette={set.silhouette}
              primaryColor={set.primaryColor}
              accentColor={set.accentColor}
              stretchWide={drawW / drawH > 1.7}
            />
          </div>
        </foreignObject>

        {/* Transparent hit rect for reliable clicking & drag */}
        <rect
          x={x}
          y={y}
          width={drawW}
          height={drawH}
          fill="transparent"
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.button === 0) {
              const pointerId = e.pointerId;
              setInternalDragSetId(set.id);
              const move = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) return;
                setHoverTarget(computeDropTarget(ev.clientX, ev.clientY, set.id));
              };
              const cleanup = () => {
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", up);
                window.removeEventListener("pointercancel", cancel);
                window.removeEventListener("blur", cancel);
                setHoverTarget(null);
                setInternalDragSetId(null);
              };
              const up = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) return;
                cleanup();
                const movedDist = Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY);
                if (movedDist > 6) {
                  const target = computeDropTarget(ev.clientX, ev.clientY, set.id);
                  if (target) {
                    onPlaceSet(set.id, target.target);
                  }
                }
                onSelect({ kind: "set", setId: set.id });
              };
              const cancel = () => {
                cleanup();
              };
              window.addEventListener("pointermove", move);
              window.addEventListener("pointerup", up);
              window.addEventListener("pointercancel", cancel);
              window.addEventListener("blur", cancel);
            }
          }}
        >
          <title>{`${set.name} (#${set.setNumber}) — ${fit.label}\n${fit.detail}`}</title>
        </rect>

        {/* Subtle warning dot when tight/overhang/too-large */}
        {showStatusDot && (
          <g pointerEvents="none">
            <circle
              cx={x + drawW - 2.2}
              cy={y + 2.2}
              r={3.2}
              fill={SEVERITY_COLORS[fit.severity]}
              stroke="#fff"
              strokeWidth={0.9}
            />
          </g>
        )}

        {/* Set label when selected */}
        {isSelected && (
          <g pointerEvents="none">
            <rect
              x={Math.max(2, Math.min(state.wall.widthCm - 68, x + drawW / 2 - 33))}
              y={Math.max(2, y - 12)}
              width={66}
              height={9.5}
              rx={2}
              fill="#211d18"
            />
            <text
              x={Math.max(35, Math.min(state.wall.widthCm - 35, x + drawW / 2))}
              y={Math.max(8.5, y - 5.4)}
              textAnchor="middle"
              fontSize="4.5"
              fontWeight="600"
              fill="#faf7f2"
            >
              {set.name.length > 18 ? `${set.name.slice(0, 17)}…` : set.name}
            </text>
          </g>
        )}
      </g>
    );
  };

  return (
    <main className={`canvas-stage ${night ? "night" : ""}`}>
      {activeSetId && (
        <div className="canvas-drop-banner">
          Drop onto any Kallax cubby, 2-tier shelf, or top edge to preview fit
        </div>
      )}

      <div ref={viewportRef} className="canvas-viewport" onClick={() => onSelect({ kind: "none" })}>
        <div className="wall-frame" style={{ width: svgWidth, height: svgHeight }}>
          <svg
            ref={svgRef}
            id="wall-elevation-svg"
            className="wall-svg"
            width={svgWidth}
            height={svgHeight}
            viewBox={`0 0 ${state.wall.widthCm} ${state.wall.heightCm}`}
            onDragOver={handleSvgDragOver}
            onDrop={handleSvgDrop}
            onDragLeave={handleSvgDragLeave}
          >
            <defs>
              {/* Woodgrain pattern */}
              <pattern id="woodgrain" width="24" height="24" patternUnits="userSpaceOnUse">
                <path
                  d="M0 4 Q12 2 24 4 M0 11 Q12 13 24 11 M0 19 Q12 17 24 19"
                  fill="none"
                  stroke="#3b2816"
                  strokeWidth="0.6"
                  opacity="0.55"
                />
              </pattern>

              {/* Soft LED radial glow */}
              <radialGradient id="led-wash-night" cx="50%" cy="0%" r="92%">
                <stop offset="0%" stopColor={ledTone.glow} stopOpacity="1" />
                <stop offset="55%" stopColor={ledTone.glow} stopOpacity="0.28" />
                <stop offset="100%" stopColor={ledTone.glow} stopOpacity="0" />
              </radialGradient>

              <radialGradient id="led-wash-day" cx="50%" cy="0%" r="88%">
                <stop offset="0%" stopColor={ledTone.glowDay} stopOpacity="1" />
                <stop offset="100%" stopColor={ledTone.glowDay} stopOpacity="0" />
              </radialGradient>

              {/* Wall ambient gradient */}
              <linearGradient id="wall-ambient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity={night ? "0.02" : "0.18"} />
                <stop offset="100%" stopColor="#000000" stopOpacity={night ? "0.24" : "0.05"} />
              </linearGradient>

              <filter id="unit-shadow" x="-10%" y="-10%" width="125%" height="125%">
                <feDropShadow
                  dx="0"
                  dy="2.4"
                  stdDeviation={night ? "3.2" : "2.6"}
                  floodColor={night ? "#000000" : "#211d18"}
                  floodOpacity={night ? "0.52" : "0.18"}
                />
              </filter>

              <linearGradient id="glass-sheen" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.24" />
                <stop offset="35%" stopColor="#ffffff" stopOpacity="0.04" />
                <stop offset="60%" stopColor="#ffffff" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#d4e6f0" stopOpacity="0.08" />
              </linearGradient>
            </defs>

            {/* Painted wall background */}
            <rect
              x="0"
              y="0"
              width={state.wall.widthCm}
              height={state.wall.heightCm}
              fill={night ? wallPaint.surfaceNight : wallPaint.surface}
            />
            <rect
              x="0"
              y="0"
              width={state.wall.widthCm}
              height={state.wall.heightCm}
              fill="url(#wall-ambient)"
            />

            {/* Subtle top ceiling crown line */}
            <line
              x1="0"
              y1="0.8"
              x2={state.wall.widthCm}
              y2="0.8"
              stroke={night ? "rgba(255,255,255,0.08)" : "rgba(33,29,24,0.12)"}
              strokeWidth="1.2"
            />

            {/* Baseboard & floor lip */}
            {state.wall.baseboardHeightCm > 0 && (
              <g>
                <rect
                  x="0"
                  y={state.wall.heightCm - state.wall.baseboardHeightCm}
                  width={state.wall.widthCm}
                  height={state.wall.baseboardHeightCm}
                  fill={night ? "#151311" : wallPaint.baseboard}
                />
                <line
                  x1="0"
                  y1={state.wall.heightCm - state.wall.baseboardHeightCm}
                  x2={state.wall.widthCm}
                  y2={state.wall.heightCm - state.wall.baseboardHeightCm}
                  stroke={night ? "rgba(255,255,255,0.06)" : "rgba(33,29,24,0.12)"}
                  strokeWidth="0.8"
                />
              </g>
            )}

            {/* Floor edge bar */}
            <rect
              x="0"
              y={state.wall.heightCm - 2.2}
              width={state.wall.widthCm}
              height="2.2"
              fill={night ? "#0d0c0a" : wallPaint.floor}
            />

            {/* Center symmetry / magnetic snap guide */}
            {(state.wall.showCenterGuide || snapGuide !== null) && (
              <g pointerEvents="none">
                <line
                  x1={snapGuide?.xCm ?? state.wall.widthCm / 2}
                  y1="0"
                  x2={snapGuide?.xCm ?? state.wall.widthCm / 2}
                  y2={state.wall.heightCm}
                  stroke={
                    snapGuide?.flush
                      ? "#346c4c"
                      : snapGuide !== null
                        ? "#b85838"
                        : night
                          ? "rgba(244,211,140,0.28)"
                          : "rgba(184,88,56,0.34)"
                  }
                  strokeWidth={snapGuide?.flush ? "1.1" : "0.9"}
                  strokeDasharray={snapGuide?.flush ? "3 2" : "4 3"}
                />
                {snapGuide?.flush && (
                  <g>
                    <rect
                      x={Math.max(2, Math.min(state.wall.widthCm - 38, snapGuide.xCm - 18))}
                      y={14}
                      width={36}
                      height={9}
                      rx={2}
                      fill="#346c4c"
                    />
                    <text
                      x={Math.max(20, Math.min(state.wall.widthCm - 20, snapGuide.xCm))}
                      y={20.2}
                      textAnchor="middle"
                      fontSize="4.2"
                      fontWeight="700"
                      fill="#ffffff"
                    >
                      0 cm flush
                    </text>
                  </g>
                )}
              </g>
            )}

            {/* Wall overall dimensions */}
            {state.wall.showDimensions && (
              <g pointerEvents="none" opacity={night ? 0.52 : 0.68}>
                <text
                  x={state.wall.widthCm / 2}
                  y="9.5"
                  textAnchor="middle"
                  fontSize="5.4"
                  fontFamily="JetBrains Mono, monospace"
                  fill={night ? "#dfd6c8" : wallPaint.textMuted}
                >
                  Wall {formatLength(state.wall.widthCm, measurementUnit)} ×{" "}
                  {formatLength(state.wall.heightCm, measurementUnit)}
                </text>
              </g>
            )}

            {/* Kallax Units */}
            {state.units.map((unit) => {
              const dims = getUnitDimensions(unit);
              const { cols, rows } = getUnitGrid(unit);
              const finish = getUnitFinish(unit.finishId);
              const model = KALLAX_MODELS[unit.modelId];
              const topY = getUnitTopYCm(unit);
              const svgTop = yFromFloor(topY);
              const isUnitSelected =
                (selection.kind === "unit" || selection.kind === "cubby") &&
                selection.unitId === unit.id;
              const isOverlap = overlappingUnitIds.has(unit.id);

              return (
                <g key={unit.id}>
                  {/* Optional Metal Underframe */}
                  {dims.legHeightCm > 0 && (
                    <g pointerEvents="none">
                      <rect
                        x={unit.xCm + 1.5}
                        y={svgTop + dims.frameHeightCm}
                        width={dims.widthCm - 3}
                        height={2.2}
                        fill="#2a2825"
                      />
                      <rect
                        x={unit.xCm + 2.2}
                        y={svgTop + dims.frameHeightCm}
                        width={2.2}
                        height={dims.legHeightCm}
                        fill="#2a2825"
                      />
                      <rect
                        x={unit.xCm + dims.widthCm - 4.4}
                        y={svgTop + dims.frameHeightCm}
                        width={2.2}
                        height={dims.legHeightCm}
                        fill="#2a2825"
                      />
                      {dims.widthCm > 100 && (
                        <rect
                          x={unit.xCm + dims.widthCm / 2 - 1.1}
                          y={svgTop + dims.frameHeightCm}
                          width={2.2}
                          height={dims.legHeightCm}
                          fill="#2a2825"
                        />
                      )}
                      {/* Lower horizontal crossbar */}
                      <rect
                        x={unit.xCm + 3.5}
                        y={svgTop + dims.frameHeightCm + dims.legHeightCm - 5}
                        width={dims.widthCm - 7}
                        height={1.3}
                        fill="#3b3833"
                      />
                    </g>
                  )}

                  {/* Outer Kallax Frame */}
                  <g
                    filter="url(#unit-shadow)"
                    style={{
                      cursor: unitDrag?.unitId === unit.id ? "grabbing" : "grab",
                      touchAction: "none",
                    }}
                    onPointerDown={(e) => startUnitDrag(e, unit)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!justDraggedRef.current) onSelect({ kind: "unit", unitId: unit.id });
                    }}
                  >
                    <rect
                      x={unit.xCm}
                      y={svgTop}
                      width={dims.widthCm}
                      height={dims.frameHeightCm}
                      rx={0.6}
                      fill={finish.frameColor}
                      stroke={isOverlap ? "#a6342c" : isUnitSelected ? "#b85838" : finish.frameEdge}
                      strokeWidth={isOverlap || isUnitSelected ? 1.5 : 0.7}
                    />
                    {finish.grainOpacity > 0 && (
                      <rect
                        x={unit.xCm}
                        y={svgTop}
                        width={dims.widthCm}
                        height={dims.frameHeightCm}
                        rx={0.6}
                        fill="url(#woodgrain)"
                        opacity={finish.grainOpacity}
                        pointerEvents="none"
                      />
                    )}
                    {/* Top bevel edge */}
                    <line
                      x1={unit.xCm + 0.5}
                      y1={svgTop + 0.7}
                      x2={unit.xCm + dims.widthCm - 0.5}
                      y2={svgTop + 0.7}
                      stroke="#ffffff"
                      strokeOpacity="0.32"
                      strokeWidth="0.9"
                      pointerEvents="none"
                    />
                  </g>

                  {/* Cubbies */}
                  {Array.from({ length: rows }).map((_, r) =>
                    Array.from({ length: cols }).map((__, c) => {
                      const local = getCubbyLocalRect(r, c);
                      const cx = unit.xCm + local.x;
                      const cy = svgTop + local.y;
                      const cubby = getCubbyState(unit, r, c);
                      const isCubbySelected =
                        selection.kind === "cubby" &&
                        selection.unitId === unit.id &&
                        selection.row === r &&
                        selection.col === c;
                      const isHovered =
                        hoverTarget?.target.kind === "cubby" &&
                        hoverTarget.target.unitId === unit.id &&
                        hoverTarget.target.row === r &&
                        hoverTarget.target.col === c;

                      return (
                        <g
                          key={`${r}-${c}`}
                          style={{ cursor: "pointer" }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelect({ kind: "cubby", unitId: unit.id, row: r, col: c });
                          }}
                        >
                          {/* Cavity back wall (shows painted wall softly recessed) */}
                          <rect
                            x={cx}
                            y={cy}
                            width={local.width}
                            height={local.height}
                            fill={night ? wallPaint.surfaceNight : wallPaint.surface}
                          />
                          {/* Recessed cavity interior depth shading */}
                          <rect
                            x={cx}
                            y={cy}
                            width={local.width}
                            height={local.height}
                            fill={finish.backShadow}
                          />
                          {/* Inner top shadow lip */}
                          <rect
                            x={cx}
                            y={cy}
                            width={local.width}
                            height={4.5}
                            fill="rgba(24,20,16,0.12)"
                          />
                          {/* Inner side walls hint */}
                          <polygon
                            points={`${cx},${cy} ${cx + 2.4},${cy + 2.4} ${cx + 2.4},${
                              cy + local.height - 2.4
                            } ${cx},${cy + local.height}`}
                            fill={finish.innerColor}
                            opacity="0.45"
                          />
                          <polygon
                            points={`${cx + local.width},${cy} ${cx + local.width - 2.4},${
                              cy + 2.4
                            } ${cx + local.width - 2.4},${cy + local.height - 2.4} ${
                              cx + local.width
                            },${cy + local.height}`}
                            fill={finish.innerColor}
                            opacity="0.4"
                          />

                          {/* LED glow wash */}
                          {cubby.ledOn && CUBBY_INSERTS[cubby.insert].allowsDisplay && (
                            <g pointerEvents="none">
                              <rect
                                x={cx}
                                y={cy}
                                width={local.width}
                                height={local.height}
                                fill={night ? "url(#led-wash-night)" : "url(#led-wash-day)"}
                              />
                              <rect
                                x={cx + 3.5}
                                y={cy + 0.8}
                                width={local.width - 7}
                                height={1.1}
                                rx={0.5}
                                fill={ledTone.bar}
                                opacity={night ? 0.95 : 0.7}
                              />
                            </g>
                          )}

                          {/* Inserts */}
                          {cubby.insert === "glass-shelf" && (
                            <g pointerEvents="none">
                              <rect
                                x={cx + 0.5}
                                y={cy + local.height / 2 - 0.35}
                                width={local.width - 1}
                                height={0.9}
                                fill="#cfe4ee"
                                stroke="rgba(86, 120, 140, 0.55)"
                                strokeWidth="0.3"
                              />
                            </g>
                          )}

                          {cubby.insert === "riser" && (
                            <g pointerEvents="none">
                              <rect
                                x={cx + 3}
                                y={cy + local.height - KALLAX_CONSTANTS.RISER_HEIGHT}
                                width={local.width - 6}
                                height={KALLAX_CONSTANTS.RISER_HEIGHT}
                                rx={0.8}
                                fill="rgba(226, 238, 245, 0.48)"
                                stroke="rgba(120, 142, 158, 0.45)"
                                strokeWidth="0.45"
                              />
                              <line
                                x1={cx + 3}
                                y1={cy + local.height - KALLAX_CONSTANTS.RISER_HEIGHT / 2}
                                x2={cx + local.width - 3}
                                y2={cy + local.height - KALLAX_CONSTANTS.RISER_HEIGHT / 2}
                                stroke="rgba(255,255,255,0.45)"
                                strokeWidth="0.4"
                              />
                            </g>
                          )}

                          {cubby.insert === "drawers" && (
                            <g pointerEvents="none">
                              <rect
                                x={cx + 0.5}
                                y={cy + 0.5}
                                width={local.width - 1}
                                height={local.height / 2 - 0.9}
                                rx={0.4}
                                fill={finish.frameColor}
                                stroke={finish.frameEdge}
                                strokeWidth="0.55"
                              />
                              <rect
                                x={cx + 0.5}
                                y={cy + local.height / 2 + 0.5}
                                width={local.width - 1}
                                height={local.height / 2 - 1}
                                rx={0.4}
                                fill={finish.frameColor}
                                stroke={finish.frameEdge}
                                strokeWidth="0.55"
                              />
                              {finish.grainOpacity > 0 && (
                                <rect
                                  x={cx + 0.5}
                                  y={cy + 0.5}
                                  width={local.width - 1}
                                  height={local.height - 1}
                                  fill="url(#woodgrain)"
                                  opacity={finish.grainOpacity}
                                />
                              )}
                              {/* Drawer handles */}
                              <rect
                                x={cx + local.width / 2 - 4}
                                y={cy + local.height * 0.25 - 0.6}
                                width={8}
                                height={1.2}
                                rx={0.5}
                                fill="#9a958d"
                              />
                              <rect
                                x={cx + local.width / 2 - 4}
                                y={cy + local.height * 0.75 - 0.6}
                                width={8}
                                height={1.2}
                                rx={0.5}
                                fill="#9a958d"
                              />
                            </g>
                          )}

                          {cubby.insert === "cabinet-door" && (
                            <g pointerEvents="none">
                              <rect
                                x={cx + 0.5}
                                y={cy + 0.5}
                                width={local.width - 1}
                                height={local.height - 1}
                                rx={0.4}
                                fill={finish.frameColor}
                                stroke={finish.frameEdge}
                                strokeWidth="0.6"
                              />
                              {finish.grainOpacity > 0 && (
                                <rect
                                  x={cx + 0.5}
                                  y={cy + 0.5}
                                  width={local.width - 1}
                                  height={local.height - 1}
                                  fill="url(#woodgrain)"
                                  opacity={finish.grainOpacity}
                                />
                              )}
                              <circle
                                cx={cx + local.width - 4.2}
                                cy={cy + local.height / 2}
                                r={1.1}
                                fill="#8d877f"
                              />
                            </g>
                          )}

                          {/* Glass door reflection sits slightly subtle so sets read clearly */}
                          {cubby.insert === "glass-door" && (
                            <g pointerEvents="none">
                              <rect
                                x={cx + 0.6}
                                y={cy + 0.6}
                                width={local.width - 1.2}
                                height={local.height - 1.2}
                                fill="url(#glass-sheen)"
                                stroke="rgba(165, 190, 206, 0.72)"
                                strokeWidth="0.9"
                              />
                              <circle
                                cx={cx + local.width - 3.6}
                                cy={cy + local.height / 2}
                                r={0.9}
                                fill="#b0b8be"
                              />
                            </g>
                          )}

                          {/* Selected cubby outline */}
                          {isCubbySelected && (
                            <rect
                              x={cx + 0.5}
                              y={cy + 0.5}
                              width={local.width - 1}
                              height={local.height - 1}
                              fill="rgba(184,88,56,0.08)"
                              stroke="#b85838"
                              strokeWidth="1.2"
                              pointerEvents="none"
                            />
                          )}

                          {/* Drop target highlight */}
                          {isHovered && hoverTarget?.target.kind === "cubby" && (
                            <rect
                              x={cx + 0.5}
                              y={
                                hoverTarget.target.tier === "bottom"
                                  ? cy + local.height / 2
                                  : cy + 0.5
                              }
                              width={local.width - 1}
                              height={
                                hoverTarget.target.tier === "full"
                                  ? local.height - 1
                                  : local.height / 2 - 0.5
                              }
                              fill={SEVERITY_COLORS[hoverTarget.severity]}
                              fillOpacity="0.28"
                              stroke={SEVERITY_COLORS[hoverTarget.severity]}
                              strokeWidth="1.3"
                              pointerEvents="none"
                            />
                          )}
                        </g>
                      );
                    }),
                  )}

                  {/* Top-of-unit drop preview */}
                  {hoverTarget?.target.kind === "top" &&
                    hoverTarget.target.unitId === unit.id &&
                    activeSetId &&
                    (() => {
                      const set = findSetById(activeSetId, state.customSets);
                      if (!set) return null;
                      return (
                        <g pointerEvents="none">
                          <rect
                            x={unit.xCm + hoverTarget.target.offsetXCm}
                            y={svgTop - set.dims.height}
                            width={set.dims.width}
                            height={set.dims.height}
                            rx={2}
                            fill={SEVERITY_COLORS[hoverTarget.severity]}
                            fillOpacity="0.24"
                            stroke={SEVERITY_COLORS[hoverTarget.severity]}
                            strokeWidth="1.3"
                            strokeDasharray="3 2"
                          />
                          <text
                            x={unit.xCm + hoverTarget.target.offsetXCm + set.dims.width / 2}
                            y={svgTop - set.dims.height - 3}
                            textAnchor="middle"
                            fontSize="5"
                            fontWeight="700"
                            fill={SEVERITY_COLORS[hoverTarget.severity]}
                          >
                            {hoverTarget.label}
                          </text>
                        </g>
                      );
                    })()}

                  {/* Unit dimensions footer */}
                  {state.wall.showDimensions && (
                    <g pointerEvents="none" opacity={night ? 0.88 : 0.72}>
                      <text
                        x={unit.xCm + dims.widthCm / 2}
                        y={Math.min(
                          state.wall.heightCm - 4,
                          svgTop + dims.frameHeightCm + dims.legHeightCm + 6.5,
                        )}
                        textAnchor="middle"
                        fontSize="4.8"
                        fontFamily="JetBrains Mono, monospace"
                        fill={night ? "#ebe3d5" : wallPaint.textMuted}
                      >
                        {model.id}
                        {unit.rotated ? " horiz." : ""} ·{" "}
                        {formatLength(dims.widthCm, measurementUnit)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Render all placed Lego sets cleanly on top of frame cavities */}
            {state.placedSets.map((placed) => renderPlacedSet(placed))}

            {/* Blocked overlap ghost + nearest valid snap outline during unit drag */}
            {blockedGhost && (
              <g pointerEvents="none">
                <rect
                  x={blockedGhost.validXCm}
                  y={yFromFloor(blockedGhost.yCm + blockedGhost.frameHeightCm)}
                  width={blockedGhost.widthCm}
                  height={blockedGhost.frameHeightCm}
                  rx={0.8}
                  fill="rgba(52, 108, 76, 0.12)"
                  stroke="#346c4c"
                  strokeWidth={1.3}
                  strokeDasharray="3 2"
                />
                <rect
                  x={blockedGhost.attemptedXCm}
                  y={yFromFloor(blockedGhost.yCm + blockedGhost.frameHeightCm)}
                  width={blockedGhost.widthCm}
                  height={blockedGhost.frameHeightCm}
                  rx={0.8}
                  fill="rgba(166, 52, 44, 0.14)"
                  stroke="#a6342c"
                  strokeWidth={1.3}
                  strokeDasharray="3 2"
                />
                <rect
                  x={Math.max(
                    2,
                    Math.min(
                      state.wall.widthCm - 64,
                      blockedGhost.attemptedXCm + blockedGhost.widthCm / 2 - 31,
                    ),
                  )}
                  y={Math.max(2, yFromFloor(blockedGhost.yCm + blockedGhost.frameHeightCm) - 11)}
                  width={62}
                  height={9}
                  rx={2}
                  fill="#a6342c"
                />
                <text
                  x={Math.max(
                    33,
                    Math.min(
                      state.wall.widthCm - 33,
                      blockedGhost.attemptedXCm + blockedGhost.widthCm / 2,
                    ),
                  )}
                  y={Math.max(8, yFromFloor(blockedGhost.yCm + blockedGhost.frameHeightCm) - 4.8)}
                  textAnchor="middle"
                  fontSize="4.2"
                  fontWeight="700"
                  fill="#ffffff"
                >
                  Units can&apos;t overlap
                </text>
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Contextual Floating Action Bar (S3 + S2 Done deselect) */}
      {(() => {
        if (selection.kind === "none") return null;

        if (selection.kind === "set") {
          const placed = state.placedSets.find((p) => p.setId === selection.setId);
          const set = findSetById(selection.setId, state.customSets);
          if (!placed || !set) return null;
          const parentUnit = state.units.find((u) => u.id === placed.target.unitId);

          return (
            <Paper
              className="canvas-context-bar"
              shadow="md"
              radius="md"
              withBorder
              p={6}
              px={10}
              role="toolbar"
              aria-label="Selected Lego set actions"
              onClick={(e) => e.stopPropagation()}
            >
              <Group gap={6} wrap="wrap" justify="center">
                <Badge size="sm" variant="light" color="brick">
                  Lego Set
                </Badge>
                <Text size="xs" fw={600} maw={150} truncate>
                  {set.name}
                </Text>
                {parentUnit && (
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    leftSection={<Layers size={12} />}
                    onClick={() => onSelect({ kind: "unit", unitId: parentUnit.id })}
                  >
                    Select {KALLAX_MODELS[parentUnit.modelId].id}
                  </Button>
                )}
                {placed.target.kind === "cubby" && (
                  <Button
                    size="compact-xs"
                    variant="default"
                    leftSection={<ArrowUpToLine size={12} />}
                    onClick={() => onMoveSetToTop(set.id)}
                  >
                    Move to top
                  </Button>
                )}
                <Button
                  size="compact-xs"
                  variant="light"
                  color="red"
                  leftSection={<Trash2 size={12} />}
                  onClick={() => onRemovePlacedSet(set.id)}
                >
                  Remove set
                </Button>
                {onOpenInspector && (
                  <Tooltip label="Open inspector">
                    <ActionIcon
                      size="sm"
                      variant="default"
                      aria-label="Open inspector"
                      onClick={onOpenInspector}
                    >
                      <SlidersHorizontal size={13} />
                    </ActionIcon>
                  </Tooltip>
                )}
                <Button
                  size="compact-xs"
                  variant="filled"
                  color="dark"
                  leftSection={<Check size={12} />}
                  onClick={() => onSelect({ kind: "none" })}
                >
                  Done
                </Button>
              </Group>
            </Paper>
          );
        }

        const unit = state.units.find((u) => u.id === selection.unitId);
        if (!unit) return null;
        const model = KALLAX_MODELS[unit.modelId];
        const hasBase = unit.mountMode === "underframe";

        return (
          <Paper
            className="canvas-context-bar"
            shadow="md"
            radius="md"
            withBorder
            p={6}
            px={10}
            role="toolbar"
            aria-label="Selected Kallax unit actions"
            onClick={(e) => e.stopPropagation()}
          >
            <Group gap={6} wrap="wrap" justify="center">
              {selection.kind === "cubby" ? (
                <>
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    leftSection={<Layers size={12} />}
                    onClick={() => onSelect({ kind: "unit", unitId: unit.id })}
                  >
                    {model.name}
                  </Button>
                  <Text size="xs" c="dimmed">
                    ›
                  </Text>
                  <Badge size="sm" variant="light" color="brick">
                    Cubby R{selection.row + 1}·C{selection.col + 1}
                  </Badge>
                </>
              ) : (
                <Badge size="sm" variant="light" color="brick">
                  {model.name}
                  {unit.rotated ? " (Horiz.)" : ""}
                </Badge>
              )}

              {model.canRotate && (
                <Tooltip label="Flip vertical / horizontal (R)">
                  <Button
                    size="compact-xs"
                    variant={unit.rotated ? "light" : "default"}
                    leftSection={<RotateCw size={12} />}
                    onClick={() => onRotateUnit(unit.id)}
                  >
                    {unit.rotated ? "Vertical" : "Rotate"}
                  </Button>
                </Tooltip>
              )}

              {model.canUseUnderframe && (
                <Button
                  size="compact-xs"
                  variant={hasBase ? "light" : "default"}
                  onClick={() => onToggleUnitBase(unit.id)}
                >
                  {hasBase ? "Remove base" : "+ Base"}
                </Button>
              )}

              <Button
                size="compact-xs"
                variant="light"
                color="red"
                leftSection={<Trash2 size={12} />}
                onClick={() => onDeleteUnit(unit.id)}
              >
                Delete unit
              </Button>

              {onOpenInspector && (
                <Tooltip label="Open inspector">
                  <ActionIcon
                    size="sm"
                    variant="default"
                    aria-label="Open inspector"
                    onClick={onOpenInspector}
                  >
                    <SlidersHorizontal size={13} />
                  </ActionIcon>
                </Tooltip>
              )}

              <Button
                size="compact-xs"
                variant="filled"
                color="dark"
                leftSection={<Check size={12} />}
                onClick={() => onSelect({ kind: "none" })}
              >
                Done
              </Button>
            </Group>
          </Paper>
        );
      })()}

      {/* Canvas Floating Footer Controls */}
      <div className="canvas-footer">
        <div className="canvas-pill">
          <span className="legend-dot" style={{ background: "#346c4c" }} /> Fit
          <span className="legend-dot" style={{ background: "#b8821d", marginLeft: 4 }} /> Tight
          <span className="legend-dot" style={{ background: "#c76822", marginLeft: 4 }} /> Overhang
          <span className="legend-dot" style={{ background: "#a6342c", marginLeft: 4 }} /> Too large
        </div>

        <div className="canvas-pill">
          <button
            type="button"
            onClick={() => {
              setAutoFit(false);
              setManualPxPerCm(Math.max(0.8, Number((pxPerCm - 0.25).toFixed(2))));
            }}
            aria-label="Zoom out"
            title="Zoom out"
          >
            <Minus size={13} />
          </button>
          <span className="mono" style={{ minWidth: 42, textAlign: "center" }}>
            {Math.round((pxPerCm / 2.2) * 100)}%
          </span>
          <button
            type="button"
            onClick={() => {
              setAutoFit(false);
              setManualPxPerCm(Math.min(4.0, Number((pxPerCm + 0.25).toFixed(2))));
            }}
            aria-label="Zoom in"
            title="Zoom in"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            onClick={() => setAutoFit(true)}
            aria-label="Fit wall to view"
            title="Fit wall to view"
          >
            <Maximize2 size={12} />
          </button>
        </div>
      </div>
    </main>
  );
}
