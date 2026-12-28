// @vitest-environment node
/** Bulk removals delete the groceries and remember them as Archived Groceries; one delete does not. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";

vi.mock("@norish/shared-server/realtime/groceries", () => import("../mocks/realtime/groceries"));
vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));

describe("bulk removals", () => {
  const testBase = new RepositoryTestBase("test_bulk_removals");
  let helpers: typeof import("@norish/db/__tests__/helpers/db-test-helpers");
  let groceriesRouter: typeof import("../../src/routers/groceries").groceriesRouter;
  let storesRouter: typeof import("../../src/routers/stores").storesRouter;
  let realtime: typeof import("../mocks/realtime/groceries").groceries;
  let repositories: {
    households: typeof import("@norish/db/repositories/households");
    products: typeof import("@norish/db/repositories/store-products");
    stores: typeof import("@norish/db/repositories/stores");
  };
  let user: User;
  let housemate: User;
  let householdId: string;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("@norish/db/__tests__/helpers/db-test-helpers");
    groceriesRouter = (await import("../../src/routers/groceries")).groceriesRouter;
    storesRouter = (await import("../../src/routers/stores")).storesRouter;
    realtime = (await import("../mocks/realtime/groceries")).groceries;
    repositories = {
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

  it("clear deletes the groceries for every member and remembers each with its dates", async () => {
    const { id: storeId } = await store();
    const [done, open, kept] = await add(storeId, [
      { name: "Milk", isDone: true },
      { name: "Bread" },
      { name: "Eggs" },
    ]);
    const doneRow = await helpers.readTestGrocery(done!.id);
    const openRow = await helpers.readTestGrocery(open!.id);

    await (await groceriesAs(user)).clear({ groceries: [done!, open!] });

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

  describe("undone", () => {
    const clearId = crypto.randomUUID();
    const undoAs = async (member: User, id = clearId) =>
      (await groceriesAs(member)).undoClear({ clearId: id });

    it("brings the lines back as they were, once, and forgets the Archived Groceries", async () => {
      const { id: storeId } = await store();
      const food = await helpers.mintTestFood(householdId, "melk");
      const recipe = await helpers.createTestRecipe(user.id);
      const recipeLine = await helpers.insertTestRecipeLine({ recipeId: recipe.id, name: "melk" }, [
        food.aliasId,
      ]);
      const line = await helpers.addTestGrocery(user.id, {
        storeId,
        name: "melk",
        amount: "1.500",
        unit: "liter",
        purchaseAmount: 2,
        isDone: true,
        sortOrder: 3,
        recipeIngredientId: recipeLine.id,
        ingredientId: food.ingredientId,
        ingredientAliasId: food.aliasId,
      });
      const [open, beside] = await add(storeId, [{ name: "Brood" }, { name: "Kaas" }]);
      const before = [
        (await helpers.readTestGrocery(line.id))!,
        (await helpers.readTestGrocery(open!.id))!,
      ];

      await (await groceriesAs(user)).clear({ id: clearId, groceries: [line, open!] });
      // Sent again after a lost answer: it keeps what the first one took.
      await (await groceriesAs(user)).clear({ id: clearId, groceries: [line, open!] });
      expect(await archived()).toHaveLength(2);
      realtime.publish.mockClear();
      await undoAs(housemate);

      for (const row of before) {
        expect(await helpers.readTestGrocery(row.id)).toEqual({ ...row, version: row.version + 1 });
      }
      expect(await archived()).toEqual([]);
      expect(realtime.publish).toHaveBeenCalledWith(
        "created",
        {
          groceries: expect.arrayContaining([
            expect.objectContaining({ id: line.id }),
            expect.objectContaining({ id: open!.id }),
          ]),
        },
        { householdId }
      );
      // A device that made room for new lines hears where the lines beside them are.
      expect(realtime.publish).toHaveBeenCalledWith(
        "updated",
        { changedGroceries: [expect.objectContaining({ id: beside!.id })] },
        { householdId }
      );
      realtime.publish.mockClear();
      // Sent again after a lost answer: it names the lines the first one brought back.
      expect(await undoAs(user)).toMatchObject({
        restoredGroceries: expect.toSatisfy((lines: Array<{ id: string }>) =>
          [line.id, open!.id].every((id) => lines.some((restored) => restored.id === id))
        ),
        updatedGroceries: [],
        deletedIds: [],
      });
      expect(realtime.publish).not.toHaveBeenCalled();
      expect(await listedBy(user)).toHaveLength(3);
      await (await groceriesAs(user)).delete({ groceries: [{ id: line.id, version: 2 }] });
      expect((await undoAs(user)).restoredGroceries.map(({ id }) => id)).toEqual([open!.id]);
      expect(await listedBy(user)).toHaveLength(2);
    });

    it("leaves a Store, recipe line, repeat and food empty that have gone since", async () => {
      const { id: storeId, version } = await store();
      const food = await helpers.mintTestFood(householdId, "melk");
      const recipe = await helpers.createTestRecipe(user.id);
      const recipeLine = await helpers.insertTestRecipeLine({ recipeId: recipe.id, name: "melk" }, [
        food.aliasId,
      ]);
      const { grocery, recurringGrocery } = await (
        await groceriesAs(user)
      ).createRecurring({
        name: "melk",
        amount: 1,
        unit: null,
        recurrenceRule: "week",
        recurrenceInterval: 1,
        recurrenceWeekday: null,
        nextPlannedFor: "2027-01-01",
        storeId,
      });
      const line = await helpers.addTestGrocery(user.id, {
        storeId,
        name: "melk",
        recipeIngredientId: recipeLine.id,
        ingredientId: food.ingredientId,
        ingredientAliasId: food.aliasId,
      });

      await (await groceriesAs(user)).clear({ id: clearId, groceries: [grocery, line] });
      await (
        await storesAs(user)
      ).delete({ storeId, version, deleteGroceries: false, grocerySnapshot: [] });
      await (
        await groceriesAs(user)
      ).deleteRecurring({
        recurringGroceryId: recurringGrocery.id,
        version: recurringGrocery.version,
      });
      await helpers.deleteTestRecipesAndFoods();
      await undoAs(user);

      expect(await helpers.readTestGrocery(grocery.id)).toMatchObject({
        name: "melk",
        storeId: null,
        recurringGroceryId: null,
      });
      expect(await helpers.readTestGrocery(line.id)).toMatchObject({
        name: "melk",
        storeId: null,
        recipeIngredientId: null,
        ingredientId: null,
        ingredientAliasId: null,
      });
    });

    it("refuses another household's clear, and two at once restore once", async () => {
      const [line] = await add(null, [{ name: "Melk" }]);
      const stranger = { ...(await helpers.createTestUser()), isServerAdmin: false } as User;

      await (await groceriesAs(user)).clear({ id: clearId, groceries: [line!] });
      await expect(undoAs(stranger)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await listedBy(user)).toEqual([]);
      const undone = await Promise.all([undoAs(user), undoAs(housemate)]);

      expect(undone.map((answer) => answer.restoredGroceries.map(({ id }) => id))).toEqual([
        [line!.id],
        [line!.id],
      ]);
      expect(await helpers.readTestGrocery(line!.id)).toMatchObject({ version: 2 });
      expect(await listedBy(stranger)).toEqual([]);
    });

    it("leaves a line the clear skipped as stale alone", async () => {
      const [line, stale] = await add(null, [{ name: "Melk" }, { name: "Brood" }]);

      await (
        await groceriesAs(user)
      ).clear({ id: clearId, groceries: [line!, { id: stale!.id, version: 9 }] });
      const undone = await undoAs(user);

      expect(undone.restoredGroceries.map(({ id }) => id)).toEqual([line!.id]);
      expect(await helpers.readTestGrocery(stale!.id)).toMatchObject({ version: 1 });
    });
  });

  it("Delete done removes a line only while it is done and in that Store", async () => {
    const [{ id: storeId }, other] = [await store(), await store()];
    const [done] = await add(storeId, [{ name: "Milk", isDone: true }]);
    // At the versions the client predicted, but a housemate's edit reopened or moved them.
    const [reopened] = await add(storeId, [{ name: "Bread" }]);
    const [moved] = await add(other.id, [{ name: "Eggs", isDone: true }]);

    await (
      await groceriesAs(user)
    ).clear({ groceries: [done!, reopened!, moved!], done: { storeId } });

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
    // Delete done on that Store, as a member takes it.
    await (await groceriesAs(user)).clear({ groceries: [cleared!], done: { storeId } });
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
});
