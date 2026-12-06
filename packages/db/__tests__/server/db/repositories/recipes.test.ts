// @vitest-environment node
/**
 * Tests for recipe repository functions
 *
 * These tests verify critical data integrity issues, particularly
 * for Issue #255: Editing Recipe Discards AI Import Unit Conversion
 */

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { deleteRecipesByIds, writeConvertedCopy } from "@norish/db/repositories/recipes";
import { recipes as recipesTable } from "@norish/db/schema";

import {
  createTestIngredient,
  createTestRecipe,
  createTestRecipeIngredients,
  createTestRecipeStep,
  createTestUser,
  getRecipeIngredients,
  getRecipeSteps,
  getTestDb,
} from "../../../helpers/db-test-helpers";
import {
  addStepsAndIngredientsToRecipeByInput,
  createRecipeWithRefs,
  updateRecipeWithRefs,
} from "../../../helpers/recipe-writes";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

describe("Recipe Repository - updateRecipeWithRefs", () => {
  let testUserId: string;
  let testRecipeId: string;
  const testBase = new RepositoryTestBase("test_recipes");

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user, recipe] = await testBase.beforeEachTest();

    testUserId = user.id;
    testRecipeId = recipe.id;
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  describe("Preserve multi-system data", () => {
    it("should preserve metric ingredients when updating US ingredients", async () => {
      // Setup: Create ingredients in both systems
      const ingredient1 = await createTestIngredient({ name: "Flour" });
      const ingredient2 = await createTestIngredient({ name: "Sugar" });

      // Create metric ingredients
      await createTestRecipeIngredients(testRecipeId, ingredient1.id, "metric", {
        amount: "250",
        unit: "g",
        order: "0",
      });
      await createTestRecipeIngredients(testRecipeId, ingredient2.id, "metric", {
        amount: "100",
        unit: "g",
        order: "1",
      });

      // Create US ingredients
      await createTestRecipeIngredients(testRecipeId, ingredient1.id, "us", {
        amount: "2",
        unit: "cup",
        order: "0",
      });
      await createTestRecipeIngredients(testRecipeId, ingredient2.id, "us", {
        amount: "0.5",
        unit: "cup",
        order: "1",
      });

      // Verify we have 4 total ingredients (2 metric + 2 US)
      const beforeUpdate = await getRecipeIngredients(testRecipeId);

      expect(beforeUpdate).toHaveLength(4);

      // Act: Update only US ingredients
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        systemUsed: "us",
        recipeIngredients: [
          {
            ingredientId: ingredient1.id,
            amount: "2.5",
            unit: "cup",
            order: 0,
            systemUsed: "us",
          },
        ],
      });

      // Assert: Metric ingredients should still exist
      const afterUpdate = await getRecipeIngredients(testRecipeId);

      expect(afterUpdate).toHaveLength(3); // 2 metric + 1 updated US

      const metricIngredients = afterUpdate.filter((ri) => ri.systemUsed === "metric");

      expect(metricIngredients).toHaveLength(2);
      expect(metricIngredients.map((ri) => ri.amount)).toContain("250.000");
      expect(metricIngredients.map((ri) => ri.amount)).toContain("100.000");

      const usIngredients = afterUpdate.filter((ri) => ri.systemUsed === "us");

      expect(usIngredients).toHaveLength(1);
      expect(usIngredients[0].amount).toBe("2.500");
    });

    it("should preserve US steps when updating metric steps", async () => {
      // Setup: Create steps in both systems
      await createTestRecipeStep(testRecipeId, "metric", {
        step: "Mix 250g flour with 100g sugar",
        order: "0",
      });
      await createTestRecipeStep(testRecipeId, "metric", {
        step: "Bake at 180°C for 30 minutes",
        order: "1",
      });

      await createTestRecipeStep(testRecipeId, "us", {
        step: "Mix 2 cups flour with 0.5 cup sugar",
        order: "0",
      });
      await createTestRecipeStep(testRecipeId, "us", {
        step: "Bake at 350°F for 30 minutes",
        order: "1",
      });

      // Verify we have 4 total steps (2 metric + 2 US)
      const beforeUpdate = await getRecipeSteps(testRecipeId);

      expect(beforeUpdate).toHaveLength(4);

      // Act: Update only metric steps
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        systemUsed: "metric",
        steps: [
          {
            step: "Mix 300g flour with 150g sugar",
            order: 0,
            systemUsed: "metric",
          },
        ],
      });

      // Assert: US steps should still exist
      const afterUpdate = await getRecipeSteps(testRecipeId);

      expect(afterUpdate).toHaveLength(3); // 1 updated metric + 2 US

      const usSteps = afterUpdate.filter((s) => s.systemUsed === "us");

      expect(usSteps).toHaveLength(2);
      expect(usSteps.map((s) => s.step)).toContain("Mix 2 cups flour with 0.5 cup sugar");
      expect(usSteps.map((s) => s.step)).toContain("Bake at 350°F for 30 minutes");

      const metricSteps = afterUpdate.filter((s) => s.systemUsed === "metric");

      expect(metricSteps).toHaveLength(1);
      expect(metricSteps[0].step).toBe("Mix 300g flour with 150g sugar");
    });

    it("should use the top-level system when edited child rows carry stale system values", async () => {
      const flour = await createTestIngredient({ name: "Flour" });

      await createTestRecipeIngredients(testRecipeId, flour.id, "metric", {
        amount: "250",
        unit: "g",
        order: "0",
      });
      await createTestRecipeIngredients(testRecipeId, flour.id, "us", {
        amount: "2",
        unit: "cup",
        order: "0",
      });
      await createTestRecipeStep(testRecipeId, "metric", {
        step: "Mix 250g flour",
        order: "0",
      });
      await createTestRecipeStep(testRecipeId, "us", {
        step: "Mix 2 cups flour",
        order: "0",
      });

      await updateRecipeWithRefs(testRecipeId, testUserId, {
        systemUsed: "us",
        recipeIngredients: [
          {
            ingredientId: flour.id,
            amount: "2.5",
            unit: "cup",
            order: 0,
            systemUsed: "metric",
          },
        ],
        steps: [
          {
            step: "Mix 2.5 cups flour",
            order: 0,
            systemUsed: "metric",
          },
        ],
      });

      const ingredients = await getRecipeIngredients(testRecipeId);
      const metricIngredients = ingredients.filter(
        (ingredient) => ingredient.systemUsed === "metric"
      );
      const usIngredients = ingredients.filter((ingredient) => ingredient.systemUsed === "us");

      expect(metricIngredients).toHaveLength(1);
      expect(metricIngredients[0].amount).toBe("250.000");
      expect(usIngredients).toHaveLength(1);
      expect(usIngredients[0].amount).toBe("2.500");

      const steps = await getRecipeSteps(testRecipeId);
      const metricSteps = steps.filter((step) => step.systemUsed === "metric");
      const usSteps = steps.filter((step) => step.systemUsed === "us");

      expect(metricSteps).toHaveLength(1);
      expect(metricSteps[0].step).toBe("Mix 250g flour");
      expect(usSteps).toHaveLength(1);
      expect(usSteps[0].step).toBe("Mix 2.5 cups flour");
    });

    it("should preserve metric data when updating only recipe image", async () => {
      // Setup: Create metric ingredients
      const ingredient = await createTestIngredient({ name: "Test Ingredient" });

      await createTestRecipeIngredients(testRecipeId, ingredient.id, "metric", {
        amount: "250",
        unit: "g",
        order: "0",
      });

      await createTestRecipeStep(testRecipeId, "metric", {
        step: "Test step in metric",
        order: "0",
      });

      // Act: Update only the image (without systemUsed)
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        images: [
          {
            image: `/recipes/${testRecipeId}/new-image.jpg`,
            order: 0,
          },
        ],
      });

      // Assert: Metric data should still exist
      const ingredients = await getRecipeIngredients(testRecipeId);

      expect(ingredients).toHaveLength(1);
      expect(ingredients[0].amount).toBe("250.000");

      const steps = await getRecipeSteps(testRecipeId);

      expect(steps).toHaveLength(1);
      expect(steps[0].step).toBe("Test step in metric");
    });

    it("should infer systemUsed from ingredients and preserve other system when top-level systemUsed is not provided", async () => {
      // Setup: Create ingredients in both systems
      const ingredient = await createTestIngredient({ name: "Flour" });

      await createTestRecipeIngredients(testRecipeId, ingredient.id, "metric", {
        amount: "250",
        unit: "g",
        order: "0",
      });
      await createTestRecipeIngredients(testRecipeId, ingredient.id, "us", {
        amount: "2",
        unit: "cup",
        order: "0",
      });

      // Verify we have 2 ingredients (1 metric + 1 US)
      const beforeUpdate = await getRecipeIngredients(testRecipeId);

      expect(beforeUpdate).toHaveLength(2);

      // Act: Update ingredients without specifying systemUsed at the TOP LEVEL
      // BUT all ingredients specify systemUsed: "metric"
      // The function should INFER that we're updating metric and PRESERVE US ingredients
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        // NO systemUsed here! But it should be inferred from the ingredients
        recipeIngredients: [
          {
            ingredientId: ingredient.id,
            amount: "300",
            unit: "g",
            order: 0,
            systemUsed: "metric", // This should tell the function we're updating metric
          },
        ],
      });

      // Assert: US ingredients should be PRESERVED, only metric should be updated
      const afterUpdate = await getRecipeIngredients(testRecipeId);

      expect(afterUpdate).toHaveLength(2); // 1 metric + 1 US

      const metricIngredient = afterUpdate.find((i) => i.systemUsed === "metric");
      const usIngredient = afterUpdate.find((i) => i.systemUsed === "us");

      expect(metricIngredient).toBeDefined();
      expect(metricIngredient!.amount).toBe("300.000");

      // US ingredient should still exist unchanged
      expect(usIngredient).toBeDefined();
      expect(usIngredient!.amount).toBe("2.000");
    });

    it("should handle empty ingredient arrays correctly", async () => {
      // Setup: Create ingredients
      const ingredient = await createTestIngredient({ name: "Flour" });

      await createTestRecipeIngredients(testRecipeId, ingredient.id, "metric", {
        amount: "250",
        unit: "g",
        order: "0",
      });

      // Act: Update with empty US ingredients array
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        systemUsed: "us",
        recipeIngredients: [],
      });

      // Assert: Metric ingredients should still exist
      const afterUpdate = await getRecipeIngredients(testRecipeId);

      expect(afterUpdate).toHaveLength(1);
      expect(afterUpdate[0].systemUsed).toBe("metric");
    });

    it("should throw error when systemUsed cannot be determined (mixed systems)", async () => {
      // Setup: Create ingredients
      const ingredient1 = await createTestIngredient({ name: "Flour" });
      const ingredient2 = await createTestIngredient({ name: "Sugar" });

      // Act & Assert: Trying to update with mixed systems should throw an error
      await expect(
        updateRecipeWithRefs(testRecipeId, testUserId, {
          // No systemUsed at top level
          recipeIngredients: [
            {
              ingredientId: ingredient1.id,
              amount: "250",
              unit: "g",
              order: 0,
              systemUsed: "metric", // One ingredient is metric
            },
            {
              ingredientId: ingredient2.id,
              amount: "1",
              unit: "cup",
              order: 1,
              systemUsed: "us", // Another is US
            },
          ],
        })
      ).rejects.toThrow(/Cannot determine which measurement system to update/);
    });

    it("should throw error when ingredients have no systemUsed and top-level systemUsed is missing", async () => {
      // Setup: Create ingredient
      const ingredient = await createTestIngredient({ name: "Flour" });

      // Act & Assert: Trying to update without any system information should throw
      await expect(
        updateRecipeWithRefs(testRecipeId, testUserId, {
          // No systemUsed at top level
          recipeIngredients: [
            {
              ingredientId: ingredient.id,
              amount: "250",
              unit: "g",
              order: 0,
              // No systemUsed on ingredient either
            },
          ],
        })
      ).rejects.toThrow(/Cannot determine which measurement system to update/);
    });
  });

  describe("Every system (a reimport)", () => {
    it("replaces the lines and steps of both systems and records the original system", async () => {
      const flour = await createTestIngredient({ name: "Flour" });

      await createTestRecipeIngredients(testRecipeId, flour.id, "metric", {
        amount: "250",
        unit: "g",
        order: "0",
      });
      await createTestRecipeIngredients(testRecipeId, flour.id, "us", {
        amount: "2",
        unit: "cup",
        order: "0",
      });
      await createTestRecipeStep(testRecipeId, "metric", { step: "Old metric step", order: "0" });
      await createTestRecipeStep(testRecipeId, "us", { step: "Old US step", order: "0" });

      await updateRecipeWithRefs(
        testRecipeId,
        testUserId,
        {
          systemUsed: "metric",
          originalSystem: "us",
          recipeIngredients: [
            { ingredientId: flour.id, amount: "300", unit: "g", order: 0, systemUsed: "metric" },
            { ingredientId: flour.id, amount: "2.5", unit: "cup", order: 0, systemUsed: "us" },
          ],
          steps: [
            { step: "New metric step", order: 0, systemUsed: "metric" },
            { step: "New US step", order: 0, systemUsed: "us" },
          ],
        },
        undefined,
        { everySystem: true }
      );

      const lines = await getRecipeIngredients(testRecipeId);

      expect(lines.map((line) => [line.systemUsed, line.amount]).sort()).toEqual([
        ["metric", "300.000"],
        ["us", "2.500"],
      ]);

      const steps = await getRecipeSteps(testRecipeId);

      expect(steps.map((step) => [step.systemUsed, step.step]).sort()).toEqual([
        ["metric", "New metric step"],
        ["us", "New US step"],
      ]);

      const [row] = await getTestDb()
        .select({ originalSystem: recipesTable.originalSystem })
        .from(recipesTable)
        .where(eq(recipesTable.id, testRecipeId));

      expect(row?.originalSystem).toBe("us");
    });

    it("clears a system the source no longer holds", async () => {
      const flour = await createTestIngredient({ name: "Flour" });

      await createTestRecipeIngredients(testRecipeId, flour.id, "us", {
        amount: "2",
        unit: "cup",
        order: "0",
      });
      await createTestRecipeStep(testRecipeId, "us", { step: "Old US step", order: "0" });

      await updateRecipeWithRefs(
        testRecipeId,
        testUserId,
        {
          systemUsed: "metric",
          recipeIngredients: [{ ingredientId: flour.id, amount: "250", unit: "g", order: 0 }],
          steps: [{ step: "Only metric", order: 0, systemUsed: "metric" }],
        },
        undefined,
        { everySystem: true }
      );

      expect((await getRecipeIngredients(testRecipeId)).map((line) => line.systemUsed)).toEqual([
        "metric",
      ]);
      expect((await getRecipeSteps(testRecipeId)).map((step) => step.step)).toEqual([
        "Only metric",
      ]);
    });
  });

  describe("Basic recipe updates", () => {
    it("should update recipe name and description", async () => {
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        name: "Updated Recipe Name",
        description: "Updated description",
      });

      // Just ensure it doesn't throw
      expect(true).toBe(true);
    });

    it("should update recipe timing fields", async () => {
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        prepMinutes: 15,
        cookMinutes: 45,
        totalMinutes: 60,
      });

      // Just ensure it doesn't throw
      expect(true).toBe(true);
    });
  });

  describe("Duplicate ingredient prevention", () => {
    it("should not create duplicate ingredients when updating with existing ingredient", async () => {
      // Setup: Create an initial ingredient
      const flour = await createTestIngredient({ name: "Flour" });

      await createTestRecipeIngredients(testRecipeId, flour.id, "metric", {
        amount: "250",
        unit: "g",
        order: "0",
      });

      // Verify initial state
      const beforeUpdate = await getRecipeIngredients(testRecipeId);

      expect(beforeUpdate).toHaveLength(1);

      // Act: Try to add the same ingredient again (should be prevented by onConflictDoNothing)
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        systemUsed: "metric",
        recipeIngredients: [
          {
            ingredientId: flour.id,
            amount: "300",
            unit: "g",
            order: 0,
            systemUsed: "metric",
          },
        ],
      });

      // Assert: Should only have one ingredient (updated, not duplicated)
      const afterUpdate = await getRecipeIngredients(testRecipeId);

      expect(afterUpdate).toHaveLength(1);
      expect(afterUpdate[0].ingredientId).toBe(flour.id);
      expect(afterUpdate[0].amount).toBe("300.000");
    });

    it("should not create duplicate ingredients when adding multiple recipes with same ingredient", async () => {
      // Setup: Create two recipes
      const recipe1Id = testRecipeId;
      const recipe2 = await createTestRecipe(testUserId, {
        name: "Second Recipe",
      });

      const flour = await createTestIngredient({ name: "Flour" });

      // Add flour to first recipe
      await updateRecipeWithRefs(recipe1Id, testUserId, {
        systemUsed: "metric",
        recipeIngredients: [
          {
            ingredientId: flour.id,
            amount: "250",
            unit: "g",
            order: 0,
            systemUsed: "metric",
          },
        ],
      });

      // Add flour to second recipe
      await updateRecipeWithRefs(recipe2.id, testUserId, {
        systemUsed: "metric",
        recipeIngredients: [
          {
            ingredientId: flour.id,
            amount: "500",
            unit: "g",
            order: 0,
            systemUsed: "metric",
          },
        ],
      });

      // Assert: Each recipe should have its own ingredient link, but reference the same ingredient
      const recipe1Ingredients = await getRecipeIngredients(recipe1Id);
      const recipe2Ingredients = await getRecipeIngredients(recipe2.id);

      expect(recipe1Ingredients).toHaveLength(1);
      expect(recipe2Ingredients).toHaveLength(1);

      // Both should reference the same ingredient
      expect(recipe1Ingredients[0].ingredientId).toBe(flour.id);
      expect(recipe2Ingredients[0].ingredientId).toBe(flour.id);

      // But with different amounts
      expect(recipe1Ingredients[0].amount).toBe("250.000");
      expect(recipe2Ingredients[0].amount).toBe("500.000");
    });

    it("should handle adding same ingredient in different measurement systems without duplication", async () => {
      // Setup: Create an ingredient
      const sugar = await createTestIngredient({ name: "Sugar" });

      // Add sugar in metric system
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        systemUsed: "metric",
        recipeIngredients: [
          {
            ingredientId: sugar.id,
            amount: "200",
            unit: "g",
            order: 0,
            systemUsed: "metric",
          },
        ],
      });

      // Add sugar in US system
      await updateRecipeWithRefs(testRecipeId, testUserId, {
        systemUsed: "us",
        recipeIngredients: [
          {
            ingredientId: sugar.id,
            amount: "1",
            unit: "cup",
            order: 0,
            systemUsed: "us",
          },
        ],
      });

      // Assert: Should have 2 recipe_ingredients entries (one per system), but both reference the same ingredient
      const ingredients = await getRecipeIngredients(testRecipeId);

      expect(ingredients).toHaveLength(2);

      const metricSugar = ingredients.find((i) => i.systemUsed === "metric");
      const usSugar = ingredients.find((i) => i.systemUsed === "us");

      expect(metricSugar).toBeDefined();
      expect(usSugar).toBeDefined();

      // Both should reference the same ingredient ID
      expect(metricSugar!.ingredientId).toBe(sugar.id);
      expect(usSugar!.ingredientId).toBe(sugar.id);

      // But with different amounts
      expect(metricSugar!.amount).toBe("200.000");
      expect(usSugar!.amount).toBe("1.000");
    });
  });

  describe("Line creation", () => {
    it("stores no unit as null, and a unit word as its id", async () => {
      const recipeId = crypto.randomUUID();

      await createRecipeWithRefs(recipeId, testUserId, {
        name: "Unit Recipe",
        systemUsed: "metric",
        recipeIngredients: [
          { ingredientId: null, ingredientName: "eggs", amount: 3, unit: null, order: 0 },
          { ingredientId: null, ingredientName: "salt", amount: 1, unit: "", order: 1 },
          { ingredientId: null, ingredientName: "oil", amount: 2, unit: "EL", order: 2 },
        ],
        steps: [{ step: "Mix", order: 0, systemUsed: "metric" }],
      });

      const lines = await getRecipeIngredients(recipeId);

      expect(
        lines.sort((a, b) => Number(a.order) - Number(b.order)).map((line) => line.unit)
      ).toEqual([null, null, "tablespoon"]);
    });
  });

  describe("Step creation", () => {
    it("defaults an omitted step measurement system to metric", async () => {
      const result = await addStepsAndIngredientsToRecipeByInput(
        [
          {
            recipeId: testRecipeId,
            step: "Preheat the oven",
            order: 0,
          },
        ],
        []
      );

      expect(result.steps).toHaveLength(1);
      expect(result.steps[0]).toMatchObject({
        recipeId: testRecipeId,
        step: "Preheat the oven",
        systemUsed: "metric",
      });
    });

    it("should preserve repeated step text at different orders", async () => {
      const recipeId = crypto.randomUUID();

      await createRecipeWithRefs(recipeId, testUserId, {
        name: "Repeated Step Recipe",
        systemUsed: "metric",
        steps: [
          {
            step: "Stir well",
            order: 0,
            systemUsed: "metric",
          },
          {
            step: "Stir well",
            order: 1,
            systemUsed: "metric",
          },
        ],
      });

      const createdSteps = await getRecipeSteps(recipeId);

      expect(createdSteps).toHaveLength(2);
      expect(createdSteps.map((step) => Number(step.order)).sort()).toEqual([0, 1]);
      expect(createdSteps.every((step) => step.step === "Stir well")).toBe(true);
    });
  });
});

