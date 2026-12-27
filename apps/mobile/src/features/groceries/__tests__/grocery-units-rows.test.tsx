// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { GroceryDto } from "@norish/shared/contracts";
import defaultUnits from "@norish/config/units.default.json";
import { groupGroceriesByIngredient } from "@norish/shared/lib/grocery-grouping";
import { libraryUnitId, parseGroceryLine, storedUnit } from "@norish/shared/lib/ingredient-line";

vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  const tag =
    (name: string) =>
    ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
      createElement(name, { "data-testid": testID }, children);

  return { View: tag("div"), Text: tag("span"), Pressable: tag("button") };
});
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("heroui-native", () => ({ useThemeColor: () => ["grey"] }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/amount-name", () => ({
  AmountName: ({ amount, name }: { amount: string; name: string }) => `${amount} ${name}`,
  amountNameLabel: (amount: string, name: string) => `${amount} ${name}`,
}));
vi.mock("@/components/drag-list/drag-list", () => ({
  DragPressable: ({ children }: { children?: React.ReactNode }) => children,
}));
// The real formatter hook reads the default units map.
vi.mock("@norish/shared-react/config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useUnitsQuery: () => ({ units }) };
});
vi.mock("@norish/shared-react/reader", () => ({ useDevicePreference: () => ["abbreviated"] }));
vi.mock("@norish/shared-react/groceries", () => ({ lineOf: vi.fn(), lineOfGroup: vi.fn() }));
vi.mock("../hooks/use-store-color", () => ({ useStoreColor: () => undefined }));
vi.mock("../components/grocery-price", () => ({ GroceryPrice: () => null }));
vi.mock("../components/store-tick", () => ({ StoreTick: () => null }));

const { GroceryRow } = await import("../components/grocery-row");
const { GroupRow } = await import("../components/group-row");

const units = defaultUnits as Parameters<typeof parseGroceryLine>[1];
const row = (id: string, line: { name: string; amount: number | null; unit: string | null }) =>
  ({ id, ...line, isDone: false, storeId: null, sortOrder: 0 }) as unknown as GroceryDto;
const typed = (id: string, text: string) => row(id, parseGroceryLine(text, units)!);
const groupsOf = (groceries: GroceryDto[]) =>
  groupGroceriesByIngredient(groceries, () => null, units).get(null) ?? [];
const noop = () => undefined;

describe("grocery units on the list", () => {
  it("shows a typed 2 EL Öl as 2 tbsp, in one group with a recipe's tablespoon line", () => {
    const oil = typed("typed", "2 EL Öl");
    const groups = groupsOf([oil, row("recipe", { name: "Öl", amount: 1, unit: "tablespoon" })]);

    render(<GroceryRow grocery={oil} store={null} subline={null} onEdit={noop} onToggle={noop} />);
    expect(screen.getByTestId("grocery-row").textContent).toBe("2 tbsp Öl");

    expect(groups).toHaveLength(1);
    render(
      <GroupRow
        group={groups[0]!}
        open={false}
        store={null}
        subline={null}
        onEdit={noop}
        onToggle={noop}
        onToggleOpen={noop}
      />
    );
    expect(screen.getAllByTestId("grocery-row")[1]!.textContent).toMatch(/^3 tbsp Öl/);
  });

  it("adds volumes up into one row", () => {
    const groups = groupsOf([typed("a", "1 cup milk"), typed("b", "1 tsp milk")]);

    expect(groups).toHaveLength(1);
    const { getByTestId } = render(
      <GroupRow
        group={groups[0]!}
        open={false}
        store={null}
        subline={null}
        onEdit={noop}
        onToggle={noop}
        onToggleOpen={noop}
      />
    );

    expect(getByTestId("grocery-row").textContent).toMatch(/^1\.02 cups? milk/);
  });

  it("groups Packs with packs", () => {
    const groups = groupsOf([typed("a", "2 Packs chips"), typed("b", "1 packs chips")]);

    expect(groups).toHaveLength(1);
    expect(groups[0]!.totalAmount).toBe(3);
  });

  it("groups a unit neither the map nor the parser knows across its cases", () => {
    expect([storedUnit("Trays", units), libraryUnitId("Trays")]).toEqual(["Trays", null]);

    const groups = groupsOf([
      row("a", { name: "eggs", amount: 2, unit: "Trays" }),
      row("b", { name: "eggs", amount: 1, unit: "trays" }),
    ]);

    expect(groups).toHaveLength(1);
    const { getByTestId } = render(
      <GroupRow
        group={groups[0]!}
        open={false}
        store={null}
        subline={null}
        onEdit={noop}
        onToggle={noop}
        onToggleOpen={noop}
      />
    );

    expect(getByTestId("grocery-row").textContent).toMatch(/^3 trays eggs/i);
  });
});
