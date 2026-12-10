// @vitest-environment jsdom
/** The screen, through the real results hook and a real query client: what each case draws. */
import type { ReactNode } from "react";
import React from "react";
import { resetSearchSession, searchStore } from "@/lib/search-session";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createOfflineQueryClient } from "@norish/shared-react/offline";
import { LibraryFiltersProvider } from "@norish/shared-react/recipes";

import { SearchScreen } from "../screens/search-screen";

const world = vi.hoisted(() => ({
  offline: false,
  failing: false,
  items: [] as unknown[],
  // The window as width, height and side bar; a phone unless a case says otherwise.
  window: [402, 874, 0] as [number, number, number],
  keyboard: 0,
  text: "soup",
}));

vi.mock("react-native", () => ({ View: "div" }));
vi.mock("expo-router", () => ({ Stack: { SearchBar: () => null } }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id, locale: "en" }),
}));
vi.mock("@/components/filters-button", () => ({ FiltersButton: () => null }));
vi.mock("@/components/tab-root-header", () => ({ TabRootHeader: () => null }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => () => "" }));
vi.mock("@/lib/window-layout", async () => {
  const { windowLayout } =
    await vi.importActual<typeof import("@/lib/window-layout")>("@/lib/window-layout");

  return { useWindowLayout: () => windowLayout(...world.window) };
});
vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("../hooks/use-keyboard-height", () => ({ useKeyboardHeight: () => world.keyboard }));
vi.mock("@/lib/use-tab-scroll", () => ({ useTabScroll: () => ({ offset: 0 }) }));
vi.mock("@/lib/search-session", async () => ({
  ...(await vi.importActual<object>("@/lib/search-session")),
  useSearchConfirmed: () => true,
}));
vi.mock("@norish/shared-react/offline/react", async () => ({
  ...(await vi.importActual<object>("@norish/shared-react/offline/react")),
  useConnectivity: () => ({ isOffline: world.offline }),
}));
// The Library reads Hidden Items from the platform's Device Preferences; none are hidden here.
vi.mock("@norish/shared-react/reader", async (importOriginal) => {
  const reader = await importOriginal<typeof import("@norish/shared-react/reader")>();

  // Permissions not read: the From filter stands as stored.
  return {
    ...reader,
    useHiddenItemVisibility: () => reader.hiddenItemVisibility([]),
    usePermissions: <T,>(select: (permissions: { householdId: null }) => T) =>
      select({ householdId: null }),
    useFromChoices: () => [],
  };
});
vi.mock("@norish/shared-react/trpc", () => ({
  useTRPC: () => ({
    library: {
      list: {
        infiniteQueryOptions: (input: unknown, opts: object) => ({
          ...opts,
          queryKey: [["library", "list"], { input, type: "infinite" }],
          initialPageParam: 0,
          queryFn: () =>
            world.offline || world.failing
              ? Promise.reject(new Error("unreachable"))
              : Promise.resolve({
                  items: world.items,
                  total: world.items.length,
                  nextCursor: null,
                }),
        }),
      },
    },
  }),
}));
vi.mock("@/components/empty-card", () => ({
  EmptyCard: ({ testID }: { testID: string }) => <div data-testid={testID} />,
}));
vi.mock("../components/discover", () => ({ Discover: () => null }));
vi.mock("../components/typing-suggestions", () => ({ TypingSuggestions: () => null }));
vi.mock("../components/scope-row", () => ({
  ScopeRow: ({ visible }: { visible: boolean }) => (
    <i data-testid="scope" data-visible={String(visible)} />
  ),
}));
vi.mock("../components/results-chrome", () => ({
  ChipRow: ({ trailing }: { trailing?: ReactNode }) => <div data-testid="chips">{trailing}</div>,
  RecipeCount: ({ inline }: { inline?: boolean }) => (
    <i data-testid="count" data-inline={String(inline)} />
  ),
}));
vi.mock("../hooks/use-narrow-to", () => ({ useNarrowTo: () => () => {} }));
vi.mock("../hooks/use-search-field", () => ({
  useSearchField: () => [null, { text: world.text, focused: false }],
}));
vi.mock("../hooks/use-search-filters", async () => {
  const { useLibraryFilters } = await import("@norish/shared-react/recipes");

  return { useSearchFilters: () => useLibraryFilters((state) => state.filters) };
});
vi.mock("../hooks/use-typing-suggestions", () => ({
  useTypingSuggestions: () => ({ asked: "", loading: false, recipes: [], narrow: undefined }),
}));

