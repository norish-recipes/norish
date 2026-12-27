// @vitest-environment jsdom
import type { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";
import { useDevicePreference } from "@norish/shared-react/reader";
import {
  DEVICE_PREFERENCE_DEFAULTS,
  deviceBlocks,
} from "@norish/shared/contracts/zod/device-preferences";

const TOKEN = "a".repeat(32);
const RECIPE = "123e4567-e89b-12d3-a456-426614174000";
const HERE = { token: TOKEN, server: "https://norish.example" };

const held = vi.hoisted(() => ({
  params: {} as Record<string, string>,
  read: { view: null, error: null } as { view: unknown; error: unknown },
  offline: false,
  asked: vi.fn(),
  shown: vi.fn(),
  replaced: vi.fn(),
  hidden: [] as string[],
  queryClient: null as QueryClient | null,
}));

vi.mock("@/components/side-bar-items", () => ({
  PageActionBarItem: () => null,
  useTimerBarItems: () => [],
}));
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock(
  "@/components/tab-list-marker",
  () => import("../../../../__tests__/mocks/tab-list-marker")
);
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [402, 874, 0])
);
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-gesture-handler", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("react-native-worklets", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("../hooks/use-full-page-back", () => ({ useFullPageBack: () => {} }));
vi.mock("../components/pinned-pane", () => ({
  PinnedPane: ({ children }: { children?: ReactNode }) => children,
}));
vi.mock("../components/ingredients-section", () => ({ IngredientsSection: () => null }));
vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  View: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  ScrollView: ({ children, testID }: { children?: ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Pressable: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
}));
vi.mock("expo-router/react-navigation", () => ({ useHeaderHeight: () => 0 }));
vi.mock("@/components/segmented", () => ({
  Segmented: ({
    segments,
    onChange,
  }: {
    segments: { value: string; testID: string }[];
    onChange: (value: string) => void;
  }) =>
    segments.map((segment) => (
      <button
        key={segment.value}
        data-testid={segment.testID}
        type="button"
        onClick={() => onChange(segment.value)}
      />
    )),
}));
vi.mock("heroui-native", () => ({ Skeleton: () => null, useThemeColor: (n: string[]) => n }));
vi.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => held.params,
  useRouter: () => ({ replace: held.replaced }),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatDate: () => "Monday", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/empty-card", () => ({
  EmptyCard: ({
    title,
    testID,
    action,
  }: {
    title: string;
    testID: string;
    action?: { label: string; testID: string; onPress: () => void };
  }) => (
    <>
      <p data-testid={testID}>{title}</p>
      {action ? (
        <button data-testid={action.testID} onClick={action.onPress}>
          {action.label}
        </button>
      ) : null}
    </>
  ),
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "grey" }));
vi.mock("@/hooks/use-resolved-color-scheme", () => ({ useResolvedColorScheme: () => "light" }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => (name: string) => name }));
vi.mock("@/components/animated-number", () => ({
  AnimatedNumber: ({ value }: { value: string }) => <span data-testid="fact">{value}</span>,
}));
vi.mock("@/components/household-mark", () => ({ SharedFromMark: () => null }));
vi.mock("@/lib/home-indicator", () => ({ useHomeIndicator: () => 0 }));
vi.mock("@/lib/tab-bar-placement", () => ({ tabListBottomInset: () => 0 }));
vi.mock("@/lib/after-sheet", () => ({ closeSheet: vi.fn() }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/auth/auth-headers", () => ({ authHeaders: () => ({}) }));
vi.mock("@/lib/network/server-address", async () => ({
  ServerAddressContext: (await import("react")).createContext("https://norish.example"),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: held.offline }),
}));
vi.mock("@norish/shared-react/trpc", () => {
  const key = [["user", "getDevicePreferences"], { type: "query" }];
  const trpc = {
    user: {
      getDevicePreferences: {
        queryKey: () => key,
        queryOptions: () => ({ queryKey: key, queryFn: () => Promise.reject(new Error("unread")) }),
      },
      setDevicePreferences: {
        mutationKey: () => [["user", "setDevicePreferences"]],
        mutationOptions: (options: object) => options,
      },
    },
  };

  return { isNotFoundError: (error: unknown) => error === "not-found", useTRPC: () => trpc };
});
vi.mock("@norish/shared-react/reader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/reader")>()),
  useActiveAllergies: () => ({ allergies: [] }),
  useRights: () => ({ of: () => ({ canUse: false, sharedFrom: null }) }),
}));
const recipe = {
  id: "recipe-1",
  name: "Soup",
  description: null,
  categories: [],
  tags: [],
  recipeIngredients: [],
  dishColor: null,
  servings: 2,
  calories: 420,
  totalMinutes: null,
};
vi.mock("@norish/shared-react/recipes", async (importOriginal) => {
  const real = await importOriginal<typeof import("@norish/shared-react/recipes")>();

  return {
    ...real,
    // All has something to show, cookbooks and rating too: leaving them out is the link's doing.
    usePageSectionContent: () => ({
      ingredients: true,
      steps: true,
      notes: true,
      nutrition: true,
      country: true,
      source: true,
      cookbooks: true,
      rating: true,
    }),
    ShownPageRecipe: ({
      link,
      servings,
      children,
    }: {
      link: unknown;
      servings?: number;
      children?: ReactNode;
    }) => (
      held.shown(link),
      (
        <>
          <i data-testid="shown-servings">{servings}</i>
          {children}
        </>
      )
    ),
    // A null token asks the server nothing.
    useSharedViewQuery: (token: string | null, recipeId: string | null) => (
      token !== null && held.asked(token, recipeId),
      held.read
    ),
    useAutoConversion: () => {},
    useFavoritesMutation: () => ({ toggleFavorite: vi.fn() }),
    useLoadedPageRecipe: () => recipe,
    usePageAbilities: () => ({ conversion: false, icons: true }),
    usePageServings: () => 2,
    useWorkedOutNutrition: () => ({ nutrition: null }),
  };
});
vi.mock("../components/screen-keep-awake", () => ({ ScreenKeepAwake: () => null }));
vi.mock("../hooks/use-recipe-menu", () => ({ useRecipeHeaderItems: () => [] }));
vi.mock("../components/ingredient-icon-prefetch", () => ({ PrefetchIngredientIcons: () => null }));
vi.mock("../components/recipe-hero", () => ({
  HERO_OVERLAP: 0,
  heroPhoto: () => ({ full: 0, overlap: 0, least: 0 }),
  RecipeHero: () => null,
}));
vi.mock("../components/recipe-sections", () => ({
  RecipeSection: ({ section: { name } }: { section: { name: string } }) => {
    const [amounts, setAmounts] = useDevicePreference("amountDisplay");

    return name === "ingredients" ? (
      <button data-testid="section" value={amounts} onClick={() => setAmounts("decimal")}>
        {name}
      </button>
    ) : (
      <p data-testid="section">{name}</p>
    );
  },
}));

