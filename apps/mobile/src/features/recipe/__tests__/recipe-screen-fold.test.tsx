// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useState } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({
  unfolded: false,
  tabs: true,
  mounts: {} as Record<string, number>,
}));

/** Counts its own mounts, so a remount on a fold shows. */
function Mounted({ name }: { name: string }) {
  useState(() => {
    held.mounts[name] = (held.mounts[name] ?? 0) + 1;
  });

  return null;
}

type ViewProps = {
  children?: ReactNode;
  testID?: string;
  className?: string;
  style?: React.CSSProperties;
};

vi.mock("react-native", () => ({
  View: ({ children, testID, className, style }: ViewProps) => (
    <div className={className} data-testid={testID} style={style}>
      {children}
    </div>
  ),
}));
vi.mock("@/lib/window-layout", () => ({
  useSideBar: () => 84,
  useWindowLayout: () => ({
    sideBar: 84,
    unfolded: held.unfolded,
    columns: { left: { left: 20, width: 435 }, right: { left: 495, width: 372 } },
    recipeHero: () => 300,
  }),
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("../components/pinned-pane", () => ({
  PinnedPane: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../components/ingredients-section", () => ({
  IngredientsSection: () => <Mounted name="ingredients" />,
}));
vi.mock("../components/recipe-tabs", () => ({
  RecipeTabs: ({
    arrange,
  }: {
    arrange?: (tabs: ReactNode, ingredients: ReactNode, shown: boolean) => ReactNode;
  }) =>
    arrange ? (
      arrange(held.tabs ? <Mounted name="tabs" /> : null, <Mounted name="ingredients" />, true)
    ) : (
      <Mounted name="tabs" />
    ),
}));
vi.mock("../components/recipe-hero", () => ({
  HERO_HEIGHT: 430,
  HERO_OVERLAP: 48,
  heroPhoto: () => ({ full: 430, overlap: 48, least: 276 }),
  RecipeHero: () => <Mounted name="hero" />,
}));
vi.mock("../components/recipe-header", () => ({ RecipeHeader: () => <Mounted name="header" /> }));
vi.mock("@/components/empty-card", () => ({ EmptyCard: () => null }));
vi.mock("@/components/screen-header", () => ({ ScreenHeader: () => null }));
vi.mock("@/hooks/use-resolved-color-scheme", () => ({ useResolvedColorScheme: () => "light" }));
vi.mock("@/lib/back-header-item", () => ({ useBackHeaderItem: () => null }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/tab-bar-placement", () => ({ tabListBottomInset: () => 100 }));
vi.mock("expo-router", () => ({ useLocalSearchParams: () => ({}), useRouter: () => ({}) }));
vi.mock("expo-router/react-navigation", () => ({ useHeaderHeight: () => 0 }));
vi.mock("heroui-native", () => ({ Skeleton: () => null, useThemeColor: (n: string[]) => n }));
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreference: () => ["theme"],
  useHiddenItemVisibility: () => ({ showFavorites: false }),
  useRights: () => ({ of: () => ({ canUse: false }) }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useAutoConversion: () => {},
  useFavoritesMutation: () => ({ toggleFavorite: vi.fn() }),
  useLoadedPageRecipe: () => ({
    id: "recipe-1",
    recipeIngredients: [],
    dishColor: null,
    images: [],
    videos: [],
  }),
  usePageAbilities: () => ({ conversion: false, icons: null }),
}));
vi.mock("../hooks/use-recipe-menu", () => ({ useRecipeHeaderItems: () => [] }));
vi.mock("../components/ingredient-icon-prefetch", () => ({ PrefetchIngredientIcons: () => null }));
vi.mock("../components/recipe-not-found", () => ({ RecipeNotFound: () => null }));
vi.mock("../components/tint", () => ({
  TintContext: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../utils/dish-tint", () => ({ dishTint: () => null }));

const { RecipePage, RecipeSkeleton } = await import("../screens/recipe-screen");

describe("RecipePage on the Duo", () => {
  beforeEach(() => {
    held.unfolded = false;
    held.tabs = true;
    held.mounts = {};
  });

  it("keeps the photo, the title block, the tabs and Ingredients mounted across folds", () => {
    const page = render(<RecipePage />);

    held.unfolded = true;
    page.rerender(<RecipePage />);
    held.unfolded = false;
    page.rerender(<RecipePage />);

    expect(held.mounts).toEqual({ hero: 1, header: 1, tabs: 1, ingredients: 1 });
  });

  it("ends the pinned row, not the page, with the bottom padding, so the pane rides to the end", () => {
    held.unfolded = true;
    render(<RecipePage />);

    expect(screen.getByTestId("recipe-pinned-row").style.paddingBottom).toBe("100px");
  });

  it("unfolded, sets the title column beside the photo's, both starting at the top", () => {
    held.unfolded = true;
    render(<RecipePage />);

    const { style } = screen.getByTestId("recipe-title-column");

    expect([style.position, style.top, style.left, style.width]).toEqual([
      "absolute",
      "20px",
      "495px",
      "372px",
    ]);
  });

  it("waits for the recipe in two columns unfolded, and in one folded", () => {
    const skeleton = render(<RecipeSkeleton />);

    expect(screen.queryByTestId("recipe-skeleton-left")).toBeNull();
    held.unfolded = true;
    skeleton.rerender(<RecipeSkeleton />);

    expect(screen.getByTestId("recipe-skeleton-left").style.width).toBe("435px");
    expect(screen.getByTestId("recipe-skeleton-right").style.width).toBe("372px");
  });
});