const Results = ({
  header,
  noResults,
  recipes,
  bottomInset,
}: {
  header?: ReactNode;
  noResults?: ReactNode;
  recipes: Array<{ id: string }>;
  bottomInset?: number;
}) => (
  <div data-inset={String(bottomInset)} data-testid="results">
    {header}
    {recipes.map((recipe) => (
      <span key={recipe.id} data-testid="row" />
    ))}
    {recipes.length === 0 ? noResults : null}
  </div>
);

async function draw() {
  const queryClient = createOfflineQueryClient();

  render(
    <QueryClientProvider client={queryClient}>
      <LibraryFiltersProvider store={searchStore}>
        <SearchScreen Results={Results as never} />
      </LibraryFiltersProvider>
    </QueryClientProvider>
  );
  // Reads resolve and the retry delay (1s) passes.
  await act(() => vi.advanceTimersByTimeAsync(2000));
}

describe("Search's results area", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetSearchSession();
    searchStore.getState().setFilters({ rawInput: "soup" });
    Object.assign(world, {
      offline: false,
      failing: false,
      items: [],
      window: [402, 874, 0],
      keyboard: 0,
      text: "soup",
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("is the Offline card Offline with nothing held", async () => {
    world.offline = true;
    await draw();

    expect(screen.getByTestId("search-offline")).toBeTruthy();
    expect(screen.queryByTestId("search-no-results")).toBeNull();
  });

  it("is the rows for held results", async () => {
    world.items = [{ kind: "recipe", recipe: { id: "r1" } }];
    await draw();

    expect(screen.getAllByTestId("row")).toHaveLength(1);
    expect(screen.queryByTestId("search-offline")).toBeNull();
  });

  it("is the real no-results state for a held empty answer", async () => {
    await draw();

    expect(screen.getByTestId("search-no-results")).toBeTruthy();
    expect(screen.queryByTestId("search-offline")).toBeNull();
  });

  it("is the failed card, not no results, when a Live read failed with nothing held", async () => {
    world.failing = true;
    await draw();

    expect(screen.getByTestId("search-failed")).toBeTruthy();
    expect(screen.queryByTestId("search-no-results")).toBeNull();
    expect(screen.queryByTestId("search-offline")).toBeNull();
  });
});

describe("Search beside the Duo's side bar", () => {
  const CLOSED: [number, number, number] = [466, 678, 84];
  const UNFOLDED: [number, number, number] = [951, 669, 84];

  beforeEach(() => {
    vi.useFakeTimers();
    resetSearchSession();
    searchStore.getState().setFilters({ rawInput: "soup" });
    Object.assign(world, { offline: false, failing: false, keyboard: 0, text: "soup" });
    world.items = [{ kind: "recipe", recipe: { id: "r1" } }];
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it.each([
    ["closed", CLOSED],
    ["unfolded", UNFOLDED],
  ])("puts the count beside the sort chip %s", async (_posture, window) => {
    world.window = window;
    await draw();

    expect(screen.getByTestId("chips").contains(screen.getByTestId("count"))).toBe(true);
    expect(screen.getByTestId("count").dataset.inline).toBe("true");
  });

  it("keeps the count under the chips on a phone", async () => {
    world.window = [402, 874, 0];
    await draw();

    expect(screen.getByTestId("chips").contains(screen.getByTestId("count"))).toBe(false);
  });

  it.each([
    ["closed", CLOSED, "true"],
    ["unfolded", UNFOLDED, "true"],
    ["on a phone", [402, 874, 0] as [number, number, number], "false"],
  ])("shows the scope before typing %s: %s", async (_posture, window, visible) => {
    world.window = window;
    world.text = "";
    await draw();

    expect(screen.getByTestId("scope").dataset.visible).toBe(visible);
  });

  it("ends the results above the chips, keyboard down and up", async () => {
    world.window = CLOSED;
    await draw();
    expect(screen.getByTestId("results").dataset.inset).toBe("82");
    cleanup();

    world.keyboard = 304;
    await draw();
    expect(screen.getByTestId("results").dataset.inset).toBe("370");
  });

  it("leaves a phone's results their own end", async () => {
    world.window = [402, 874, 0];
    await draw();

    expect(screen.getByTestId("results").dataset.inset).toBe("undefined");
  });
});
