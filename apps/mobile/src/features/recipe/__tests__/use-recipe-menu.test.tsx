// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Item = {
  type: string;
  label: string;
  icon?: unknown;
  state?: string;
  description?: string;
  multiselectable?: boolean;
  items?: Item[];
  menu?: { multiselectable?: boolean; items: Item[] };
};

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useLocalSearchParams: () => ({}),
}));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("@/hooks/use-card-actions", () => ({ useCardActions: () => ({}) }));
vi.mock("@/hooks/use-copy-header-item", () => ({ useCopyHeaderItem: () => [] }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/tab-routes", () => ({ recipeRoute: () => "/recipe" }));
vi.mock("@norish/shared-react/reader", () => ({
  useActiveAllergies: () => ({ allergies: [] }),
  useHiddenItemVisibility: () => ({ showFavorites: false }),
  usePermissions: (pick: (p: { isAIEnabled: boolean }) => boolean) => pick({ isAIEnabled: true }),
  useRights: () => ({
    of: () => ({ canUse: true, canEdit: true, canDelete: true, sharedFrom: null, readOnly: false }),
  }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useFavoritesQuery: () => ({ isFavorite: () => false }),
  useLoadedPageRecipe: () => ({ id: "recipe-1" }),
  usePageAbilities: () => ({ link: null }),
  usePageEnrichment: () => ({
    states: new Proxy({}, { get: (_, kind) => (kind === "auto-tagging" ? "queued" : "idle") }),
    request: vi.fn(),
  }),
  usePageServings: () => 2,
  useRecipePageStore: (pick: (state: { wakeLock: string; setWakeLock: () => void }) => unknown) =>
    pick({ wakeLock: "held", setWakeLock: vi.fn() }),
}));

const { useRecipeHeaderItems } = await import("../hooks/use-recipe-menu");

const menuOf = () => {
  const items = renderHook(() => useRecipeHeaderItems()).result.current as Item[];

  return items.find((item) => item.type === "menu")?.menu;
};

describe("the recipe's actions menu", () => {
  it("checks only Keep screen on: its one-off actions never take a check when tapped", () => {
    const menu = menuOf();

    // A single-selection menu checks whichever action was tapped last.
    expect(menu?.multiselectable).toBe(true);
    expect(menu?.items.filter((item) => item.state !== undefined)).toEqual([
      expect.objectContaining({ label: "recipes.actions.screenOn", state: "on" }),
    ]);
  });

  it("gives the AI submenu its sparkles, its actions no icon and their state as a description", () => {
    const ai = menuOf()?.items.find((item) => item.type === "submenu");

    expect(ai?.icon).toEqual({ type: "sfSymbol", name: "sparkles" });
    expect(ai?.multiselectable).toBe(true);
    expect(ai?.items?.every((item) => item.icon === undefined && item.state === undefined)).toBe(
      true
    );
    expect(ai?.items?.[0]).toEqual(
      expect.objectContaining({
        label: "recipes.actions.autoTagging",
        description: "recipes.enrichment.states.queued",
      })
    );
  });
});
