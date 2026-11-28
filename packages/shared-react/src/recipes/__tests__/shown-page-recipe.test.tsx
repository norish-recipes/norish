import type { ReactNode } from "react";
import { renderHook } from "@testing-library/react";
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
  sharedRecipeAsPage,
  ShownPageRecipe,
  usePageIngredients,
  usePageRecipe,
  useShownLink,
} from "@norish/shared-react/recipes";

import { keyOf, resetTRPCFake } from "../../trpc/testing";

vi.mock("../../trpc", async () => (await import("../../trpc/testing")).mockTRPC());

const view: PublicRecipeViewDTO = {
  name: "Tagine",
  description: null,
  notes: "Shown",
  url: null,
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
      icon: null,
    },
  ],
  steps: [],
  author: null,
  images: [{ image: "/share/abc/media/a.jpg", order: 0 }],
  videos: [],
};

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

  const onPage = <T,>(hook: () => T, shown: boolean) => {
    const Wrapper = createTestWrapper(queryClient, fakePlatformAdapter());
    const recipe = sharedRecipeAsPage(view, "share:abc");

    return renderHook(hook, {
      wrapper: ({ children }: { children: ReactNode }) => (
        <Wrapper>
          <RecipePageProvider recipeId="share:abc">
            {shown ? (
              <ShownPageRecipe link={{ token: "abc", recipeId: null }} recipe={recipe}>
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
      () => ({ recipe: usePageRecipe(), lines: usePageIngredients(), link: useShownLink() }),
      true
    );

    expect(result.current.recipe).toMatchObject({ name: "Tagine", notes: "Shown" });
    expect(result.current.lines.map((line) => line.ingredientName)).toEqual(["Lamb"]);
    expect(result.current.link).toEqual({ token: "abc", recipeId: null });
    expect(queryClient.getQueryCache().find({ queryKey: [["recipes", "get"]] })).toBeUndefined();
  });

  it("gives the reader no rights on it, whatever the policy allows elsewhere", () => {
    const row = { householdId: "other" };

    expect(onPage(() => useRights().of(row), false).current.canUse).toBe(true);
    expect(onPage(() => useRights().of(row), true).current).toMatchObject({
      canUse: false,
      canEdit: false,
      canDelete: false,
      sharedFrom: null,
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