const { SharedLinkScreen: Screen } = await import("../screens/shared-link-screen");
const { default: NotFoundRoute } = await import("@/app/+not-found");

const Cookbook = ({ token }: { token: string }) => <p data-testid={`cookbook-${token}`} />;
const PREFERENCES = [["user", "getDevicePreferences"], { type: "query" }];

// The signed-in reader's own choices sit in the cache, as the app holds them.
function SharedLinkScreen() {
  const queryClient = createTestQueryClient();
  const Wrapper = createTestWrapper(queryClient);

  held.queryClient = queryClient;
  queryClient.setQueryData(
    PREFERENCES,
    deviceBlocks({ phone: { ...DEVICE_PREFERENCE_DEFAULTS, hiddenItems: held.hidden } })
  );

  return (
    <Wrapper>
      <Screen Cookbook={Cookbook} />
    </Wrapper>
  );
}

const recipeView = { kind: "recipe", recipe: {}, copy: null };
const drawn = () => screen.getAllByTestId("section").map((node) => node.textContent);
// A tab's panel mounts when first picked.
const openTabs = () =>
  ["steps", "info"].forEach((key) => fireEvent.click(screen.getByTestId(`recipe-tab-${key}`)));
const facts = () => screen.queryAllByTestId("fact").map((node) => node.textContent);

