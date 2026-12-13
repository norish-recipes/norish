// @vitest-environment node
/**
 * The Pantry through Ingredient Aliases, against a real database: what the
 * household typed is resolved like any recipe line, and "in the pantry" is a
 * question about the Ingredient, not about the spelling.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createRecipeWithRefs, getRecipeFull } from "@norish/db";
import {
  createTestUser,
  joinTestHousehold,
  testHouseholdOf,
} from "@norish/db/__tests__/helpers/db-test-helpers";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { listPantryIngredientsByHousehold } from "@norish/db/repositories/pantry";
import { addPickedToPantry, addToPantry } from "@norish/shared-server/ingredients/pantry";
import { withResolvedIngredients } from "@norish/shared-server/ingredients/recipe-lines";
import { pantryIngredientFor } from "@norish/shared/lib/pantry";

describe("the Pantry through aliases", () => {
  const testBase = new RepositoryTestBase("test_pantry_aliases");

  let userId: string;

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

  async function recipeLines(...texts: string[]) {
    const recipeId = crypto.randomUUID();

    await createRecipeWithRefs(
      recipeId,
      userId,
      await withResolvedIngredients(
        {
          name: "Soup",
          systemUsed: "metric",
          recipeIngredients: texts.map((ingredientName, order) => ({
            ingredientId: null,
            ingredientName,
            amount: null,
            unit: null,
            order,
          })),
        },
        { userId, householdId: testHouseholdOf(userId) }
      )
    );

    return (await getRecipeFull(recipeId))!.recipeIngredients;
  }

  async function pantry() {
    return listPantryIngredientsByHousehold(testHouseholdOf(userId));
  }

  const TODAY = "2026-12-13";

  it("covers a recipe line that names the same Ingredient with its preparation", async () => {
    await addToPantry(crypto.randomUUID(), {
      userId,
      householdId: testHouseholdOf(userId),
      name: "onions",
      today: TODAY,
    });

    const [line] = await recipeLines("onions, diced");

    expect(pantryIngredientFor("2026-12-13", await pantry(), line!)).toMatchObject({
      name: "onions",
    });
  });

  it("never covers a different food that merely shares a word", async () => {
    await addToPantry(crypto.randomUUID(), {
      userId,
      householdId: testHouseholdOf(userId),
      name: "salt",
      today: TODAY,
    });

    const [line] = await recipeLines("salted butter");

    expect(pantryIngredientFor("2026-12-13", await pantry(), line!)).toBeNull();
  });

  it("refuses a second spelling of an Ingredient the household already has", async () => {
    const housemate = await createTestUser();
    const householdId = await joinTestHousehold(housemate.id, userId);
    const first = await addToPantry(crypto.randomUUID(), {
      userId,
      householdId,
      name: "Onions",
      today: TODAY,
    });
    const second = await addToPantry(crypto.randomUUID(), {
      userId: housemate.id,
      householdId,
      name: "onions (red)",
      today: TODAY,
    });

    expect(first).toMatchObject([{ created: true, updated: false }]);
    expect(second).toEqual([{ item: first[0]!.item, created: false, updated: false }]);
    expect(await listPantryIngredientsByHousehold(householdId)).toHaveLength(1);
  });

  it("refuses a typed text that names no food, and adds nothing", async () => {
    for (const name of ["($0.02)", "200g"]) {
      await expect(
        addToPantry(crypto.randomUUID(), {
          userId,
          householdId: testHouseholdOf(userId),
          name,
          today: TODAY,
        })
      ).resolves.toEqual([]);
    }
    expect(await listPantryIngredientsByHousehold(testHouseholdOf(userId))).toEqual([]);
  });

  it("keeps each food a typed text joins, together or offered instead", async () => {
    const [zout, peper, boter, olie] = await recipeLines("zout", "peper", "boter", "olie");
    const id = crypto.randomUUID();
    const added = await addToPantry(id, {
      userId,
      householdId: testHouseholdOf(userId),
      name: "zout en peper",
      today: TODAY,
    });

    expect(added).toMatchObject([
      { item: { id, ingredientId: zout!.ingredientId, name: "zout" }, created: true },
      { item: { ingredientId: peper!.ingredientId, name: "peper" }, created: true },
    ]);
    await expect(
      addToPantry(crypto.randomUUID(), {
        userId,
        householdId: testHouseholdOf(userId),
        name: "boter of olie",
        today: TODAY,
      })
    ).resolves.toMatchObject([
      { item: { ingredientId: boter!.ingredientId }, created: true },
      { item: { ingredientId: olie!.ingredientId }, created: true },
    ]);
    expect(await pantry()).toHaveLength(4);
  });

  it("gives each food a text names the amount, unit and date", async () => {
    const [, peper] = await recipeLines("zout", "peper");
    const actor = { userId, householdId: testHouseholdOf(userId), today: TODAY };
    const entry = { amount: 2, unit: "jar", expiryDate: "2026-12-20" };

    await expect(
      addToPantry(crypto.randomUUID(), { ...actor, stock: entry, name: "zout en peper" })
    ).resolves.toMatchObject([
      { item: { name: "zout", ...entry }, created: true },
      { item: { name: "peper", ...entry }, created: true },
    ]);
    await expect(
      addPickedToPantry(crypto.randomUUID(), {
        ...actor,
        stock: entry,
        ingredientId: peper!.ingredientId!,
      })
    ).resolves.toMatchObject([
      { item: { name: "peper", ...entry, amount: 4 }, created: false, updated: true },
    ]);
  });

  it("keeps a picked food as picked, once per household", async () => {
    const [line] = await recipeLines("onions, diced");
    const first = await addPickedToPantry(crypto.randomUUID(), {
      userId,
      householdId: testHouseholdOf(userId),
      ingredientId: line!.ingredientId!,
      today: TODAY,
    });
    const again = await addPickedToPantry(crypto.randomUUID(), {
      userId,
      householdId: testHouseholdOf(userId),
      ingredientId: line!.ingredientId!,
      today: TODAY,
    });

    expect(first).toMatchObject([{ item: { ingredientId: line!.ingredientId }, created: true }]);
    expect(again).toEqual([{ item: first[0]!.item, created: false, updated: false }]);
    await expect(
      addPickedToPantry(crypto.randomUUID(), {
        userId,
        householdId: testHouseholdOf(userId),
        ingredientId: crypto.randomUUID(),
        today: TODAY,
      })
    ).resolves.toEqual([]);
  });
});
