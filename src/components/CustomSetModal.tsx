import {
  Button,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from "@mantine/core";
import { useState } from "react";
import { LEGO_THEMES, THEME_COLORS } from "../data/legoCatalog.ts";
import { parseLegoCsv } from "../engine/shoppingList.ts";
import type { LegoSet, LegoSilhouette, LegoTheme } from "../types/planner.ts";

interface CustomSetModalProps {
  initialMode: "single" | "csv";
  onClose: () => void;
  onAddSets: (sets: LegoSet[]) => void;
}

const SILHOUETTES: Array<[LegoSilhouette, string]> = [
  ["generic", "Display Model"],
  ["modular", "Building / Modular"],
  ["ship", "Spacecraft"],
  ["car", "Vehicle / Car"],
  ["bonsai", "Plant / Bonsai"],
  ["castle", "Castle / Fantasy"],
  ["tower", "Tall Tower"],
  ["helmet", "Helmet / Bust"],
  ["frame", "Wall Art / Frame"],
  ["diorama", "Diorama"],
  ["figures", "Figures / BrickHeadz"],
];

export function CustomSetModal({ initialMode, onClose, onAddSets }: CustomSetModalProps) {
  const [mode, setMode] = useState<"single" | "csv">(initialMode);
  const [name, setName] = useState("");
  const [setNumber, setSetNumber] = useState("");
  const [theme, setTheme] = useState<LegoTheme>("Icons & Modulars");
  const [silhouette, setSilhouette] = useState<LegoSilhouette>("modular");
  const [width, setWidth] = useState<number | string>(26);
  const [depth, setDepth] = useState<number | string>(22);
  const [height, setHeight] = useState<number | string>(24);
  const [pieces, setPieces] = useState<number | string>(1200);
  const [preferTop, setPreferTop] = useState(false);

  const [csvText, setCsvText] = useState(
    "Set Number,Name,Parts,Width,Depth,Height\n10305,Lion Knights Castle,4514,44,33,38\n76917,2 Fast 2 Furious Skyline,319,16,7,5",
  );
  const [csvError, setCsvError] = useState("");

  const handleCreateSingle = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const w = Math.max(4, Number(width) || 20);
    const d = Math.max(4, Number(depth) || 18);
    const h = Math.max(4, Number(height) || 18);
    const p = Math.max(1, Math.round(Number(pieces)) || 500);
    const color = THEME_COLORS[theme];

    const newSet: LegoSet = {
      id: `custom-${Date.now().toString(36)}`,
      setNumber: setNumber.trim() || "CUSTOM",
      name: trimmed,
      theme,
      pieces: p,
      dims: { width: w, depth: d, height: h },
      primaryColor: color,
      accentColor: "#d9c2a3",
      silhouette,
      preferTop: preferTop || w > 33.5 || h > 33.5,
      canTurnSideways: true,
      notes: "Custom set added to your collection.",
    };

    onAddSets([newSet]);
    onClose();
  };

  const handleImportCsv = () => {
    const parsed = parseLegoCsv(csvText);
    if (parsed.length === 0) {
      setCsvError("Could not find valid rows. Include a header row like: Set Number,Name,Parts");
      return;
    }
    onAddSets(parsed);
    onClose();
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={
        <div>
          <Text fw={700}>Add Lego Sets</Text>
          <Text size="xs" c="dimmed">
            Add your exact builds or paste a Rebrickable CSV export
          </Text>
        </div>
      }
    >
      <Stack gap="md">
        <SegmentedControl
          fullWidth
          value={mode}
          onChange={(value) => setMode(value as "single" | "csv")}
          data={[
            { value: "single", label: "Single Custom Set" },
            { value: "csv", label: "Paste CSV / Rebrickable" },
          ]}
        />

        {mode === "single" ? (
          <Stack gap="sm">
            <Group grow align="flex-start">
              <TextInput
                id="cs-name"
                label="Set Name"
                placeholder="e.g. Assembly Square"
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-autofocus
              />
              <TextInput
                id="cs-num"
                label="Set Number"
                placeholder="e.g. 10255"
                value={setNumber}
                onChange={(e) => setSetNumber(e.target.value)}
                styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
              />
            </Group>

            <Group grow align="flex-start">
              <Select
                id="cs-theme"
                label="Theme"
                value={theme}
                onChange={(value) => value && setTheme(value as LegoTheme)}
                data={LEGO_THEMES.map((t) => ({ value: t, label: t }))}
              />
              <Select
                id="cs-sil"
                label="Display Silhouette"
                value={silhouette}
                onChange={(value) => value && setSilhouette(value as LegoSilhouette)}
                data={SILHOUETTES.map(([id, label]) => ({ value: id, label }))}
              />
            </Group>

            <SimpleGrid cols={4} spacing="xs">
              <NumberInput id="cs-w" label="W (cm)" min={4} value={width} onChange={setWidth} />
              <NumberInput id="cs-d" label="D (cm)" min={4} value={depth} onChange={setDepth} />
              <NumberInput id="cs-h" label="H (cm)" min={4} value={height} onChange={setHeight} />
              <NumberInput id="cs-p" label="Pieces" min={1} value={pieces} onChange={setPieces} />
            </SimpleGrid>

            <Switch
              label="Prefer top of Kallax unit (hero piece)"
              checked={preferTop}
              onChange={(e) => setPreferTop(e.currentTarget.checked)}
            />
          </Stack>
        ) : (
          <Stack gap="sm">
            <Text size="xs" c="dimmed">
              Paste rows with headers like <code>Set Number,Name,Parts,Width,Depth,Height</code>. If
              physical dimensions are omitted, BrickWall estimates size from piece count.
            </Text>
            <Textarea
              autosize
              minRows={6}
              value={csvText}
              error={csvError || undefined}
              onChange={(e) => {
                setCsvText(e.target.value);
                setCsvError("");
              }}
            />
          </Stack>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          {mode === "single" ? (
            <Button color="dark" disabled={!name.trim()} onClick={handleCreateSingle}>
              Add to Catalog
            </Button>
          ) : (
            <Button color="dark" onClick={handleImportCsv}>
              Import Sets
            </Button>
          )}
        </Group>
      </Stack>
    </Modal>
  );
}
