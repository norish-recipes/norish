// @vitest-environment node
/** Bulk removals delete the groceries and remember them as Archived Groceries; one delete does not. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";

import { RepositoryTestBase } from "../../../db/__tests__/helpers/repository-test-base";

vi.mock("@norish/shared-server/realtime/groceries", () => import("../mocks/realtime/groceries"));
vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));

// Runs once the next add has read the list, before it writes: another member's change in between.
const race = vi.hoisted(() => ({ afterListing: null as null | (() => Promise<unknown>) }));

vi.mock("@norish/db/repositories/groceries", async (importOriginal) => {
  const original = await importOriginal<typeof import("@norish/db/repositories/groceries")>();

  return {
    ...original,
    listGroceriesByHousehold: async (
      ...args: Parameters<typeof original.listGroceriesByHousehold>
    ) => {
      const listed = await original.listGroceriesByHousehold(...args);
      const meanwhile = race.afterListing;

      race.afterListing = null;
      await meanwhile?.();

      return listed;
    },
  };
});

describe("bulk removals", () => {
  const testBase = new RepositoryTestBase("test_bulk_removals");
  let helpers: typeof import("../../../db/__tests__/helpers/db-test-helpers");
  let groceriesRouter: typeof import("../../src/routers/groceries").groceriesRouter;
  let storesRouter: typeof import("../../src/routers/stores").storesRouter;
  let realtime: typeof import("../mocks/realtime/groceries").groceries;
  let repositories: {
    groceries: typeof import("@norish/db/repositories/groceries");
    households: typeof import("@norish/db/repositories/households");
    products: typeof import("@norish/db/repositories/store-products");
    stores: typeof import("@norish/db/repositories/stores");
  };
  let user: User;
  let housemate: User;
  let householdId: string;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("../../../db/__tests__/helpers/db-test-helpers");
    groceriesRouter = (await import("../../src/routers/groceries")).groceriesRouter;
    storesRouter = (await import("../../src/routers/stores")).storesRouter;
    realtime = (await import("../mocks/realtime/groceries")).groceries;
    repositories = {
      groceries: await import("@norish/db/repositories/groceries"),
      households: await import("@norish/db/repositories/households"),
      products: await import("@norish/db/repositories/store-products"),
      stores: await import("@norish/db/repositories/stores"),
    };
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();

    user = { ...stored, isServerAdmin: false } as User;
    housemate = { ...(await helpers.createTestUser()), isServerAdmin: false } as User;
    householdId = await helpers.joinTestHousehold(housemate.id, user.id);
    vi.spyOn(realtime, "publish");
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function context(member: User) {
    const household = await repositories.households.getHouseholdForUser(member.id);

    return {
      user: member,
      household: {
        id: household!.id,
        name: household!.name,
        users: household!.users.map(({ id, name }) => ({ id, name: name ?? "" })),
      },
      connectionId: null,
      operationId: null,
    } as never;
  }
  const groceriesAs = async (member: User) => groceriesRouter.createCaller(await context(member));
  const storesAs = async (member: User) => storesRouter.createCaller(await context(member));

  const store = () =>
    repositories.stores.createStore(crypto.randomUUID(), {
      householdId,
      userId: user.id,
      name: "Markt",
    });

  const add = async (storeId: string | null, lines: Array<{ name: string; isDone?: boolean }>) =>
    Promise.all(lines.map((line) => helpers.addTestGrocery(user.id, { storeId, ...line })));
  const archived = async () =>
    (await helpers.listTestArchivedGroceries()).map(
      ({ name, householdId, createdAt, updatedAt }) => ({
        name,
        householdId,
        createdAt,
        updatedAt,
      })
    );
  const listedBy = async (member: User) =>
    (await (await groceriesAs(member)).list()).groceries.map((grocery) => grocery.id);

  it("archive deletes the groceries for every member and remembers each with its dates", async () => {
    const { id: storeId } = await store();
    const [done, open, kept] = await add(storeId, [
      { name: "Milk", isDone: true },
      { name: "Bread" },
      { name: "Eggs" },
    ]);
    const doneRow = await helpers.readTestGrocery(done!.id);
    const openRow = await helpers.readTestGrocery(open!.id);

    await (await groceriesAs(user)).archive({ groceries: [done!, open!] });

    expect(await listedBy(housemate)).toEqual([kept!.id]);
    expect(await helpers.readTestGrocery(done!.id)).toBeNull();
    expect(realtime.publish).toHaveBeenCalledWith(
      "deleted",
      { groceryIds: [done!.id, open!.id] },
      { householdId }
    );
    expect(await archived()).toEqual(
      expect.arrayContaining([
        { name: "Milk", householdId, createdAt: doneRow!.createdAt, updatedAt: doneRow!.updatedAt },
        {
          name: "Bread",
          householdId,
          createdAt: openRow!.createdAt,
          updatedAt: openRow!.updatedAt,
        },
      ])
    );
  });

  it("Delete done removes a line only while it is done and in that Store", async () => {
    const [{ id: storeId }, other] = [await store(), await store()];
    const [done] = await add(storeId, [{ name: "Milk", isDone: true }]);
    // At the versions the client predicted, but a housemate's edit reopened or moved them.
    const [reopened] = await add(storeId, [{ name: "Bread" }]);
    const [moved] = await add(other.id, [{ name: "Eggs", isDone: true }]);

    await (
      await groceriesAs(user)
    ).archive({ groceries: [done!, reopened!, moved!], done: { storeId } });

    expect((await listedBy(housemate)).sort()).toEqual([reopened!.id, moved!.id].sort());
    expect((await archived()).map((row) => row.name)).toEqual(["Milk"]);
  });

  it("prices a done line but not one a bulk removal took", async () => {
    const { id: storeId } = await store();
    const foods = [
      await helpers.mintTestFood(householdId, "kaas"),
      await helpers.mintTestFood(householdId, "melk"),
    ];
    const [, cleared] = await Promise.all(
      foods.map((food) =>
        helpers.addTestGrocery(user.id, {
          storeId,
          name: food.text,
          isDone: true,
          ingredientId: food.ingredientId,
          ingredientAliasId: food.aliasId,
        })
      )
    );

    for (const food of foods) {
      await repositories.products.upsertProductLink(storeId, food.ingredientId, null);
    }
    await (await groceriesAs(user)).archive({ groceries: [cleared!] });
    const prices = await (await storesAs(housemate)).groceryPrices();

    expect(prices.map((link) => link.ingredientId)).toEqual([foods[0]!.ingredientId]);
  });

  it("deleting a Store with its groceries remembers them, and moving them does not", async () => {
    const deleting = await store();
    const [line] = await add(deleting.id, [{ name: "Kaas" }]);

    await (
      await storesAs(user)
    ).delete({
      storeId: deleting.id,
      version: deleting.version,
      deleteGroceries: true,
      grocerySnapshot: [line!],
    });

    expect(await listedBy(housemate)).toEqual([]);
    expect((await archived()).map((row) => row.name)).toEqual(["Kaas"]);

    const moving = await store();
    const [moved] = await add(moving.id, [{ name: "Brood" }]);

    await (
      await storesAs(user)
    ).delete({
      storeId: moving.id,
      version: moving.version,
      deleteGroceries: false,
      grocerySnapshot: [moved!],
    });

    expect(await listedBy(housemate)).toEqual([moved!.id]);
    expect((await archived()).map((row) => row.name)).toEqual(["Kaas"]);
  });

  it("deleting one grocery remembers nothing", async () => {
    const [line] = await add(null, [{ name: "Milk" }]);

    await (await groceriesAs(user)).delete({ groceries: [line!] });

    expect(await listedBy(housemate)).toEqual([]);
    expect(await archived()).toEqual([]);
  });

  it("adds a merge whose Store was deleted with its line meanwhile as a line without a Store", async () => {
    const { id: storeId, version } = await store();
    const [line] = await add(storeId, [{ name: "Milk" }]);

    race.afterListing = () =>
      repositories.stores.deleteStore(householdId, storeId, version, true, [line!]);
    const { ids } = await (
      await groceriesAs(user)
    ).create([{ id: crypto.randomUUID(), name: "milk", unit: null, amount: 2, isDone: false }]);

    const added = await helpers.readTestGrocery(ids[0]!);

    expect(added).toMatchObject({ name: "milk", amount: "2.000", storeId: null });
  });
});