describe("Recipe Repository - createRecipeWithRefs replayed", () => {
  let userId: string;
  const testBase = new RepositoryTestBase("test_recipes_create_replay");
  const recipe = { name: "Leek soup", systemUsed: "metric" as const };

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  it("answers a repeated id from the same owner with the stored recipe", async () => {
    const recipeId = crypto.randomUUID();

    expect(await createRecipeWithRefs(recipeId, userId, recipe)).toEqual({
      status: "inserted",
      recipeId,
    });
    expect(await createRecipeWithRefs(recipeId, userId, recipe)).toEqual({
      status: "existing",
      recipeId,
    });
    expect(
      await getTestDb().select().from(recipesTable).where(eq(recipesTable.id, recipeId))
    ).toHaveLength(1);
  });

  it("refuses an id another owner's recipe holds", async () => {
    const recipeId = crypto.randomUUID();
    const other = await createTestUser();

    await createRecipeWithRefs(recipeId, other.id, recipe);

    await expect(createRecipeWithRefs(recipeId, userId, recipe)).rejects.toThrow();
  });
});

describe("Recipe Repository - deleteRecipesByIds", () => {
  let userId: string;
  const testBase = new RepositoryTestBase("test_recipes_bulk_delete");

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  it("deletes what matches its version, keeps what was edited, and counts the missing as deleted", async () => {
    const unchanged = await createTestRecipe(userId);
    const edited = await createTestRecipe(userId);
    const missingId = "44444444-4444-4444-8444-444444444444";

    await getTestDb()
      .update(recipesTable)
      .set({ version: edited.version + 1 })
      .where(eq(recipesTable.id, edited.id));

    const result = await deleteRecipesByIds([
      { id: unchanged.id, version: unchanged.version },
      { id: edited.id, version: edited.version },
      { id: missingId, version: 1 },
    ]);

    expect(result.deletedIds.sort()).toEqual([unchanged.id, missingId].sort());
    expect(result.staleIds).toEqual([edited.id]);

    const left = await getTestDb().select({ id: recipesTable.id }).from(recipesTable);

    expect(left.map((row) => row.id)).toContain(edited.id);
    expect(left.map((row) => row.id)).not.toContain(unchanged.id);
  });
});

