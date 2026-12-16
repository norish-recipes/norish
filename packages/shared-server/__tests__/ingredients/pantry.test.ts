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
  inRepositoryTransaction,
  joinTestHousehold,
  mintTestFood,
  testHouseholdOf,
} from "@norish/db/__tests__/helpers/db-test-helpers";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { findHouseholdBarcode } from "@norish/db/repositories/barcodes";
import { addToJunkPile } from "@norish/db/repositories/ingredient-junk-pile";
import { listPantryIngredientsByHousehold } from "@norish/db/repositories/pantry";
import { addPickedToPantry, addToPantry } from "@norish/shared-server/ingredients/pantry";
import { withResolvedIngredients } from "@norish/shared-server/ingredients/recipe-lines";
import { forgetSpellingRules } from "@norish/shared-server/ingredients/resolver";
import {
  KEPT_FOODS,
  OTHER_FOODS,
  TYPED_PANTRY_TEXTS,
} from "@norish/shared/__tests__/lib/typed-pantry-texts";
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
    expect(second).toEqual([
      { item: first[0]!.item, created: false, updated: false, removedIds: [] },
    ]);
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

  describe("a typed comma", () => {
    const entry = { amount: 2, unit: "jar", expiryDate: "2026-12-20" };
    const add = (name: string, id: string = crypto.randomUUID()) =>
      addToPantry(id, {
        userId,
        householdId: testHouseholdOf(userId),
        name,
        today: TODAY,
        splitCommas: true,
        stock: entry,
      });
    const names = (added: Awaited<ReturnType<typeof add>>) => added.map(({ item }) => item.name);

    it.each(TYPED_PANTRY_TEXTS)("adds $added for $text", async ({ text, sent = text, added }) => {
      for (const food of [...KEPT_FOODS, ...OTHER_FOODS]) {
        await mintTestFood(testHouseholdOf(userId), food);
      }
      for (const food of KEPT_FOODS) await add(food);

      expect(names(await add(sent))).toEqual(added);
      // Again, each is the food added before it.
      expect(names(await add(text))).toEqual(added);
    });

    it("separates foods, known or not, each with the amount, unit and date", async () => {
      await recipeLines("bread");
      const id = crypto.randomUUID();

      await expect(add("bread, quinoa flakes", id)).resolves.toMatchObject([
        { item: { id, name: "bread", ...entry }, created: true },
        { item: { name: "quinoa flakes", ...entry }, created: true },
      ]);
    });

    it("goes with the words that join foods, and names each food once", async () => {
      await recipeLines("zout", "peper", "boter", "olie");

      expect(names(await add("zout en peper, zout, boter of olie, en kaas"))).toEqual([
        "zout",
        "peper",
        "boter",
        "olie",
        "kaas",
      ]);
      expect(await pantry()).toMatchObject(Array.from({ length: 5 }, () => entry));
    });

    it("separates nothing in brackets, between digits or in a text known whole", async () => {
      await mintTestFood(testHouseholdOf(userId), "salt, pepper");

      expect(names(await add("salt, pepper"))).toEqual(["salt, pepper"]);
      expect(await add("tomatoes (red, ripe)")).toHaveLength(1);
      expect(await add("melk 1,5%")).toHaveLength(1);
    });

    it("adds nothing for a piece that is empty, names no food or is on the junk pile", async () => {
      const householdId = testHouseholdOf(userId);

      await inRepositoryTransaction((tx) =>
        addToJunkPile(tx, householdId, ["to taste", "boneless"], { reason: "seed" })
      );
      forgetSpellingRules();
      const id = crypto.randomUUID();

      await expect(add("200g, bread,, to taste, ", id)).resolves.toMatchObject([
        { item: { id, name: "bread" } },
      ]);
      await expect(add("to taste, boneless")).resolves.toEqual([]);
      expect(await pantry()).toHaveLength(1);
    });

    it("separates nothing where the caller does not ask for it", async () => {
      await recipeLines("onions", "diced");

      await expect(
        addToPantry(crypto.randomUUID(), {
          userId,
          householdId: testHouseholdOf(userId),
          name: "onions, diced",
          today: TODAY,
        })
      ).resolves.toMatchObject([{ item: { name: "onions" } }]);
      expect(await pantry()).toHaveLength(1);
    });

    it("keeps a text known whole though a piece of it is on the junk pile", async () => {
      const householdId = testHouseholdOf(userId);
      const whole = await mintTestFood(householdId, "chicken, boneless");

      await mintTestFood(householdId, "chicken");
      await inRepositoryTransaction((tx) =>
        addToJunkPile(tx, householdId, ["boneless"], { reason: "seed" })
      );
      forgetSpellingRules();

      await expect(add("chicken, boneless")).resolves.toMatchObject([
        { item: { ingredientId: whole.ingredientId, name: "chicken, boneless" } },
      ]);
    });

    it("separates foods though the household knows the text without its comma", async () => {
      const householdId = testHouseholdOf(userId);

      await mintTestFood(householdId, "coconut milk");
      await mintTestFood(householdId, "sweet, red onion");

      expect(names(await add("coconut, milk"))).toEqual(["coconut", "milk"]);
      expect(names(await add("sweet red, onion"))).toEqual(["sweet red", "onion"]);
      expect(names(await add("coconut milk"))).toEqual(["coconut milk"]);
    });

    it("drops an and before the last food only, unless that food is known by it", async () => {
      const butter = "I Can't Believe It's Not Butter";

      // Polish "i" is "and".
      expect(names(await add("bread, milk, i eggs"))).toEqual(["bread", "milk", "eggs"]);
      expect(names(await add(`flour, ${butter}, salt`))).toEqual(["flour", butter, "salt"]);
      await mintTestFood(testHouseholdOf(userId), butter);
      expect(names(await add(`sugar, ${butter}`))).toEqual(["sugar", butter]);
      await mintTestFood(testHouseholdOf(userId), "I Love Milk 1,5%");
      expect(names(await add("rice, I Love Milk 1,5%"))).toEqual(["rice", "I Love Milk 1,5%"]);
    });

    it("reads a comma with nothing beside it as none", async () => {
      for (const text of ["bread,", ",bread"]) {
        expect(names(await add(text)), text).toEqual(["bread"]);
      }
      expect(names(await add("bread,, milk"))).toEqual(["bread", "milk"]);
      expect(await pantry()).toHaveLength(2);
    });

    it("still starts the preparation in a recipe line", async () => {
      const lines = await recipeLines("onions, finely shredded");

      expect(lines).toMatchObject([
        { joined: null, ingredientName: "onions, finely shredded", foods: [{ name: "onions" }] },
      ]);
    });
  });

  it("reads a To add row's name as one food, its amount once and its code taught", async () => {
    const householdId = testHouseholdOf(userId);

    for (const food of ["fish", "chips", "macaroni", "cheese"])
      await mintTestFood(householdId, food);
    const add = (name: string, barcode?: { code: string; size: { amount: number; unit: null } }) =>
      addToPantry(crypto.randomUUID(), {
        userId,
        householdId,
        name,
        today: TODAY,
        oneFood: true,
        stock: { amount: 2, unit: null, expiryDate: null },
        barcode,
      });
    const size = { amount: 1, unit: null };

    await expect(add("Fish and chips", { code: "8718907412305", size })).resolves.toMatchObject([
      { item: { name: "Fish and chips", amount: 2 }, created: true },
    ]);
    await expect(add("macaroni and cheese")).resolves.toMatchObject([
      { item: { name: "macaroni and cheese", amount: 2 }, created: true },
    ]);
    expect(await pantry()).toHaveLength(2);
    await expect(findHouseholdBarcode(householdId, "8718907412305")).resolves.toMatchObject({
      name: "Fish and chips",
      amount: 1,
    });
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
    expect(again).toEqual([
      { item: first[0]!.item, created: false, updated: false, removedIds: [] },
    ]);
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
