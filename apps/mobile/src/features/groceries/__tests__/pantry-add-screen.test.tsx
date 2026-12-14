// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pantry = vi.hoisted(() => ({
  items: [] as object[],
  isRead: true,
}));
const window = vi.hoisted(() => ({ fontScale: 1 }));
const kept = vi.hoisted(() => [] as unknown[]);
const keptPlain = vi.hoisted(() => [] as unknown[]);
const OLIVE_OIL = vi.hoisted(() => ({ id: "i-olive-oil", name: "Olive oil", localeNames: {} }));
const catalogue = vi.hoisted(() => ({ loading: false, found: [OLIVE_OIL] }));
const suggestions = vi.hoisted(() => [
  { ingredientId: "i-garlic", name: "Garlic", localeNames: {}, recipeCount: 3 },
]);

vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);

vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => undefined }));
vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    useWindowDimensions: () => window,
    Text: ({
      children,
      testID,
      numberOfLines,
    }: {
      children?: React.ReactNode;
      testID?: string;
      numberOfLines?: number;
    }) => createElement("span", { "data-testid": testID, "data-lines": numberOfLines }, children),
    View: ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
      createElement("div", { "data-testid": testID }, children),
    Pressable: ({
      children,
      testID,
      onPress,
    }: {
      children?: React.ReactNode;
      testID?: string;
      onPress?: () => void;
    }) => createElement("button", { "data-testid": testID, onClick: onPress }, children),
  };
});
const back = vi.hoisted(() => vi.fn());