describe("SharedLinkScreen", () => {
  beforeEach(() => {
    held.params = HERE;
  });
  afterEach(() => {
    held.read = { view: null, error: null };
    held.offline = false;
    held.hidden = [];
    held.asked.mockClear();
    held.shown.mockClear();
  });

  it("says a link of another server is not this one's, and never asks for it", () => {
    held.params = { token: TOKEN, server: "https://elsewhere.example" };
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-other-server").textContent).toBe(
      "common.links.otherServer"
    );
    expect(held.asked).not.toHaveBeenCalled();
  });

  it("opens a link of this server", () => {
    held.params = { token: TOKEN, server: "https://norish.example/" };
    held.read = { view: recipeView, error: null };
    render(<SharedLinkScreen />);

    expect(held.asked).toHaveBeenCalledWith(TOKEN, null);
    expect(screen.getByTestId("recipe-screen")).not.toBeNull();
    expect(held.shown).toHaveBeenCalledWith({
      token: TOKEN,
      recipeId: null,
      server: "https://norish.example/",
    });
  });

  it("shows a planned meal's recipe at the meal's servings", () => {
    const place = { date: "2026-11-12", slot: "Dinner" };

    held.read = { view: { ...recipeView, kind: "plannedRecipe", place, servings: 6 }, error: null };
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("shown-servings").textContent).toBe("6");
  });

  it("draws Nutrition and its calories in the default order for a reader who hid nothing", () => {
    held.read = { view: recipeView, error: null };
    render(<SharedLinkScreen />);
    openTabs();

    // Ingredients comes after the other panels, in the column it keeps when the Duo unfolds.
    expect(drawn()).toEqual(["steps", "notes", "nutrition", "credits", "ingredients"]);
    expect(facts()).toContain("420");
  });

  it("leaves out the Nutrition the reader hid, calories included", () => {
    held.hidden = ["nutrition"];
    held.read = { view: recipeView, error: null };
    render(<SharedLinkScreen />);
    openTabs();

    expect(drawn()).toEqual(["steps", "notes", "credits", "ingredients"]);
    expect(facts()).not.toContain("420");
  });

  it("keeps a change made on the link out of the reader's cached choices", () => {
    held.read = { view: recipeView, error: null };
    render(<SharedLinkScreen />);

    fireEvent.click(screen.getByText("ingredients"));

    expect(screen.getByText("ingredients").getAttribute("value")).toBe("decimal");
    expect(held.queryClient?.getQueryData(PREFERENCES)).toEqual(
      deviceBlocks({ phone: DEVICE_PREFERENCE_DEFAULTS })
    );
  });

  it("starts the next link opened on the screen from the reader's choices again", () => {
    held.read = { view: recipeView, error: null };
    const queryClient = createTestQueryClient();
    const Wrapper = createTestWrapper(queryClient);
    const { rerender } = render(
      <Wrapper>
        <Screen Cookbook={Cookbook} />
      </Wrapper>
    );

    fireEvent.click(screen.getByText("ingredients"));
    expect(screen.getByText("ingredients").getAttribute("value")).toBe("decimal");

    held.params = { ...HERE, token: "b".repeat(32) };
    rerender(
      <Wrapper>
        <Screen Cookbook={Cookbook} />
      </Wrapper>
    );

    expect(screen.getByText("ingredients").getAttribute("value")).toBe(
      DEVICE_PREFERENCE_DEFAULTS.amountDisplay
    );
  });

  it("opens a link naming no server, or a token this server never issues, as a dead link", () => {
    for (const params of [
      { token: TOKEN },
      { ...HERE, token: "abc" },
      { ...HERE, recipeId: "r1" },
    ]) {
      held.params = params;
      render(<SharedLinkScreen />).unmount();
    }
    held.params = { token: TOKEN };
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-gone").textContent).toBe("common.notFound.shareLink");
    expect(held.asked).not.toHaveBeenCalled();
  });

  it("says a dead link no longer works", () => {
    held.read = { view: null, error: "not-found" };
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-gone").textContent).toBe("common.notFound.shareLink");
  });

  it("answers a path the app does not know as a dead link, with the way home", () => {
    render(<NotFoundRoute />);

    expect(screen.getByTestId("share-link-gone").textContent).toBe("common.notFound.shareLink");
    fireEvent.click(screen.getByTestId("unknown-link-home"));
    expect(held.replaced).toHaveBeenCalledWith("/");
  });

  it("says it needs a connection offline", () => {
    held.offline = true;
    render(<SharedLinkScreen />);

    expect(screen.getByTestId("share-link-offline").textContent).toBe("common.links.offline");
  });

  it("shows a cookbook's recipe under the same link, and a planned recipe under its day", () => {
    held.params = { ...HERE, recipeId: RECIPE };
    held.read = { view: recipeView, error: null };
    render(<SharedLinkScreen />).unmount();
    expect(held.asked).toHaveBeenCalledWith(TOKEN, RECIPE);
    expect(held.shown).toHaveBeenCalledWith({ ...HERE, recipeId: RECIPE });

    held.params = HERE;
    held.read = {
      view: { kind: "plannedRecipe", place: { date: "2026-12-01", slot: "Dinner" }, recipe: {} },
      error: null,
    };
    render(<SharedLinkScreen />);
    expect(screen.getByTestId("shared-planned-for").textContent).toBe(
      "Monday · common.slots.dinner"
    );
  });

  it("opens a cookbook's link on the cookbook page", () => {
    held.read = { view: { kind: "cookbook", cookbook: {}, copy: null }, error: null };
    render(<SharedLinkScreen />);

    expect(screen.queryByTestId(`cookbook-${TOKEN}`)).not.toBeNull();
  });
});
