// @vitest-environment node
/** A live meal plan Household Share shows the sharing household's own plan, read-only and with
 * nothing of who planned it, and opens its planned recipes without listing them (ADR-0045). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ServerConfigKeys } from "@norish/config/zod/server-config";
import { getRecipeInfoForGroceries } from "@norish/db/repositories/groceries";
import { findRecipeLineAliases } from "@norish/db/repositories/ingredient-aliases";
import { listLibrary } from "@norish/db/repositories/library";
import {
  findLinesOutsideCatalogue,
  findRecipeFoodsOutsideCatalogue,
} from "@norish/db/repositories/line-readings";
import {
  createPlannedItem,
  createPlannedItemFrom,
  getPlannedItemById,
  listPlannedItemsByHouseholdAndDateRange,
  listPlansNaming,
  listSharedPlanItems,
  moveItem,
} from "@norish/db/repositories/planned-items";
import {
  buildPolicyCondition,
  deleteRecipesByIds,
  sharedPlanRecipeIds,
} from "@norish/db/repositories/recipes";
import { setConfig } from "@norish/db/repositories/server-config";
import { getSharedPlanEntryRecipe } from "@norish/db/repositories/share-links";
import { householdShares, recipes } from "@norish/db/schema";

import {
  createTestIngredient,
  createTestRecipe,
  createTestRecipeIngredients,
  createTestUser,
  getTestDb,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

const DAY = "2026-12-01";

async function setView(view: "everyone" | "household") {
  await setConfig(
    ServerConfigKeys.RECIPE_PERMISSION_POLICY,
    { view, edit: "household", delete: "household" },
    null,
    false
  );
}

/** A share of `from`'s household's meal plan to `to`'s, accepted now. */
async function sharePlan(
  from: string,
  to: string,
  values: Partial<typeof householdShares.$inferInsert> = {}
) {
  await getTestDb()
    .insert(householdShares)
    .values({
      sharingHouseholdId: testHouseholdOf(from),
      receivingHouseholdId: testHouseholdOf(to),
      recipes: false,
      mealPlan: true,
      expiryPolicy: "forever",
      inviteTokenHash: crypto.randomUUID(),
      inviteExpiresAt: new Date(),
      acceptedAt: new Date(),
      ...values,
    });
}

const plan = (
  userId: string,
  values: { recipeId?: string; title?: string; itemType?: "recipe" | "note" }
) =>
  createPlannedItem({
    householdId: testHouseholdOf(userId),
    userId,
    date: DAY,
    slot: "Dinner",
    itemType: values.itemType ?? (values.recipeId ? "recipe" : "note"),
    recipeId: values.recipeId ?? null,
    title: values.title ?? null,
  });

