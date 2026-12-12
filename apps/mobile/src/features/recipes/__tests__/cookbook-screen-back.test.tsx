// @vitest-environment jsdom
import React from "react";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Item = { identifier: string; onPress: () => void };

const held = vi.hoisted(() => ({
  back: vi.fn(),
  left: [] as Item[],
  read: { cookbook: null, isNotFound: false } as { cookbook: null; isNotFound: boolean },
}));

vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: () => null,
  useTimerBarItems: () => [],
}));
vi.mock("react-native", () => ({ Text: () => null, View: () => null }));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({ useIntl: () => ({ formatMessage: () => "" }) }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("expo-router", () => ({
  Stack: {
    Screen: ({ options }: { options: { unstable_headerLeftItems?: () => Item[] } }) => {
      held.left = options.unstable_headerLeftItems?.() ?? held.left;

      return null;
    },
  },
  useRouter: () => ({ back: held.back }),
  useLocalSearchParams: () => ({ id: "c1" }),
}));
vi.mock("@norish/shared-react/recipes", () => ({ useCookbookQuery: () => held.read }));
vi.mock("@norish/shared-react/reader", () => ({
  NoRightsContext: React.createContext(false),
  useDevicePreference: () => ["grid"],
}));
vi.mock("@/hooks/use-card-actions", () => ({ useCardActions: () => ({}) }));
vi.mock("@/hooks/use-copy-header-item", () => ({ useCopyHeaderItem: () => [] }));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);
vi.mock("@/lib/use-tab-scroll", () => ({ useTabScroll: () => ({}) }));
vi.mock("../components/card-list", () => ({ CardList: () => null }));
vi.mock("../components/library-cards", () => ({ LibraryCards: () => null }));
vi.mock("../components/library-states", () => ({ CookbookNoRecipes: () => null }));
vi.mock("../components/recipe-card", () => ({ RecipeCard: () => null }));
vi.mock("../hooks/use-card-action-menu", () => ({ useCardActionMenu: () => ({}) }));
vi.mock("../hooks/use-cookbook-cover-picker", () => ({ useCookbookCoverPicker: () => ({}) }));
vi.mock("../components/cookbook-hero", () => ({
  CookbookHero: () => null,
  CookbookHeroSkeleton: () => null,
}));
vi.mock("../components/library-header", () => ({ LibraryHeader: () => null }));
vi.mock("../components/library-skeleton", () => ({ LibrarySkeleton: () => null }));

const { CookbookScreen } = await import("../screens/cookbook-screen");

describe("a cookbook's page", () => {
  it.each([false, true])("offers Back while loading or not found (%s)", (isNotFound) => {
    held.left = [];
    held.read = { cookbook: null, isNotFound };
    render(<CookbookScreen />);

    expect(held.left.map((item) => item.identifier)).toEqual(["cookbook-back"]);
    held.left[0]?.onPress();
    expect(held.back).toHaveBeenCalled();
  });
});
