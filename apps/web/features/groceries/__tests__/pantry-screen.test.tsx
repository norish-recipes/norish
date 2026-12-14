/**
 * The Pantry page's body, for what the browser cannot reach cheaply: a
 * Pantry still loading or unreadable is never shown as empty, an empty one
 * opens "From your recipes", and the one field narrows, adds and refuses.
 */
import type { ReactNode } from "react";
import { PantryScreen } from "@/features/groceries/pantry-screen";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render as renderUi, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { iconIds } from "@norish/shared/lib/ingredient-icon-ids";
import { pantryStock } from "@norish/shared/lib/pantry";

import "@testing-library/jest-dom";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type {
  GroceryDto,
  PantryIngredientDto,
  PantrySuggestionDto,
} from "@norish/shared/contracts";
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
vi.mock("@norish/shared-react/groceries", async () => {
  const { groceriesOnTheList, uncoveredSuggestions } = await import("@norish/shared/lib/pantry");
  const { usePantryField } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-pantry-field");
  const { usePutOnTheList } =
    // @boundaries-ignore the hooks the barrel hides, which this file mocks by path
    await import("../../../../../packages/shared-react/src/groceries/use-put-on-the-list");

  const { isUnsyncedPantryItem } =
    // @boundaries-ignore the barrel is mocked here, so the real helper comes by path
    await import("../../../../../packages/shared-react/src/groceries/pantry-merge");

  return {
    isUnsyncedPantryItem,
    usePantryField,
    usePutOnTheList,
    usePantryQuery: () => ({ items, ...pantry }),
    usePantrySuggestions: (kept: PantryIngredientDto[]) => ({
      suggestions: uncoveredSuggestions(kept, suggestions),
    }),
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
vi.mock("../../../../../packages/shared-react/src/platform", () => ({
  usePlatform: () => ({ toast: { show: vi.fn(), translate: (id: string) => id } }),
}));
vi.mock("@norish/shared-react/trpc", () => ({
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
vi.mock("@/features/groceries/components/pantry/pantry-food-panel", () => ({
  PantryFoodPanel: ({ item, open }: { item: PantryIngredientDto | null; open: boolean }) =>
    open ? <div data-testid="pantry-food-panel">{item?.id}</div> : null,
}));
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${Object.values(params).join(" ")}` : key,
  useLocale: () => viewerLocale,
}));
vi.mock("@/components/shared/action-button", () => ({
  IconActionButton: ({ label, onPress }: { label: string; onPress: () => void }) => (
    <button aria-label={label} type="button" onClick={onPress} />
  ),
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

const rowNames = () =>
  screen.queryAllByRole("listitem").map((row) => row.getAttribute("data-pantry-ingredient"));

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

    const row = (name: string) =>
      screen
        .getAllByRole("listitem")
        .find((it) => it.getAttribute("data-pantry-ingredient") === name)!;

    expect(row("salt").querySelector("img")?.getAttribute("src")).toBe(icons["i-salt"]);
    expect(
      row("olive oil").querySelector("img, [data-testid=ingredient-icon-placeholder]")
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
    fireEvent.click(screen.getByRole("button", { name: "addFood garlic" }));
    expect(addPantryIngredient).toHaveBeenCalledWith(
      expect.objectContaining({ ingredientId: "i-garlic", name: "garlic" }),
      "garlic",
      pantryStock({}),
      { splitCommas: true, locale: "en" }
    );
  });

  it("adds a From your recipes food plain, whatever the field says of an entry", async () => {
    suggestions = [{ ingredientId: "i-garlic", name: "garlic", localeNames: {}, recipeCount: 3 }];
    render(<PantryScreen />);
    fireEvent.change(screen.getByTestId("pantry-name"), {
      target: { value: "2 flour 18-12-2026" },
    });
    // Folded, since the Pantry already holds something.
    fireEvent.click(screen.getByRole("button", { name: "fromYourRecipes" }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "addFood garlic" }));
    });

    expect(addPantryIngredient).toHaveBeenCalledWith(
      expect.objectContaining({ ingredientId: "i-garlic" }),
      "garlic",
      pantryStock({}),
      { splitCommas: true, locale: "en" }
    );
    expect(screen.getByTestId("pantry-name")).toHaveValue("");
  });

  it("folds From your recipes away when the Pantry already holds something", () => {
    suggestions = [{ ingredientId: "i-garlic", name: "garlic", localeNames: {}, recipeCount: 3 }];
    render(<PantryScreen />);

    expect(screen.queryByText("inRecipes 3")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "fromYourRecipes" }));
    expect(screen.getByText("inRecipes 3")).toBeInTheDocument();
  });

  it("lists the kept foods in the reader's language and narrows them by any name", async () => {
    viewerLocale = "nl";
    render(<PantryScreen />);

    expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual([
      "olijfolie",
      "zout",
    ]);
    await act(async () => {
      fireEvent.change(screen.getByTestId("pantry-name"), { target: { value: "olijf" } });
    });
    expect(rowNames()).toEqual(["olive oil"]);
  });

  it("adds typed text on Enter, clears the field, and adds nothing for a food already kept", async () => {
    render(<PantryScreen />);
    const field = screen.getByTestId("pantry-name");

    await act(async () => {
      fireEvent.change(field, { target: { value: "  Flour " } });
    });
    await act(async () => {
      fireEvent.keyDown(field, { key: "Enter" });
    });
    expect(addPantryIngredient).toHaveBeenCalledWith("Flour", "Flour", pantryStock({}), {
      splitCommas: true,
      locale: "en",
      catalogue: [],
    });
    expect(field).toHaveValue("");

    await act(async () => {
      fireEvent.change(field, { target: { value: "Zout" } });
    });
    // The kept food is what the field narrows to; no error, and no second add.
    expect(rowNames()).toEqual(["salt"]);
    await act(async () => {
      fireEvent.keyDown(field, { key: "Enter" });
    });
    expect(addPantryIngredient).toHaveBeenCalledTimes(1);
  });

  it("adds a text whose comma is in a found food's name as typed, shown as that food", async () => {
    items = [kept("chicken")];
    catalogue = [{ id: "i-diced", name: "chicken, diced", localeNames: {} }];
    render(<PantryScreen />);
    const field = screen.getByTestId("pantry-name");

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
    fireEvent.click(screen.getByRole("button", { name: "putOnTheList" }));
    expect(createGroceriesFromData).toHaveBeenCalledWith([
      { name: "olive oil", amount: null, unit: null },
    ]);
  });

  it("opens a kept food's pantry panel", () => {
    render(<PantryScreen />);
    fireEvent.click(screen.getByRole("button", { name: "salt" }));

    expect(screen.getByTestId("pantry-food-panel")).toHaveTextContent("p-salt");
  });

  it("offline, opens a kept food from the cache; a food not yet synced opens nothing", () => {
    offline = true;
    // A queued add of a picked food has its Ingredient at once; only the member is unknown.
    items = [kept("salt"), { ...kept("honey"), userId: "" }];
    render(<PantryScreen />);

    expect(screen.queryByTestId("pantry-offline-details")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "salt" }));
    expect(screen.getByTestId("pantry-food-panel")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "honey" })).not.toBeInTheDocument();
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
