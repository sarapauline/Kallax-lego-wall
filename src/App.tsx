import { Button, Drawer, Group, Modal, Text } from "@mantine/core";
import { useHotkeys, useMediaQuery } from "@mantine/hooks";
import { notifications } from "@mantine/notifications";
import { produce, type Draft } from "immer";
import { useCallback, useEffect, useRef, useState } from "react";
import { CustomSetModal } from "./components/CustomSetModal.tsx";
import { LeftSidebar } from "./components/LeftSidebar.tsx";
import { RightInspector } from "./components/RightInspector.tsx";
import { ShoppingListModal } from "./components/ShoppingListModal.tsx";
import { TopBar } from "./components/TopBar.tsx";
import { WallCanvas } from "./components/WallCanvas.tsx";
import type { SelectionState } from "./components/WallCanvas.tsx";
import {
  CUBBY_INSERTS,
  KALLAX_MODELS,
  cubbyKey,
  getCubbyState,
  getUnitDimensions,
  getUnitGrid,
} from "./data/kallax.ts";
import { findSetById } from "./data/legoCatalog.ts";
import { PRESET_LAYOUTS } from "./data/presets.ts";
import { autoArrangeSets } from "./engine/autoLayout.ts";
import {
  evaluateSetInCubby,
  findNearestNonOverlappingX,
  findOpenXForNewUnit,
  isCubbySlotOccupied,
  normalizeTierForInsert,
  remapUnitAfterRotation,
  trySmartRotateUnit,
} from "./engine/fit.ts";
import type {
  CubbyInsertType,
  KallaxFinishId,
  KallaxModelId,
  KallaxUnitInstance,
  LegoSet,
  MeasurementUnit,
  MountMode,
  PlacedTarget,
  PlannerState,
  WallConfig,
} from "./types/planner.ts";

const STORAGE_KEY = "brickwall-kallax-planner-v1";

function cloneState(s: PlannerState): PlannerState {
  return JSON.parse(JSON.stringify(s)) as PlannerState;
}

function isPlannerState(value: unknown): value is PlannerState {
  const parsed = value as PlannerState | null;
  return Boolean(
    parsed && parsed.wall && Array.isArray(parsed.units) && Array.isArray(parsed.placedSets),
  );
}

function loadInitialState(): PlannerState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isPlannerState(parsed)) return parsed;
    }
  } catch {
    // Ignore storage errors and fall back to default preset
  }
  return cloneState(PRESET_LAYOUTS[0].state);
}