vi.mock("expo-router", () => ({ useRouter: () => ({ back }) }));
vi.mock("../components/stock-fields", () => ({ StockFields: () => <div>stock-fields</div> }));
vi.mock("@/components/card", () => ({
  Card: ({ children }: { children: React.ReactNode }) => children,
  CardRow: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/switch", () => ({
  Switch: ({
    testID,
    isSelected,
    onSelectedChange,
  }: {
    testID: string;
    isSelected: boolean;
    onSelectedChange: (on: boolean) => void;
  }) => <button data-testid={testID} type="button" onClick={() => onSelectedChange(!isSelected)} />,
}));
vi.mock("@/components/sheet", async () => {
  const { createElement } = await import("react");

  return {
    Sheet: ({
      children,
      confirm,
    }: {
      children: React.ReactNode;
      confirm?: { onPress: () => void; disabled?: boolean };
    }) =>
      createElement(
        "div",
        null,
        confirm
          ? createElement("button", {
              "data-testid": "pantry-add-confirm",
              disabled: confirm.disabled,
              onClick: confirm.onPress,
            })
          : null,
        children
      ),
    SheetList: ({
      data,
      renderItem,
      ListEmptyComponent,
      ListHeaderComponent,
      ListFooterComponent,
    }: {
      data: unknown[];
      renderItem: (info: { item: unknown }) => React.ReactNode;
      ListEmptyComponent: React.ReactNode;
      ListHeaderComponent: React.ReactNode;
      ListFooterComponent: React.ReactNode;
    }) =>
      createElement(
        "div",
        null,
        ListHeaderComponent,
        data.length === 0 ? ListEmptyComponent : data.map((item) => renderItem({ item })),
        ListFooterComponent
      ),
  };
});
vi.mock("@/components/sheet-search-field", async () => {
  const { createElement } = await import("react");

  return {
    SheetSearchField: ({
      value,
      onChange,
      onSubmit,
    }: {
      value: string;
      onChange?: (v: string) => void;
      onSubmit: () => void;
    }) =>
      createElement("input", {
        "data-testid": "pantry-add-field",
        disabled: !onChange,
        value,
        onChange: (event: { target: { value: string } }) => onChange?.(event.target.value),
        onKeyDown: (event: { key: string }) => event.key === "Enter" && onSubmit(),
      }),
  };
});
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children: React.ReactNode }) => children },
}));
vi.mock("@/lib/motion/layout", () => ({ SPRING_FADE_IN: {}, SPRING_FADE_OUT: {} }));
vi.mock("@/hooks/use-focus-on-mount", () => ({ useFocusOnMount: () => ({ current: null }) }));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "#000" }));
vi.mock("@/lib/haptics", () => ({ successNotification: () => {} }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("heroui-native", () => ({
  Skeleton: () => null,
  useThemeColor: () => ["#000", "#000"],
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@/components/card-slice", () => ({
  CardSlice: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@norish/shared-react/config", async () => {
  const { spellingRules } = await import("@norish/shared/lib/spelling-keys");

  return {
    useSpellingRules: () => spellingRules({}),
    useUnitsQuery: () => ({ units: {} }),
  };
});
vi.mock("@norish/shared-react/ingredients", () => ({
  useIngredientIcons: () => undefined,
  // The last answer's foods stay while the next is read.
  usePantryCatalogue: (typed: string) => ({
    matches: typed === "" || catalogue.loading ? [] : catalogue.found,
    loading: catalogue.loading,
  }),
}));
vi.mock("../../../../../../packages/shared-react/src/reader/use-today", () => ({
  useToday: () => "2026-12-13",
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient: vi.fn() }),
}));
vi.mock("@norish/shared-react/groceries", async () => {
  const { usePantryField } =
    // @boundaries-ignore the barrel is mocked here, so the real hook comes by path
    await import("../../../../../../packages/shared-react/src/groceries/use-pantry-field");

  return {
    usePantryField: (...args: Parameters<typeof usePantryField>) => ({
      ...usePantryField(...args),
      keep: (food: unknown) => {
        kept.push(food);

        return true;
      },
      keepPlain: (food: unknown) => keptPlain.push(food),
    }),
    usePantryQuery: () => pantry,
    usePantrySuggestions: () => ({ suggestions }),
  };
});

const { PantryAddScreen } = await import("../screens/pantry-add-screen");

describe("Add to pantry's From your recipes", () => {
  beforeEach(() => {
    pantry.isRead = true;
    kept.length = 0;
    keptPlain.length = 0;
    catalogue.loading = false;
    catalogue.found = [OLIVE_OIL];
    pantry.items = [];
    window.fontScale = 1;
    suggestions.splice(1);
  });

  it("shows the suggestions with their header and recipe count while the field is empty", () => {
    render(<PantryAddScreen />);

    expect(screen.queryByText("groceries.pantry.fromYourRecipes")).not.toBeNull();
    expect(screen.queryByText("Garlic")).not.toBeNull();
    expect(screen.queryByText("groceries.pantry.inRecipes 3")).not.toBeNull();
  });

  it("holds a food's name to one line, except at an accessibility text size", () => {
    const { unmount } = render(<PantryAddScreen />);

    expect(screen.getByText("Garlic").dataset.lines).toBe("1");
    unmount();

    window.fontScale = 1.5;
    render(<PantryAddScreen />);
    expect(screen.getByText("Garlic").dataset.lines).toBeUndefined();
  });

  it("keeps a suggested food plain on a tap", () => {
    render(<PantryAddScreen />);
    fireEvent.click(screen.getByTestId("pantry-match-i-garlic"));

    expect(keptPlain).toEqual([{ ingredientId: "i-garlic", name: "Garlic", localeNames: {} }]);
    expect(kept).toEqual([]);
  });

  it("replaces the suggestions with the matches once something is typed", () => {
    render(<PantryAddScreen />);
    fireEvent.change(screen.getByTestId("pantry-add-field"), { target: { value: "oil" } });

    expect(screen.queryByText("Garlic")).toBeNull();
    expect(screen.queryByText("groceries.pantry.fromYourRecipes")).toBeNull();
    expect(screen.queryByText("Olive oil")).not.toBeNull();
  });

  it("keeps a found food with what the text says", () => {
    render(<PantryAddScreen />);
    fireEvent.change(screen.getByTestId("pantry-add-field"), { target: { value: "oil" } });
    fireEvent.click(screen.getByTestId("pantry-match-i-olive-oil"));

    expect(kept).toEqual([{ ingredientId: "i-olive-oil", name: "Olive oil", localeNames: {} }]);
    expect(keptPlain).toEqual([]);
  });

  it("suggests nothing until the Pantry is read", () => {
    pantry.isRead = false;
    render(<PantryAddScreen />);

    expect(screen.queryByText("Garlic")).toBeNull();
    expect(screen.queryByText("groceries.pantry.fromYourRecipes")).toBeNull();
  });

  it("folds the suggestions back to six once the field is cleared after Show more", () => {
    suggestions.push(
      ...["Basil", "Carrot", "Dill", "Egg", "Fennel", "Honey", "Leek"].map((name) => ({
        ingredientId: `i-${name.toLowerCase()}`,
        name,
        localeNames: {},
        recipeCount: 1,
      }))
    );
    render(<PantryAddScreen />);
    fireEvent.click(screen.getByTestId("pantry-show-more"));
    expect(screen.queryByText("Leek")).not.toBeNull();

    const field = screen.getByTestId("pantry-add-field");

    fireEvent.change(field, { target: { value: "oil" } });
    fireEvent.change(field, { target: { value: "" } });

    expect(screen.queryByText("Fennel")).not.toBeNull();
    expect(screen.queryByText("Honey")).toBeNull();
    expect(screen.queryByTestId("pantry-show-more")).not.toBeNull();
  });

  it("shows rows to come while the catalogue answers", () => {
    catalogue.loading = true;
    render(<PantryAddScreen />);
    fireEvent.change(screen.getByTestId("pantry-add-field"), { target: { value: "oil" } });

    expect(screen.queryByTestId("pantry-add-searching")).not.toBeNull();
  });
});

describe("Add to pantry's Add", () => {
  const type = (value: string) =>
    fireEvent.change(screen.getByTestId("pantry-add-field"), { target: { value } });

  beforeEach(() => {
    kept.length = 0;
    back.mockClear();
    catalogue.loading = false;
    catalogue.found = [];
    pantry.items = [
      {
        id: "p1",
        ingredientId: "i-chicken",
        name: "chicken",
        localeNames: {},
        amount: null,
        expiryDate: null,
        runOut: false,
      },
    ];
  });

  it("has no Add or stock fields while the field is blank", () => {
    render(<PantryAddScreen />);

    expect(screen.queryByTestId("pantry-add-confirm")).toBeNull();
    expect(screen.queryByText("stock-fields")).toBeNull();
  });

  it("sends the text as typed and closes the sheet", () => {
    render(<PantryAddScreen />);
    type("2 bread, milk");
    fireEvent.click(screen.getByTestId("pantry-add-confirm"));

    expect(kept).toEqual(["bread, milk"]);
    expect(back).toHaveBeenCalledOnce();
  });

  it("stays open for the next one with Add another on, submitting from the keyboard too", () => {
    render(<PantryAddScreen />);
    type("tahini");
    fireEvent.click(screen.getByTestId("pantry-add-another"));
    fireEvent.keyDown(screen.getByTestId("pantry-add-field"), { key: "Enter" });

    expect(kept).toEqual(["tahini"]);
    expect(back).not.toHaveBeenCalled();
  });

  it("says a food is already kept and adds it again only with a stock of its own", () => {
    render(<PantryAddScreen />);
    type("chicken");

    expect(screen.queryByText("groceries.pantry.alreadyKept")).not.toBeNull();
    expect(screen.getByTestId("pantry-add-confirm").hasAttribute("disabled")).toBe(true);
    fireEvent.keyDown(screen.getByTestId("pantry-add-field"), { key: "Enter" });
    expect(kept).toEqual([]);

    type("6 chicken");
    expect(screen.getByTestId("pantry-add-confirm").hasAttribute("disabled")).toBe(false);
  });
});
