// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Options = {
  unstable_headerRightItems?: () => unknown[];
  scrollEdgeEffects?: { top?: string };
};

const held = vi.hoisted(() => ({
  state: "not-found" as string,
  recipe: null as { id: string } | null,
  options: [] as Options[],
  canUse: true,
}));

vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: ({ action }: { action: { labelId: string } }) => <p>{action.labelId}</p>,
  useTimerBarItems: () => [],
}));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("react-native-screens/experimental", () => ({
  ScrollViewMarker: ({
    children,
    scrollEdgeEffects,
  }: {
    children?: ReactNode;
    scrollEdgeEffects?: object;
  }) => (
    <div data-edges={JSON.stringify(scrollEdgeEffects)} data-testid="marker">
      {children}
    </div>
  ),
}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("../components/pinned-pane", () => ({
  PinnedPane: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../components/ingredients-section", () => ({ IngredientsSection: () => null }));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  ScrollView: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("expo-router", () => ({
  Stack: { Screen: ({ options }: { options: Options }) => (held.options.push(options), null) },
  useLocalSearchParams: () => ({ id: "recipe-1" }),
  useRouter: () => ({ back: vi.fn() }),
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null, useThemeColor: (n: string[]) => n }));
vi.mock("@/components/empty-card", () => ({ EmptyCard: () => null }));
vi.mock("@/hooks/use-resolved-color-scheme", () => ({ useResolvedColorScheme: () => "light" }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/tab-bar-placement", () => ({ tabListBottomInset: () => 0 }));
vi.mock("expo-router/react-navigation", () => ({ useHeaderHeight: () => 0 }));
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: (key: string) => [key === "hiddenItems" ? [] : "theme"],
  useHiddenItemVisibility: () => ({ showFavorites: true }),
  useRights: () => ({ of: () => ({ canUse: held.canUse, sharedFrom: null }) }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  LoadedPageRecipe: ({ children }: { children?: ReactNode }) => children,
  useAutoConversion: () => {},
  useStartServings: () => {},
  useFavoritesMutation: () => ({ toggleFavorite: vi.fn() }),
  useLoadedPageRecipe: () => ({ id: "recipe-1", recipeIngredients: [], dishColor: null }),
  useRecipeQuery: () => ({ recipe: held.recipe, state: held.state, retry: vi.fn() }),
  usePageAbilities: () => ({ link: null, timers: true, conversion: true, icons: null }),
}));
vi.mock("../hooks/use-recipe-menu", () => ({ useRecipeHeaderItems: () => ["favourite", "menu"] }));
vi.mock("../components/recipe-not-found", () => ({ RecipeNotFound: () => null }));
vi.mock("../components/ingredient-icon-prefetch", () => ({ PrefetchIngredientIcons: () => null }));
vi.mock("../components/recipe-tabs", () => ({ RecipeTabs: () => null }));
vi.mock("../components/recipe-header", () => ({ RecipeHeader: () => null }));
vi.mock("../components/recipe-hero", () => ({
  HERO_OVERLAP: 0,
  heroPhoto: () => ({ full: 0, overlap: 0, least: 0 }),
  RecipeHero: () => null,
}));
vi.mock("../components/tint", () => ({
  TintContext: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../utils/dish-tint", () => ({ dishTint: () => null }));

const { RecipeScreen } = await import("../screens/recipe-screen");

const rightItems = () =>
  held.options
    .filter((each) => each.unstable_headerRightItems)
    .at(-1)
    ?.unstable_headerRightItems?.();

describe("RecipeScreen's header", () => {
  beforeEach(() => {
    held.options = [];
    held.canUse = true;
  });

  it("offers the recipe's actions on a shown recipe", () => {
    held.state = "ready";
    held.recipe = { id: "recipe-1" };
    render(<RecipeScreen />);
    expect(rightItems()).toEqual(["favourite", "menu"]);
    expect(screen.queryByText("recipes.detail.cook")).not.toBeNull();
  });

  it("clears the actions a recipe left behind once it is not found", () => {
    held.state = "ready";
    held.recipe = { id: "recipe-1" };
    const page = render(<RecipeScreen />);

    held.state = "not-found";
    held.recipe = null;
    page.rerender(<RecipeScreen />);
    expect(rightItems()).toEqual([]);
    expect(screen.queryByText("recipes.detail.cook")).toBeNull();
  });

  // Soft blurs the photo at rest; unnamed, the edge keeps what the last page left on the scroll view.
  it("names iOS's own top edge effect on the page's scroll view, never the soft one", () => {
    held.state = "ready";
    held.recipe = { id: "recipe-1" };
    render(<RecipeScreen />);
    const marker = screen.getByTestId("recipe-screen").parentElement;

    // The hidden sides are what make iOS apply the edges at all: the top alone is its default.
    expect(JSON.parse(marker?.dataset.edges ?? "{}")).toEqual({
      left: "hidden",
      right: "hidden",
      top: "automatic",
    });
    expect(held.options.filter((each) => each.scrollEdgeEffects)).toEqual([]);
  });
});
