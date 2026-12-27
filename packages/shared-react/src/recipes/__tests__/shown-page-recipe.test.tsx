import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicCookbookViewDTO, PublicRecipeViewDTO } from "@norish/shared/contracts";
import {
  createTestQueryClient,
  createTestWrapper,
  fakePlatformAdapter,
} from "@norish/shared-react/platform/testing";
import { useRights } from "@norish/shared-react/reader";
import {
  RecipePageProvider,
  sharedCookbookAsPage,
  ShownPageRecipe,
  usePageAbilities,
  usePageIconOf,
  usePageIngredients,
  usePageRecipe,
  usePageServings,
  useRecipePageStore,
} from "@norish/shared-react/recipes";

import { keyOf, resetTRPCFake } from "../../trpc/testing";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const view: PublicRecipeViewDTO = {
  name: "Tagine",
  description: null,
  notes: "Shown",
  url: "https://food.test/tagine",
  siteIcon: "/site-icons/0123456789abcdef0123456789abcdef.webp",
  dishColor: null,
  servings: 2,
  prepMinutes: null,
  cookMinutes: null,
  totalMinutes: 40,
  systemUsed: "metric",
  calories: null,
  fat: null,
  carbs: null,
  protein: null,
  categories: [],
  tags: [{ name: "Stew" }],
  recipeIngredients: [
    {
      ingredientName: "Lamb",
      amount: 500,
      unit: "g",
      systemUsed: "metric",
      order: 0,
      icon: "/ingredient-icons/lamb.png",
    },
  ],
  steps: [],
  author: null,
  images: [{ image: "/share/abc/media/a.jpg", order: 0 }],
  videos: [],
};

const LINK = { token: "abc", recipeId: null, server: "https://norish.example" };

describe("a recipe shown from a Share Link", () => {
  let queryClient: ReturnType<typeof createTestQueryClient>;

  beforeEach(() => {
    resetTRPCFake();
    queryClient = createTestQueryClient();
    // Under the Everyone policy another household's recipe is one the reader may use.
    queryClient.setQueryData(keyOf("permissions.get"), {
      recipePolicy: { view: "everyone", edit: "household", delete: "household" },
      householdId: "own",
    });
  });

  const onPage = <T,>(hook: () => T, shown: boolean, servings?: number) => {
    const Wrapper = createTestWrapper(queryClient, fakePlatformAdapter());

    return renderHook(hook, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Wrapper>
          <RecipePageProvider recipeId="share:abc">
            {shown ? (
              <ShownPageRecipe id="share:abc" link={LINK} servings={servings} view={view}>
                {children}
              </ShownPageRecipe>
            ) : (
              children
            )}
          </RecipePageProvider>
        </Wrapper>
      ),
    }).result;
  };

  it("is the recipe it was handed, never read by id", () => {
    const result = onPage(
      () => ({ recipe: usePageRecipe(), lines: usePageIngredients(), page: usePageAbilities() }),
      true
    );

    expect(result.current.recipe).toMatchObject({
      name: "Tagine",
      notes: "Shown",
      siteIcon: view.siteIcon,
    });
    expect(result.current.lines.map((line) => line.ingredientName)).toEqual(["Lamb"]);
    expect(result.current.page.link).toEqual(LINK);
    expect(queryClient.getQueryCache().find({ queryKey: [["recipes", "get"]] })).toBeUndefined();
  });

  it("starts at a planned meal's servings, its amounts too, until the reader picks others", () => {
    const page = onPage(
      () => ({
        servings: usePageServings(),
        amount: usePageIngredients()[0]?.amount,
        pick: useRecipePageStore((state) => state.setServings),
      }),
      true,
      6
    );

    expect(page.current).toMatchObject({ servings: 6, amount: 1500 });
    act(() => page.current.pick(4));
    expect(page.current).toMatchObject({ servings: 4, amount: 1000 });
  });

  it("offers no timers or conversion, and shows the icons the view names", () => {
    const shown = onPage(() => ({ page: usePageAbilities(), iconOf: usePageIconOf() }), true);
    const line = { systemUsed: "metric", order: 0 };

    expect(shown.current.page).toMatchObject({ timers: false, conversion: false });
    expect(shown.current.iconOf(line)).toBe("/ingredient-icons/lamb.png");
    expect(shown.current.iconOf({ ...line, order: 1 })).toBeNull();

    const own = onPage(() => ({ page: usePageAbilities(), iconOf: usePageIconOf() }), false);

    expect(own.current.page).toMatchObject({ link: null, timers: true, conversion: true });
    expect(own.current.iconOf(line)).toBeUndefined();
  });

  it("gives the reader no rights on it, whatever the policy allows elsewhere", () => {
    const row = { householdId: "other" };

    expect(onPage(() => useRights().of(row), false).current.canUse).toBe(true);
    expect(onPage(() => useRights().of(row), true).current).toMatchObject({
      canUse: false,
      canEdit: false,
      canDelete: false,
      sharedFrom: null,
      readOnly: true,
    });
  });
});

describe("sharedCookbookAsPage", () => {
  it("covers the cookbook with its recipes' photos, each card keeping its recipe's id", () => {
    const cookbook: PublicCookbookViewDTO = {
      title: "Winter",
      image: null,
      recipes: [
        { id: "r1", name: "Soup", image: "/a.jpg", totalMinutes: 20, servings: 2 },
        { id: "r2", name: "Stew", image: null, totalMinutes: null, servings: 4 },
      ],
    };
    const page = sharedCookbookAsPage(cookbook, "share:abc");

    expect(page.cookbook).toMatchObject({
      id: "share:abc",
      title: "Winter",
      memberCount: 2,
      coverImages: ["/a.jpg"],
    });
    expect(page.recipes.map((recipe) => [recipe.id, recipe.name])).toEqual([
      ["r1", "Soup"],
      ["r2", "Stew"],
    ]);
  });
});