export function App() {
  const [state, setState] = useState<PlannerState>(loadInitialState);
  const [history, setHistory] = useState<PlannerState[]>([]);
  const [future, setFuture] = useState<PlannerState[]>([]);
  const [measurementUnit, setMeasurementUnit] = useState<MeasurementUnit>("cm");
  const [selection, setSelection] = useState<SelectionState>({ kind: "none" });
  const [draggingSetId, setDraggingSetId] = useState<string | null>(null);
  const [showShoppingModal, setShowShoppingModal] = useState(false);
  const [customSetModalMode, setCustomSetModalMode] = useState<"single" | "csv" | null>(null);
  const [pendingDeleteUnitId, setPendingDeleteUnitId] = useState<string | null>(null);
  // Narrow screens: canvas first, catalog and inspector as drawers over it.
  const isNarrow = useMediaQuery("(max-width: 840px)", false, { getInitialValueInEffect: false });
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const handleSelect = useCallback(
    (sel: SelectionState) => {
      setSelection(sel);
      if (isNarrow) {
        setCatalogOpen(false);
        setInspectorOpen(sel.kind !== "none");
      }
    },
    [isNarrow],
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string) => {
    notifications.show({ message: msg, autoClose: 2400, withCloseButton: false });
  }, []);

  const notifyWarn = useCallback((msg: string) => {
    notifications.show({
      message: msg,
      color: "orange",
      autoClose: 4500,
      withCloseButton: true,
    });
  }, []);

  // Persist automatically to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Updaters mutate an immer draft; returning a PlannerState replaces it (preset, import).
  const commit = useCallback((updater: (draft: Draft<PlannerState>) => void | PlannerState) => {
    setState((prev) => {
      const next = produce(prev, updater);
      setHistory((h) => [...h.slice(-29), cloneState(prev)]);
      setFuture([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setFuture((f) => [cloneState(state), ...f.slice(0, 29)]);
      setState(previous);
      return h.slice(0, -1);
    });
  }, [state]);

  const undoRef = useRef(handleUndo);
  useEffect(() => {
    undoRef.current = handleUndo;
  }, [handleUndo]);

  const notifyWithUndo = useCallback((msg: string) => {
    const id = `undo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    notifications.show({
      id,
      autoClose: 5000,
      withCloseButton: false,
      message: (
        <Group justify="space-between" gap="xs" wrap="nowrap">
          <Text size="sm">{msg}</Text>
          <Button
            size="compact-xs"
            variant="light"
            onClick={() => {
              undoRef.current();
              notifications.hide(id);
            }}
          >
            Undo
          </Button>
        </Group>
      ),
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h.slice(-29), cloneState(state)]);
      setState(next);
      return f.slice(1);
    });
  }, [state]);

  const executeDeleteUnit = useCallback(
    (unitId: string) => {
      const unit = state.units.find((u) => u.id === unitId);
      const name = unit ? KALLAX_MODELS[unit.modelId].name : "Kallax unit";
      commit((draft) => {
        draft.units = draft.units.filter((u) => u.id !== unitId);
        draft.placedSets = draft.placedSets.filter((p) => p.target.unitId !== unitId);
        draft.activePresetId = null;
      });
      setSelection({ kind: "none" });
      setInspectorOpen(false);
      setPendingDeleteUnitId(null);
      notifyWithUndo(`Removed ${name}`);
    },
    [state.units, commit, notifyWithUndo],
  );

  const requestDeleteUnit = useCallback(
    (unitId: string) => {
      const hostedCount = state.placedSets.filter((p) => p.target.unitId === unitId).length;
      if (hostedCount > 0) {
        setPendingDeleteUnitId(unitId);
        return;
      }
      executeDeleteUnit(unitId);
    },
    [state.placedSets, executeDeleteUnit],
  );

  const handleRotateUnit = useCallback(
    (unitId: string) => {
      const unit = state.units.find((u) => u.id === unitId);
      if (!unit) return;
      const model = KALLAX_MODELS[unit.modelId];
      const result = trySmartRotateUnit(unit, state.units, state.wall);
      if (!result.ok) {
        notifyWarn(result.reason);
        return;
      }

      const nextRotated = !unit.rotated;
      commit((draft) => {
        const current = draft.units.find((u) => u.id === unitId);
        if (!current) return;
        const { cubbies, placedSets } = remapUnitAfterRotation(
          current,
          draft.placedSets,
          (setId) => findSetById(setId, draft.customSets)?.dims.width ?? 20,
        );
        current.rotated = nextRotated;
        current.xCm = result.xCm;
        current.yCm = result.yCm;
        current.cubbies = cubbies;
        draft.placedSets = placedSets;
        draft.activePresetId = null;
      });

      setSelection((prevSel) =>
        prevSel.kind === "cubby" && prevSel.unitId === unitId
          ? { kind: "cubby", unitId, row: prevSel.col, col: prevSel.row }
          : prevSel,
      );

      notify(
        result.nudged
          ? `Rotated ${model.name} ${nextRotated ? "horizontal" : "vertical"} (nudged flush to fit)`
          : `Rotated ${model.name} ${nextRotated ? "horizontal" : "vertical"}`,
      );
    },
    [state.units, state.wall, commit, notify, notifyWarn],
  );

  const handleToggleUnitBase = useCallback(
    (unitId: string) => {
      const unit = state.units.find((u) => u.id === unitId);
      if (!unit) return;
      const model = KALLAX_MODELS[unit.modelId];
      if (!model.canUseUnderframe) return;

      const addingBase = unit.mountMode !== "underframe";
      const nextMountMode: MountMode = addingBase ? "underframe" : "floor";
      const nextY = addingBase ? state.wall.baseboardHeightCm + 18 : state.wall.baseboardHeightCm;

      commit((draft) => {
        const current = draft.units.find((u) => u.id === unitId);
        if (current) {
          current.mountMode = nextMountMode;
          current.yCm = nextY;
        }
        draft.activePresetId = null;
      });
      notify(
        addingBase
          ? `Added underframe base (+18 cm) to ${model.name}`
          : `Removed underframe base from ${model.name}`,
      );
    },
    [state.units, state.wall.baseboardHeightCm, commit, notify],
  );

  const handleRemovePlacedSet = useCallback(
    (setId: string) => {
      const set = findSetById(setId, state.customSets);
      commit((draft) => {
        draft.placedSets = draft.placedSets.filter((p) => p.setId !== setId);
        draft.activePresetId = null;
      });
      setSelection({ kind: "none" });
      setInspectorOpen(false);
      notifyWithUndo(set ? `Removed ${set.name} to Lego tray` : "Returned set to Lego tray");
    },
    [state.customSets, commit, notifyWithUndo],
  );

  // Keyboard shortcuts. useHotkeys ignores form fields/contentEditable by
  // default; modifiers match exactly (alt+mod+z no longer undoes).
  const handleRotateKey = (e: KeyboardEvent) => {
    if (selection.kind === "unit" || selection.kind === "cubby") {
      e.preventDefault();
      handleRotateUnit(selection.unitId);
    }
  };
  const handleDeleteKey = () => {
    if (selection.kind === "set") handleRemovePlacedSet(selection.setId);
    else if (selection.kind === "unit") requestDeleteUnit(selection.unitId);
  };
  useHotkeys([
    ["mod+z", handleUndo],
    ["mod+shift+z", handleRedo],
    [
      "escape",
      () => {
        setSelection({ kind: "none" });
        setShowShoppingModal(false);
        setCustomSetModalMode(null);
        setPendingDeleteUnitId(null);
      },
      { preventDefault: false },
    ],
    ["r", handleRotateKey, { preventDefault: false }],
    ["shift+r", handleRotateKey, { preventDefault: false }],
    ["delete", handleDeleteKey, { preventDefault: false }],
    ["backspace", handleDeleteKey, { preventDefault: false }],
  ]);

  const handleSelectPreset = (presetId: string) => {
    const preset = PRESET_LAYOUTS.find((p) => p.id === presetId);
    if (!preset) return;
    commit(() => cloneState(preset.state));
    setSelection({ kind: "none" });
    notify(`Loaded "${preset.name}"`);
  };

  const handleUpdateWall = (patch: Partial<WallConfig>) => {
    const keys = Object.keys(patch);
    const viewOnly = keys.every(
      (k) => k === "nightPreview" || k === "showDimensions" || k === "showCenterGuide",
    );
    if (viewOnly) {
      setState((prev) =>
        produce(prev, (draft) => {
          Object.assign(draft.wall, patch);
        }),
      );
      return;
    }
    commit((draft) => {
      Object.assign(draft.wall, patch);
      if (patch.paintId || patch.widthCm || patch.heightCm) draft.activePresetId = null;
    });
  };

  // Shared tail of add/duplicate: find a non-overlapping slot (widening
  // the wall if needed), commit, and select the new unit.
  const insertUnit = (unit: KallaxUnitInstance, preferredXCm?: number) => {
    const { xCm, requiredWallWidthCm } = findOpenXForNewUnit(
      unit,
      state.units,
      state.wall.widthCm,
      preferredXCm,
    );
    commit((draft) => {
      draft.wall.widthCm = Math.max(draft.wall.widthCm, requiredWallWidthCm);
      draft.units.push({ ...unit, xCm });
      draft.activePresetId = null;
    });
    setSelection({ kind: "unit", unitId: unit.id });
  };

  const handleAddUnit = (modelId: KallaxModelId, options?: { rotated?: boolean }) => {
    const model = KALLAX_MODELS[modelId];
    const rotated = Boolean(options?.rotated && model.canRotate);
    const newId = `u-${Date.now().toString(36)}`;
    const draft: KallaxUnitInstance = {
      id: newId,
      modelId,
      finishId: state.preferredFinish,
      rotated,
      mountMode: "floor",
      xCm: 0,
      yCm: state.wall.baseboardHeightCm,
      cubbies: {},
    };

    insertUnit(draft);
    notify(`Added ${model.name}${rotated ? " (horizontal)" : ""}`);
  };

  const handleMoveUnit = useCallback(
    (unitId: string, xCm: number, yCm: number, commitToHistory = false) => {
      const applyMove = (draft: Draft<PlannerState>) => {
        const current = draft.units.find((u) => u.id === unitId);
        if (current) {
          current.xCm = xCm;
          current.yCm = yCm;
        }
        if (commitToHistory) draft.activePresetId = null;
      };
      if (commitToHistory) commit(applyMove);
      else setState((prev) => produce(prev, applyMove));
    },
    [commit],
  );

  const handleUpdateUnit = (
    unitId: string,
    patch: Partial<{
      finishId: KallaxFinishId;
      mountMode: MountMode;
      xCm: number;
      yCm: number;
    }>,
  ) => {
    commit((draft) => {
      const current = draft.units.find((u) => u.id === unitId);
      if (current) {
        const originalXCm = current.xCm;
        Object.assign(current, patch);
        if (patch.xCm !== undefined) {
          const others = draft.units.filter((o) => o.id !== unitId);
          const resolved = findNearestNonOverlappingX(current, others, draft.wall.widthCm);
          current.xCm = resolved ? resolved.xCm : originalXCm;
        }
      }
      draft.activePresetId = null;
    });
  };

  const handleDuplicateUnit = (unitId: string) => {
    const src = state.units.find((u) => u.id === unitId);
    if (!src) return;
    const dims = getUnitDimensions(src);
    const newId = `u-${Date.now().toString(36)}`;
    const draft: KallaxUnitInstance = {
      ...JSON.parse(JSON.stringify(src)),
      id: newId,
    };
    insertUnit(draft, src.xCm + dims.widthCm + 2);
    notify(`Duplicated ${KALLAX_MODELS[src.modelId].name}`);
  };

  const handleToggleUnitLeds = (unitId: string, ledOn: boolean) => {
    commit((draft) => {
      const current = draft.units.find((u) => u.id === unitId);
      if (!current) return;
      const { cols, rows } = getUnitGrid(current);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cur = getCubbyState(current, r, c);
          if (CUBBY_INSERTS[cur.insert].allowsDisplay) {
            current.cubbies[cubbyKey(r, c)] = { ...cur, ledOn };
          }
        }
      }
    });
  };

  const handleUpdateCubby = (
    unitId: string,
    row: number,
    col: number,
    patch: Partial<{ insert: CubbyInsertType; ledOn: boolean }>,
  ) => {
    commit((draft) => {
      const current = draft.units.find((u) => u.id === unitId);
      if (current) {
        current.cubbies[cubbyKey(row, col)] = { ...getCubbyState(current, row, col), ...patch };
      }
      // Keep placed sets' tiers consistent with the new insert so fit
      // evaluation never sees a stale tier/insert combination from the UI.
      if (patch.insert) {
        for (const placed of draft.placedSets) {
          if (
            placed.target.kind === "cubby" &&
            placed.target.unitId === unitId &&
            placed.target.row === row &&
            placed.target.col === col
          ) {
            placed.target.tier = normalizeTierForInsert(placed.target.tier, patch.insert);
          }
        }
      }
      draft.activePresetId = null;
    });
  };

  const handlePlaceSet = (setId: string, target: PlacedTarget) => {
    commit((draft) => {
      const existing = draft.placedSets.find((p) => p.setId === setId);
      const sideways = existing?.sideways;
      const useAltOrientation = existing?.useAltOrientation;
      draft.placedSets = draft.placedSets.filter((p) => p.setId !== setId);
      draft.placedSets.push({ setId, target, sideways, useAltOrientation });
      draft.activePresetId = null;
    });
  };

  /** Offset that centers a set on a unit top; negative when the set is wider. */
  const centeredTopOffset = (unit: KallaxUnitInstance, set: LegoSet) =>
    Number(((getUnitDimensions(unit).widthCm - set.dims.width) / 2).toFixed(1));

  /** Clicking an unplaced set in the left tray finds the cleanest open cubby or top shelf */
  const handleQuickPlaceSet = (setId: string) => {
    const set = findSetById(setId, state.customSets);
    if (!set || state.units.length === 0) {
      notify("Add a Kallax unit first");
      return;
    }

    if (set.preferTop || set.dims.width > 33.5 || set.dims.height > 33.5) {
      const widest = [...state.units].sort(
        (a, b) => getUnitDimensions(b).widthCm - getUnitDimensions(a).widthCm,
      )[0];
      const offsetXCm = centeredTopOffset(widest, set);
      handlePlaceSet(setId, { kind: "top", unitId: widest.id, offsetXCm });
      setSelection({ kind: "set", setId });
      notify(`Placed ${set.name} on top of ${KALLAX_MODELS[widest.modelId].name}`);
      return;
    }

    // Find first open unoccupied cubby that fits cleanly
    for (const unit of state.units) {
      const { cols, rows } = getUnitGrid(unit);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const st = getCubbyState(unit, r, c);
          const spec = CUBBY_INSERTS[st.insert];
          if (!spec.allowsDisplay) continue;
          const tiers: Array<"full" | "bottom" | "top"> = spec.splitsHorizontally
            ? ["top", "bottom"]
            : ["full"];
          for (const tier of tiers) {
            if (isCubbySlotOccupied(state.placedSets, unit.id, r, c, tier)) continue;
            const fit = evaluateSetInCubby(set, unit, r, c, { tier });
            if (fit.fits) {
              handlePlaceSet(setId, { kind: "cubby", unitId: unit.id, row: r, col: c, tier });
              setSelection({ kind: "set", setId });
              notify(`Placed ${set.name} in ${KALLAX_MODELS[unit.modelId].name}`);
              return;
            }
          }
        }
      }
    }

    // Fallback to top of widest unit
    const widest = state.units[0];
    handlePlaceSet(setId, {
      kind: "top",
      unitId: widest.id,
      offsetXCm: centeredTopOffset(widest, set),
    });
    setSelection({ kind: "set", setId });
    notify(`All cubbies full — placed ${set.name} on top`);
  };

  const handleUpdatePlacedSet = (
    setId: string,
    patch: Partial<{ sideways: boolean; useAltOrientation: boolean; offsetXCm: number }>,
  ) => {
    commit((draft) => {
      const placed = draft.placedSets.find((p) => p.setId === setId);
      if (placed) {
        placed.sideways = patch.sideways ?? placed.sideways;
        placed.useAltOrientation = patch.useAltOrientation ?? placed.useAltOrientation;
        if (placed.target.kind === "top" && patch.offsetXCm !== undefined) {
          placed.target.offsetXCm = patch.offsetXCm;
        }
      }
      draft.activePresetId = null;
    });
  };

  const handleMoveSetToTop = (setId: string) => {
    const placed = state.placedSets.find((p) => p.setId === setId);
    const set = findSetById(setId, state.customSets);
    if (!placed || !set) return;
    const unit = state.units.find((u) => u.id === placed.target.unitId) ?? state.units[0];
    if (!unit) return;
    handlePlaceSet(setId, {
      kind: "top",
      unitId: unit.id,
      offsetXCm: centeredTopOffset(unit, set),
    });
    notify(`Moved ${set.name} to top shelf`);
  };

  const handleAutoArrange = () => {
    const targetIds =
      state.placedSets.length > 0
        ? state.placedSets.map((p) => p.setId)
        : [
            "titanic-10294",
            "bonsai-10281",
            "orchid-10311",
            "boutique-hotel-10297",
            "r2d2-75379",
            "vader-helmet-75304",
          ];
    const arranged = autoArrangeSets(state, targetIds);
    commit((draft) => {
      draft.placedSets = arranged;
      draft.activePresetId = null;
    });
    setSelection({ kind: "none" });
    notify(`Auto-arranged ${arranged.length} sets for balance & fit`);
  };

  const handleAddCustomSets = (sets: LegoSet[]) => {
    commit((draft) => {
      draft.customSets.push(...sets);
    });
    notify(`Added ${sets.length} custom set${sets.length === 1 ? "" : "s"} to catalog`);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.brickwall.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Exported layout JSON");
  };

  const handleImportJsonFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        if (isPlannerState(parsed)) {
          commit(() => parsed);
          setSelection({ kind: "none" });
          notify(`Imported "${parsed.name}"`);
        } else {
          notify("Invalid BrickWall JSON file");
        }
      } catch {
        notify("Could not read JSON file");
      }
    };
    reader.readAsText(file);
  };

  const pendingDeleteUnit = pendingDeleteUnitId
    ? state.units.find((u) => u.id === pendingDeleteUnitId)
    : undefined;
  const pendingDeleteSetCount = pendingDeleteUnit
    ? state.placedSets.filter((p) => p.target.unitId === pendingDeleteUnit.id).length
    : 0;

  const catalog = (
    <LeftSidebar
      state={state}
      measurementUnit={measurementUnit}
      selection={selection}
      onSelect={handleSelect}
      onAddUnit={(modelId, options) => {
        handleAddUnit(modelId, options);
        setCatalogOpen(false);
      }}
      onChangePreferredFinish={(finishId) =>
        commit((draft) => {
          draft.preferredFinish = finishId;
        })
      }
      onUpdateWall={handleUpdateWall}
      onOpenCustomSet={(mode) => setCustomSetModalMode(mode)}
      onQuickPlaceSet={(setId) => {
        handleQuickPlaceSet(setId);
        setCatalogOpen(false);
      }}
      onDragSetStart={(setId) => setDraggingSetId(setId)}
      onDragSetEnd={() => setDraggingSetId(null)}
    />
  );

  const inspector = (
    <RightInspector
      state={state}
      measurementUnit={measurementUnit}
      selection={selection}
      onSelect={handleSelect}
      onUpdateUnit={handleUpdateUnit}
      onRotateUnit={handleRotateUnit}
      onToggleUnitBase={handleToggleUnitBase}
      onDuplicateUnit={handleDuplicateUnit}
      onDeleteUnit={requestDeleteUnit}
      onToggleUnitLeds={handleToggleUnitLeds}
      onUpdateCubby={handleUpdateCubby}
      onUpdatePlacedSet={handleUpdatePlacedSet}
      onMoveSetToTop={handleMoveSetToTop}
      onRemovePlacedSet={handleRemovePlacedSet}
    />
  );

  return (
    <div className="app-shell">
      <h1
        style={{
          position: "absolute",
          width: 1,
          height: 1,
          padding: 0,
          margin: -1,
          overflow: "hidden",
          clip: "rect(0,0,0,0)",
          whiteSpace: "nowrap",
          border: 0,
        }}
      >
        BrickWall — IKEA Kallax &amp; Lego Display Wall Planner
      </h1>

      <TopBar
        activePresetId={state.activePresetId}
        measurementUnit={measurementUnit}
        nightPreview={state.wall.nightPreview}
        canUndo={history.length > 0}
        canRedo={future.length > 0}
        onSelectPreset={handleSelectPreset}
        onToggleUnit={setMeasurementUnit}
        onToggleNight={() => handleUpdateWall({ nightPreview: !state.wall.nightPreview })}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onAutoArrange={handleAutoArrange}
        onOpenShopping={() => setShowShoppingModal(true)}
        onExportJson={handleExportJson}
        onImportJson={() => fileInputRef.current?.click()}
        onOpenCatalog={() => setCatalogOpen(true)}
        onOpenInspector={() => setInspectorOpen(true)}
      />

      <div className="studio-body">
        {!isNarrow && catalog}
        <WallCanvas
          state={state}
          measurementUnit={measurementUnit}
          selection={selection}
          draggingSetId={draggingSetId}
          onSelect={handleSelect}
          onMoveUnit={handleMoveUnit}
          onPlaceSet={handlePlaceSet}
          onDragSetEnd={() => setDraggingSetId(null)}
          onRotateUnit={handleRotateUnit}
          onToggleUnitBase={handleToggleUnitBase}
          onDeleteUnit={requestDeleteUnit}
          onMoveSetToTop={handleMoveSetToTop}
          onRemovePlacedSet={handleRemovePlacedSet}
          onOpenInspector={isNarrow ? () => setInspectorOpen(true) : undefined}
        />
        {!isNarrow && inspector}
      </div>

      {isNarrow && (
        <>
          <Drawer
            opened={catalogOpen}
            onClose={() => setCatalogOpen(false)}
            position="left"
            size="min(340px, 92vw)"
            padding={0}
            keepMounted
            aria-label="Catalog drawer"
            styles={{
              header: { padding: "6px 10px 0" },
              body: { padding: 0, height: "calc(100% - 38px)" },
            }}
          >
            {catalog}
          </Drawer>
          <Drawer
            opened={inspectorOpen}
            onClose={() => setInspectorOpen(false)}
            position="right"
            size="min(340px, 92vw)"
            padding={0}
            keepMounted
            aria-label="Inspector drawer"
            styles={{
              header: { padding: "6px 10px 0" },
              body: { padding: 0, height: "calc(100% - 38px)" },
            }}
          >
            {inspector}
          </Drawer>
        </>
      )}

      <Modal
        opened={Boolean(pendingDeleteUnit)}
        onClose={() => setPendingDeleteUnitId(null)}
        title={
          pendingDeleteUnit
            ? `Delete ${KALLAX_MODELS[pendingDeleteUnit.modelId].name}?`
            : "Delete Kallax unit?"
        }
        centered
        size="sm"
      >
        <Text size="sm" mb="md">
          This shelving unit currently holds{" "}
          <strong>
            {pendingDeleteSetCount} placed Lego set{pendingDeleteSetCount === 1 ? "" : "s"}
          </strong>
          . Deleting it will return {pendingDeleteSetCount === 1 ? "that set" : "those sets"} to
          your Lego tray (you can undo right afterward).
        </Text>
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={() => setPendingDeleteUnitId(null)}>
            Cancel
          </Button>
          <Button
            color="red"
            onClick={() => {
              if (pendingDeleteUnit) executeDeleteUnit(pendingDeleteUnit.id);
            }}
          >
            Delete unit
          </Button>
        </Group>
      </Modal>

      {showShoppingModal && (
        <ShoppingListModal
          state={state}
          measurementUnit={measurementUnit}
          onClose={() => setShowShoppingModal(false)}
          onNotify={notify}
        />
      )}

      {customSetModalMode && (
        <CustomSetModal
          initialMode={customSetModalMode}
          onClose={() => setCustomSetModalMode(null)}
          onAddSets={handleAddCustomSets}
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportJsonFile(f);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export default App;
