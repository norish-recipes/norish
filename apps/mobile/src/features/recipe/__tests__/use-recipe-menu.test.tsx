// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Item = {
  type: string;
  label: string;
  icon?: unknown;
  state?: string;
  description?: string;
  multiselectable?: boolean;
  items?: Item[];
  menu?: { multiselectable?: boolean; items: Item[] };
  disabled?: boolean;
  onPress?: () => void;
};

const page = vi.hoisted(() => ({
  recipe: { id: "recipe-1" } as { id: string; url?: string | null },
  canEdit: true,
  isReimporting: false,
  reimport: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useLocalSearchParams: () => ({}),
}));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("@/hooks/use-card-actions", () => ({ useCardActions: () => ({}) }));
vi.mock("@/hooks/use-confirm", () => ({ useConfirm: () => page.confirm }));
vi.mock("@/hooks/use-copy-header-item", () => ({ useCopyHeaderItem: () => [] }));
vi.mock("@/lib/i18n/use-text", () => ({ useText: () => (id: string) => id }));
vi.mock("@/lib/tab-routes", () => ({ recipeRoute: () => "/recipe" }));
vi.mock("@norish/shared-react/reader", () => ({
  useActiveAllergies: () => ({ allergies: [] }),
  useHiddenItemVisibility: () => ({ showFavorites: false }),
  usePermissions: (pick: (p: { isAIEnabled: boolean }) => boolean) => pick({ isAIEnabled: true }),
  useRights: () => ({
    of: () => ({
      canUse: true,
      canEdit: page.canEdit,
      canDelete: true,
      sharedFrom: null,
      readOnly: false,
    }),
  }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useFavoritesQuery: () => ({ isFavorite: () => false }),
  useLoadedPageRecipe: () => page.recipe,
  usePageAbilities: () => ({ link: null }),
  usePageEnrichment: () => ({
    states: new Proxy({}, { get: (_, kind) => (kind === "auto-tagging" ? "queued" : "idle") }),
    request: vi.fn(),
  }),
  usePageServings: () => 2,
  useRecipePageStore: (pick: (state: { wakeLock: string; setWakeLock: () => void }) => unknown) =>
    pick({ wakeLock: "held", setWakeLock: vi.fn() }),
  useReimportRecipe: () => ({ reimport: page.reimport, isReimporting: page.isReimporting }),
}));

const { useRecipeHeaderItems } = await import("../hooks/use-recipe-menu");

const menuOf = () => {
  const items = renderHook(() => useRecipeHeaderItems()).result.current as Item[];

  return items.find((item) => item.type === "menu")?.menu;
};

beforeEach(() => {
  page.recipe = { id: "recipe-1" };
  page.canEdit = true;
  page.isReimporting = false;
  page.reimport.mockReset();
  page.confirm.mockReset();
});

const reimportItem = () =>
  menuOf()?.items.find((item) => item.label.startsWith("recipes.reimport."));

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

  it("offers Reimport only on a recipe imported from a URL that the reader may edit", () => {
    expect(reimportItem()).toBeUndefined();

    page.recipe = { id: "recipe-1", url: "https://example.test/katsudon" };
    expect(reimportItem()).toEqual(
      expect.objectContaining({ label: "recipes.reimport.action", disabled: false })
    );

    page.canEdit = false;
    expect(reimportItem()).toBeUndefined();
  });

  it("asks before it reimports, since a Reimport writes over the recipe", () => {
    page.recipe = { id: "recipe-1", url: "https://example.test/katsudon" };
    reimportItem()?.onPress?.();

    expect(page.reimport).not.toHaveBeenCalled();
    expect(page.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "recipes.reimport.title",
        confirmLabelId: "recipes.reimport.confirm",
        destructive: false,
      })
    );

    page.confirm.mock.calls[0]![0].onConfirm();
    expect(page.reimport).toHaveBeenCalledTimes(1);
  });

  it("holds Reimport while one is in flight", () => {
    page.recipe = { id: "recipe-1", url: "https://example.test/katsudon" };
    page.isReimporting = true;

    expect(reimportItem()).toEqual(
      expect.objectContaining({ label: "recipes.reimport.reimporting", disabled: true })
    );
  });
});
