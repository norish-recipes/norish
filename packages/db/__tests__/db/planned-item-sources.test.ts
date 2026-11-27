// @vitest-environment node
/**
 * "Add to plan": a household's entry remembers the shared planned item it came from, is added
 * once per household however close two adds are, and outlives the source.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createPlannedItem,
  createPlannedItemFrom,
  deletePlannedItem,
  getPlannedItemById,
  listPlannedItemsBySlot,
  plannedItemCopyState,
} from "@norish/db/repositories/planned-items";

import { createTestRecipe, createTestUser, testHouseholdOf } from "../helpers/db-test-helpers";
import { RepositoryTestBase } from "../helpers/repository-test-base";

const testBase = new RepositoryTestBase("planned_item_sources");
const place = { date: "2026-11-30", slot: "Dinner" as const };

let sharerId: string;
let readerId: string;
let recipeId: string;
let sourceId: string;

beforeAll(async () => await testBase.setup());
afterAll(async () => await testBase.teardown());
beforeEach(async () => {
  await testBase.beforeEachTest();
  sharerId = (await createTestUser({ name: "Sharer" })).id;
  readerId = (await createTestUser({ name: "Reader" })).id;
  recipeId = (await createTestRecipe(sharerId)).id;
  sourceId = (
    await createPlannedItem({
      householdId: testHouseholdOf(sharerId),
      userId: sharerId,
      ...place,
      itemType: "recipe",
      recipeId,
    })
  ).id;
});

const addFromSource = () =>
  createPlannedItemFrom({
    householdId: testHouseholdOf(readerId),
    userId: readerId,
    ...place,
    itemType: "recipe",
    recipeId,
    sourcePlannedItemId: sourceId,
  });

describe("an entry added from a shared planned item", () => {
  it("answers the first entry on a second add, and the reader's state names it and its day", async () => {
    expect(await plannedItemCopyState(testHouseholdOf(readerId), sourceId)).toEqual({
      own: false,
      id: null,
      date: undefined,
    });

    const first = await addFromSource();
    const second = await addFromSource();

    expect(first.created).toBe(true);
    expect(second).toEqual({ item: first.item, created: false });
    expect(await plannedItemCopyState(testHouseholdOf(readerId), sourceId)).toEqual({
      own: false,
      id: first.item.id,
      date: place.date,
    });
    expect(await plannedItemCopyState(testHouseholdOf(sharerId), sourceId)).toEqual({
      own: true,
      id: sourceId,
    });
  });

  it("is added once when two adds race", async () => {
    // Two idle connections first, so the two adds below really overlap.
    await Promise.all([
      listPlannedItemsBySlot(testHouseholdOf(readerId), place.date, place.slot),
      listPlannedItemsBySlot(testHouseholdOf(readerId), place.date, place.slot),
    ]);

    const results = await Promise.all([addFromSource(), addFromSource()]);

    expect(results.map((result) => result.created).sort()).toEqual([false, true]);
    expect(
      await listPlannedItemsBySlot(testHouseholdOf(readerId), place.date, place.slot)
    ).toHaveLength(1);
  });

  it("survives the source's deletion, which only drops the reference", async () => {
    const { item } = await addFromSource();
    const source = await getPlannedItemById(sourceId, testHouseholdOf(sharerId));

    await deletePlannedItem(sourceId, testHouseholdOf(sharerId), source?.version);

    expect(await getPlannedItemById(item.id, testHouseholdOf(readerId))).toMatchObject({
      id: item.id,
      recipeId,
      sourcePlannedItemId: null,
    });
    expect(await plannedItemCopyState(testHouseholdOf(readerId), sourceId)).toBeNull();
  });
});
