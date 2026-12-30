import {
  Accordion,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { useClipboard } from "@mantine/hooks";
import { Check, Copy, Download, ShieldAlert } from "lucide-react";
import { useEffect } from "react";
import { buildShoppingList, exportShoppingListMarkdown } from "../engine/shoppingList.ts";
import { formatLength } from "../engine/units.ts";
import type { MeasurementUnit, PlannerState } from "../types/planner.ts";

interface ShoppingListModalProps {
  state: PlannerState;
  measurementUnit: MeasurementUnit;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export function ShoppingListModal({
  state,
  measurementUnit,
  onClose,
  onNotify,
}: ShoppingListModalProps) {
  const { copy, copied, error, reset } = useClipboard({ timeout: 1800 });
  const summary = buildShoppingList(state);

  useEffect(() => {
    if (copied) onNotify("Copied shopping list as Markdown");
    else if (error) onNotify("Clipboard unavailable — use Download Markdown");
  }, [copied, error, onNotify]);

  const handleCopyMarkdown = () => {
    reset();
    copy(exportShoppingListMarkdown(state));
  };

  const handleDownloadMd = () => {
    const md = exportShoppingListMarkdown(state);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${state.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-shopping-list.md`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify("Downloaded Markdown build sheet");
  };

  return (
    <Modal
      opened
      onClose={onClose}
      size="lg"
      title={
        <div>
          <Text fw={700}>IKEA Shopping &amp; Build Sheet</Text>
          <Text size="xs" c="dimmed">
            {state.name} · {formatLength(state.wall.widthCm, measurementUnit)} ×{" "}
            {formatLength(state.wall.heightCm, measurementUnit)} wall
          </Text>
        </div>
      }
    >
      <Stack gap="md">
        <SimpleGrid cols={3} spacing="xs">
          {(
            [
              [`$${summary.totalEstimateUsd.toFixed(0)}`, "Est. IKEA & LED subtotal (USD)"],
              [`${state.units.length}`, "Kallax units"],
              [`${summary.placements.length}`, "Mapped Lego sets"],
            ] as Array<[string, string]>
          ).map(([value, label]) => (
            <div key={label} className="summary-stat">
              <Text fw={700} size="lg">
                {value}
              </Text>
              <Text size="xs" c="dimmed">
                {label}
              </Text>
            </div>
          ))}
        </SimpleGrid>

        <Accordion multiple defaultValue={["shopping", "placement"]} variant="separated">
          <Accordion.Item value="shopping">
            <Accordion.Control>Shopping list</Accordion.Control>
            <Accordion.Panel>
              <Stack gap="sm">
                <Table.ScrollContainer minWidth={420}>
                  <Table striped highlightOnHover>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th w={52}>Qty</Table.Th>
                        <Table.Th>Item</Table.Th>
                        <Table.Th w={120}>Category</Table.Th>
                        <Table.Th w={92} ta="right">
                          Est. Price
                        </Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {summary.items.map((item) => (
                        <Table.Tr key={item.id}>
                          <Table.Td ff="monospace" fw={700}>
                            {item.quantity}×
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" fw={600}>
                              {item.name}
                            </Text>
                            <Text size="xs" c="dimmed">
                              {item.detail}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Text size="sm" c="dimmed">
                              {item.category}
                            </Text>
                          </Table.Td>
                          <Table.Td ff="monospace" ta="right">
                            {item.totalPriceUsd > 0
                              ? `$${item.totalPriceUsd.toFixed(2)}`
                              : "Included"}
                          </Table.Td>
                        </Table.Tr>
                      ))}
                      {summary.items.length === 0 && (
                        <Table.Tr>
                          <Table.Td colSpan={4}>
                            <Text size="sm" c="dimmed" ta="center">
                              Add a Kallax unit to generate a shopping list.
                            </Text>
                          </Table.Td>
                        </Table.Tr>
                      )}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              </Stack>

              <Alert
                color="orange"
                variant="light"
                icon={<ShieldAlert size={16} />}
                title="Wall Anchoring & Safety Checklist"
              >
                <Text size="xs">
                  Anchor all tall and floating units with at least{" "}
                  <strong>{summary.anchorBracketsNeeded} bracket points</strong>. Locate wall studs
                  (typically 40.6 cm / 16" OC) or use rated snap-toggle drywall anchors. Note: IKEA
                  price estimates are approximate and vary by region.
                </Text>
              </Alert>
            </Accordion.Panel>
          </Accordion.Item>

          <Accordion.Item value="placement">
            <Accordion.Control>Placement checklist</Accordion.Control>
            <Accordion.Panel>
              <Table.ScrollContainer minWidth={420}>
                <Table striped highlightOnHover>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th w={76}>Set #</Table.Th>
                      <Table.Th>Set</Table.Th>
                      <Table.Th>Assigned Location</Table.Th>
                      <Table.Th w={108}>Fit</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {summary.placements.map((p) => (
                      <Table.Tr key={p.setId}>
                        <Table.Td ff="monospace">
                          <Text size="sm" c="dimmed">
                            {p.setNumber}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm" fw={600}>
                            {p.setName}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Text size="sm" c="dimmed">
                            {p.location}
                          </Text>
                        </Table.Td>
                        <Table.Td>
                          <Badge
                            size="xs"
                            color={
                              p.severity === "perfect"
                                ? "green"
                                : p.severity === "too-large" || p.severity === "blocked"
                                  ? "red"
                                  : "yellow"
                            }
                          >
                            {p.fitLabel}
                          </Badge>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                    {summary.placements.length === 0 && (
                      <Table.Tr>
                        <Table.Td colSpan={4}>
                          <Text size="sm" c="dimmed" ta="center">
                            No Lego sets placed on the wall yet.
                          </Text>
                        </Table.Td>
                      </Table.Tr>
                    )}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </Accordion.Panel>
          </Accordion.Item>
        </Accordion>

        <Group justify="space-between">
          <Button
            variant="default"
            onClick={handleCopyMarkdown}
            leftSection={copied ? <Check size={14} /> : <Copy size={14} />}
          >
            {copied ? "Copied!" : "Copy Markdown"}
          </Button>
          <Button color="dark" onClick={handleDownloadMd} leftSection={<Download size={14} />}>
            Download Build Sheet
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
