// @vitest-environment node
/**
 * A planned item's edit is one write: whichever of title, date and slot it names change together
 * under one version check and one bump, the item landing last in a new slot.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Slot } from "@norish/shared/contracts";
import {
  createPlannedItem,
  deletePlannedItem,
  editPlannedItem,
  getPlannedItemById,
  getPlannedItemWithRecipeById,
  listPlannedItemsBySlot,
  moveItem,
  turnPlannedRecipesIntoNotes,
} from "@norish/db/repositories/planned-items";
import { updateRecipeWithRefs } from "@norish/db/repositories/recipes";
import { getHouseholdPlannedRecipe } from "@norish/db/repositories/share-links";

import {
  createTestRecipe,
  createTestUser,
  getTestDb,
  testHouseholdOf,
} from "../helpers/db-test-helpers";
import { RepositoryTestBase } from "../helpers/repository-test-base";

const testBase = new RepositoryTestBase("planned_item_edit");
const date = "2025-01-10";
const nextDay = "2025-01-11";

let userId: string;

beforeAll(async () => await testBase.setup());
afterAll(async () => await testBase.teardown());
beforeEach(async () => {
  await testBase.beforeEachTest();
  userId = (await createTestUser()).id;
});

async function plan(slot: Slot, title: string, day = date) {
  return createPlannedItem({
    householdId: testHouseholdOf(userId),
    userId,
    date: day,
    slot,
    itemType: "note",
    title,
  });
}

async function titlesIn(day: string, slot: Slot) {
  return (await listPlannedItemsBySlot(testHouseholdOf(userId), day, slot)).map(
    ({ title, sortOrder }) => [title, sortOrder]
  );
}

describe("editPlannedItem", () => {
  it.each([
    ["title only", { title: "Leek soup" }, { title: "Leek soup", date, slot: "Dinner" }],
    ["date only", { date: nextDay }, { title: "Soup", date: nextDay, slot: "Dinner" }],
    ["slot only", { slot: "Lunch" }, { title: "Soup", date, slot: "Lunch" }],
    [
      "date and slot",
      { date: nextDay, slot: "Lunch" },
      { title: "Soup", date: nextDay, slot: "Lunch" },
    ],
    [
      "title and date",
      { title: "Leek soup", date: nextDay },
      { title: "Leek soup", date: nextDay, slot: "Dinner" },
    ],
    [
      "all three",
      { title: "Leek soup", date: nextDay, slot: "Lunch" },
      { title: "Leek soup", date: nextDay, slot: "Lunch" },
    ],
  ] as const)("%s: stored together, bumped once", async (_, edit, expected) => {
    const soup = await plan("Dinner", "Soup");

    const result = await editPlannedItem(
      testHouseholdOf(userId),
      soup.id,
      edit,
      soup.version,
      userId
    );

    expect(result.stale).toBe(false);
    expect(await getPlannedItemById(soup.id, testHouseholdOf(userId))).toMatchObject({
      ...expected,
      version: soup.version + 1,
    });
  });

  it("nothing: writes nothing and keeps the version", async () => {
    const soup = await plan("Dinner", "Soup");

    const result = await editPlannedItem(
      testHouseholdOf(userId),
      soup.id,
      {},
      soup.version,
      userId
    );

    expect(result).toMatchObject({ stale: false, value: { version: soup.version } });
    expect(await getPlannedItemById(soup.id, testHouseholdOf(userId))).toMatchObject({
      title: "Soup",
      version: 1,
    });
  });

  it("a date or slot named as it is moves nothing", async () => {
    const soup = await plan("Dinner", "Soup");

    await plan("Dinner", "Salad");
    await editPlannedItem(
      testHouseholdOf(userId),
      soup.id,
      { title: "Leek soup", date, slot: "Dinner" },
      soup.version,
      userId
    );

    expect(await titlesIn(date, "Dinner")).toEqual([
      ["Leek soup", 0],
      ["Salad", 1],
    ]);
  });

  it("lands last in the new slot and closes the gap it left", async () => {
    const soup = await plan("Dinner", "Soup");

    await plan("Dinner", "Salad");
    await plan("Lunch", "Toast", nextDay);
    await editPlannedItem(
      testHouseholdOf(userId),
      soup.id,
      { title: "Leek soup", date: nextDay, slot: "Lunch" },
      1,
      userId
    );

    expect(await titlesIn(date, "Dinner")).toEqual([["Salad", 0]]);
    expect(await titlesIn(nextDay, "Lunch")).toEqual([
      ["Toast", 0],
      ["Leek soup", 1],
    ]);
  });

  it("refuses the whole edit at another version", async () => {
    const soup = await plan("Dinner", "Soup");

    const result = await editPlannedItem(
      testHouseholdOf(userId),
      soup.id,
      { title: "Leek soup", date: nextDay, slot: "Lunch" },
      soup.version + 1,
      userId
    );

    expect(result.stale).toBe(true);
    expect(await getPlannedItemById(soup.id, testHouseholdOf(userId))).toMatchObject({
      title: "Soup",
      date,
      slot: "Dinner",
      version: soup.version,
    });
  });

  it("is stale for a removed item", async () => {
    const result = await editPlannedItem(
      testHouseholdOf(userId),
      "00000000-0000-4000-8000-000000000001",
      { title: "Leek soup" },
      1,
      userId
    );

    expect(result.stale).toBe(true);
  });
});

describe("a planned meal's servings", () => {
  async function planStew(servings?: number | null) {
    const recipe = await createTestRecipe(userId, { servings: 4 });
    const item = await createPlannedItem({
      householdId: testHouseholdOf(userId),
      userId,
      date,
      slot: "Dinner",
      itemType: "recipe",
      recipeId: recipe.id,
      servings,
    });

    return { item, recipe };
  }

  const read = (id: string) => getPlannedItemWithRecipeById(id, testHouseholdOf(userId));

  it("stores the recipe's, so a later recipe edit leaves the meal as planned", async () => {
    const { item, recipe } = await planStew();

    await updateRecipeWithRefs(recipe.id, userId, { servings: 6 });

    expect(await read(item.id)).toMatchObject({ servings: 4, recipeServings: 6 });
  });

  it("reads as the recipe's while it has none of its own", async () => {
    // Planned before meals held servings.
    const { item } = await planStew(null);

    expect(await read(item.id)).toMatchObject({ servings: 4, recipeServings: 4 });
  });

  it("is written at creation, and by an edit with one version bump", async () => {
    const { item } = await planStew(6);

    expect(await read(item.id)).toMatchObject({ servings: 6, recipeServings: 4 });
    await editPlannedItem(testHouseholdOf(userId), item.id, { servings: 2 }, 1, userId);
    expect(await read(item.id)).toMatchObject({ servings: 2, recipeServings: 4, version: 2 });
    await editPlannedItem(
      testHouseholdOf(userId),
      item.id,
      { servings: 3, date: nextDay },
      2,
      userId
    );
    expect(await read(item.id)).toMatchObject({ servings: 3, date: nextDay, version: 3 });
  });

  it("is not written by an edit at an old version", async () => {
    const { item } = await planStew(6);

    await editPlannedItem(testHouseholdOf(userId), item.id, { servings: 2 }, 1, userId);
    const result = await editPlannedItem(
      testHouseholdOf(userId),
      item.id,
      { servings: 8 },
      1,
      userId
    );

    expect(result.stale).toBe(true);
    expect(await read(item.id)).toMatchObject({ servings: 2, version: 2 });
  });

  it("goes with a Share Link's add, and goes once the entry becomes a note", async () => {
    const { item, recipe } = await planStew(6);

    expect(await getHouseholdPlannedRecipe(testHouseholdOf(userId), item.id)).toMatchObject({
      servings: 6,
    });
    await getTestDb().transaction((trx) => turnPlannedRecipesIntoNotes(trx, [recipe.id], null));
    expect(await read(item.id)).toMatchObject({ itemType: "note", servings: null });
  });
});

describe("two writes at one version", () => {
  // Each answer is applied or stale; the loser leaves no renumbering behind.
  async function race(writes: (soupId: string) => Promise<{ stale: boolean }>[]) {
    const soup = await plan("Dinner", "Soup");

    await plan("Dinner", "Salad");
    await plan("Lunch", "Toast", nextDay);
    // The pool is reset per suite: warm two connections so the writes really overlap.
    await Promise.all([
      getPlannedItemById(soup.id, testHouseholdOf(userId)),
      getPlannedItemById(soup.id, testHouseholdOf(userId)),
    ]);
    const results = await Promise.all(writes(soup.id));

    expect(results.map(({ stale }) => stale).sort()).toEqual([false, true]);
    expect((await titlesIn(nextDay, "Lunch")).map(([, sortOrder]) => sortOrder)).toEqual([0, 1]);
    expect(await titlesIn(date, "Dinner")).toEqual([["Salad", 0]]);
    expect(await getPlannedItemById(soup.id, testHouseholdOf(userId))).toMatchObject({
      version: 2,
    });
  }

  it("an edit and a move: one applies, the other writes nothing", async () => {
    await race((id) => [
      editPlannedItem(testHouseholdOf(userId), id, { date: nextDay, slot: "Lunch" }, 1, userId),
      moveItem(testHouseholdOf(userId), id, nextDay, "Lunch", 0, 1),
    ]);
  });

  it("two moves: one applies, the other writes nothing", async () => {
    await race((id) => [
      moveItem(testHouseholdOf(userId), id, nextDay, "Lunch", 0, 1),
      moveItem(testHouseholdOf(userId), id, nextDay, "Lunch", 1, 1),
    ]);
  });
});

describe("two writes renumbering one slot", () => {
  // Each pair applies both; neither aborts on a deadlock or leaves two plans at one place.
  async function overlap(writes: () => Promise<unknown>[]) {
    // The pool is reset per suite: warm two connections so the writes really overlap.
    await Promise.all([titlesIn(date, "Dinner"), titlesIn(date, "Dinner")]);

    for (let round = 0; round < 5; round += 1) {
      await Promise.all(writes());
    }

    for (const [day, slot] of [
      [date, "Dinner"],
      [nextDay, "Lunch"],
      [nextDay, "Breakfast"],
    ] as const) {
      const orders = (await titlesIn(day, slot)).map(([, sortOrder]) => sortOrder);

      expect(orders).toEqual(orders.map((_, i) => i));
    }
  }

  it("two moves out of one slot", async () => {
    const soup = await plan("Dinner", "Soup");
    const salad = await plan("Dinner", "Salad");

    await plan("Dinner", "Bread");
    await overlap(() => [
      moveItem(testHouseholdOf(userId), soup.id, nextDay, "Lunch", 0),
      moveItem(testHouseholdOf(userId), salad.id, nextDay, "Breakfast", 0),
    ]);
  });

  it("two moves into one slot", async () => {
    const soup = await plan("Dinner", "Soup");
    const toast = await plan("Breakfast", "Toast", nextDay);

    await plan("Lunch", "Wrap", nextDay);
    await plan("Lunch", "Fruit", nextDay);
    await overlap(() => [
      moveItem(testHouseholdOf(userId), soup.id, nextDay, "Lunch"),
      moveItem(testHouseholdOf(userId), toast.id, nextDay, "Lunch"),
    ]);
  });

  it("a move against a create", async () => {
    const soup = await plan("Dinner", "Soup");

    await plan("Lunch", "Wrap", nextDay);
    await overlap(() => [
      moveItem(testHouseholdOf(userId), soup.id, nextDay, "Lunch", 0),
      plan("Lunch", "Pie", nextDay),
    ]);
  });

  it("a delete against a move out of its slot", async () => {
    await plan("Dinner", "Bread");

    await overlap(() => {
      const write = Promise.all([plan("Dinner", "Soup"), plan("Dinner", "Salad")]).then(
        ([soup, salad]) =>
          Promise.all([
            deletePlannedItem(soup.id, testHouseholdOf(userId)),
            moveItem(testHouseholdOf(userId), salad.id, nextDay, "Lunch", 0),
          ])
      );

      return [write];
    });
  });
});
