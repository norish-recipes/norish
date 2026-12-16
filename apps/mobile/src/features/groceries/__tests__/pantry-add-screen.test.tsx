// @vitest-environment jsdom
/** The Add sheet through its real tiles, list and hook: only native pieces are drawn as plain DOM. */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pantryAddStart, pantryEntry } from "../utils/pantry-add-requests";

type Props = {
  children?: React.ReactNode;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityActions?: { name: string; label: string }[];
  onAccessibilityAction?: (event: { nativeEvent: { actionName: string } }) => void;
  onPress?: () => void;
};

const state = vi.hoisted(() => ({
  household: "a",
  isRead: true,
  items: [] as unknown[],
  suggestions: [] as unknown[],
  matches: [] as unknown[],
}));
const addPantryIngredient = vi.hoisted(() => vi.fn(async () => "e1"));
const push = vi.hoisted(() => vi.fn());
const back = vi.hoisted(() => vi.fn());
const transition = vi.hoisted(() => ({ end: null as (() => void) | null }));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  // A View with accessibility actions draws each as a button, as VoiceOver offers them.
  const View = ({
    children,
    testID,
    accessibilityLabel,
    accessibilityActions,
    onAccessibilityAction,
  }: Props) =>
    createElement(
      "div",
      { "data-testid": testID, "aria-label": accessibilityLabel },
      children,
      accessibilityActions?.map(({ name, label }) =>
        createElement(
          "button",
          {
            key: name,
            type: "button",
            "data-action": name,
            onClick: () => onAccessibilityAction?.({ nativeEvent: { actionName: name } }),
          },
          label
        )
      )
    );

  return {
    View,
    Text: ({ children }: Props) => createElement("span", null, children),
    Pressable: ({ children, testID, accessibilityLabel, onPress }: Props) =>
      createElement(
        "button",
        {
          type: "button",
          "data-testid": testID,
          "aria-label": accessibilityLabel,
          onClick: onPress,
        },
        children
      ),
  };
});
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: Props) => children },
}));
vi.mock("@/lib/motion/layout", () => ({ SPRING_FADE_IN: {}, SPRING_FADE_OUT: {} }));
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
vi.mock("@/hooks/use-focus-on-mount", () => ({ useFocusOnMount: () => ({ current: null }) }));
vi.mock("@/hooks/use-large-text", () => ({ useLargeText: () => false }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "#000" }));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "#000" }));
vi.mock("@/components/on-sheet", () => ({ useOnSheet: () => true }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/slice-row", () => ({ SliceHairline: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: Props) => children,
}));
vi.mock("@/components/icon-button", () => ({
  IconButton: ({ label, testID, onPress }: Props & { label: string }) => (
    <button aria-label={label} data-testid={testID} type="button" onClick={onPress} />
  ),
}));
// The row's long-press menu: its button opens the row, each item is a button of its own.
vi.mock("@/components/native-menu", () => ({
  NativeMenu: ({
    children,
    items,
    onPress,
  }: Props & { items: { key: string; label: string; onPress: () => void }[] }) => (
    <div>
      <button type="button" onClick={onPress}>
        {children}
      </button>
      {items.map((item) => (
        <button key={item.key} data-menu={item.key} type="button" onClick={item.onPress}>
          {item.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/components/card", () => ({
  Card: ({ children }: Props) => <div>{children}</div>,
  CardRow: ({ children }: Props) => <div>{children}</div>,
}));
vi.mock("@/components/section-label", () => ({
  SectionLabel: ({ children }: Props) => <h2>{children}</h2>,
}));
vi.mock("@/components/switch", () => ({
  Switch: ({ onSelectedChange }: { onSelectedChange: (on: boolean) => void }) => (
    <button data-testid="another" type="button" onClick={() => onSelectedChange(true)} />
  ),
}));
vi.mock("@/components/sheet", () => ({
  Sheet: ({
    children,
    confirm,
  }: Props & { confirm: { onPress: () => void; disabled: boolean } }) => (
    <div>
      <button data-testid="add" disabled={confirm.disabled} type="button" onClick={confirm.onPress}>
        Add
      </button>
      {children}
    </div>
  ),
  SheetScrollView: ({ children }: Props) => <div>{children}</div>,
}));
vi.mock("@/components/sheet-search-field", () => ({
  SheetSearchField: ({ value, onChange }: { value: string; onChange?: (v: string) => void }) => (
    <input
      data-testid="field"
      disabled={!onChange}
      value={value}
      onChange={(event) => onChange?.(event.target.value)}
    />
  ),
}));
vi.mock("../components/stock-fields", () => ({ StockFields: () => <div>stock-fields</div> }));
// Only what the Add sheet draws of the Pantry's own rows: ShowMore and the skeleton.
vi.mock("heroui-native", () => ({ Skeleton: () => null, useThemeColor: () => ["#000"] }));
vi.mock("@/components/empty-card", () => ({ EmptyCard: () => null }));
vi.mock("@/components/fold-columns", () => ({ FoldColumns: () => null }));
vi.mock("@/lib/window-layout", () => ({ useWindowLayout: () => ({ unfolded: false }) }));
vi.mock("../components/groceries-states", () => ({ SkeletonCard: () => <div>searching</div> }));
vi.mock("../components/pantry-card", () => ({ PantryCard: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useUnitFormatter: () => ({
    formatSpacedAmountUnit: (amount: number | null, unit: string | null) =>
      [amount, unit].filter((part) => part !== null).join(" "),
  }),
}));
vi.mock("../../../../../../packages/shared-react/src/ingredients/use-pantry-catalogue", () => ({
  usePantryCatalogue: (typed: string) => ({
    matches: typed === "" ? [] : state.matches,
    loading: false,
  }),
}));
vi.mock("@norish/shared-react/ingredients", async () => ({
  useIngredientIcons: () => undefined,
  // @boundaries-ignore the barrel is mocked here, so the real offers come by path
  ...(await import("../../../../../../packages/shared-react/src/ingredients/pantry-offers")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/ingredients/use-pantry-offers")),
}));
// The real hooks by path, with what reaches the server or the household stubbed.
// The app's config and the hooks' own "../config" are one module.
vi.mock("../../../../../../packages/shared-react/src/config", async () => {
  const { BASE_SPELLING_RULES } = await import("@norish/shared/lib/spelling-keys");

  return { useSpellingRules: () => BASE_SPELLING_RULES, useUnitsQuery: () => ({ units: {} }) };
});
vi.mock("../../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-15",
}));
vi.mock("../../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => null,
}));
vi.mock("../../../../../../packages/shared-react/src/trpc", () => ({ useTRPCClient: () => ({}) }));
vi.mock("../../../../../../packages/shared-react/src/offline/optimistic-updates", () => ({
  markHousehold: () => ({ household: state.household }),
  mayRestore: (_: unknown, mark?: { household: string }) => mark?.household === state.household,
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel is mocked here, so the real hooks come by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-add-screen")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-stock-text")),
  usePantryQuery: () => ({ items: state.items, isRead: state.isRead }),
  usePantrySuggestions: () => ({ suggestions: state.suggestions }),
}));

