// @vitest-environment jsdom
import type { ReactElement, ReactNode } from "react";
import React, { use } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PlatformAdapter } from "@norish/shared-react/platform";
import { PlatformProvider, usePlatform } from "@norish/shared-react/platform";
import { fakePlatformAdapter } from "@norish/shared-react/platform/testing";
import { NoRightsContext } from "@norish/shared-react/reader";

const held = vi.hoisted(() => ({
  push: vi.fn(),
  card: null as null | { readOnly: boolean; open: () => void },
  paging: [] as unknown[],
}));

vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: () => null,
  useTimerBarItems: () => [],
}));
vi.mock("react-native", () => ({ Text: () => null, View: () => null }));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("../components/library-cards", () => ({ LibraryCards: () => null }));
vi.mock("../components/library-header", () => ({ LibraryHeader: () => null }));
vi.mock("../components/library-skeleton", () => ({ LibrarySkeleton: () => null }));
vi.mock("../hooks/use-card-action-menu", () => ({ useCardActionMenu: () => ({}) }));
vi.mock("../hooks/use-cookbook-cover-picker", () => ({ useCookbookCoverPicker: () => ({}) }));
vi.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: held.push }),
  useLocalSearchParams: () => ({ server: "https://norish.example" }),
}));
vi.mock("@/hooks/use-card-actions", () => ({
  // As the real hook: its rights read the context it runs under.
  useCardActions: () => ({ readOnly: use(NoRightsContext) }),
}));
vi.mock("@/hooks/use-copy-header-item", () => ({ useCopyHeaderItem: () => [] }));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);
vi.mock("@/lib/use-tab-scroll", () => ({ useTabScroll: () => ({}) }));
vi.mock("../components/cookbook-hero", () => ({
  CookbookHero: () => null,
  CookbookHeroSkeleton: () => null,
}));
vi.mock("../components/library-states", () => ({ CookbookNoRecipes: () => null }));
vi.mock("../components/card-list", () => ({
  CardList: (props: {
    rows: { id: string }[];
    renderCard: (row: { id: string }, variant: string) => ReactElement;
    onEndReached?: unknown;
    isFetchingNextPage?: unknown;
  }) => (
    held.paging.push(props.onEndReached, props.isFetchingNextPage),
    props.rows.map((row) => <div key={row.id}>{props.renderCard(row, "grid")}</div>)
  ),
}));
vi.mock("../components/recipe-card", () => ({
  RecipeCard: function Card({
    actions,
    recipe,
  }: {
    actions: { readOnly: boolean };
    recipe: { id: string };
  }) {
    const { navigation } = usePlatform();

    held.card = { readOnly: actions.readOnly, open: () => navigation.toRecipe(recipe.id) };

    return null;
  },
}));
vi.mock("@norish/shared-react/reader", async (original) => ({
  ...(await original()),
  useDevicePreference: () => ["grid"],
}));

const { SharedCookbookPage } = await import("../screens/cookbook-screen");

const TOKEN = "a".repeat(32);
const RECIPE = "123e4567-e89b-12d3-a456-426614174000";

describe("a Share Link's cookbook", () => {
  it("offers its cards only opening the recipe, under the same link", () => {
    const adapter: PlatformAdapter = fakePlatformAdapter();
    const wrapper = ({ children }: { children?: ReactNode }) => (
      <PlatformProvider adapter={adapter}>{children}</PlatformProvider>
    );

    render(
      <SharedCookbookPage
        cookbook={{
          title: "Winter",
          image: null,
          recipes: [{ id: RECIPE, name: "Soup", image: null, totalMinutes: 20, servings: 2 }],
        }}
        id={`share:${TOKEN}`}
        token={TOKEN}
      />,
      { wrapper }
    );

    expect(held.card?.readOnly).toBe(true);
    held.card?.open();
    expect(held.push).toHaveBeenCalledWith({
      pathname: "/share/[token]/recipes/[recipeId]",
      params: { token: TOKEN, recipeId: RECIPE, server: "https://norish.example" },
    });
    expect(adapter.navigation.toRecipe).not.toHaveBeenCalled();
    expect(held.paging).toEqual([undefined, undefined]);
  });
});
