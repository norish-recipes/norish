// @vitest-environment jsdom
/** The Duo's page action on the library while a recipe is pushed over it and popped again. */
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/", focused: true, shown: null as string | null }));
// Every action drawn, in each render of it.
const drawn: string[] = [];

vi.mock("react-native", async () => {
  const { MeasuringHost } = await import("../mocks/measuring-host");

  return { I18nManager: { isRTL: false }, Text: MeasuringHost, View: MeasuringHost };
});
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../mocks/window-layout")).windowAt(() => [466, 678, 84])
);
vi.mock("expo-router", () => ({
  useIsFocused: () => nav.focused,
  usePathname: () => nav.path,
  useRouter: () => ({ push: vi.fn() }),
  useSegments: () => ["(tabs)", "(recipes)"],
}));
vi.mock("expo-router/native-tabs", () => {
  const NativeTabs = () => null;

  NativeTabs.BottomAccessory = () => null;
  NativeTabs.Trigger = Object.assign(() => null, { Icon: () => null, Label: () => null });

  return { NativeTabs };
});
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/glass", () => ({ GlassSurface: () => null }));
vi.mock("@/components/pressable-scale", () => ({
  PressableScale: ({ accessibilityLabel }: { accessibilityLabel: string }) => {
    drawn.push(accessibilityLabel);

    return <button>{accessibilityLabel}</button>;
  },
}));
vi.mock("@/components/timer-glance", () => ({
  useTimersName: () => "",
  useTimersLabel: () => "",
}));
vi.mock("@/hooks/use-accent-text-color", () => ({ useAccentTextColor: () => "accent" }));
vi.mock("@/components/tab-root-header", () => ({ TabRootHeader: () => null }));
vi.mock("@/lib/use-tab-scroll", () => ({ useTabScroll: () => ({}) }));
vi.mock("@/lib/shown-recipe", () => ({ useShownRecipe: () => nav.shown }));
vi.mock("@/lib/tab-accessory-placement", () => ({ TabAccessoryPlacementProbe: () => null }));
vi.mock("@/lib/tab-bar-visibility", () => ({ useTabBarHidden: () => false }));
vi.mock("@/features/shell/components/shell-accessory", () => ({ ShellAccessory: () => null }));
vi.mock("@/features/recipes/components/cookbook-card", () => ({ CookbookCard: () => null }));
vi.mock("@/features/recipes/components/library-cards", () => ({ LibraryCards: () => null }));
vi.mock("@/features/recipes/components/library-header", () => ({
  LibraryHeader: () => null,
  useFiltersItem: () => ({}),
}));
vi.mock("@/features/recipes/components/library-states", () => ({
  CookbooksEmpty: () => null,
  LibraryEmpty: () => null,
}));
vi.mock("@/features/recipes/components/pending-card", () => ({ PendingCard: () => null }));
vi.mock("@/features/recipes/components/recipe-card", () => ({ RecipeCard: () => null }));
vi.mock("@norish/shared-react/calendar", () => ({ usePlanRights: () => ({ canAdd: true }) }));
vi.mock("@norish/shared-react/reader", () => ({
  useRights: () => ({ of: () => ({ canEdit: true }) }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  libraryGridItems: () => [],
  useCookbookQuery: () => ({ cookbook: null }),
  useLibraryFilters: (read: (state: object) => unknown) =>
    read({ filters: { libraryType: "all" } }),
  useLibraryList: () => ({ items: [], isLoading: false, isFetchingNextPage: false }),
  usePendingRecipesQuery: () => ({ pendingRecipes: [], pendingRecipeIds: [] }),
  useRecipeQuery: (id: string | null) => ({ recipe: id ? { id } : null }),
}));

const { ShellTabs } = await import("@/features/shell/components/shell-tabs");
const { LibraryList } = await import("@/features/recipes/components/library-list");

// The tab bar and the page under a pushed one live on together.
const app = () => (
  <>
    <ShellTabs />
    <LibraryList title="Recipes" />
  </>
);

describe("the library's action under a pushed recipe", () => {
  it("is its own while the recipe slides over it, and in every frame once it is back", () => {
    const { rerender } = render(app());

    expect(screen.getByRole("button").textContent).toBe("recipes.dashboard.addRecipe");

    Object.assign(nav, { path: "/recipe/r1", focused: false, shown: "r1" });
    rerender(app());
    rerender(app());
    Object.assign(nav, { path: "/", focused: true, shown: null });
    rerender(app());

    expect(new Set(drawn)).toEqual(new Set(["recipes.dashboard.addRecipe"]));
  });
});
