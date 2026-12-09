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

const held = vi.hoisted(() => ({
  link: null as null | object,
  push: vi.fn(),
  loaded: true,
  server: "0.29.0" as string | undefined,
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: held.push, back: vi.fn() }),
  useLocalSearchParams: () => ({}),
}));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("@/hooks/use-card-actions", () => ({ useCardActions: () => ({}) }));
vi.mock("@/hooks/use-copy-header-item", () => ({ useCopyHeaderItem: () => [] }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/tab-routes", () => ({
  recipeRoute: (id: string, route: string) => `/recipe/${id}/${route}`,
}));
vi.mock("@norish/shared-react/config", () => ({ useServerVersionQuery: () => held.server }));
vi.mock("@norish/shared-react/reader", () => ({
  useDevicePreferencesLoaded: () => held.loaded,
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
  usePageAbilities: () => ({ link: held.link }),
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

  it("offers Arrange page, opening its sheet, to a recipe the reader opened by its id", () => {
    held.link = null;
    const arrange = menuOf()?.items.find((item) => item.label === "recipes.actions.arrangePage");

    (arrange as unknown as { onPress: () => void }).onPress();
    expect(held.push).toHaveBeenCalledWith("/recipe/recipe-1/arrange");
  });

  it("offers no Arrange page on a recipe shown from a Share Link", () => {
    held.link = { token: "t", recipeId: null, server: "s" };

    expect(menuOf()?.items.some((item) => item.label === "recipes.actions.arrangePage")).toBe(
      false
    );
    held.link = null;
  });

  it.each([
    ["before the stored choices load", { loaded: false, server: "0.29.0" }],
    ["before the server's version is known", { loaded: true, server: undefined }],
    ["on a server older than 0.29.0", { loaded: true, server: "0.28.4" }],
  ])("offers no Arrange page %s", (_, state) => {
    Object.assign(held, state);

    expect(menuOf()?.items.some((item) => item.label === "recipes.actions.arrangePage")).toBe(
      false
    );
    Object.assign(held, { loaded: true, server: "0.29.0" });
  });
});
