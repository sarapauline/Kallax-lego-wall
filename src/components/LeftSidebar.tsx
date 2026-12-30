import {
  Accordion,
  Badge,
  Button,
  ColorSwatch,
  Divider,
  Group,
  NumberInput,
  ScrollArea,
  SegmentedControl,
  Select,
  SimpleGrid,
  Slider,
  Stack,
  Switch,
  Tabs,
  Text,
  TextInput,
  UnstyledButton,
} from "@mantine/core";
import { Box, FileSpreadsheet, Layers, PaintBucket, Plus, RotateCw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  KALLAX_FINISHES,
  KALLAX_FINISH_LIST,
  KALLAX_MODEL_LIST,
  getUnitDimensions,
} from "../data/kallax.ts";
import { LEGO_THEMES, getAllSets } from "../data/legoCatalog.ts";
import { WALL_PAINT_LIST } from "../data/presets.ts";
import { FIT_BADGE_COLORS, evaluatePlacedSet } from "../engine/fit.ts";
import { formatDims, formatLength } from "../engine/units.ts";
import type {
  KallaxFinishId,
  KallaxModelId,
  LedWarmth,
  LegoTheme,
  MeasurementUnit,
  PlannerState,
  WallConfig,
} from "../types/planner.ts";
import { LegoArtwork } from "./LegoArtwork.tsx";
import type { SelectionState } from "./WallCanvas.tsx";

interface LeftSidebarProps {
  state: PlannerState;
  measurementUnit: MeasurementUnit;
  selection: SelectionState;
  onSelect: (sel: SelectionState) => void;
  onAddUnit: (modelId: KallaxModelId, options?: { rotated?: boolean }) => void;
  onChangePreferredFinish: (finishId: KallaxFinishId) => void;
  onUpdateWall: (patch: Partial<WallConfig>) => void;
  onOpenCustomSet: (mode: "single" | "csv") => void;
  onQuickPlaceSet: (setId: string) => void;
  onDragSetStart: (setId: string) => void;
  onDragSetEnd: () => void;
}

type LeftTab = "sets" | "kallax" | "wall";

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text size="xs" fw={700} tt="uppercase" c="dimmed" style={{ letterSpacing: "0.06em" }}>
      {children}
    </Text>
  );
}