describe("meal plan Household Shares", () => {
  const testBase = new RepositoryTestBase("test_shared_plan_reach");
  let smith: string;
  let jones: string;
  let third: string;
  let stew: string;
  let unplanned: string;
  let pie: string;

  /** What lists and every computation over the reader's recipes reach: never a plan-only one. */
  const listed = async (reader: string) => {
    const rows = await getTestDb()
      .select({ id: recipes.id })
      .from(recipes)
      .where(
        await buildPolicyCondition({ householdId: testHouseholdOf(reader) }, recipes.householdId)
      );

    return rows
      .map((row) => row.id)
      .filter((id) => [stew, unplanned, pie].includes(id))
      .sort();
  };

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    // The Smiths share their plan with the Joneses; a third household shares its plan with the
    // Smiths, and the Smiths planned the third household's pie.
    smith = user.id;
    jones = (await createTestUser({ name: "Jones" })).id;
    third = (await createTestUser({ name: "Third" })).id;
    stew = (await createTestRecipe(smith, { name: "Stew" })).id;
    unplanned = (await createTestRecipe(smith, { name: "Unplanned" })).id;
    pie = (await createTestRecipe(third, { name: "Pie" })).id;
    await plan(smith, { recipeId: stew });
    await plan(smith, { recipeId: pie });
    await plan(smith, { title: "Leftovers" });
    await plan(third, { title: "Third's note" });
    await sharePlan(third, smith);
    await setView("household");
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  /** The Smiths' entries as the Joneses read them, and Add to plan's lookup of each. */
  const readByJones = () =>
    listSharedPlanItems(testHouseholdOf(jones), [testHouseholdOf(smith)], DAY, DAY);
  const addable = async (entryId: string) =>
    (await getSharedPlanEntryRecipe(testHouseholdOf(jones), [testHouseholdOf(smith)], entryId))
      ?.recipeId ?? null;

  it("reads a plan's entries with nothing of who planned them, their numbers or their times", async () => {
    const entries = await readByJones();
    const own = await listPlannedItemsByHouseholdAndDateRange(testHouseholdOf(smith), DAY, DAY);

    expect(entries.map((entry) => entry.id)).toEqual(own.map((entry) => entry.id));
    for (const entry of entries) {
      expect(entry).toMatchObject({
        householdId: testHouseholdOf(smith),
        userId: null,
        servings: null,
        calories: null,
        joinedHouseholdId: null,
      });
      for (const key of ["sourcePlannedItemId", "createdAt", "updatedAt"]) {
        expect(entry).not.toHaveProperty(key);
      }
    }
    expect(
      entries.map(({ recipeId, recipeName, title }) => ({ recipeId, recipeName, title }))
    ).toEqual([
      { recipeId: stew, recipeName: "Stew", title: null },
      // Another household's recipe the reader may not view: planned, naming nothing.
      { recipeId: null, recipeName: null, title: null },
      { recipeId: null, recipeName: null, title: "Leftovers" },
    ]);
  });

  it("names another household's recipe while the reader may view it, and adds only what it names", async () => {
    const [stewEntry, pieEntry] = await readByJones();

    expect(await addable(stewEntry!.id)).toBe(stew);
    expect(await addable(pieEntry!.id)).toBeNull();

    await setView("everyone");
    const [, everyonePie] = await readByJones();

    expect(everyonePie).toMatchObject({ recipeId: pie, recipeName: "Pie" });
    expect(await addable(pieEntry!.id)).toBe(pie);
  });

  describe("an own entry added from another household's", () => {
    /** The Joneses add the Smiths' stew to their plan, from `source` (the Smiths' entry if none). */
    const addStew = async (source?: string) => {
      const stewEntry = (await readByJones())[0]!;
      const { item } = await createPlannedItemFrom({
        householdId: testHouseholdOf(jones),
        userId: jones,
        date: DAY,
        slot: "Dinner",
        itemType: "recipe",
        recipeId: stew,
        sourcePlannedItemId: source ?? stewEntry.id,
      });

      return { added: item, stewEntry };
    };
    const joined = async () => {
      const own = await listPlannedItemsByHouseholdAndDateRange(testHouseholdOf(jones), DAY, DAY);

      for (const entry of own) expect(entry).not.toHaveProperty("sourcePlannedItemId");

      return own.map((entry) => entry.joinedHouseholdId);
    };

    it("is joined with that household while its entry shows there on its day and slot", async () => {
      await sharePlan(smith, jones);
      const { stewEntry } = await addStew();

      expect(await joined()).toEqual([testHouseholdOf(smith)]);
      const layered = await listSharedPlanItems(
        testHouseholdOf(jones),
        [testHouseholdOf(smith)],
        DAY,
        DAY,
        true
      );

      expect(layered.map((entry) => entry.id)).not.toContain(stewEntry.id);
      expect((await readByJones()).map((entry) => entry.id)).toContain(stewEntry.id);
    });

    it("is joined with nothing once the share ends or the source moves", async () => {
      await sharePlan(smith, jones);
      const { stewEntry } = await addStew();

      await getTestDb().update(householdShares).set({ endedAt: new Date() });
      expect(await joined()).toEqual([null]);

      await sharePlan(smith, jones);
      const source = await getPlannedItemById(stewEntry.id, testHouseholdOf(smith));

      await moveItem(testHouseholdOf(smith), stewEntry.id, DAY, "Lunch", 0, source!.version);
      expect(await joined()).toEqual([null]);
    });

    it("is joined with nothing when added from a Share Link of a plan not shared", async () => {
      const [thirdNote] = await listPlannedItemsByHouseholdAndDateRange(
        testHouseholdOf(third),
        DAY,
        DAY
      );

      await sharePlan(smith, jones);
      await addStew(thirdNote!.id);

      expect(await joined()).toEqual([null]);
    });
  });

  it("names the plans a recipe's change or deletion reaches", async () => {
    await plan(jones, { itemType: "note", recipeId: stew, title: "Their stew" });

    // A note that links a recipe shows its text alone: only its deletion changes it.
    expect(await listPlansNaming([stew, pie])).toEqual([testHouseholdOf(smith)]);
    const { changedPlans } = await deleteRecipesByIds([{ id: stew, version: 1 }]);

    expect(changedPlans.sort()).toEqual([testHouseholdOf(smith), testHouseholdOf(jones)].sort());
  });

  it("reads nothing outside the range or for no household", async () => {
    expect(
      await listSharedPlanItems(
        testHouseholdOf(jones),
        [testHouseholdOf(smith)],
        "2026-12-02",
        "2026-12-09"
      )
    ).toEqual([]);
    expect(await listSharedPlanItems(testHouseholdOf(jones), [], DAY, DAY)).toEqual([]);
  });

  it("opens only the sharing household's own planned recipes while the share is live", async () => {
    expect(await sharedPlanRecipeIds(testHouseholdOf(jones), [stew, unplanned, pie])).toEqual(
      new Set()
    );
    expect(await listed(jones)).toEqual([]);

    await sharePlan(smith, jones);

    expect(await sharedPlanRecipeIds(testHouseholdOf(jones), [stew, unplanned, pie])).toEqual(
      new Set([stew])
    );
    expect(await listed(jones)).toEqual([]);
  });

  it("opens no recipe a note links: a shared note shows its text alone", async () => {
    const note = await plan(smith, { itemType: "note", recipeId: unplanned, title: "Try this" });

    await sharePlan(smith, jones);

    expect(await sharedPlanRecipeIds(testHouseholdOf(jones), [stew, unplanned])).toEqual(
      new Set([stew])
    );
    const [shared] = (await readByJones()).filter((entry) => entry.id === note.id);

    expect(shared).toMatchObject({ recipeId: null, recipeName: null, title: "Try this" });
    expect(await addable(note.id)).toBeNull();

    await setView("everyone");
    const [underEveryone] = (await readByJones()).filter((entry) => entry.id === note.id);

    expect(underEveryone).toMatchObject({ recipeId: null, recipeName: null });
  });

  it("never lists a recipe it opens through a shared plan", async () => {
    await sharePlan(smith, jones);

    const library = await listLibrary(
      { userId: jones, householdId: testHouseholdOf(jones) },
      { limit: 50 }
    );

    expect(library.items.some((item) => item.kind === "recipe" && item.recipe.id === stew)).toBe(
      false
    );
  });

  it("reads a plan-only recipe's lines for its page, never in the pantry, list or Library", async () => {
    const salt = await createTestIngredient({ householdId: testHouseholdOf(smith), name: "Salt" });
    const line = await createTestRecipeIngredients(stew, salt!.id, "metric");
    const ids = async (scope: Parameters<typeof findLinesOutsideCatalogue>[1]) =>
      (await findLinesOutsideCatalogue(testHouseholdOf(jones), scope)).map((row) => row.id);

    await sharePlan(smith, jones);

    expect(await ids({ of: "recipes", ids: [stew] })).toEqual([line.id]);
    expect(await findRecipeFoodsOutsideCatalogue(testHouseholdOf(jones), stew, [salt!.id])).toEqual(
      [salt!.id]
    );
    expect(await ids({ of: "visible" })).toEqual([]);
    expect((await findRecipeLineAliases([line.id], testHouseholdOf(jones))).get(line.id)).toEqual(
      expect.objectContaining({ recipeId: stew })
    );
  });

  it("adds a plan-only or recipe-shared recipe's lines to groceries as hand-added, an own one's linked", async () => {
    const salt = await createTestIngredient({ householdId: testHouseholdOf(smith), name: "Salt" });
    const line = await createTestRecipeIngredients(stew, salt!.id, "metric");
    const pepper = await createTestIngredient({
      householdId: testHouseholdOf(jones),
      name: "Pepper",
    });
    const own = await createTestRecipeIngredients(
      (await createTestRecipe(jones, { name: "Soup" })).id,
      pepper!.id,
      "metric"
    );
    const info = (lineId: string) =>
      getRecipeInfoForGroceries([lineId], testHouseholdOf(jones)).then((map) => map.get(lineId));

    expect(await info(line.id)).toBeUndefined();

    await sharePlan(smith, jones);
    expect(await info(line.id)).toEqual({ recipeId: stew, recipeName: "Stew", usable: false });

    await getTestDb().update(householdShares).set({ endedAt: new Date() });
    await sharePlan(smith, jones, { mealPlan: false, recipes: true });
    expect(await info(line.id)).toEqual({ recipeId: stew, recipeName: "Stew", usable: false });
    expect(await info(own.id)).toMatchObject({ recipeName: "Soup", usable: true });
  });

  it("opens nothing through an ended, expired or recipes-only share", async () => {
    await sharePlan(smith, jones, { endedAt: new Date() });
    await sharePlan(smith, jones, { expiresAt: new Date(Date.now() - 1000) });

    expect(await sharedPlanRecipeIds(testHouseholdOf(jones), [stew])).toEqual(new Set());

    await getTestDb().update(householdShares).set({ endedAt: new Date() });
    await sharePlan(smith, jones, { mealPlan: false, recipes: true });

    expect(await sharedPlanRecipeIds(testHouseholdOf(jones), [stew])).toEqual(new Set());
  });

  it("leaves the view as it is under the Everyone policy", async () => {
    await setView("everyone");

    expect(
      await buildPolicyCondition({ householdId: testHouseholdOf(jones) }, recipes.householdId)
    ).toBeUndefined();
  });
});
