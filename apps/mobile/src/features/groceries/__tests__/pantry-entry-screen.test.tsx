// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { pantryEntry } from "../utils/pantry-add-requests";

const keyboard = vi.hoisted(() => ({ waiting: [] as (() => void)[] }));
const closeSheet = vi.hoisted(() => vi.fn());

vi.mock("react-native", () => ({
  ActivityIndicator: () => null,
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/lib/haptics", () => ({ successNotification: () => {} }));
vi.mock("@/lib/after-sheet", () => ({ closeSheet }));
// The keyboard is still leaving: what waits for it runs when the test says.
vi.mock("../hooks/use-after-keyboard", () => ({
  useAfterKeyboard: () => (run: () => void) => keyboard.waiting.push(run),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/sheet", () => ({
  FitSheet: ({
    children,
    confirm,
  }: {
    children: React.ReactNode;
    confirm: { onPress: () => void; disabled: boolean };
  }) => (
    <div>
      <button disabled={confirm.disabled} type="button" onClick={confirm.onPress}>
        Done
      </button>
      {children}
    </div>
  ),
}));
vi.mock("../components/stock-fields", () => ({ StockFields: () => null }));
// The scan step's pieces, which this test does not reach.
vi.mock("../components/scan-parts", () => ({ OpenFoodFactsCredit: () => null }));
vi.mock("../components/food-tile", () => ({ FoodTile: () => null, FoodTiles: () => null }));
vi.mock("@/components/pill-button", () => ({ PillButton: () => null }));
vi.mock("@/components/sheet-search-field", () => ({ SheetSearchField: () => null }));
vi.mock("@/hooks/use-focus-on-mount", () => ({ useFocusOnMount: () => ({ current: null }) }));
vi.mock("@/hooks/use-pantry-stock-text", () => ({ usePantryOfferWords: () => ({}) }));
vi.mock("@norish/shared-react/config", () => ({ useSpellingRules: () => ({}) }));
vi.mock("@norish/shared-react/groceries", () => ({}));
vi.mock("@norish/shared-react/recipes", () => ({ useUnitFormatter: () => ({}) }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
// The household "a", read through the real household rule.
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({ getQueryData: () => ({ household: { id: "a" } }) }),
}));
vi.mock("@norish/shared-react/reader", () => ({ useHousehold: () => ({}) }));
vi.mock("@norish/shared-react/ingredients", () => ({
  useIngredientIcons: () => undefined,
  usePantryOffers: () => ({ offers: [] }),
}));

const { PantryEntryScreen } = await import("../screens/pantry-entry-screen");

describe("the entry step", () => {
  it("acts once on Done pressed again while the keyboard leaves", () => {
    const finish = vi.fn(() => true);

    pantryEntry.request({
      step: {
        household: "a",
        food: "garlic",
        iconId: null,
        initial: { amount: null, unit: null, expiryDate: null },
      },
      finish,
    });
    render(<PantryEntryScreen />);
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("Done"));
    keyboard.waiting.forEach((run) => run());

    expect(finish).toHaveBeenCalledTimes(1);
    expect(closeSheet).toHaveBeenCalledTimes(1);
  });
});
