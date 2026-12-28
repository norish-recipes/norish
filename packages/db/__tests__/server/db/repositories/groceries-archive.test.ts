// @vitest-environment node
/** Bulk removals delete groceries and remember them as Archived Groceries until the cleanup. */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { db } from "@norish/db/drizzle";
import { deleteArchivedGroceriesBefore } from "@norish/db/repositories/archived-groceries";
import { deleteDoneGroceriesBefore, deleteGroceryByIds } from "@norish/db/repositories/groceries";
import { mergeHouseholdRowsTx } from "@norish/db/repositories/household-merge";
import { createStore, deleteStore } from "@norish/db/repositories/stores";
import { archivedGroceries, groceries, households } from "@norish/db/schema";

import {
  addTestGrocery,
  addTestRecurringGrocery,
  createTestUser,
  getTestDb,
  listTestArchivedGroceries,
  readTestGrocery,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

describe("Archived Groceries", () => {
  const testBase = new RepositoryTestBase("test_groceries_archive");
  const old = new Date("2020-01-01");
  let userId: string;
  let householdId: string;

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
    householdId = testHouseholdOf(userId);
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  const names = async () => (await listTestArchivedGroceries()).map((row) => row.name);
  const store = () => createStore(crypto.randomUUID(), { householdId, userId, name: "Markt" });

  it("a clear deletes the groceries and remembers each with its name and dates", async () => {
    const milk = await addTestGrocery(userId, { name: "Milk", isDone: true });
    const stored = (await readTestGrocery(milk.id))!;

    expect(await deleteGroceryByIds([milk], householdId, { remember: true })).toEqual({
      deletedIds: [milk.id],
      staleIds: [],
    });
    expect(await readTestGrocery(milk.id)).toBeNull();
    expect(await listTestArchivedGroceries()).toEqual([
      expect.objectContaining({
        householdId,
        name: "Milk",
        writtenByHand: true,
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      }),
    ]);
  });

  it("remembers nothing for a stale version or a single delete", async () => {
    const milk = await addTestGrocery(userId, { name: "Milk" });
    const bread = await addTestGrocery(userId, { name: "Bread" });

    expect(
      await deleteGroceryByIds([{ id: milk.id, version: milk.version + 1 }], householdId, {
        remember: true,
      })
    ).toEqual({ deletedIds: [], staleIds: [milk.id] });
    await deleteGroceryByIds([bread], householdId);

    expect(await readTestGrocery(milk.id)).not.toBeNull();
    expect(await readTestGrocery(bread.id)).toBeNull();
    expect(await names()).toEqual([]);
  });

  it("deleting a Store with its groceries remembers them, with or without a snapshot", async () => {
    const first = await store();
    const milk = await addTestGrocery(userId, { name: "Milk", storeId: first.id });
    const second = await store();

    await addTestGrocery(userId, { name: "Bread", storeId: second.id });

    await deleteStore(householdId, first.id, first.version, true, [milk]);
    await deleteStore(householdId, second.id, second.version, true);

    expect(await names()).toEqual(["Milk", "Bread"]);
  });

  it("another household never sees, loses or remembers anything of this one's", async () => {
    const other = await createTestUser();
    const theirs = await addTestGrocery(other.id, { name: "Kaas" });

    expect(await deleteGroceryByIds([theirs], householdId, { remember: true })).toEqual({
      deletedIds: [],
      staleIds: [theirs.id],
    });
    expect(await readTestGrocery(theirs.id)).not.toBeNull();
    expect(await names()).toEqual([]);
  });

  it("the cleanup deletes old Archived Groceries and treats groceries as it always did", async () => {
    const recent = new Date();

    await getTestDb()
      .insert(archivedGroceries)
      .values([
        { householdId, name: "Old", createdAt: old, updatedAt: old },
        { householdId, name: "Recent", createdAt: old, updatedAt: recent },
      ]);
    const { recurringGrocery } = await addTestRecurringGrocery(userId, {
      name: "Eggs",
      alone: true,
    });
    const [oldDone, oldOpen, oldRecurring] = await getTestDb()
      .insert(groceries)
      .values([
        { householdId, name: "Milk", isDone: true, updatedAt: old },
        { householdId, name: "Bread", updatedAt: old },
        {
          householdId,
          name: "Eggs",
          isDone: true,
          updatedAt: old,
          recurringGroceryId: recurringGrocery.id,
        },
      ])
      .returning();

    expect(await deleteArchivedGroceriesBefore("2021-01-01")).toBe(1);
    expect(await deleteDoneGroceriesBefore("2021-01-01")).toBe(1);
    expect(await names()).toEqual(["Recent"]);
    expect(await readTestGrocery(oldDone!.id)).toBeNull();
    expect(await readTestGrocery(oldOpen!.id)).not.toBeNull();
    expect(await readTestGrocery(oldRecurring!.id)).not.toBeNull();
  });

  it("go with their household when it is deleted, and move with it when it merges", async () => {
    const joiner = await createTestUser();
    const into = testHouseholdOf(joiner.id);
    const now = new Date();

    await getTestDb().insert(archivedGroceries).values({
      householdId,
      name: "Milk",
      writtenByHand: false,
      createdAt: now,
      updatedAt: now,
    });
    await db.transaction((tx) => mergeHouseholdRowsTx(tx, householdId, into));

    expect(await listTestArchivedGroceries()).toEqual([
      expect.objectContaining({ householdId: into, name: "Milk", writtenByHand: false }),
    ]);

    await getTestDb().delete(households).where(eq(households.id, into));

    expect(await names()).toEqual([]);
  });
});
