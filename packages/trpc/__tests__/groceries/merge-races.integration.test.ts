// @vitest-environment node
/** An add that merges into a line another member changes while it runs loses neither add. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";

vi.mock("@norish/shared-server/realtime/groceries", () => import("../mocks/realtime/groceries"));
vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));

// Another member's change, run once: before the next add locks the list, or once it has read it.
const race = vi.hoisted(() => ({
  beforeLock: null as null | (() => Promise<unknown>),
  afterRead: null as null | (() => Promise<unknown>),
  late: [] as Promise<unknown>[],
  locks: 0,
}));

vi.mock("@norish/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("@norish/db")>();
  const take = (hook: "beforeLock" | "afterRead") => {
    const run = race[hook];

    race[hook] = null;

    return run?.();
  };

  return {
    ...original,
    lockPlanAndGroceries: async (...args: Parameters<typeof original.lockPlanAndGroceries>) => {
      await take("beforeLock");
      race.locks += 1;

      return original.lockPlanAndGroceries(...args);
    },
    listGroceriesByHousehold: async (
      ...args: Parameters<typeof original.listGroceriesByHousehold>
    ) => {
      const listed = await original.listGroceriesByHousehold(...args);
      const meanwhile = take("afterRead");

      if (meanwhile) {
        race.late.push(meanwhile);
        // A writer the list lock holds back waits for the add; one it does not lands now.
        await Promise.race([meanwhile, new Promise((resolve) => setTimeout(resolve, 300))]);
      }

      return listed;
    },
  };
});

describe("an add merging into a line that changes meanwhile", () => {
  const testBase = new RepositoryTestBase("test_grocery_merge_races");
  let helpers: typeof import("@norish/db/__tests__/helpers/db-test-helpers");
  let groceriesRouter: typeof import("../../src/routers/groceries").groceriesRouter;
  let realtime: typeof import("../mocks/realtime/groceries").groceries;
  let repositories: {
    groceries: typeof import("@norish/db/repositories/groceries");
    listLock: typeof import("@norish/db/repositories/grocery-list-lock");
    households: typeof import("@norish/db/repositories/households");
    recurring: typeof import("@norish/db/repositories/recurring-groceries");
    stores: typeof import("@norish/db/repositories/stores");
  };
  let user: User;
  let housemate: User;
  let householdId: string;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("@norish/db/__tests__/helpers/db-test-helpers");
    groceriesRouter = (await import("../../src/routers/groceries")).groceriesRouter;
    realtime = (await import("../mocks/realtime/groceries")).groceries;
    repositories = {
      groceries: await import("@norish/db/repositories/groceries"),
      listLock: await import("@norish/db/repositories/grocery-list-lock"),
      households: await import("@norish/db/repositories/households"),
      recurring: await import("@norish/db/repositories/recurring-groceries"),
      stores: await import("@norish/db/repositories/stores"),
    };
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();

    user = { ...stored, isServerAdmin: false } as User;
    housemate = { ...(await helpers.createTestUser()), isServerAdmin: false } as User;
    householdId = await helpers.joinTestHousehold(housemate.id, user.id);
    race.late = [];
    vi.spyOn(realtime, "publish");
    // The pool is reset per suite: warm three connections so the writes really overlap.
    await Promise.all([1, 2, 3].map(() => repositories.households.getHouseholdForUser(user.id)));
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

  /** The member adds milk, and once every change it raced has run, the row each id names. */
  async function addMilk(
    amount: number,
    fields: { recurringGroceryId?: string; storeId?: string } = {}
  ) {
    const id = crypto.randomUUID();
    const answer = await (
      await groceriesAs(user)
    ).create([{ id, name: "milk", unit: null, amount, isDone: false, ...fields }]);

    await Promise.all(race.late);

    return { id, answer, rows: await Promise.all(answer.ids.map(helpers.readTestGrocery)) };
  }

  it("finishes more adds at once than the pool has connections", async () => {
    const caller = await groceriesAs(user);
    const { withTransaction } = await import("@norish/db/drizzle");
    let release = () => {};
    let locked = () => {};
    const holding = new Promise<void>((resolve) => (locked = resolve));
    // The list is held until every other pool connection is an add waiting for it.
    const held = withTransaction(async (tx) => {
      await repositories.listLock.lockGroceryList(tx, householdId);
      locked();
      await new Promise<void>((resolve) => (release = resolve));
    });

    await holding;
    race.locks = 0;
    const adds = Promise.all(
      Array.from({ length: 12 }, () =>
        caller.create([
          { id: crypto.randomUUID(), name: "milk", unit: null, amount: 1, isDone: false },
        ])
      )
    );

    await vi.waitFor(() => expect(race.locks).toBe(9), { timeout: 5_000 });
    release();
    await held;
    const answers = await adds;

    expect(await helpers.readTestGrocery(answers[0]!.ids[0]!)).toMatchObject({
      amount: "12.000",
      ingredientId: expect.any(String),
    });
  }, 15_000);

  it("adds as its own line when its line was deleted meanwhile", async () => {
    const line = await helpers.addTestGrocery(user.id, { name: "Milk", amount: 1 });

    race.beforeLock = async () => (await groceriesAs(housemate)).delete({ groceries: [line] });
    const { id, rows } = await addMilk(2);

    expect(await helpers.readTestGrocery(line.id)).toBeNull();
    expect(rows).toEqual([expect.objectContaining({ id, amount: "2.000", isDone: false })]);
  });

  it("adds as its own line when its line was cleared meanwhile", async () => {
    const line = await helpers.addTestGrocery(user.id, { name: "Milk", amount: 1 });

    race.beforeLock = async () => (await groceriesAs(housemate)).clear({ groceries: [line] });
    const { id, rows } = await addMilk(2);

    expect(await helpers.readTestGrocery(line.id)).toBeNull();
    expect(rows).toEqual([expect.objectContaining({ id, amount: "2.000", isDone: false })]);
  });

  it("adds as its own open line when its line was marked done meanwhile", async () => {
    const line = await helpers.addTestGrocery(user.id, { name: "Milk", amount: 1 });

    race.beforeLock = async () =>
      (await groceriesAs(housemate)).toggle({ groceries: [line], isDone: true });
    const { id, rows } = await addMilk(2);

    expect(await helpers.readTestGrocery(line.id)).toMatchObject({ amount: "1.000", isDone: true });
    expect(rows).toEqual([expect.objectContaining({ id, amount: "2.000", isDone: false })]);
  });

  it("keeps both amounts when another add merged into its line meanwhile", async () => {
    const line = await helpers.addTestGrocery(user.id, { name: "Milk", amount: 1 });

    race.beforeLock = async () =>
      (await groceriesAs(housemate)).create([
        { id: crypto.randomUUID(), name: "Milk", unit: null, amount: 3, isDone: false },
      ]);
    const { rows } = await addMilk(2);

    expect(rows).toEqual([expect.objectContaining({ id: line.id, amount: "6.000" })]);
  });

  it("merges, repeats and answers as it always has when nothing races", async () => {
    const line = await helpers.addTestGrocery(user.id, { name: "Milk", amount: 1 });
    const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
    const answer = await (
      await groceriesAs(user)
    ).create([
      { id: ids[0], name: "milk", unit: null, amount: 2, isDone: false },
      { id: ids[1], name: " MILK ", unit: null, amount: null, isDone: false },
      { id: ids[2], name: "Bread", unit: null, amount: 1, isDone: false },
    ]);

    expect(answer.ids).toEqual([line.id, line.id, ids[2]]);
    expect(answer.returnedGroceries.map(({ id, amount }) => [id, amount])).toEqual([
      [line.id, 4],
      [line.id, 4],
      [ids[2], 1],
    ]);
    expect(await helpers.readTestGrocery(line.id)).toMatchObject({ amount: "4.000", version: 3 });
    expect(realtime.publish).toHaveBeenCalledWith(
      "updated",
      {
        changedGroceries: [
          expect.objectContaining({ id: line.id, amount: 3 }),
          expect.objectContaining({ id: line.id, amount: 4 }),
        ],
      },
      { householdId }
    );
    expect(realtime.publish).toHaveBeenCalledWith(
      "created",
      { groceries: [expect.objectContaining({ id: ids[2], name: "Bread" })] },
      { householdId }
    );
  });

  it("adds a repeat of a food the same batch adds new to that new line", async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const answer = await (
      await groceriesAs(user)
    ).create([
      { id: ids[0], name: "Bread", unit: null, amount: 1, isDone: false },
      { id: ids[1], name: "bread", unit: null, amount: 2, isDone: false },
    ]);

    expect(answer.ids).toEqual([ids[0], ids[0]]);
    expect(await helpers.readTestGrocery(ids[0])).toMatchObject({ amount: "3.000" });
    expect(answer.returnedGroceries.map(({ amount }) => amount)).toEqual([3, 3]);
  });

  it("adds a repeat of a food the same batch adds done as its own line", async () => {
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const answer = await (
      await groceriesAs(user)
    ).create([
      { id: ids[0], name: "Bread", unit: null, amount: 1, isDone: true },
      { id: ids[1], name: "bread", unit: null, amount: 2, isDone: false },
    ]);

    expect(answer.ids).toEqual(ids);
    expect(await helpers.readTestGrocery(ids[0])).toMatchObject({ amount: "1.000", isDone: true });
    expect(await helpers.readTestGrocery(ids[1])).toMatchObject({ amount: "2.000", isDone: false });
  });

  it("is not lost to a Store delete that comes once it has read the list", async () => {
    const { id: storeId, version } = await repositories.stores.createStore(crypto.randomUUID(), {
      householdId,
      userId: user.id,
      name: "Markt",
    });
    const line = await helpers.addTestGrocery(user.id, { name: "Milk", amount: 1, storeId });

    race.afterRead = () =>
      repositories.stores.deleteStore(householdId, storeId, version, true, [line]);
    const { rows } = await addMilk(2);

    expect(rows).toEqual([expect.objectContaining({ id: line.id, amount: "3.000", storeId })]);
  });

  it("keeps a Store move that comes once it has read the list", async () => {
    const [markt, bakker] = await Promise.all(
      ["Markt", "Bakker"].map((name) =>
        repositories.stores.createStore(crypto.randomUUID(), {
          householdId,
          userId: user.id,
          name,
        })
      )
    );
    const line = await helpers.addTestGrocery(user.id, {
      name: "Milk",
      amount: 1,
      storeId: markt.id,
    });

    race.afterRead = () =>
      repositories.groceries.assignGroceryToStore(line.id, bakker.id, householdId);
    const { rows } = await addMilk(2);

    expect(rows).toEqual([
      expect.objectContaining({ id: line.id, amount: "3.000", storeId: bakker.id }),
    ]);
  });

  it("is not added to a done line by a recurring check that comes once it has read the list", async () => {
    const { recurringGrocery: recurring, grocery } = await helpers.addTestRecurringGrocery(
      user.id,
      { name: "Milk" }
    );

    race.afterRead = () =>
      repositories.recurring.checkRecurringGrocery({
        householdId,
        groceryId: grocery.id,
        groceryVersion: grocery.version,
        isDone: true,
        recurringUpdate: null,
      });
    const { rows } = await addMilk(2, { recurringGroceryId: recurring.id });

    expect(rows).toEqual([
      expect.objectContaining({ id: grocery.id, amount: "3.000", isDone: false }),
    ]);
  });

  it("answers its merge before a recurring delete that comes once it has read the list", async () => {
    const { recurringGrocery: recurring, grocery } = await helpers.addTestRecurringGrocery(
      user.id,
      { name: "Milk" }
    );

    race.afterRead = () =>
      repositories.recurring.deleteRecurringGroceryById(
        householdId,
        recurring.id,
        recurring.version
      );
    const { answer } = await addMilk(2, { recurringGroceryId: recurring.id });

    expect(answer.returnedGroceries).toEqual([
      expect.objectContaining({ id: grocery.id, amount: 3 }),
    ]);
    expect(await helpers.readTestGrocery(grocery.id)).toBeNull();
  });
});
