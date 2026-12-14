// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Button = { testID: string; onPress: () => void };

vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  type P = {
    children?: React.ReactNode;
    testID?: string;
    onPress?: () => void;
    disabled?: boolean;
    accessibilityLabel?: string;
    accessibilityRole?: string;
  };

  return {
    Text: ({ children }: P) => createElement("span", null, children),
    View: ({ children, testID, accessibilityLabel, accessibilityRole }: P) =>
      createElement(
        "div",
        { "data-testid": testID, "aria-label": accessibilityLabel, role: accessibilityRole },
        children
      ),
    Pressable: ({ children, onPress, disabled }: P) =>
      createElement("div", { onClick: disabled ? undefined : onPress }, children),
  };
});
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@/components/ingredient-icon", () => ({ IngredientIcon: () => null }));
vi.mock("@/components/on-the-list-chip", () => ({ OnTheListChip: () => <span>chip</span> }));
vi.mock("@/components/icon-button", () => ({
  IconButton: ({ testID, label, onPress }: Button & { label: string }) => (
    <button aria-label={label} data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@/components/pill-button", () => ({
  PillButton: ({
    testID,
    accessibilityLabel,
    onPress,
  }: Button & { accessibilityLabel: string }) => (
    <button aria-label={accessibilityLabel} data-testid={testID} type="button" onClick={onPress} />
  ),
}));
vi.mock("@norish/shared-react/config", async () => {
  const { BASE_SPELLING_RULES } = await import("@norish/shared/lib/spelling-keys");

  return { useSpellingRules: () => BASE_SPELLING_RULES };
});
vi.mock("../../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-13",
}));
vi.mock(
  "@norish/shared-react/groceries",
  () =>
    // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
    import("../../../../../../packages/shared-react/src/groceries/use-pantry-stock-text")
);
vi.mock("@norish/shared-react/recipes", () => ({
  useUnitFormatter: () => ({
    formatSpacedAmountUnit: (amount: number | null) => (amount === null ? "" : `${amount}x`),
  }),
}));

const { PantryCard } = await import("../components/pantry-card");

const entry = (over: object = {}) => ({
  id: "p1",
  userId: "u",
  ingredientId: "i1",
  name: "Eggs",
  amount: null as number | null,
  unit: null,
  expiryDate: null as string | null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
  ...over,
});
const onOpen = vi.fn();
const onPut = vi.fn();
const card = (entries: ReturnType<typeof entry>[], onList = false) =>
  render(
    <PantryCard food={{ key: "i1", entries }} onList={onList} onOpen={onOpen} onPut={onPut} />
  );

describe("a Pantry card", () => {
  beforeEach(() => {
    onOpen.mockClear();
    onPut.mockClear();
  });

  it("writes its soonest entry and how many more, the date in words", () => {
    card([entry({ amount: 6, expiryDate: "2026-12-11" }), entry({ id: "p2" })]);

    expect(screen.getByTestId("pantry-food-p1").textContent).toContain(
      "6x · groceries.pantry.more 1"
    );
    expect(screen.getByTestId("pantry-food-p1").textContent).toContain(
      "groceries.pantry.expired Dec 11"
    );
  });

  it("opens its food, and puts it on the list from its own button", () => {
    card([entry()]);
    fireEvent.click(screen.getByTestId("pantry-food-p1"));
    fireEvent.click(screen.getByTestId("pantry-put-p1"));

    expect(onOpen).toHaveBeenCalledWith(entry());
    expect(onPut).toHaveBeenCalledWith(entry());
  });

  it("tells a screen reader the food, its amount and its date, and which food each button is for", () => {
    const named = (id: string) => screen.getByTestId(id).getAttribute("aria-label");
    const { unmount } = card([entry({ amount: 6, expiryDate: "2026-12-14" }), entry({ id: "p2" })]);

    expect(screen.getByRole("button", { name: /^Eggs, / })).toBe(
      screen.getByTestId("pantry-food-p1")
    );
    expect(named("pantry-food-p1")).toBe(
      "Eggs, 6x, groceries.pantry.more 1, groceries.pantry.expiresTomorrow"
    );
    expect(named("pantry-put-p1")).toBe("groceries.pantry.putOnTheList, Eggs");
    unmount();

    card([entry({ runOut: true })]);
    expect(named("pantry-food-p1")).toBe("Eggs, groceries.pantry.runOut");
    expect(named("pantry-restock-p1")).toBe("groceries.pantry.restock, Eggs");
  });

  it("opens nothing while an unsynced text may name several foods", () => {
    card([entry({ ingredientId: "", name: "bread and milk" })]);
    fireEvent.click(screen.getByTestId("pantry-food-p1"));

    expect(onOpen).not.toHaveBeenCalled();
  });

  it("offers Restock on a run-out food, with the amount it last had", () => {
    card([entry({ runOut: true, amount: 500 })], true);
    fireEvent.click(screen.getByTestId("pantry-restock-p1"));

    expect(onOpen).toHaveBeenCalledWith(entry({ runOut: true, amount: 500 }), true);
    expect(screen.getByTestId("pantry-food-p1").textContent).toContain("groceries.pantry.had 500x");
    expect(screen.getByText("chip")).toBeTruthy();
  });
});
