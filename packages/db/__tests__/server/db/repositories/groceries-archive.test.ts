// @vitest-environment node
/** Clearing done archives: the rows stay, off the list, until the cleanup ages them out. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  archiveDoneInStore,
  assignGroceryToStore,
  deleteDoneGroceriesBefore,
  deleteGroceryByIds,
  findStoreGroceryFood,
  getGroceriesByIds,
  listGroceriesByHousehold,
  markAllDoneInStore,
  ownGroceryIds,
  reorderGroceriesInStore,
  updateGroceries,
} from "@norish/db/repositories/groceries";
import { insertSeededIngredient } from "@norish/db/repositories/ingredient-seed";
import {
  checkRecurringGrocery,
  uncheckGrocery,
  updateRecurringGroceryWithGrocery,
} from "@norish/db/repositories/recurring-groceries";
import { countGroceriesInStore, createStore, deleteStore } from "@norish/db/repositories/stores";
import { groceries, recurringGroceries } from "@norish/db/schema";

import { getTestDb, householdIdOf, testHouseholdOf } from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

describe("archived groceries", () => {
  const testBase = new RepositoryTestBase("test_groceries_archive");

  let userId: string;
  let householdId: string;
  let storeId: string;
  let storeVersion: number;

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
    householdId = await householdIdOf(userId);
    ({ id: storeId, version: storeVersion } = await createStore(crypto.randomUUID(), {
      householdId: testHouseholdOf(userId),
      userId,
      name: "Markt",
    }));
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  const insert = async (name: string, values: Partial<typeof groceries.$inferInsert> = {}) => {
    const [row] = await getTestDb()
      .insert(groceries)
      .values({ householdId: testHouseholdOf(userId), userId, storeId, name, ...values })
      .returning();

    return row!;
  };
  const stored = async (id: string) =>
    (await getTestDb().select().from(groceries).where(eq(groceries.id, id)))[0];

  it("keeps the cleared rows but leaves them off the list, done or not", async () => {
    const done = await insert("Milk", { isDone: true });
    const open = await insert("Bread");

    expect(await archiveDoneInStore(householdId, storeId, [done])).toEqual([done.id]);

    expect(await stored(done.id)).toMatchObject({ isArchived: true, version: done.version + 1 });
    // Pricing reads the list with done rows included.
    const listed = await listGroceriesByHousehold(householdId, { includeDone: true });

    expect(listed.map((g) => g.id)).toEqual([open.id]);
    expect(await getGroceriesByIds([done.id], householdId)).toEqual([]);
    expect(await ownGroceryIds(householdId, [done.id, open.id])).toEqual(new Set([open.id]));
    expect(await countGroceriesInStore(storeId, householdId)).toBe(1);
  });

  it("archives every done row of the Store when no snapshot is given, once", async () => {
    const done = await insert("Milk", { isDone: true });

    expect(await archiveDoneInStore(householdId, storeId)).toEqual([done.id]);
    expect(await archiveDoneInStore(householdId, storeId)).toEqual([]);
  });

  it("lets a Store with only archived rows be deleted, keeping them", async () => {
    const done = await insert("Milk", { isDone: true });

    await archiveDoneInStore(householdId, storeId, [done]);
    const result = await deleteStore(householdId, storeId, storeVersion, true, []);

    expect(result).toMatchObject({ storeDeleted: true, deletedGroceryIds: [] });
    expect(await stored(done.id)).toMatchObject({ isArchived: true, storeId: null });
  });

  it("deletes a single grocery outright", async () => {
    const row = await insert("Milk", { isDone: true });

    await deleteGroceryByIds([row], householdId);

    expect(await stored(row.id)).toBeUndefined();
  });

  it("ages out an old archived row and keeps a recent one", async () => {
    const old = await insert("Milk", { isDone: true, isArchived: true });
    const recent = await insert("Bread", { isDone: true, isArchived: true });

    await getTestDb()
      .update(groceries)
      .set({ updatedAt: new Date("2020-01-01") })
      .where(eq(groceries.id, old.id));

    expect(await deleteDoneGroceriesBefore("2021-01-01")).toBe(1);
    expect(await stored(old.id)).toBeUndefined();
    expect(await stored(recent.id)).toBeDefined();
  });

  it("ages a cleared row by when it was last changed, not when it was cleared", async () => {
    const old = await insert("Milk", { isDone: true, updatedAt: new Date("2020-01-01") });

    await archiveDoneInStore(householdId, storeId, [old]);

    expect(await deleteDoneGroceriesBefore("2021-01-01")).toBe(1);
    expect(await stored(old.id)).toBeUndefined();
  });

  it("leaves an archived row's food unknown to a queued Store lookup, as a deleted one's", async () => {
    const kaas = await insertSeededIngredient({ name: "kaas", offId: "en:kaas" }, [
      { text: "kaas", fold: "kaas", locale: null },
    ]);
    const row = await insert("Kaas", { isDone: true, ingredientId: kaas });

    await archiveDoneInStore(householdId, storeId, [row]);

    await expect(findStoreGroceryFood(storeId, row.id)).resolves.toBeNull();
  });

  it("lets no edit or merge write an archived row, with or without its version", async () => {
    const row = await insert("Milk", { isDone: true });

    await archiveDoneInStore(householdId, storeId, [row]);
    const archived = (await stored(row.id))!;

    expect(
      await updateGroceries([{ id: row.id, version: archived.version, amount: 5 }], householdId)
    ).toEqual([]);
    expect(await updateGroceries([{ id: row.id, amount: 5 }], householdId)).toEqual([]);
    expect(await stored(row.id)).toEqual(archived);
  });

  it("lets no write reopen or change an archived row, even at its current version", async () => {
    const row = await insert("Milk", { isDone: true });

    await archiveDoneInStore(householdId, storeId, [row]);
    const archived = (await stored(row.id))!;
    const current = { id: row.id, version: archived.version };

    expect(await reorderGroceriesInStore([{ ...current, sortOrder: 3 }], householdId)).toEqual([]);
    expect(await markAllDoneInStore(householdId, storeId, [current])).toEqual([]);
    expect(await assignGroceryToStore(row.id, null, householdId, archived.version)).toBeNull();
    await uncheckGrocery(row.id, householdId);

    expect(await stored(row.id)).toEqual(archived);
  });

  it("lets no recurring write reopen or change an archived row", async () => {
    const [recurring] = await getTestDb()
      .insert(recurringGroceries)
      .values({
        householdId: testHouseholdOf(userId),
        userId,
        name: "Milk",
        recurrenceRule: "week",
        recurrenceInterval: 1,
        nextPlannedFor: "2020-01-01",
      })
      .returning();
    const row = await insert("Milk", { isDone: true, recurringGroceryId: recurring!.id });

    await archiveDoneInStore(householdId, storeId, [row]);
    const archived = (await stored(row.id))!;

    expect(archived.isArchived).toBe(true);
    const checked = await checkRecurringGrocery({
      householdId,
      groceryId: archived.id,
      groceryVersion: archived.version,
      isDone: false,
      recurringUpdate: null,
    });
    const edited = await updateRecurringGroceryWithGrocery(
      householdId,
      { id: recurring!.id, version: recurring!.version, name: "Oat milk" },
      { id: archived.id, version: archived.version }
    );

    expect(checked.stale).toBe(true);
    expect(edited.stale).toBe(true);
    expect(await stored(archived.id)).toEqual(archived);
  });
});
