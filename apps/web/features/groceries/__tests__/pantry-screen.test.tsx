/** The Pantry page's body: never empty while loading or unreadable; its cards, search and adding. */
import type { ReactNode } from "react";
import { PantryScreen } from "@/features/groceries/pantry-screen";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render as renderUi, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useGroceriesUiStore } from "@norish/shared-react/groceries";
import { iconIds } from "@norish/shared/lib/ingredient-icon-ids";
import { pantryStock } from "@norish/shared/lib/pantry";

import "@testing-library/jest-dom";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type {
  GroceryDto,
  PantryIngredientDto,
  PantrySuggestionDto,
} from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { createTestQueryClient } from "@norish/shared-react/platform/testing";
import { useTRPC } from "@norish/shared-react/trpc";

const addPantryIngredient = vi.fn(async () => "new");
const createGroceriesFromData = vi.fn(async () => ["g-new"]);
let items: PantryIngredientDto[] = [];
let groceries: Partial<GroceryDto>[] = [];
let suggestions: PantrySuggestionDto[] = [];
// What the catalogue's search finds, whatever is typed.
let catalogue: { id: string; name: string; localeNames: object }[] = [];
let pantry = { isLoading: false, isUnavailable: false };
let viewerLocale = "en";
let offline = false;
// The icons the surface read, by Ingredient.
let icons: Record<string, string | null> = {};