describe("Recipe Repository - writeConvertedCopy", () => {
  let recipeId: string;
  let version: number;
  const testBase = new RepositoryTestBase("test_recipes_converted_copy");

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [, recipe] = await testBase.beforeEachTest();
    const flour = await createTestIngredient({ name: "Flour" });

    recipeId = recipe.id;
    version = recipe.version;
    await createTestRecipeIngredients(recipeId, flour.id, "metric", { amount: "250", unit: "g" });
    await createTestRecipeIngredients(recipeId, flour.id, "us", { amount: "2", unit: "cup" });
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  const write = (at: number) =>
    writeConvertedCopy(recipeId, { from: "metric", to: "us" }, at, [], [], new Map());

  it("writes the copy and switches to it at the version it was asked on", async () => {
    const result = await write(version);
    const [row] = await getTestDb()
      .select()
      .from(recipesTable)
      .where(eq(recipesTable.id, recipeId));

    expect(result.stale).toBe(false);
    expect(row).toMatchObject({ systemUsed: "us", version: version + 1, originalSystem: "metric" });
    expect((await getRecipeIngredients(recipeId)).map((line) => line.systemUsed)).toEqual([
      "metric",
    ]);
  });

  it("leaves a recipe edited since untouched", async () => {
    await getTestDb()
      .update(recipesTable)
      .set({ version: version + 1 })
      .where(eq(recipesTable.id, recipeId));

    const result = await write(version);
    const [row] = await getTestDb()
      .select()
      .from(recipesTable)
      .where(eq(recipesTable.id, recipeId));

    expect(result.stale).toBe(true);
    expect(row).toMatchObject({ systemUsed: "metric", version: version + 1, originalSystem: null });
    expect((await getRecipeIngredients(recipeId)).map((line) => line.systemUsed).sort()).toEqual([
      "metric",
      "us",
    ]);
  });
});
