// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";

type Box = { children?: ReactNode; testID?: string; accessibilityLabel?: string };

vi.mock("react-native", () => {
  const box = ({ children, testID, accessibilityLabel }: Box) => (
    <div aria-label={accessibilityLabel} data-testid={testID}>
      {children}
    </div>
  );

  return {
    View: box,
    Pressable: box,
    Text: ({ children, testID }: Box) => <span data-testid={testID}>{children}</span>,
  };
});
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null }));
vi.mock("@/components/icon-button", () => ({ IconButton: () => null }));
vi.mock("@/components/on-the-list-chip", () => ({ OnTheListChip: () => null }));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/components/tick", () => ({ Tick: () => null }));
vi.mock("@/components/amount-name", () => ({
  AmountName: () => null,
  amountNameLabel: (amount: string, name: string) => `${amount} ${name}`,
}));
vi.mock("@/hooks/use-pantry-stock-text", async () => {
  const { createPantryStockText } = await import("@norish/shared/lib/pantry-stock-text");

  return {
    EXPIRY_TONE_CLASS: {},
    usePantryStockText: () =>
      createPantryStockText({
        locale: "en",
        today: "2026-12-14",
        say: (message) => message,
        formatAmountUnit: (amount) => (amount === null ? "" : `${amount}x`),
      }),
  };
});

const { GroceryLineRow } = await import("../components/grocery-line-row");

const entry = (over: Partial<PantryIngredientDto>): PantryIngredientDto => ({
  id: "p1",
  userId: "u",
  ingredientId: "i1",
  name: "egg",
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
  ...over,
});
const row = (...entries: PantryIngredientDto[]) =>
  render(
    <GroceryLineRow
      amount="2"
      canKeep={false}
      entries={entries}
      name="eggs"
      selected={false}
      testID="line"
      onKeep={vi.fn()}
      onTheList={false}
      onToggle={vi.fn()}
    />
  );
const stockLines = () => screen.queryAllByTestId("line-stock").map((line) => line.textContent);

describe("a line of Add to groceries", () => {
  it("says what the Pantry holds of it, entry by entry, and reads it all as one", () => {
    row(
      entry({ amount: 6, expiryDate: "2026-12-15" }),
      entry({ id: "p2", expiryDate: "2026-12-14" })
    );

    expect(stockLines()).toEqual(["6x · inLine.expiresTomorrow", "expiresToday"]);
    expect(screen.getByTestId("line").getAttribute("aria-label")).toBe(
      "2 eggs, 6x · inLine.expiresTomorrow, expiresToday"
    );
  });

  it("says nothing of entries without an amount or a date", () => {
    row(entry({}));

    expect(stockLines()).toEqual([]);
    expect(screen.getByTestId("line").getAttribute("aria-label")).toBe("2 eggs");
  });
});
