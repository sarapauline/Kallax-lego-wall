import {
  Accordion,
  ActionIcon,
  Alert,
  Badge,
  Button,
  ColorSwatch,
  Divider,
  Group,
  NumberInput,
  Paper,
  Progress,
  RingProgress,
  ScrollArea,
  SegmentedControl,
  SimpleGrid,
  Slider,
  Stack,
  Switch,
  Text,
  UnstyledButton,
} from "@mantine/core";
import {
  AlertTriangle,
  ArrowUpToLine,
  CheckCircle2,
  Copy,
  Layers,
  Lightbulb,
  RotateCw,
  Trash2,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import {
  CUBBY_INSERTS,
  CUBBY_INSERT_LIST,
  KALLAX_FINISH_LIST,
  KALLAX_MODELS,
  getCubbyState,
  getUnitDimensions,
  getUnitGrid,
} from "../data/kallax.ts";
import { findSetById } from "../data/legoCatalog.ts";
import { FIT_BADGE_COLORS, evaluatePlacedSet, getCubbyAvailableDims } from "../engine/fit.ts";
import { scoreWallLayout } from "../engine/scoring.ts";
import { formatDims, formatLength, formatSignedMargin } from "../engine/units.ts";
import type {
  CubbyInsertType,
  KallaxFinishId,
  MeasurementUnit,
  MountMode,
  PlannerState,
} from "../types/planner.ts";
import { LegoArtwork } from "./LegoArtwork.tsx";
import { SectionLabel } from "./LeftSidebar.tsx";
import type { SelectionState } from "./WallCanvas.tsx";

interface RightInspectorProps {
  state: PlannerState;
  measurementUnit: MeasurementUnit;
  selection: SelectionState;
  onSelect: (sel: SelectionState) => void;
  onUpdateUnit: (
    unitId: string,
    patch: Partial<{
      finishId: KallaxFinishId;
      mountMode: MountMode;
      xCm: number;
      yCm: number;
    }>,
  ) => void;
  onRotateUnit: (unitId: string) => void;
  onToggleUnitBase: (unitId: string) => void;
  onDuplicateUnit: (unitId: string) => void;
  onDeleteUnit: (unitId: string) => void;
  onToggleUnitLeds: (unitId: string, ledOn: boolean) => void;
  onUpdateCubby: (
    unitId: string,
    row: number,
    col: number,
    patch: Partial<{ insert: CubbyInsertType; ledOn: boolean }>,
  ) => void;
  onUpdatePlacedSet: (
    setId: string,
    patch: Partial<{ sideways: boolean; useAltOrientation: boolean; offsetXCm: number }>,
  ) => void;
  onMoveSetToTop: (setId: string) => void;
  onRemovePlacedSet: (setId: string) => void;
}

function InspectorShell({
  label,
  title,
  subtitle,
  onClose,
  closeLabel = "Close inspector",
  children,
}: {
  label: string;
  title: string;
  subtitle: ReactNode;
  onClose?: () => void;
  closeLabel?: string;
  children: ReactNode;
}) {
  return (
    <aside className="sidebar-right" aria-label={label}>
      <Group className="inspector-head" justify="space-between" wrap="nowrap" align="flex-start">
        <div style={{ minWidth: 0 }}>
          <Text fw={700} truncate>
            {title}
          </Text>
          <Text size="xs" c="dimmed">
            {subtitle}
          </Text>
        </div>
        {onClose && (
          <ActionIcon size="sm" onClick={onClose} aria-label={closeLabel}>
            <X size={14} />
          </ActionIcon>
        )}
      </Group>
      <ScrollArea className="sidebar-scroll" type="hover">
        <Stack gap="sm" p="sm">
          {children}
        </Stack>
      </ScrollArea>
    </aside>
  );
}

export function RightInspector({
  state,
  measurementUnit,
  selection,
  onSelect,
  onUpdateUnit,
  onRotateUnit,
  onToggleUnitBase,
  onDuplicateUnit,
  onDeleteUnit,
  onToggleUnitLeds,
  onUpdateCubby,
  onUpdatePlacedSet,
  onMoveSetToTop,
  onRemovePlacedSet,
}: RightInspectorProps) {
  const score = scoreWallLayout(state);

  // 1. Placed Set Inspector
  if (selection.kind === "set") {
    const placed = state.placedSets.find((p) => p.setId === selection.setId);
    const set = findSetById(selection.setId, state.customSets);
    if (placed && set) {
      const fit = evaluatePlacedSet(placed, set, state.units, state.wall);
      const unit = state.units.find((u) => u.id === placed.target.unitId);
      const unitDims = unit ? getUnitDimensions(unit) : null;

      return (
        <InspectorShell
          label="Set Inspector"
          title={set.name}
          subtitle={`#${set.setNumber} · ${set.theme} · ${set.pieces.toLocaleString()} pcs`}
          onClose={() => onSelect({ kind: "none" })}
        >
          <Paper
            h={108}
            radius="md"
            withBorder
            style={{ background: "#f5f1ea", display: "grid", placeItems: "center", padding: 12 }}
          >
            <LegoArtwork
              silhouette={set.silhouette}
              primaryColor={set.primaryColor}
              accentColor={set.accentColor}
              height="84px"
            />
          </Paper>

          <Alert
            color={FIT_BADGE_COLORS[fit.severity]}
            variant="light"
            icon={
              fit.severity === "perfect" ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />
            }
            title={fit.label}
          >
            <Text size="xs">{fit.detail}</Text>
            {fit.suggestion && (
              <Text size="xs" mt={4}>
                {fit.suggestion}
              </Text>
            )}
          </Alert>

          <Accordion multiple defaultValue={["clearance"]} variant="separated">
            <Accordion.Item value="clearance">
              <Accordion.Control>Clearance margins</Accordion.Control>
              <Accordion.Panel>
                <SimpleGrid cols={3} spacing={6}>
                  {(
                    [
                      [fit.clearanceW, "Width"],
                      [fit.clearanceH, placed.target.kind === "top" ? "Ceiling" : "Height"],
                      [fit.clearanceD, "Depth"],
                    ] as Array<[number, string]>
                  ).map(([value, label]) => (
                    <Paper key={label} withBorder radius="sm" p={6} ta="center">
                      <Text
                        ff="monospace"
                        fw={700}
                        size="sm"
                        c={value < 0 ? "red" : value < 2 ? "yellow.8" : undefined}
                      >
                        {formatSignedMargin(value, measurementUnit)}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {label}
                      </Text>
                    </Paper>
                  ))}
                </SimpleGrid>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>

          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              Set size
            </Text>
            <Text size="xs" ff="monospace" fw={600}>
              {formatDims(fit.effectiveDims, measurementUnit)}
            </Text>
          </Group>

          {placed.target.kind === "top" && unit && unitDims && (
            <Stack gap={6}>
              <Text size="sm" fw={500}>
                Position on unit top{" "}
                <Text span ff="monospace" size="xs">
                  {formatLength(placed.target.offsetXCm, measurementUnit)}
                </Text>
              </Text>
              <Slider
                id="top-offset-slider"
                min={-12}
                max={Math.max(0, Math.round(unitDims.widthCm - fit.effectiveDims.width + 12))}
                step={0.5}
                value={placed.target.offsetXCm}
                onChange={(value) => onUpdatePlacedSet(set.id, { offsetXCm: value })}
              />
              <Button
                size="compact-sm"
                variant="default"
                onClick={() =>
                  onUpdatePlacedSet(set.id, {
                    offsetXCm: Number(
                      ((unitDims.widthCm - fit.effectiveDims.width) / 2).toFixed(1),
                    ),
                  })
                }
              >
                Center on unit top
              </Button>
            </Stack>
          )}

          {(set.canTurnSideways || set.altDims) && (
            <Stack gap={6}>
              <SectionLabel>Orientation</SectionLabel>
              {set.canTurnSideways && (
                <Button
                  size="compact-sm"
                  variant={placed.sideways ? "light" : "default"}
                  onClick={() => onUpdatePlacedSet(set.id, { sideways: !placed.sideways })}
                  leftSection={<RotateCw size={13} />}
                >
                  {placed.sideways ? "Sideways profile (active)" : "Turn sideways (swap W ↔ D)"}
                </Button>
              )}
              {set.altDims && (
                <Button
                  size="compact-sm"
                  variant={placed.useAltOrientation ? "light" : "default"}
                  onClick={() =>
                    onUpdatePlacedSet(set.id, { useAltOrientation: !placed.useAltOrientation })
                  }
                  leftSection={<RotateCw size={13} />}
                >
                  {placed.useAltOrientation
                    ? `${set.altLabel ?? "Alternate"} (active)`
                    : `Switch to ${set.altLabel ?? "Alternate"}`}
                </Button>
              )}
            </Stack>
          )}

          {set.notes && (
            <Alert color="brick" variant="light" icon={<Lightbulb size={14} />}>
              <Text size="xs">{set.notes}</Text>
            </Alert>
          )}

          <Divider />

          <Stack gap={6}>
            {placed.target.kind === "cubby" && (
              <Button
                size="compact-sm"
                variant="default"
                onClick={() => onMoveSetToTop(set.id)}
                leftSection={<ArrowUpToLine size={13} />}
              >
                Move to top of Kallax
              </Button>
            )}
            <Button
              size="compact-sm"
              variant="light"
              color="red"
              onClick={() => onRemovePlacedSet(set.id)}
              leftSection={<Trash2 size={13} />}
            >
              Return to Lego tray
            </Button>
          </Stack>
        </InspectorShell>
      );
    }
  }

  // 2. Cubby Inspector
  if (selection.kind === "cubby") {
    const unit = state.units.find((u) => u.id === selection.unitId);
    if (unit) {
      const cubby = getCubbyState(unit, selection.row, selection.col);
      const spec = CUBBY_INSERTS[cubby.insert];
      // Dims for the tier this insert implies (one glass-shelf tier, else full).
      const availDims = getCubbyAvailableDims(
        cubby.insert,
        spec.splitsHorizontally ? "bottom" : "full",
      );
      const setsHere = state.placedSets.filter(
        (p) =>
          p.target.kind === "cubby" &&
          p.target.unitId === unit.id &&
          p.target.row === selection.row &&
          p.target.col === selection.col,
      );

      const model = KALLAX_MODELS[unit.modelId];
      const hasBase = unit.mountMode === "underframe";

      return (
        <InspectorShell
          label="Cubby Inspector"
          title={`Cubby R${selection.row + 1} · C${selection.col + 1}`}
          subtitle={`${model.name} · ${
            spec.allowsDisplay ? formatDims(availDims, measurementUnit) : "Closed storage"
          }`}
          onClose={() => onSelect({ kind: "unit", unitId: unit.id })}
          closeLabel="Back to unit inspector"
        >
          <Paper withBorder radius="sm" p="xs" bg="var(--bg-subtle)">
            <Stack gap={6}>
              <Group justify="space-between" gap={6} wrap="nowrap">
                <Text size="xs" fw={600} c="dimmed">
                  Inside {model.name}
                </Text>
                <Button
                  size="compact-xs"
                  variant="subtle"
                  leftSection={<Layers size={12} />}
                  onClick={() => onSelect({ kind: "unit", unitId: unit.id })}
                >
                  Edit full unit
                </Button>
              </Group>
              <Group gap={6} wrap="wrap">
                {model.canRotate && (
                  <Button
                    size="compact-xs"
                    variant={unit.rotated ? "light" : "default"}
                    leftSection={<RotateCw size={12} />}
                    onClick={() => onRotateUnit(unit.id)}
                  >
                    {unit.rotated ? "Vertical" : "Rotate"}
                  </Button>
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
              </Group>
            </Stack>
          </Paper>

          <SectionLabel>IKEA insert / accessory</SectionLabel>
          <SimpleGrid cols={2} spacing={6}>
            {CUBBY_INSERT_LIST.map((item) => (
              <Button
                key={item.id}
                size="compact-sm"
                h="auto"
                py={6}
                variant={cubby.insert === item.id ? "light" : "default"}
                onClick={() =>
                  onUpdateCubby(unit.id, selection.row, selection.col, { insert: item.id })
                }
              >
                <Stack gap={0} align="center">
                  <Text size="xs" fw={600}>
                    {item.shortName}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {item.priceEstimateUsd > 0 ? `$${item.priceEstimateUsd}` : "Included"}
                  </Text>
                </Stack>
              </Button>
            ))}
          </SimpleGrid>
          <Text size="xs" c="dimmed">
            {spec.description}
          </Text>

          <Divider />

          <Switch
            label="Warm LED strip light"
            checked={cubby.ledOn}
            disabled={!spec.allowsDisplay}
            onChange={(e) =>
              onUpdateCubby(unit.id, selection.row, selection.col, {
                ledOn: e.currentTarget.checked,
              })
            }
          />

          <Divider />

          <SectionLabel>Sets in this cubby ({setsHere.length})</SectionLabel>
          {setsHere.length === 0 ? (
            <Text size="sm" c="dimmed" ta="center" py="md">
              Drag a Lego set from the left catalog directly into this cubby.
            </Text>
          ) : (
            <Stack gap={6}>
              {setsHere.map((p) => {
                const set = findSetById(p.setId, state.customSets);
                if (!set) return null;
                const fit = evaluatePlacedSet(p, set, state.units, state.wall);
                return (
                  <UnstyledButton
                    key={p.setId}
                    className="placed-mini-item"
                    onClick={() => onSelect({ kind: "set", setId: set.id })}
                  >
                    <Group gap={7} wrap="nowrap" style={{ minWidth: 0 }}>
                      <span className={`fit-dot ${fit.severity}`} />
                      <Text size="sm" fw={600} truncate>
                        {set.name}
                      </Text>
                    </Group>
                    <Badge size="xs" color={FIT_BADGE_COLORS[fit.severity]}>
                      {fit.label}
                    </Badge>
                  </UnstyledButton>
                );
              })}
            </Stack>
          )}
        </InspectorShell>
      );
    }
  }

  // 3. Kallax Unit Inspector
  if (selection.kind === "unit") {
    const unit = state.units.find((u) => u.id === selection.unitId);
    if (unit) {
      const model = KALLAX_MODELS[unit.modelId];
      const dims = getUnitDimensions(unit);
      const { cols, rows } = getUnitGrid(unit);
      const allLedsOn = Array.from({ length: rows }).every((_, r) =>
        Array.from({ length: cols }).every((__, c) => {
          const st = getCubbyState(unit, r, c);
          return !CUBBY_INSERTS[st.insert].allowsDisplay || st.ledOn;
        }),
      );

      return (
        <InspectorShell
          label="Kallax Unit Inspector"
          title={model.name}
          subtitle={`${formatLength(dims.widthCm, measurementUnit)} W × ${formatLength(
            dims.frameHeightCm,
            measurementUnit,
          )} H × ${formatLength(dims.depthCm, measurementUnit)} D`}
          onClose={() => onSelect({ kind: "none" })}
        >
          <SectionLabel>Finish</SectionLabel>
          <SimpleGrid cols={3} spacing={6}>
            {KALLAX_FINISH_LIST.map((f) => (
              <Button
                key={f.id}
                size="compact-xs"
                variant={unit.finishId === f.id ? "light" : "default"}
                onClick={() => onUpdateUnit(unit.id, { finishId: f.id })}
                leftSection={<ColorSwatch size={12} color={f.frameColor} withShadow={false} />}
              >
                {f.shortName}
              </Button>
            ))}
          </SimpleGrid>

          {model.canRotate && (
            <Button
              size="compact-sm"
              variant={unit.rotated ? "light" : "default"}
              onClick={() => onRotateUnit(unit.id)}
              leftSection={<RotateCw size={13} />}
            >
              {unit.rotated ? "Rotate vertical" : "Rotate horizontal"}
            </Button>
          )}

          <SectionLabel>Base &amp; mounting style</SectionLabel>
          <SegmentedControl
            fullWidth
            value={unit.mountMode}
            onChange={(value) => {
              const mountMode = value as MountMode;
              onUpdateUnit(unit.id, {
                mountMode,
                yCm:
                  mountMode === "floor"
                    ? state.wall.baseboardHeightCm
                    : mountMode === "underframe"
                      ? state.wall.baseboardHeightCm + 18
                      : 145,
              });
            }}
            data={[
              { value: "floor", label: "Floor" },
              { value: "underframe", label: "Base (+18)", disabled: !model.canUseUnderframe },
              { value: "wall-mounted", label: "Floating", disabled: !model.canWallMount },
            ]}
          />

          <Group grow align="flex-start">
            <NumberInput
              id="unit-x"
              label="X offset"
              min={0}
              max={Math.max(0, state.wall.widthCm - dims.widthCm)}
              value={Math.round(unit.xCm)}
              onChange={(value) => onUpdateUnit(unit.id, { xCm: Number(value) || 0 })}
            />
            <NumberInput
              id="unit-y"
              label="Height"
              disabled={unit.mountMode !== "wall-mounted"}
              min={20}
              max={Math.max(20, state.wall.heightCm - dims.frameHeightCm)}
              value={Math.round(unit.yCm)}
              onChange={(value) => onUpdateUnit(unit.id, { yCm: Number(value) || 120 })}
            />
          </Group>

          <Button
            size="compact-sm"
            variant="default"
            onClick={() => onToggleUnitLeds(unit.id, !allLedsOn)}
            leftSection={<Lightbulb size={13} />}
          >
            {allLedsOn ? "Turn off unit LEDs" : "Light up display cubbies"}
          </Button>

          <Accordion variant="separated">
            <Accordion.Item value="spec">
              <Accordion.Control>Load spec &amp; notes</Accordion.Control>
              <Accordion.Panel>
                <Text size="xs" c="dimmed">
                  Max {model.maxLoadPerCubbyKg} kg/cubby · {model.maxTopLoadKg} kg top load.{" "}
                  {model.recommendedNotes}
                </Text>
              </Accordion.Panel>
            </Accordion.Item>
          </Accordion>

          <Divider />

          <Group grow>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => onDuplicateUnit(unit.id)}
              leftSection={<Copy size={13} />}
            >
              Duplicate
            </Button>
            <Button
              size="compact-sm"
              variant="light"
              color="red"
              onClick={() => onDeleteUnit(unit.id)}
              leftSection={<Trash2 size={13} />}
            >
              Remove
            </Button>
          </Group>
        </InspectorShell>
      );
    }
  }

  // 4. Default Overview: Aesthetic & Fit Coach
  const ringColor = score.total >= 80 ? "green" : score.total >= 60 ? "yellow" : "brick";

  return (
    <InspectorShell
      label="Wall Score and Guidance"
      title="Display Health"
      subtitle="Live fit & aesthetic balance"
    >
      <Group wrap="nowrap">
        <RingProgress
          size={76}
          thickness={7}
          roundCaps
          sections={[{ value: score.total, color: ringColor }]}
          label={
            <Stack gap={0} align="center">
              <Text fw={800} size="lg" lh={1}>
                {score.total}
              </Text>
              <Text size="xs" c="dimmed" lh={1}>
                / 100
              </Text>
            </Stack>
          }
        />
        <div>
          <Text fw={700}>{score.grade}</Text>
          <Text size="xs" c="dimmed">
            {state.units.length} unit{state.units.length === 1 ? "" : "s"} ·{" "}
            {state.placedSets.length} set{state.placedSets.length === 1 ? "" : "s"} displayed
          </Text>
        </div>
      </Group>

      <Stack gap="sm">
        {score.metrics.map((m) => {
          const pct = m.max > 0 ? Math.round((m.score / m.max) * 100) : 0;
          return (
            <Stack key={m.id} gap={3}>
              <Group justify="space-between">
                <Text size="sm" fw={500}>
                  {m.label}
                </Text>
                <Text size="xs" ff="monospace">
                  {m.score}/{m.max}
                </Text>
              </Group>
              <Progress value={pct} color={pct < 65 ? "yellow" : "green"} size="sm" />
              <Text size="xs" c="dimmed">
                {m.summary}
              </Text>
            </Stack>
          );
        })}
      </Stack>

      <Divider />

      <Accordion multiple defaultValue={["notes"]} variant="separated">
        <Accordion.Item value="notes">
          <Accordion.Control>Design notes</Accordion.Control>
          <Accordion.Panel>
            <Stack gap={7}>
              {score.tips.map((tip) => (
                <Alert
                  key={tip.id}
                  variant="light"
                  color={
                    tip.tone === "warn" ? "yellow" : tip.tone === "positive" ? "green" : "gray"
                  }
                  title={tip.title}
                >
                  <Text size="xs">{tip.detail}</Text>
                </Alert>
              ))}
            </Stack>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>

      <Text size="xs" c="dimmed">
        Click any <strong>Kallax frame</strong> to edit finish or mounting, any{" "}
        <strong>cubby</strong> to add glass doors/dividers/LEDs, or any <strong>Lego set</strong> to
        inspect clearances.
      </Text>
    </InspectorShell>
  );
}