const { PantryAddScreen } = await import("../screens/pantry-add-screen");

const suggestion = (name: string) => ({
  ingredientId: `i-${name}`,
  name,
  localeNames: {},
  recipeCount: 2,
});
const kept = {
  id: "p1",
  userId: "u",
  ingredientId: "i-egg",
  name: "eggs",
  amount: 6,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
};
const tile = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`addFoodWith ${name}`) });
const plus = (name: string) =>
  screen.getByRole("button", { name: `groceries.pantry.addFood ${name}` });
const type = (text: string) =>
  fireEvent.change(screen.getByTestId("field"), { target: { value: text } });
const tileNames = () =>
  screen
    .queryAllByRole("button", { name: /addFoodWith/ })
    .map((button) => /addFoodWith ([^,]*)/.exec(button.getAttribute("aria-label")!)![1]);

describe("Add to pantry", () => {
  beforeEach(() => {
    Object.assign(state, {
      household: "a",
      isRead: true,
      items: [],
      suggestions: ["garlic", "a", "b", "c", "d", "e", "f"].map(suggestion),
      matches: [],
    });
    pantryAddStart.take();
    pantryEntry.take();
    vi.clearAllMocks();
  });

  it("offers nothing, and takes no typing, until the Pantry is read", () => {
    state.isRead = false;
    render(<PantryAddScreen />);

    expect(tileNames()).toEqual([]);
    expect(screen.queryByText("groceries.pantry.fromYourRecipes")).toBeNull();
    expect(screen.getByTestId("field")).toHaveProperty("disabled", true);
  });

  it("shows the first six suggestions; Show more the rest, which typing folds back", () => {
    render(<PantryAddScreen />);
    expect(tileNames()).toEqual(["garlic", "a", "b", "c", "d", "e"]);

    fireEvent.click(screen.getByTestId("pantry-show-more"));
    expect(tileNames()).toHaveLength(7);
    expect(screen.queryByTestId("pantry-show-more")).toBeNull();

    type("x");
    type("");
    expect(tileNames()).toHaveLength(6);
    expect(screen.queryByTestId("pantry-show-more")).not.toBeNull();
  });

  it("puts kept foods of a typed name before the catalogue's matches", () => {
    Object.assign(state, {
      items: [kept],
      matches: [{ id: "i-egg-white", name: "egg white", localeNames: {} }],
    });
    render(<PantryAddScreen />);
    type("egg");

    expect(tileNames()).toEqual(["eggs", "egg white"]);
    expect(tile("eggs").getAttribute("aria-label")).toContain("6");
    expect(tile("egg white").getAttribute("aria-label")).toContain("fromCatalogue");
  });

  it("puts a tile's food on the list from its +; the check takes it off again", () => {
    render(<PantryAddScreen />);
    fireEvent.click(plus("garlic"));

    expect(screen.getByTestId("pantry-to-add-row")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "groceries.pantry.dontAdd garlic" }));
    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
  });

  it("words a list row's label and chip, and removes it by long press or VoiceOver", () => {
    render(<PantryAddScreen />);
    fireEvent.click(plus("garlic"));
    fireEvent.click(plus("a"));
    const [garlic, a] = screen.getAllByTestId("pantry-to-add-row");

    expect(garlic!.getAttribute("aria-label")).toBe("groceries.pantry.editEntry garlic");
    expect(within(garlic!).getByText("groceries.pantry.date")).toBeTruthy();

    fireEvent.click(
      within(garlic!).getByText("common.actions.remove", { selector: "[data-menu]" })
    );
    expect(screen.getAllByTestId("pantry-to-add-row")).toEqual([a]);
    fireEvent.click(within(a!).getByText("common.actions.remove", { selector: "[data-action]" }));
    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
  });

  it("shows Add another always, at the end of the sheet", () => {
    render(<PantryAddScreen />);

    expect(screen.getByTestId("another")).toBeTruthy();
    expect(
      screen.getByTestId("pantry-show-more").compareDocumentPosition(screen.getByTestId("another"))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("opens the entry step over the sheet from a tap on a tile, once for two taps", () => {
    render(<PantryAddScreen />);
    fireEvent.click(tile("garlic"));
    fireEvent.click(tile("a"));

    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
    expect(pantryEntry.take()).toMatchObject({
      step: { food: { ingredientId: "i-garlic" } },
      detail: "groceries.pantry.fromYourRecipes",
    });
  });

  it("shows Add greyed with nothing to add, and closes once the list is added", async () => {
    render(<PantryAddScreen />);
    expect(screen.getByTestId("add")).toHaveProperty("disabled", true);

    fireEvent.click(plus("garlic"));
    await act(async () => fireEvent.click(screen.getByTestId("add")));

    expect(addPantryIngredient).toHaveBeenCalledTimes(1);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("stays open with Add another on", async () => {
    render(<PantryAddScreen />);
    fireEvent.click(screen.getByTestId("another"));
    fireEvent.click(plus("garlic"));
    await act(async () => fireEvent.click(screen.getByTestId("add")));

    expect(addPantryIngredient).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it("opens with a food from the Pantry's grid on its list", () => {
    pantryAddStart.request({
      food: { ingredientId: "i-garlic", name: "garlic" },
      step: false,
      household: "a",
    });
    render(<PantryAddScreen />);

    expect(screen.getAllByTestId("pantry-to-add-row")).toHaveLength(1);
    expect(transition.end).toBeNull();
  });

  it("opens a food's step from the Pantry's grid once the sheet is up, not before", () => {
    pantryAddStart.request({
      food: { ingredientId: "i-garlic", name: "garlic" },
      step: true,
      household: "a",
    });
    render(<PantryAddScreen />);

    expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    act(() => transition.end?.());
    expect(push).toHaveBeenCalledWith("/groceries/pantry-entry");
  });

  it.each([false, true])(
    "drops a food from the Pantry's grid asked in another household, step: %s",
    (step) => {
      pantryAddStart.request({
        food: { ingredientId: "i-garlic", name: "garlic" },
        step,
        household: "a",
      });
      state.household = "b";
      render(<PantryAddScreen />);
      act(() => transition.end?.());

      expect(screen.queryByTestId("pantry-to-add-row")).toBeNull();
      expect(push).not.toHaveBeenCalled();
    }
  );

  it("opens a food's step from the Pantry's grid in the household it was asked in", () => {
    pantryAddStart.request({
      food: { ingredientId: "i-garlic", name: "garlic" },
      step: true,
      household: "a",
    });
    render(<PantryAddScreen />);
    state.household = "b";
    act(() => transition.end?.());

    expect(pantryEntry.take()).toMatchObject({ step: { household: "a" } });
  });

  it("drops a step its sheet never took once the Add sheet goes away", () => {
    const { unmount } = render(<PantryAddScreen />);

    fireEvent.click(tile("garlic"));
    unmount();
    expect(pantryEntry.take()).toBeNull();
  });
});
