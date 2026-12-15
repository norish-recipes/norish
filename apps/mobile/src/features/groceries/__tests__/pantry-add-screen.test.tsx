// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pantryAddStart, pantryEntry } from "../utils/pantry-add-requests";

const GARLIC = vi.hoisted(() => ({
  ingredientId: "i-garlic",
  name: "Garlic",
  localeNames: {},
  recipeCount: 3,
}));
const screenState = vi.hoisted(() => ({
  draft: "",
  canAdd: false,
  onList: false,
  saved: null as { left: boolean } | null,
  first: null as unknown,
}));
const toggle = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const back = vi.hoisted(() => vi.fn());
const transition = vi.hoisted(() => ({ end: null as (() => void) | null }));

vi.mock("@/lib/haptics", () => ({ successNotification: () => {} }));
vi.mock("expo-router", () => {
  const navigation = {
    addListener: (_: string, listener: () => void) => {
      transition.end = listener;

      return () => {
        transition.end = null;
      };
    },
  };

  return { useRouter: () => ({ push, back }), useNavigation: () => navigation };
});
vi.mock("../hooks/use-after-keyboard", () => ({
  useAfterKeyboard: () => (run: () => void) => run(),
}));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children: React.ReactNode }) => children },
}));
vi.mock("@/lib/motion/layout", () => ({ SPRING_FADE_IN: {}, SPRING_FADE_OUT: {} }));
vi.mock("@/hooks/use-focus-on-mount", () => ({ useFocusOnMount: () => ({ current: null }) }));
vi.mock("@/hooks/use-pantry-stock-text", () => ({
  usePantryStockText: () => ({ card: () => ({ stock: "" }) }),
}));
vi.mock("../components/stock-fields", () => ({ StockFields: () => <div>stock-fields</div> }));
vi.mock("../components/to-add-list", () => ({ ToAddList: () => null }));
vi.mock("../components/pantry-rows", () => ({
  FoodRowsSkeleton: () => <div>searching</div>,
  ShowMore: () => null,
}));
vi.mock("../components/food-tile", () => ({
  FoodTiles: ({
    foods,
    render: draw,
  }: {
    foods: object[];
    render: (food: object) => React.ReactNode;
  }) => <>{foods.map(draw)}</>,
  FoodTile: ({
    name,
    detail,
    added,
    onOpen,
    onToggle,
  }: {
    name: string;
    detail: string;
    added: boolean;
    onOpen: () => void;
    onToggle: () => void;
  }) => (
    <div>
      <button type="button" onClick={onOpen}>{`${name} ${detail}`}</button>
      <button type="button" onClick={onToggle}>{`${added ? "check" : "+"} ${name}`}</button>
    </div>
  ),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: React.ReactNode }) => children,
  CardRow: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/section-label", () => ({
  SectionLabel: ({ children }: { children: string }) => <h2>{children}</h2>,
}));
vi.mock("@/components/switch", () => ({
  Switch: ({ onSelectedChange }: { onSelectedChange: (on: boolean) => void }) => (
    <button data-testid="another" type="button" onClick={() => onSelectedChange(true)} />
  ),
}));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIconSlots: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/sheet", () => ({
  Sheet: ({
    children,
    confirm,
  }: {
    children: React.ReactNode;
    confirm: { onPress: () => void; disabled: boolean };
  }) => (
    <div>
      <button data-testid="add" disabled={confirm.disabled} type="button" onClick={confirm.onPress}>
        Add
      </button>
      {children}
    </div>
  ),
  SheetScrollView: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/sheet-search-field", () => ({ SheetSearchField: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@norish/shared-react/config", () => ({ useSpellingRules: () => ({}) }));
vi.mock("@norish/shared-react/ingredients", () => ({
  useIngredientIcons: () => undefined,
  usePantryCatalogue: () => ({ matches: [], loading: true }),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real builder comes by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/pantry-offers")),
  usePantryQuery: () => ({ items: [], isRead: true }),
  usePantrySuggestions: () => ({ suggestions: [GARLIC] }),
  // The hook has its own tests; here it is what the sheet draws and calls.
  usePantryAddScreen: (_items: unknown, _locale: unknown, _rules: unknown, first: unknown) => {
    screenState.first = first;

    return {
      field: { draft: screenState.draft, setDraft: vi.fn(), typed: "", known: [] },
      list: { rows: [], rowOf: () => (screenState.onList ? {} : undefined) },
      canAdd: screenState.canAdd,
      toggle,
      stepFor: (food: unknown) => ({ food }),
      finish: () => true,
      add: () => screenState.saved,
    };
  },
}));

const { PantryAddScreen } = await import("../screens/pantry-add-screen");
const garlic = { ingredientId: "i-garlic", name: "Garlic", localeNames: {} };
const add = () => fireEvent.click(screen.getByTestId("add"));

describe("Add to pantry", () => {
  beforeEach(() => {
    Object.assign(screenState, { draft: "", canAdd: false, onList: false, saved: null });
    pantryAddStart.take();
    pantryEntry.take();
    vi.clearAllMocks();
  });

  it("shows Add from the start, greyed while there is nothing to add", () => {
    render(<PantryAddScreen />);

    expect(screen.getByTestId("add").hasAttribute("disabled")).toBe(true);
  });

  it("puts a suggestion on the list from its +, and checks one that is on it", () => {
    const { rerender } = render(<PantryAddScreen />);

    fireEvent.click(screen.getByText("+ Garlic"));
    expect(toggle).toHaveBeenCalledWith(garlic);

    screenState.onList = true;
    rerender(<PantryAddScreen />);
    expect(screen.queryByText("check Garlic")).not.toBeNull();
  });

  it("opens the entry step over the sheet from a tap on a tile", () => {
    render(<PantryAddScreen />);
    fireEvent.click(screen.getByText("Garlic groceries.pantry.inRecipes 3"));

    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    expect(pantryEntry.take()).toMatchObject({
      step: { food: garlic },
      detail: "groceries.pantry.fromYourRecipes",
    });
  });

  it("opens one step for two taps before the first step is up", () => {
    render(<PantryAddScreen />);
    fireEvent.click(screen.getByText("Garlic groceries.pantry.inRecipes 3"));
    fireEvent.click(screen.getByText("Garlic groceries.pantry.inRecipes 3"));

    expect(push).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["closes once everything is added", { left: false }, false, 1],
    ["stays open for what could not be added yet", { left: true }, false, 0],
    ["stays open with Add another on", { left: false }, true, 0],
    ["stays open where there was nothing to add", null, false, 0],
  ])("%s", (_, saved, another, closed) => {
    Object.assign(screenState, { canAdd: true, saved, draft: "tahini" });
    render(<PantryAddScreen />);
    if (another) fireEvent.click(screen.getByTestId("another"));
    add();

    expect(back).toHaveBeenCalledTimes(closed);
  });

  it("opens with a food from the Pantry's grid on its list", () => {
    pantryAddStart.request({ food: garlic, step: false });
    render(<PantryAddScreen />);

    expect(screenState.first).toEqual(garlic);
    expect(transition.end).toBeNull();
  });

  it("opens a food's step from the Pantry's grid once the sheet is up, not before", () => {
    pantryAddStart.request({ food: garlic, step: true });
    render(<PantryAddScreen />);

    expect(screenState.first).toBeNull();
    expect(push).not.toHaveBeenCalled();
    transition.end?.();
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
  });

  it("shows rows to come while the catalogue answers", () => {
    screenState.draft = "oil";
    render(<PantryAddScreen />);

    expect(screen.queryByText("searching")).not.toBeNull();
  });
});
