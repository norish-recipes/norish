// @vitest-environment node
/**
 * A recipe's YouTube video round-trips at the repository boundary (ADR-0046):
 * the id a write carries is the id every read returns, and null clears it.
 * getRecipeFull enumerates its columns by hand, so a column missing from that
 * list would read back as null while every mocked test kept passing.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getRecipeFull } from "@norish/db/repositories/recipes";

import { createTestUser } from "../helpers/db-test-helpers";
import { createRecipeWithRefs, updateRecipeWithRefs } from "../helpers/recipe-writes";
import { RepositoryTestBase } from "../helpers/repository-test-base";

const testBase = new RepositoryTestBase("recipe_youtube_video");

let userId: string;

beforeAll(async () => await testBase.setup());
afterAll(async () => await testBase.teardown());
beforeEach(async () => {
  await testBase.beforeEachTest();
  const user = await createTestUser();

  userId = user.id;
});

const BASE_RECIPE = {
  name: "Smashed Cucumber Salad",
  systemUsed: "metric" as const,
  recipeIngredients: [],
  tags: [],
  cuisines: [],
  categories: [],
  steps: [],
  images: [],
  videos: [],
};

describe("YouTube video round-trip", () => {
  it("persists the id a create carries and reads it back on the full recipe", async () => {
    const recipeId = crypto.randomUUID();

    await createRecipeWithRefs(recipeId, userId, { ...BASE_RECIPE, youtubeVideoId: "dQw4w9WgXcQ" });

    expect((await getRecipeFull(recipeId))?.youtubeVideoId).toBe("dQw4w9WgXcQ");
  });

  it("stores none when the create carries none", async () => {
    const recipeId = crypto.randomUUID();

    await createRecipeWithRefs(recipeId, userId, BASE_RECIPE);

    expect((await getRecipeFull(recipeId))?.youtubeVideoId).toBeNull();
  });

  it("sets, leaves alone, and clears the id through the update payload", async () => {
    const recipeId = crypto.randomUUID();

    await createRecipeWithRefs(recipeId, userId, BASE_RECIPE);
    await updateRecipeWithRefs(recipeId, userId, { youtubeVideoId: "dQw4w9WgXcQ" });

    expect((await getRecipeFull(recipeId))?.youtubeVideoId).toBe("dQw4w9WgXcQ");

    await updateRecipeWithRefs(recipeId, userId, { name: "Renamed" });

    expect((await getRecipeFull(recipeId))?.youtubeVideoId).toBe("dQw4w9WgXcQ");

    await updateRecipeWithRefs(recipeId, userId, { youtubeVideoId: null });

    expect((await getRecipeFull(recipeId))?.youtubeVideoId).toBeNull();
  });
});