export function LeftSidebar({
  state,
  measurementUnit,
  selection,
  onSelect,
  onAddUnit,
  onChangePreferredFinish,
  onUpdateWall,
  onOpenCustomSet,
  onQuickPlaceSet,
  onDragSetStart,
  onDragSetEnd,
}: LeftSidebarProps) {
  const [tab, setTab] = useState<LeftTab>("sets");
  const [query, setQuery] = useState("");
  const [themeFilter, setThemeFilter] = useState<LegoTheme | "ALL">("ALL");
  const [placementFilter, setPlacementFilter] = useState<"all" | "unplaced" | "placed">("all");
  const [newUnitOrientation, setNewUnitOrientation] = useState<"vertical" | "horizontal">(
    "vertical",
  );

  const allSets = useMemo(() => getAllSets(state.customSets), [state.customSets]);
  const placedMap = useMemo(
    () => new Map(state.placedSets.map((p) => [p.setId, p])),
    [state.placedSets],
  );

  const filteredSets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allSets.filter((set) => {
      if (themeFilter !== "ALL" && set.theme !== themeFilter) return false;
      const isPlaced = placedMap.has(set.id);
      if (placementFilter === "unplaced" && isPlaced) return false;
      if (placementFilter === "placed" && !isPlaced) return false;
      if (!q) return true;
      return (
        set.name.toLowerCase().includes(q) ||
        set.setNumber.toLowerCase().includes(q) ||
        set.theme.toLowerCase().includes(q)
      );
    });
  }, [allSets, themeFilter, placementFilter, query, placedMap]);

  return (
    <aside className="sidebar-left" aria-label="Catalog and Wall Setup">
      <Tabs value={tab} onChange={(value) => value && setTab(value as LeftTab)}>
        <Tabs.List grow>
          <Tabs.Tab value="sets" id="tab-sets" leftSection={<Box size={13} />}>
            Lego ({allSets.length})
          </Tabs.Tab>
          <Tabs.Tab value="kallax" id="tab-kallax" leftSection={<Layers size={13} />}>
            Kallax
          </Tabs.Tab>
          <Tabs.Tab value="wall" id="tab-wall" leftSection={<PaintBucket size={13} />}>
            Wall
          </Tabs.Tab>
        </Tabs.List>
      </Tabs>

      {tab === "sets" && (
        <ScrollArea className="sidebar-scroll" type="hover">
          <Stack gap="xs" p="sm">
            <Group justify="space-between" wrap="nowrap">
              <SectionLabel>Drag onto wall</SectionLabel>
              <Group gap={4} wrap="nowrap">
                <Button
                  id="btn-import-csv"
                  size="compact-xs"
                  variant="default"
                  onClick={() => onOpenCustomSet("csv")}
                  title="Import Rebrickable CSV"
                  leftSection={<FileSpreadsheet size={12} />}
                >
                  CSV
                </Button>
                <Button
                  id="btn-add-custom-set"
                  size="compact-xs"
                  onClick={() => onOpenCustomSet("single")}
                  leftSection={<Plus size={12} />}
                >
                  Custom
                </Button>
              </Group>
            </Group>

            <TextInput
              id="set-search"
              placeholder="Search set, # or theme..."
              leftSection={<Search size={13} />}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />

            <Group gap="xs" wrap="nowrap">
              <Select
                flex={1}
                miw={0}
                aria-label="Filter by theme"
                value={themeFilter}
                onChange={(value) => value && setThemeFilter(value as LegoTheme | "ALL")}
                data={[
                  { value: "ALL", label: "All themes" },
                  ...LEGO_THEMES.map((t) => ({ value: t, label: t })),
                ]}
              />
              <Select
                w={108}
                aria-label="Filter by placement status"
                value={placementFilter}
                onChange={(value) =>
                  value && setPlacementFilter(value as "all" | "unplaced" | "placed")
                }
                data={[
                  { value: "all", label: "All" },
                  {
                    value: "unplaced",
                    label: `Tray (${allSets.length - state.placedSets.length})`,
                  },
                  { value: "placed", label: `On wall (${state.placedSets.length})` },
                ]}
              />
            </Group>

            <Stack gap={6}>
              {filteredSets.map((set) => {
                const placed = placedMap.get(set.id);
                const fit = placed ? evaluatePlacedSet(placed, set, state.units, state.wall) : null;
                const isSelected = selection.kind === "set" && selection.setId === set.id;

                return (
                  <div
                    key={set.id}
                    className={`set-card ${placed ? "is-placed" : ""} ${isSelected ? "is-selected" : ""}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/lego-set-id", set.id);
                      e.dataTransfer.effectAllowed = "move";
                      onDragSetStart(set.id);
                    }}
                    onDragEnd={() => onDragSetEnd()}
                    onClick={() => {
                      if (placed) {
                        onSelect({ kind: "set", setId: set.id });
                      } else {
                        onQuickPlaceSet(set.id);
                      }
                    }}
                    title={
                      placed
                        ? "Click to inspect on wall or drag to move"
                        : "Click to quick-place or drag onto a specific cubby / top"
                    }
                  >
                    <div className="set-thumb">
                      <LegoArtwork
                        silhouette={set.silhouette}
                        primaryColor={set.primaryColor}
                        accentColor={set.accentColor}
                      />
                    </div>
                    <div className="set-info">
                      <Group justify="space-between" wrap="nowrap" gap={6}>
                        <Text size="sm" fw={600} truncate>
                          {set.name}
                        </Text>
                        {fit ? (
                          <Badge size="xs" color={FIT_BADGE_COLORS[fit.severity]}>
                            {fit.severity === "perfect" ? "Placed" : fit.label}
                          </Badge>
                        ) : set.preferTop ? (
                          <Badge size="xs" color="gray">
                            Top
                          </Badge>
                        ) : null}
                      </Group>
                      <Text size="xs" c="dimmed" ff="monospace">
                        #{set.setNumber} · {formatDims(set.dims, measurementUnit)}
                      </Text>
                    </div>
                  </div>
                );
              })}

              {filteredSets.length === 0 && (
                <Text size="sm" c="dimmed" ta="center" py="md">
                  No sets match your filter.
                </Text>
              )}
            </Stack>
          </Stack>
        </ScrollArea>
      )}

      {tab === "kallax" && (
        <ScrollArea className="sidebar-scroll" type="hover">
          <Stack gap="sm" p="sm">
            <Stack gap={6}>
              <SectionLabel>Default finish for new units</SectionLabel>
              <SimpleGrid cols={3} spacing={6}>
                {KALLAX_FINISH_LIST.map((f) => (
                  <Button
                    key={f.id}
                    size="compact-xs"
                    variant={state.preferredFinish === f.id ? "light" : "default"}
                    onClick={() => onChangePreferredFinish(f.id)}
                    leftSection={<ColorSwatch size={12} color={f.frameColor} withShadow={false} />}
                  >
                    {f.shortName}
                  </Button>
                ))}
              </SimpleGrid>
            </Stack>

            <Divider />

            <Stack gap={6}>
              <Group justify="space-between" align="center">
                <SectionLabel>Orientation for new units</SectionLabel>
                <Group gap={4} c="dimmed">
                  <RotateCw size={11} />
                  <Text size="xs" c="dimmed">
                    Rotatable
                  </Text>
                </Group>
              </Group>
              <SegmentedControl
                fullWidth
                size="xs"
                aria-label="New Kallax orientation"
                value={newUnitOrientation}
                onChange={(value) => setNewUnitOrientation(value as "vertical" | "horizontal")}
                data={[
                  { value: "vertical", label: "Vertical" },
                  { value: "horizontal", label: "Horizontal" },
                ]}
              />
            </Stack>

            <SectionLabel>Click to add unit to wall</SectionLabel>
            <SimpleGrid cols={2} spacing={8}>
              {KALLAX_MODEL_LIST.map((model) => {
                const finish = KALLAX_FINISHES[state.preferredFinish];
                const rotated = model.canRotate && newUnitOrientation === "horizontal";
                const cols = rotated ? model.rows : model.cols;
                const rows = rotated ? model.cols : model.rows;
                const dims = getUnitDimensions({
                  modelId: model.id,
                  rotated,
                  mountMode: "floor",
                });
                const cell = 7;
                const gap = 1.5;
                const frame = 3;
                const pw = cols * cell + (cols - 1) * gap + frame * 2;
                const ph = rows * cell + (rows - 1) * gap + frame * 2;

                return (
                  <UnstyledButton
                    key={model.id}
                    id={`add-unit-${model.id}`}
                    className="unit-card"
                    onClick={() => onAddUnit(model.id, { rotated })}
                  >
                    <div className="unit-card-preview">
                      <svg
                        viewBox={`0 0 ${pw} ${ph}`}
                        style={{ maxWidth: "100%", maxHeight: "100%" }}
                        aria-hidden="true"
                      >
                        <rect
                          x="0"
                          y="0"
                          width={pw}
                          height={ph}
                          rx="1.5"
                          fill={finish.frameColor}
                          stroke={finish.frameEdge}
                          strokeWidth="1"
                        />
                        {Array.from({ length: rows }).map((_, r) =>
                          Array.from({ length: cols }).map((__, c) => (
                            <rect
                              key={`${r}-${c}`}
                              x={frame + c * (cell + gap)}
                              y={frame + r * (cell + gap)}
                              width={cell}
                              height={cell}
                              fill="#eae4da"
                              opacity="0.92"
                            />
                          )),
                        )}
                      </svg>
                    </div>
                    <div>
                      <Group gap={4} justify="center" wrap="nowrap">
                        <Text size="sm" fw={600}>
                          {model.name}
                        </Text>
                        {rotated && (
                          <Badge size="xs" variant="light" color="brick">
                            Horiz.
                          </Badge>
                        )}
                      </Group>
                      <Text size="xs" c="dimmed">
                        {formatLength(dims.widthCm, measurementUnit)} ×{" "}
                        {formatLength(dims.frameHeightCm, measurementUnit)} · $
                        {model.priceEstimateUsd}
                      </Text>
                    </div>
                  </UnstyledButton>
                );
              })}
            </SimpleGrid>

            <Accordion variant="separated">
              <Accordion.Item value="dims">
                <Accordion.Control>Real Kallax inner dimensions</Accordion.Control>
                <Accordion.Panel>
                  <Text size="xs" c="dimmed">
                    Every cubby is modeled at <strong>33.5 × 33.5 × 39 cm</strong> (13⅛" × 13⅛" ×
                    15⅜") with 4.2 cm outer frames and 1.4 cm inner dividers.
                  </Text>
                </Accordion.Panel>
              </Accordion.Item>
            </Accordion>
          </Stack>
        </ScrollArea>
      )}

      {tab === "wall" && (
        <ScrollArea className="sidebar-scroll" type="hover">
          <Accordion multiple defaultValue={["dimensions", "paint"]} variant="separated" p="sm">
            <Accordion.Item value="dimensions">
              <Accordion.Control>Wall dimensions</Accordion.Control>
              <Accordion.Panel>
                <Stack gap="sm">
                  <Group grow align="flex-start">
                    <NumberInput
                      id="wall-width"
                      label={
                        <>
                          Width{" "}
                          <Text span ff="monospace" size="xs">
                            {formatLength(state.wall.widthCm, measurementUnit)}
                          </Text>
                        </>
                      }
                      min={120}
                      max={700}
                      step={5}
                      value={state.wall.widthCm}
                      onChange={(value) =>
                        onUpdateWall({
                          widthCm: Math.max(120, Math.min(700, Number(value) || 300)),
                        })
                      }
                    />
                    <NumberInput
                      id="wall-height"
                      label={
                        <>
                          Height{" "}
                          <Text span ff="monospace" size="xs">
                            {formatLength(state.wall.heightCm, measurementUnit)}
                          </Text>
                        </>
                      }
                      min={180}
                      max={400}
                      step={5}
                      value={state.wall.heightCm}
                      onChange={(value) =>
                        onUpdateWall({
                          heightCm: Math.max(180, Math.min(400, Number(value) || 245)),
                        })
                      }
                    />
                  </Group>
                  <Stack gap={4}>
                    <Text size="sm" fw={500}>
                      Baseboard height{" "}
                      <Text span ff="monospace" size="xs">
                        {formatLength(state.wall.baseboardHeightCm, measurementUnit)}
                      </Text>
                    </Text>
                    <Slider
                      id="wall-baseboard"
                      min={0}
                      max={24}
                      step={1}
                      value={state.wall.baseboardHeightCm}
                      onChange={(value) => onUpdateWall({ baseboardHeightCm: value })}
                    />
                  </Stack>
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>

            <Accordion.Item value="paint">
              <Accordion.Control>Wall paint tone</Accordion.Control>
              <Accordion.Panel>
                <SimpleGrid cols={3} spacing={6}>
                  {WALL_PAINT_LIST.map((paint) => (
                    <Button
                      key={paint.id}
                      size="compact-xs"
                      variant={state.wall.paintId === paint.id ? "light" : "default"}
                      onClick={() => onUpdateWall({ paintId: paint.id })}
                      leftSection={
                        <ColorSwatch size={12} color={paint.surface} withShadow={false} />
                      }
                    >
                      {paint.name.split(" ")[0]}
                    </Button>
                  ))}
                </SimpleGrid>
              </Accordion.Panel>
            </Accordion.Item>

            <Accordion.Item value="lighting">
              <Accordion.Control>LED &amp; canvas guides</Accordion.Control>
              <Accordion.Panel>
                <Stack gap="sm">
                  <SectionLabel>LED strip temperature</SectionLabel>
                  <SegmentedControl
                    fullWidth
                    value={state.wall.ledWarmth}
                    onChange={(value) => onUpdateWall({ ledWarmth: value as LedWarmth })}
                    data={[
                      { value: "warm", label: "2700K Warm" },
                      { value: "soft-amber", label: "2200K Amber" },
                      { value: "neutral", label: "4000K Crisp" },
                    ]}
                  />
                  <Divider />
                  <Switch
                    label="Show dimensions"
                    checked={state.wall.showDimensions}
                    onChange={(e) => onUpdateWall({ showDimensions: e.currentTarget.checked })}
                  />
                  <Switch
                    label="Center symmetry line"
                    checked={state.wall.showCenterGuide}
                    onChange={(e) => onUpdateWall({ showCenterGuide: e.currentTarget.checked })}
                  />
                  <Switch
                    label="Night LED lighting preview"
                    checked={state.wall.nightPreview}
                    onChange={(e) => onUpdateWall({ nightPreview: e.currentTarget.checked })}
                  />
                </Stack>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>
        </ScrollArea>
      )}
    </aside>
  );
}
