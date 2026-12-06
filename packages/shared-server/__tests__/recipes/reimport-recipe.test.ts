// @vitest-environment node
/**
 * Reimport: a recipe written over from a fresh import of its source. Every
 * system's lines and steps are replaced, the import's media move into the
 * recipe's folder, and what the source no longer offers the recipe keeps.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FullRecipeInsertDTO } from "@norish/shared/contracts";

const mocked = vi.hoisted(() => ({
  updateResolvedRecipe: vi.fn(),
  matchImportedTags: vi.fn(),
  rehomeRecipeMedia: vi.fn(),
  withDishColorForUpdate: vi.fn(),
}));

vi.mock("@norish/shared-server/ingredients/recipe-lines", () => ({
  createResolvedRecipe: vi.fn(),
  updateResolvedRecipe: mocked.updateResolvedRecipe,
}));

vi.mock("@norish/shared-server/recipes/imported-tags", () => ({
  matchImportedTags: mocked.matchImportedTags,
}));

vi.mock("@norish/shared-server/media/rehome", () => ({
  rehomeRecipeMedia: mocked.rehomeRecipeMedia,
}));

vi.mock("@norish/shared-server/media/dish-color", () => ({
  withDishColor: vi.fn(),
  withDishColorForUpdate: mocked.withDishColorForUpdate,
}));

const { reimportRecipe } = await import("@norish/shared-server/recipes/imported-recipe");

const RECIPE_ID = "11111111-1111-4111-8111-111111111111";
const PARSED_UNDER = "22222222-2222-4222-8222-222222222222";

function imported(overrides: Partial<FullRecipeInsertDTO> = {}): FullRecipeInsertDTO {
  return {
    id: PARSED_UNDER,
    name: "Katsudon",
    url: "https://example.test/katsudon",
    servings: 2,
    systemUsed: "metric",
    originalSystem: "us",
    recipeIngredients: [
      {
        ingredientId: null,
        ingredientName: "pork",
        amount: 450,
        unit: "g",
        order: 0,
        systemUsed: "metric",
      },
      {
        ingredientId: null,
        ingredientName: "pork",
        amount: 1,
        unit: "lb",
        order: 0,
        systemUsed: "us",
      },
    ],
    steps: [
      { step: "Fry the pork.", order: 0, systemUsed: "metric", images: [], stepIngredients: [] },
    ],
    tags: [],
    cuisines: [],
    categories: [],
    images: [],
    videos: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocked.matchImportedTags.mockImplementation(async (_householdId, dto) => dto);
  mocked.rehomeRecipeMedia.mockImplementation(async (dto, target) => ({ ...dto, id: target }));
  mocked.withDishColorForUpdate.mockImplementation(async (update) => update);
  mocked.updateResolvedRecipe.mockResolvedValue({ applied: true, value: 4 });
});

describe("reimportRecipe", () => {
  it("writes every system over the recipe, its media moved from where the import parsed it", async () => {
    await expect(
      reimportRecipe(RECIPE_ID, "user-1", "household-1", imported(), PARSED_UNDER)
    ).resolves.toEqual({ applied: true, value: 4 });

    expect(mocked.rehomeRecipeMedia).toHaveBeenCalledWith(
      expect.objectContaining({ id: PARSED_UNDER }),
      RECIPE_ID,
      PARSED_UNDER
    );

    const [recipeId, userId, update, actor, version, entryOptions, options] =
      mocked.updateResolvedRecipe.mock.calls[0]!;

    expect([recipeId, userId, actor, version, entryOptions]).toEqual([
      RECIPE_ID,
      "user-1",
      { userId: "user-1" },
      undefined,
      undefined,
    ]);
    expect(options).toEqual({ everySystem: true });
    expect(update).not.toHaveProperty("id");
    expect(update.originalSystem).toBe("us");
    expect(update.recipeIngredients).toHaveLength(2);
  });

  it("keeps the recipe's pictures, videos, Tags, Cuisines and Categories when the import found none", async () => {
    await reimportRecipe(RECIPE_ID, "user-1", "household-1", imported(), PARSED_UNDER);

    const update = mocked.updateResolvedRecipe.mock.calls[0]![2];

    for (const kept of ["images", "videos", "tags", "cuisines", "categories"]) {
      expect(update[kept]).toBeUndefined();
    }
  });

  it("replaces them with what the import found", async () => {
    const cuisine = "33333333-3333-4333-8333-333333333333";

    await reimportRecipe(
      RECIPE_ID,
      "user-1",
      "household-1",
      imported({
        images: [{ image: `/recipes/${PARSED_UNDER}/photo.jpg`, order: 0 }],
        tags: [{ name: "donburi" }],
        cuisines: [cuisine],
        categories: ["Dinner"],
      }),
      PARSED_UNDER
    );

    const update = mocked.updateResolvedRecipe.mock.calls[0]![2];

    expect(update.images).toEqual([{ image: `/recipes/${PARSED_UNDER}/photo.jpg`, order: 0 }]);
    expect(update.tags).toEqual([{ name: "donburi" }]);
    expect(update.cuisines).toEqual([cuisine]);
    expect(update.categories).toEqual(["Dinner"]);
    expect(update.videos).toBeUndefined();
  });

  it("clears the original system when the import names none", async () => {
    await reimportRecipe(
      RECIPE_ID,
      "user-1",
      "household-1",
      imported({ originalSystem: undefined }),
      PARSED_UNDER
    );

    expect(mocked.updateResolvedRecipe.mock.calls[0]![2].originalSystem).toBeNull();
  });
});
