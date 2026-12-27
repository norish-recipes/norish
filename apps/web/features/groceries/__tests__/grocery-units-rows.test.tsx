/**
 * Typed grocery units on the list, through the real parse, grouping and unit formatter over the
 * default units map: a German unit shows in English and groups with a recipe's unit id.
 */
import type { ReactNode } from "react";
import { GroupedGroceryItem } from "@/features/groceries/components/list/grouped-grocery-item";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { GroceryDto } from "@norish/shared/contracts";
import defaultUnits from "@norish/config/units.default.json";
import { groupGroceriesByIngredient } from "@norish/shared/lib/grocery-grouping";
import { libraryUnitId, parseGroceryLine, storedUnit } from "@norish/shared/lib/ingredient-line";

vi.mock("@norish/shared-react/config", async () => {
  const { default: units } = await import("@norish/config/units.default.json");

  return { useUnitsQuery: () => ({ units }) };
});
vi.mock("@norish/shared-react/reader", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDevicePreference: () => ["abbreviated"],
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => "en",
}));
vi.mock("@/components/ingredients/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("@/features/groceries/components/list/grocery-price", () => ({
  GroceryPrice: () => null,
}));
vi.mock("@/components/round-checkbox", () => ({ RoundCheckbox: () => null }));
vi.mock("motion/react", () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  motion: { div: ({ children }: { children: ReactNode }) => <div>{children}</div> },
}));

const units = defaultUnits as UnitsMap;
const row = (id: string, line: { name: string; amount: number | null; unit: string | null }) =>
  ({ id, ...line, isDone: false, storeId: null, sortOrder: 0 }) as unknown as GroceryDto;
const typed = (id: string, text: string) => row(id, parseGroceryLine(text, units)!);
const groupsOf = (groceries: GroceryDto[]) =>
  groupGroceriesByIngredient(groceries, () => null, units).get(null) ?? [];
const draw = (groceries: GroceryDto[]) =>
  groupsOf(groceries).map((group) =>
    render(
      <GroupedGroceryItem
        group={group}
        recurringGroceries={[]}
        onEdit={() => undefined}
        onToggle={() => undefined}
        onToggleGroup={() => undefined}
      />
    )
  );

describe("grocery units on the list", () => {
  it("shows a typed 2 EL Öl as 2 tbsp to an English reader", () => {
    draw([typed("typed", "2 EL Öl")]);

    expect(screen.getByTestId("grocery-row")).toHaveTextContent(/^2 tbsp\s*Öl/);
  });

  it("groups a typed 2 EL Öl with a recipe's tablespoon line", () => {
    const rows = draw([
      typed("typed", "2 EL Öl"),
      row("recipe", { name: "Öl", amount: 1, unit: "tablespoon" }),
    ]);

    expect(rows).toHaveLength(1);
    expect(screen.getByTestId("grocery-row")).toHaveTextContent(/^3 tbsp\s*Öl/);
  });

  it("adds volumes up into one row", () => {
    draw([typed("a", "1 cup milk"), typed("b", "1 tsp milk")]);

    expect(screen.getByTestId("grocery-row")).toHaveTextContent(/^1\.02 cups?\s*milk/);
  });

  it("groups Packs with packs", () => {
    expect(draw([typed("a", "2 Packs chips"), typed("b", "1 packs chips")])).toHaveLength(1);
  });

  it("groups a unit neither the map nor the parser knows across its cases", () => {
    expect([storedUnit("Trays", units), libraryUnitId("Trays")]).toEqual(["Trays", null]);

    const rows = draw([
      row("a", { name: "eggs", amount: 2, unit: "Trays" }),
      row("b", { name: "eggs", amount: 1, unit: "trays" }),
    ]);

    expect(rows).toHaveLength(1);
    expect(screen.getByTestId("grocery-row")).toHaveTextContent(/^3 trays\s*eggs/i);
  });
});