vi.mock("@norish/shared-react/config", async () => {
  const { spellingRules } = await import("@norish/shared/lib/spelling-keys");
  const units = (await import("@norish/config/units.default.json")).default;

  return {
    useSpellingRules: () => spellingRules(units as UnitsMap),
    useUnitsQuery: () => ({ units }),
  };
});
// The shared hooks run for real over these mutations.
vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({ addPantryIngredient }),
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-groceries-mutations", () => ({
  useGroceriesMutations: () => ({ createGroceriesFromData, deleteGroceries: vi.fn() }),
}));
vi.mock("../../../../../packages/shared-react/src/groceries/use-groceries-query", async () => {
  const { groceriesOnTheList } = await import("@norish/shared/lib/pantry");

  return {
    // What the hook's select answers over the list these tests hold.
    useOnTheList: (kept: PantryIngredientDto[]) =>
      kept
        .filter(
          (item) =>
            groceriesOnTheList(
              groceries.map((grocery) => ({ ...grocery, isDone: grocery.isDone ?? false })),
              item
            ).length > 0
        )
        .map((item) => item.id),
  };
});
vi.mock("@norish/shared-react/groceries", async () => {
  const { uncoveredSuggestions } = await import("@norish/shared/lib/pantry");
  const { usePantryAddScreen } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-pantry-add-screen");
  const { useGroceryPhotos } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-grocery-photos");
  const { useJustRead } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-just-read");
  const { usePantryFoods } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-pantry-foods");
  const { useStockText } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-stock-text");
  const { usePantryStockText } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-pantry-stock-text");
  const { useOpenPantryFood } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-open-pantry-food");
  const { usePutOnTheList } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-put-on-the-list");

  const { useGroceriesUiStore } =
    // @boundaries-ignore the barrel is mocked here, so the real store comes by path
    await import("../../../../../packages/shared-react/src/groceries/use-groceries-ui-store");

  return {
    useStockText,
    usePantryStockText,
    usePantryMutations: () => ({ addPantryIngredient }),
    useGroceriesUiStore,
    useOpenPantryFood,
    usePantryAddScreen,
    useGroceryPhotos,
    useJustRead,
    usePantryFoods,
    usePutOnTheList,
    usePantryQuery: () => ({
      items,
      ...pantry,
      isRead: !pantry.isLoading && !pantry.isUnavailable,
    }),
    usePantrySuggestions: (kept: PantryIngredientDto[]) => ({
      suggestions: uncoveredSuggestions(kept, suggestions),
    }),
  };
});
// The Add screen's hook reads them by path.
vi.mock("../../../../../packages/shared-react/src/groceries/use-pantry-suggestions", async () => {
  const { uncoveredSuggestions } = await import("@norish/shared/lib/pantry");

  return {
    usePantrySuggestions: (kept: PantryIngredientDto[]) => ({
      suggestions: uncoveredSuggestions(kept, suggestions),
    }),
  };
});
vi.mock("../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => null,
}));
vi.mock("../../../../../packages/shared-react/src/platform", () => ({
  usePlatform: () => ({ toast: { show: vi.fn(), translate: (id: string) => id } }),
}));
vi.mock("@norish/shared-react/trpc", () => ({
  useTRPCClient: () => ({}),
  useTRPC: () => ({
    ingredients: {
      list: {
        queryOptions: () => ({
          queryKey: ["catalogue"],
          queryFn: async () => ({ items: catalogue }),
        }),
      },
      icons: {
        pathKey: () => ["icons"],
        queryOptions: (input: unknown) => ({
          queryKey: ["icons", input],
          queryFn: async () => icons,
        }),
      },
    },
  }),
}));
vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences(() => ({
    hiddenItems: [],
  }))
);
vi.mock("@norish/shared-react/offline/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/offline/react")>()),
  useConnectivity: () => ({ isOffline: offline }),
}));
// Speaking has its own tests, in the panel's.
vi.mock("@/features/groceries/hooks/use-listening", () => ({
  useListening: () => ({
    phrases: [],
    parts: [],
    plainGroups: [],
    stop: () => false,
    discard: () => {},
  }),
}));
vi.mock("@/features/groceries/hooks/use-spoken-language", () => ({
  useSpokenLanguage: () => ({ locale: "en" }),
}));
vi.mock("@/features/groceries/components/pantry/pantry-food-panel", () => ({
  PantryFoodPanel: ({
    food,
    open,
    restock,
  }: {
    food: PantryFood | null;
    open: boolean;
    restock?: boolean;
  }) =>
    open ? (
      <div data-testid="pantry-food-panel">
        {food?.entries[0]!.id} {restock ? "restock" : ""}
      </div>
    ) : null,
}));
vi.mock("@/components/Panel/Panel", () => {
  const Panel = ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null;

  Panel.Body = ({ children }: { children: ReactNode }) => <div>{children}</div>;
  Panel.Footer = ({ children }: { children: ReactNode }) => <div>{children}</div>;

  return { default: Panel, PanelPortal: ({ children }: { children: ReactNode }) => children };
});
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${Object.values(params).join(" ")}` : key,
  useLocale: () => viewerLocale,
}));
vi.mock("@heroui/react", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toast: Object.assign(vi.fn(), { close: vi.fn() }),
}));

function kept(name: string, localeNames: Record<string, string> = {}): PantryIngredientDto {
  return {
    id: `p-${name}`,
    userId: "u1",
    ingredientId: `i-${name}`,
    name,
    amount: null,
    unit: null,
    expiryDate: null,
    runOut: false,
    version: 1,
    ancestorIds: [],
    localeNames,
  };
}

/** The screen over a cache that already holds the icons, as a seeded full load does. */
function render(ui: ReactNode) {
  useGroceriesUiStore.getState().reset();
  const client = createTestQueryClient();

  // The screen's own read, keyed as useIngredientIcons keys it.
  const { queryKey } = useTRPC().ingredients.icons.queryOptions({
    ids: iconIds(items.map((item) => item.ingredientId)),
  });

  client.setQueryData(queryKey, icons);

  return renderUi(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

const cards = () =>
  screen.queryAllByRole("listitem").filter((row) => row.hasAttribute("data-pantry-ingredient"));
const rowNames = () => cards().map((row) => row.getAttribute("data-pantry-ingredient"));
const card = (name: string) =>
  cards().find((row) => row.getAttribute("data-pantry-ingredient") === name)!;

/** Add to pantry, opened from the button beside the search. */
function openAdd() {
  fireEvent.click(screen.getByTestId("add-to-pantry"));

  return screen.getByTestId("pantry-name");
}

describe("PantryScreen", () => {
  beforeEach(() => {
    viewerLocale = "en";
    offline = false;
    pantry = { isLoading: false, isUnavailable: false };
    items = [kept("salt", { nl: "zout" }), kept("olive oil", { nl: "olijfolie" })];
    groceries = [];
    suggestions = [];
    catalogue = [];
    icons = {};
  });

  it("shows each kept food's icon, and nothing for one with none", () => {
    icons = {
      "i-salt": "/ingredient-icons/0123456789abcdef0123456789abcdef.webp",
      "i-olive oil": null,
    };
    render(<PantryScreen />);

    expect(card("salt").querySelector("img")?.getAttribute("src")).toBe(icons["i-salt"]);
    expect(
      card("olive oil").querySelector("img, [data-testid=ingredient-icon-placeholder]")
    ).toBeNull();
  });

  it("shows a loading state, never an empty Pantry, while it loads", () => {
    pantry = { isLoading: true, isUnavailable: false };
    items = [];
    render(<PantryScreen />);

    expect(screen.getByTestId("pantry-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("pantry-empty")).not.toBeInTheDocument();
  });

  it("says so when the Pantry cannot be read, rather than calling it empty", () => {
    pantry = { isLoading: false, isUnavailable: true };
    items = [];
    render(<PantryScreen />);

    expect(screen.getByTestId("pantry-unavailable")).toBeInTheDocument();
    expect(screen.queryByTestId("pantry-empty")).not.toBeInTheDocument();
  });

  it("opens From your recipes on an empty Pantry, each food with its count", () => {
    items = [];
    suggestions = [{ ingredientId: "i-garlic", name: "garlic", localeNames: {}, recipeCount: 3 }];
    render(<PantryScreen />);

    expect(screen.getByTestId("pantry-empty")).toBeInTheDocument();
    expect(screen.getByText("inRecipes 3")).toBeInTheDocument();
  });

  it("opens Add to pantry with a From your recipes food on its list, adding nothing yet", async () => {
    items = [];
    suggestions = [{ ingredientId: "i-garlic", name: "garlic", localeNames: {}, recipeCount: 3 }];
    render(<PantryScreen />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "addFood garlic" }));
    });
    const dialog = within(screen.getByRole("dialog"));

    expect(dialog.getByRole("button", { name: "editEntry garlic" })).toBeInTheDocument();
    expect(addPantryIngredient).not.toHaveBeenCalled();
  });

  it("opens Add to pantry at a From your recipes food's amount step", () => {
    items = [];
    suggestions = [{ ingredientId: "i-garlic", name: "garlic", localeNames: {}, recipeCount: 3 }];
    render(<PantryScreen />);

    fireEvent.click(screen.getByRole("button", { name: "addFoodWith garlic" }));

    expect(screen.getByRole("textbox", { name: "amount" })).toBeInTheDocument();
  });

  it("adds a From your recipes food plain, on Add", async () => {
    suggestions = [{ ingredientId: "i-garlic", name: "garlic", localeNames: {}, recipeCount: 3 }];
    render(<PantryScreen />);
    openAdd();
    const dialog = within(screen.getByRole("dialog"));

    expect(dialog.getByTestId("add-pantry-ingredient")).toBeDisabled();
    await act(async () => {
      fireEvent.click(dialog.getByRole("button", { name: "addFood garlic" }));
    });
    expect(addPantryIngredient).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(dialog.getByTestId("add-pantry-ingredient"));
    });

    expect(addPantryIngredient).toHaveBeenCalledWith(
      expect.objectContaining({ ingredientId: "i-garlic" }),
      "garlic",
      pantryStock({}),
      { oneFood: true, locale: "en" }
    );
  });

  it("folds From your recipes away when the Pantry already holds something", () => {
    suggestions = [{ ingredientId: "i-garlic", name: "garlic", localeNames: {}, recipeCount: 3 }];
    render(<PantryScreen />);

    expect(screen.queryByText("inRecipes 3")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "fromYourRecipes" }));
    expect(screen.getByText("inRecipes 3")).toBeInTheDocument();
  });

  it("lists the kept foods in the reader's language, and search only narrows them", async () => {
    viewerLocale = "nl";
    render(<PantryScreen />);

    expect(rowNames()).toEqual(["olive oil", "salt"]);
    expect(card("salt")).toHaveTextContent("zout");
    const search = screen.getByTestId("pantry-search");

    fireEvent.change(search, { target: { value: "olijf" } });
    expect(rowNames()).toEqual(["olive oil"]);
    fireEvent.keyDown(search, { key: "Enter" });
    expect(addPantryIngredient).not.toHaveBeenCalled();
    fireEvent.change(search, { target: { value: "saffron" } });
    expect(screen.getByTestId("pantry-no-match")).toBeInTheDocument();
  });

  it("finds a food by an entry not synced yet, and shows it whole", () => {
    items = [
      { ...kept("oil"), amount: 1 },
      { ...kept("oil for frying"), ingredientId: "", userId: "", amount: 2 },
    ];
    render(<PantryScreen />);

    fireEvent.change(screen.getByTestId("pantry-search"), { target: { value: "frying" } });
    expect(rowNames()).toEqual(["oil"]);
    expect(card("oil")).toHaveTextContent("more 1");
  });

  it("says each card's state: run out first, then by date, then the rest", () => {
    items = [
      kept("salt"),
      { ...kept("milk"), amount: 1, expiryDate: "2999-01-02" },
      { ...kept("basil"), expiryDate: "2000-01-02" },
      { ...kept("milk"), id: "p-milk-2", amount: 2 },
      { ...kept("oil"), amount: 500, unit: "ml", runOut: true },
    ];
    render(<PantryScreen />);

    expect(rowNames()).toEqual(["oil", "basil", "milk", "salt"]);
    expect(card("oil")).toHaveTextContent("had 500ml");
    expect(card("oil")).toHaveTextContent("runOut");
    expect(card("basil")).toHaveTextContent("expired Jan 2, 2000");
    expect(card("milk")).toHaveTextContent("1× · more 1");
    expect(card("milk")).toHaveTextContent("expiresOn Jan 2, 2999");
    fireEvent.click(within(card("oil")).getByRole("button", { name: "restock, oil" }));
    expect(screen.getByTestId("pantry-food-panel")).toHaveTextContent("p-oil restock");
  });

  it("adds typed text on Enter and closes, and nothing for a kept food typed plain", async () => {
    render(<PantryScreen />);

    const added = openAdd();

    await act(async () => {
      fireEvent.change(added, { target: { value: "  Flour " } });
    });
    await act(async () => {
      fireEvent.keyDown(screen.getByTestId("pantry-name"), { key: "Enter" });
    });
    expect(addPantryIngredient).toHaveBeenCalledWith("Flour", "Flour", pantryStock({}), {
      splitCommas: true,
      locale: "en",
      catalogue: [],
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    const field = openAdd();

    expect(field).toHaveValue("");
    await act(async () => {
      fireEvent.change(field, { target: { value: "Salt" } });
    });
    expect(screen.getByTestId("add-pantry-ingredient")).toBeDisabled();
    await act(async () => {
      fireEvent.keyDown(field, { key: "Enter" });
    });
    expect(addPantryIngredient).toHaveBeenCalledTimes(1);
  });

  it("fills the fields from the text, and adds what was changed by hand", async () => {
    render(<PantryScreen />);
    const added = openAdd();

    await act(async () => {
      fireEvent.change(added, { target: { value: "2 kg flour" } });
    });
    const amount = screen.getByRole("textbox", { name: "amount" });

    expect(amount).toHaveValue("2");
    expect(screen.getByRole("textbox", { name: "unit" })).not.toHaveValue("");
    fireEvent.change(amount, { target: { value: "2,5" } });
    expect(amount).toHaveValue("2,5");
    await act(async () => {
      fireEvent.click(screen.getByTestId("add-pantry-ingredient"));
    });

    expect(addPantryIngredient).toHaveBeenCalledWith(
      "flour",
      "flour",
      expect.objectContaining({ amount: 2.5, expiryDate: null }),
      expect.anything()
    );
  });

  it("adds a text whose comma is in a found food's name as typed, shown as that food", async () => {
    items = [kept("chicken")];
    catalogue = [{ id: "i-diced", name: "chicken, diced", localeNames: {} }];
    render(<PantryScreen />);
    const field = openAdd();

    fireEvent.change(field, { target: { value: "chicken, diced" } });
    expect(await screen.findByRole("button", { name: "addFood chicken, diced" })).toBeVisible();
    expect(screen.getByTestId("add-pantry-ingredient")).toBeEnabled();
    fireEvent.keyDown(field, { key: "Enter" });

    expect(addPantryIngredient).toHaveBeenCalledWith(
      "chicken, diced",
      "chicken, diced",
      pantryStock({}),
      { splitCommas: true, locale: "en", catalogue }
    );
  });
  it("puts a kept food on the list, and marks one whose grocery is still to buy", () => {
    groceries = [{ id: "g1", name: "salt", ingredientId: "i-salt", isDone: false }];
    render(<PantryScreen />);

    expect(screen.getAllByTestId("on-the-list")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "putOnTheList, olive oil" }));
    expect(createGroceriesFromData).toHaveBeenCalledWith(
      [{ name: "olive oil", amount: null, unit: null }],
      { afterPantry: true }
    );
  });

  it("opens a kept food's pantry panel", () => {
    render(<PantryScreen />);
    fireEvent.click(screen.getByRole("button", { name: "salt" }));

    expect(screen.getByTestId("pantry-food-panel")).toHaveTextContent("p-salt");
  });

  it("opens a food added offline, which stays open as it syncs", () => {
    offline = true;
    items = [{ ...kept("honey"), userId: "", ingredientId: "" }];
    const { rerender } = render(<PantryScreen />);

    fireEvent.click(screen.getByRole("button", { name: "honey" }));
    expect(screen.getByTestId("pantry-food-panel")).toHaveTextContent("p-honey");

    items = [kept("honey")];
    rerender(<PantryScreen />);
    expect(screen.getByTestId("pantry-food-panel")).toHaveTextContent("p-honey");
  });

  it("keeps an open food open while any entry of it is left, whatever took its entry's place", () => {
    items = [{ ...kept("honey"), userId: "", ingredientId: "" }];
    const { rerender } = render(<PantryScreen />);
    const panel = () => screen.queryByTestId("pantry-food-panel");

    fireEvent.click(screen.getByRole("button", { name: "honey" }));
    // Synced, then used up and restocked by a housemate; each under an entry of its own.
    for (const id of ["p-synced", "p-restocked"]) {
      items = [{ ...kept("honey"), id }, kept("salt")];
      rerender(<PantryScreen />);
      expect(panel()).toHaveTextContent(id);
    }

    items = [kept("salt")];
    rerender(<PantryScreen />);
    expect(panel()).not.toBeInTheDocument();
  });

  it("opens no unsynced text of several foods until the server has made each its own", () => {
    const list = { ...kept("bread and milk"), id: "p-bread", userId: "", ingredientId: "" };

    items = [list];
    const { rerender } = render(<PantryScreen />);

    expect(card("bread and milk")).toHaveTextContent("bread and milk");
    expect(screen.queryByRole("button", { name: "bread and milk" })).not.toBeInTheDocument();

    // Answered with the first food's id, it still stands for both until they are read.
    items = [{ ...list, userId: "u1" }];
    rerender(<PantryScreen />);
    expect(screen.queryByRole("button", { name: "bread and milk" })).not.toBeInTheDocument();

    items = [kept("bread"), kept("milk")];
    rerender(<PantryScreen />);
    fireEvent.click(screen.getByRole("button", { name: "milk" }));
    expect(screen.getByTestId("pantry-food-panel")).toHaveTextContent("p-milk");
  });

  it("keeps an unsynced text of several foods apart from a food it reads like", () => {
    const list = { ...kept("coconut & milk"), id: "p-list", userId: "", ingredientId: "" };

    items = [kept("coconut milk"), list];
    render(<PantryScreen />);

    expect(cards()).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "coconut & milk" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "coconut milk" })).toBeInTheDocument();
  });

  it("closes the panel when a housemate removes the open food", () => {
    items = [kept("salt")];
    const { rerender } = render(<PantryScreen />);

    fireEvent.click(screen.getByRole("button", { name: "salt" }));
    expect(screen.getByTestId("pantry-food-panel")).toBeInTheDocument();

    items = [];
    rerender(<PantryScreen />);
    expect(screen.queryByTestId("pantry-food-panel")).not.toBeInTheDocument();
  });
});
