// @vitest-environment node
/**
 * Leaves and joins racing the writes they read to decide (ADR-0041): the test holds a lock, each
 * operation is seen waiting on it, the test lets go, and every settlement and both invariants hold.
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { isStaleIngredientReference } from "@norish/db/repositories/constraint-violation";
import {
  deleteAccount,
  getHouseholdIdForUser,
  joinHousehold,
  moveToHouseholdOfOne,
} from "@norish/db/repositories/households";
import { renameCatalogueIngredient } from "@norish/db/repositories/ingredient-catalogue";
import { findRowsNamingFood } from "@norish/db/repositories/ingredient-cleanup";
import { mergeCatalogueIngredients } from "@norish/db/repositories/ingredient-relocation";
import {
  addEntry,
  appendRecipeEntriesTx,
  deleteEntry,
  mergeEntries,
  recipeEntryNames,
  replaceRecipeEntryIdsTx,
} from "@norish/db/repositories/list-entries";
import * as recipeRepository from "@norish/db/repositories/recipes";
import { appendRecipeTags } from "@norish/db/repositories/tags";
import {
  groceries,
  households,
  householdUsers,
  ingredientAliases,
  ingredients,
  recipes,
  tags,
} from "@norish/db/schema";

// @boundaries-ignore shared-server depends on db, so db's tests reach its resolver by path
import { withResolvedIngredients } from "../../../../../shared-server/src/ingredients/recipe-lines";
// @boundaries-ignore shared-server depends on db, so db's tests reach its resolver by path
import { resolveAgain } from "../../../../../shared-server/src/ingredients/resolve-again";
import {
  addTestGrocery,
  createTestRecipe,
  createTestUser,
  getTestDb,
  insertTestRecipeLine,
  mintTestFood,
  readTestIngredient,
  readTestSpelling,
  testLineAliasIds,
  testLineFoodNames,
} from "../../../helpers/db-test-helpers";
import { expectNothingForeign } from "../../../helpers/household-invariants";
import { raceBehind, waitOutDeadlockChecks } from "../../../helpers/lock-race";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

const fulfilled = (value: unknown) => ({ status: "fulfilled", value });

describe("household move races", () => {
  const testBase = new RepositoryTestBase("test_household_move_races");

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    await testBase.beforeEachTest();
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function householdOf(userId: string): Promise<string> {
    return (await getHouseholdIdForUser(userId))!;
  }

  async function sharedHousehold() {
    const admin = (await createTestUser())!;
    const member = (await createTestUser())!;
    const householdId = await householdOf(admin.id);

    await joinHousehold(member.id, { householdId });

    return { admin, member, householdId };
  }

  /** The test's transaction holds `table`'s row `id`. */
  const holdRow =
    (
      table:
        typeof recipes | typeof ingredients | typeof tags | typeof households | typeof groceries,
      id: string
    ) =>
    (tx: Parameters<Parameters<ReturnType<typeof getTestDb>["transaction"]>[0]>[0]) =>
      tx.select({ id: table.id }).from(table).where(eq(table.id, id)).for("update");

  it("a save of the leaver's recipe resolved before the leave is sent back to resolve again", async () => {
    const { member, householdId } = await sharedHousehold();
    const recipe = await createTestRecipe(member.id);
    const line = {
      ingredientId: null,
      ingredientName: "gochujang",
      amount: 1,
      unit: null,
      systemUsed: "metric" as const,
      order: 0,
    };
    const resolvedInOld = await withResolvedIngredients(
      { systemUsed: "metric", recipeIngredients: [line] },
      { userId: member.id, householdId }
    );

    // The leave moves the recipe row first, so the save's update waits for it and then sees it moved.
    const settled = await raceBehind(holdRow(recipes, recipe.id), [
      () => moveToHouseholdOfOne(householdId, member.id, "Left household"),
      () => recipeRepository.updateRecipeWithRefs(recipe.id, member.id, resolvedInOld),
    ]);

    expect(settled[0]).toEqual(fulfilled(expect.objectContaining({ applied: true })));
    expect(settled[1]?.status).toBe("rejected");
    expect(isStaleIngredientReference((settled[1] as PromiseRejectedResult).reason)).toBe(true);

    const resolvedAgain = await withResolvedIngredients(
      { systemUsed: "metric", recipeIngredients: [line] },
      { userId: member.id, householdId: await householdOf(member.id) }
    );

    await recipeRepository.updateRecipeWithRefs(recipe.id, member.id, resolvedAgain);
    const [stored] = (await recipeRepository.getRecipeFull(recipe.id))!.recipeIngredients;

    expect((await testLineFoodNames(stored!.id!)).map((one) => one.food)).toEqual(["gochujang"]);
    await expectNothingForeign();
  });

  it("a unit conversion of the leaver's recipe waiting on the leave writes its copy after it", async () => {
    const { member, householdId } = await sharedHousehold();
    const recipe = await createTestRecipe(member.id);
    const holdMembership = (
      tx: Parameters<Parameters<ReturnType<typeof getTestDb>["transaction"]>[0]>[0]
    ) =>
      tx
        .select({ userId: householdUsers.userId })
        .from(householdUsers)
        .where(eq(householdUsers.userId, member.id))
        .for("update");
    const line = {
      recipeId: recipe.id,
      ingredientId: null,
      ingredientName: "salt",
      amount: 1,
      unit: "tsp",
      systemUsed: "us" as const,
      order: 0,
    };

    // The leave holds the household and waits on its membership; the conversion comes in behind.
    const settled = await raceBehind(holdMembership, [
      () => moveToHouseholdOfOne(householdId, member.id, "Left household"),
      () =>
        recipeRepository.writeConvertedCopy(
          recipe.id,
          { from: "metric", to: "us" },
          recipe.version,
          [],
          [line],
          new Map([["salt", null]])
        ),
    ]);

    expect(settled).toEqual([
      fulfilled(expect.objectContaining({ applied: true })),
      fulfilled(expect.objectContaining({ applied: true })),
    ]);
    const stored = (await recipeRepository.getRecipeFull(recipe.id))!;

    expect(stored.systemUsed).toBe("us");
    expect(stored.recipeIngredients.map((one) => one.ingredientName)).toEqual(["salt"]);
    await expectNothingForeign();
  });

  it("Tag enrichment finishing after a leave attaches the leaver's household's entry", async () => {
    const { member, householdId } = await sharedHousehold();
    const recipe = await createTestRecipe(member.id);

    const settled = await raceBehind(holdRow(households, householdId), [
      () => moveToHouseholdOfOne(householdId, member.id, "Left household"),
      () => appendRecipeTags(recipe.id, ["Spicy"]),
    ]);

    expect(settled.map((one) => one.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await recipeEntryNames("tag", recipe.id)).toEqual(["Spicy"]);
    await expectNothingForeign();
  });

  it("re-resolution read before a leave resolves the leaver's line in their new household", async () => {
    const { member, householdId } = await sharedHousehold();
    const kimchi = await mintTestFood(householdId, "kimchi");
    const recipe = await createTestRecipe(member.id);
    const line = await insertTestRecipeLine({ recipeId: recipe.id, name: "kimchi" }, [
      kimchi.aliasId,
    ]);
    const naming = await getTestDb().transaction((tx) =>
      findRowsNamingFood(tx, kimchi.ingredientId)
    );

    await moveToHouseholdOfOne(householdId, member.id, "Left household");
    await resolveAgain(naming, "repoint");

    expect(await testLineFoodNames(line.id)).toEqual([expect.objectContaining({ food: "kimchi" })]);
    await expectNothingForeign();
  });

  it("an editor's Cuisine of the old household takes the leaver's copy of it", async () => {
    const { member, householdId } = await sharedHousehold();
    const recipe = await createTestRecipe(member.id);

    await getTestDb().transaction((tx) =>
      appendRecipeEntriesTx(tx, "cuisine", recipe.id, ["Fusion"])
    );
    const fusion = (await addEntry("cuisine", householdId, "Fusion"))!.entry;

    await moveToHouseholdOfOne(householdId, member.id, "Left household");
    await getTestDb().transaction((tx) =>
      replaceRecipeEntryIdsTx(tx, "cuisine", recipe.id, [fusion.id])
    );

    expect(await recipeEntryNames("cuisine", recipe.id)).toEqual(["Fusion"]);
    await expectNothingForeign();
  });

  it.each(["leave first", "delete first"] as const)(
    "a housemate deleting a Tag the leaver's recipe carries: %s",
    async (order) => {
      const { member, householdId } = await sharedHousehold();
      const recipe = await createTestRecipe(member.id);

      await getTestDb().transaction((tx) => appendRecipeEntriesTx(tx, "tag", recipe.id, ["Spicy"]));
      const spicy = (await addEntry("tag", householdId, "Spicy"))!.entry;
      const leave = () => moveToHouseholdOfOne(householdId, member.id, "Left household");
      const remove = () => deleteEntry("tag", householdId, spicy);

      const settled = await raceBehind(
        holdRow(tags, spicy.id),
        order === "leave first" ? [leave, remove] : [remove, leave]
      );

      expect(settled.map((one) => one.status)).toEqual(["fulfilled", "fulfilled"]);
      expect(await recipeEntryNames("tag", recipe.id)).toEqual(
        order === "leave first" ? ["Spicy"] : []
      );
      await expectNothingForeign();
    }
  );

  it("a housemate merging a Tag the leaver's recipe carries into another, before the leave", async () => {
    const { member, householdId } = await sharedHousehold();
    const recipe = await createTestRecipe(member.id);

    await getTestDb().transaction((tx) => appendRecipeEntriesTx(tx, "tag", recipe.id, ["Spicy"]));
    const spicy = (await addEntry("tag", householdId, "Spicy"))!.entry;
    const hot = (await addEntry("tag", householdId, "Hot"))!.entry;

    const settled = await raceBehind(holdRow(tags, spicy.id), [
      () => mergeEntries("tag", householdId, spicy, hot),
      () => moveToHouseholdOfOne(householdId, member.id, "Left household"),
    ]);

    expect(settled.map((one) => one.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await recipeEntryNames("tag", recipe.id)).toEqual(["Hot"]);
    await expectNothingForeign();
  });

  it.each(["leave first", "merge first"] as const)(
    "a housemate merging a food the leaver's line names: %s",
    async (order) => {
      const { member, householdId } = await sharedHousehold();
      const soja = await mintTestFood(householdId, "soja");
      const soy = await mintTestFood(householdId, "soy");
      const recipe = await createTestRecipe(member.id);
      const line = await insertTestRecipeLine({ recipeId: recipe.id, name: "soja" }, [
        soja.aliasId,
      ]);
      const leave = () => moveToHouseholdOfOne(householdId, member.id, "Left household");
      const merge = () =>
        getTestDb().transaction((tx) =>
          mergeCatalogueIngredients(tx, soja.ingredientId, soy.ingredientId)
        );

      const settled = await raceBehind(
        holdRow(ingredients, soja.ingredientId),
        order === "leave first" ? [leave, merge] : [merge, leave]
      );

      expect(settled.map((one) => one.status)).toEqual(["fulfilled", "fulfilled"]);
      const [aliasId] = await testLineAliasIds(line.id);
      const [food] = await getTestDb()
        .select({ name: ingredients.name, householdId: ingredients.householdId })
        .from(ingredientAliases)
        .innerJoin(ingredients, eq(ingredients.id, ingredientAliases.ingredientId))
        .where(eq(ingredientAliases.id, aliasId!));

      // The leaver keeps what the line named when it left: the food, or the one it merged into.
      expect(food).toEqual({
        name: order === "leave first" ? "soja" : "soy",
        householdId: await householdOf(member.id),
      });
      expect(await readTestIngredient(soja.ingredientId)).toBeNull();
      await expectNothingForeign();
    }
  );

  it("two joins into one household both merge in, one after the other", async () => {
    const host = (await createTestUser())!;
    const first = (await createTestUser())!;
    const second = (await createTestUser())!;
    const into = await householdOf(host.id);

    for (const joiner of [first, second]) {
      const food = await mintTestFood(await householdOf(joiner.id), "ui");
      const recipe = await createTestRecipe(joiner.id);

      await insertTestRecipeLine({ recipeId: recipe.id, name: "ui" }, [food.aliasId]);
    }

    const settled = await raceBehind(holdRow(households, into), [
      () => joinHousehold(first.id, { householdId: into }),
      () => joinHousehold(second.id, { householdId: into }),
    ]);

    expect(settled).toEqual([
      fulfilled(expect.objectContaining({ joined: expect.anything() })),
      fulfilled(expect.objectContaining({ joined: expect.anything() })),
    ]);
    const uis = await getTestDb()
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(eq(ingredients.householdId, into));

    expect(uis).toHaveLength(1);
    await expectNothingForeign();
  });

  it.each(["leave first", "deletion first"] as const)(
    "the leave and the deletion of the household's last other member: %s",
    async (order) => {
      const { admin, member, householdId } = await sharedHousehold();
      const food = await mintTestFood(householdId, "kimchi");
      const recipe = await createTestRecipe(member.id);
      const line = await insertTestRecipeLine({ recipeId: recipe.id, name: "kimchi" }, [
        food.aliasId,
      ]);

      await getTestDb().transaction((tx) => appendRecipeEntriesTx(tx, "tag", recipe.id, ["Spicy"]));
      const leave = () => moveToHouseholdOfOne(householdId, member.id, "Left household");
      const erase = () => deleteAccount(admin.id);

      const settled = await raceBehind(
        holdRow(households, householdId),
        order === "leave first" ? [leave, erase] : [erase, leave]
      );

      if (order === "leave first") {
        expect(settled.map((one) => one.status)).toEqual(["fulfilled", "fulfilled"]);
      } else {
        // The admin's deletion hands the household to the member, who is then its last member.
        expect(settled[0]?.status).toBe("fulfilled");
        expect(settled[1]?.status).toBe("rejected");
      }
      expect((await testLineFoodNames(line.id)).map((one) => one.food)).toEqual(["kimchi"]);
      expect(await recipeEntryNames("tag", recipe.id)).toEqual(["Spicy"]);
      await expectNothingForeign();
    }
  );

  it("a housemate merging away the food a join merges into: the join takes the merged food", async () => {
    const host = (await createTestUser())!;
    const joiner = (await createTestUser())!;
    const into = await householdOf(host.id);
    const theirs = await mintTestFood(into, "ui");
    const onion = await mintTestFood(into, "onion");
    const mine = await mintTestFood(await householdOf(joiner.id), "ui");
    const recipe = await createTestRecipe(joiner.id);
    const line = await insertTestRecipeLine({ recipeId: recipe.id, name: "ui" }, [mine.aliasId]);

    const settled = await raceBehind(holdRow(ingredients, theirs.ingredientId), [
      () =>
        getTestDb().transaction((tx) =>
          mergeCatalogueIngredients(tx, theirs.ingredientId, onion.ingredientId)
        ),
      () => joinHousehold(joiner.id, { householdId: into }),
    ]);

    expect(settled).toEqual([
      fulfilled(true),
      fulfilled(expect.objectContaining({ leftHouseholdId: expect.any(String) })),
    ]);
    // "ui" is onion's spelling now, so the joiner's food merges into onion and its line takes it.
    expect(await testLineAliasIds(line.id)).toEqual([theirs.aliasId]);
    expect((await readTestSpelling(theirs.aliasId))?.ingredientId).toBe(onion.ingredientId);
    expect(await readTestIngredient(mine.ingredientId)).toBeNull();
    expect(await readTestIngredient(theirs.ingredientId)).toBeNull();
    await expectNothingForeign();
  });

  it("a housemate renaming a food to the joiner's food's name while the join waits", async () => {
    const host = (await createTestUser())!;
    const joiner = (await createTestUser())!;
    const into = await householdOf(host.id);
    const shallot = await mintTestFood(into, "sjalot");
    const mine = await mintTestFood(await householdOf(joiner.id), "ui");
    const recipe = await createTestRecipe(joiner.id);
    const line = await insertTestRecipeLine({ recipeId: recipe.id, name: "ui" }, [mine.aliasId]);

    // The rename is the held write: the join, which read no "ui", waits on the name it takes.
    const settled = await raceBehind(
      (tx) => renameCatalogueIngredient(tx, shallot.ingredientId, "ui", into),
      [() => joinHousehold(joiner.id, { householdId: into })]
    );

    // Refused on the name, the join tries again and merges into the renamed food.
    expect(settled).toEqual([
      fulfilled(expect.objectContaining({ leftHouseholdId: expect.any(String) })),
    ]);
    expect(await readTestIngredient(mine.ingredientId)).toBeNull();
    expect((await readTestIngredient(shallot.ingredientId))?.name).toBe("ui");
    expect((await testLineFoodNames(line.id)).map((one) => one.food)).toEqual(["ui"]);
    expect((await readTestSpelling(mine.aliasId))?.ingredientId).toBe(shallot.ingredientId);
    await expectNothingForeign();
  });

  it.each(["join", "food merge", "re-resolution"] as const)(
    "a %s behind an add to the list it writes waits for the add, neither losing a deadlock",
    async (kind) => {
      const user = (await createTestUser())!;
      const host = (await createTestUser())!;
      const householdId = await householdOf(user.id);
      const old = await mintTestFood(householdId, "sjalot");
      const kept = await mintTestFood(householdId, "ui");
      const line = (name: string, food: typeof old) =>
        addTestGrocery(user.id, {
          name,
          ingredientAliasId: food.aliasId,
          ingredientId: food.ingredientId,
        });
      const first = await line("sjalot", old);
      const held = await line("ui", kept);
      const last = await line("ui", kept);
      const write = {
        join: async () => joinHousehold(user.id, { householdId: await householdOf(host.id) }),
        "food merge": () =>
          getTestDb().transaction((tx) =>
            mergeCatalogueIngredients(tx, old.ingredientId, kept.ingredientId)
          ),
        // It has written the last line when it comes to the first, which the add shifted.
        "re-resolution": () =>
          resolveAgain(
            {
              lines: [],
              groceries: [last, first].map(({ id, name }) => ({ id, name, householdId })),
              recurring: [],
            },
            "repoint"
          ),
      }[kind];

      // The add shifts the first line and waits on the held one, its insert still to come.
      const settled = await raceBehind(
        holdRow(groceries, held.id),
        [() => line("ui", kept), write],
        // A join that loses a deadlock tries again, hiding it; the add does not.
        waitOutDeadlockChecks
      );

      expect(settled.map((one) => one.status)).toEqual(["fulfilled", "fulfilled"]);
      await expectNothingForeign();
    }
  );
});
