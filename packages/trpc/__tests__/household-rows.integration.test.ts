// @vitest-environment node
/**
 * Household rows through their routers, with the real guard and repositories: a household changes
 * its own and a housemate's rows, and another household reads and changes none of them.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { householdShares } from "@norish/db/schema";
import { foldPantrySave } from "@norish/shared/lib/pantry";

vi.mock("@norish/shared-server/realtime/groceries", () => import("./mocks/realtime/groceries"));
vi.mock("@norish/shared-server/realtime/stores", () => import("./mocks/realtime/stores"));
vi.mock("@norish/shared-server/realtime/pantry", () => import("./mocks/realtime/pantry"));
vi.mock("@norish/shared-server/realtime/calendar", () => import("./mocks/realtime/calendar"));
vi.mock("@norish/shared-server/valkey/client", async (importOriginal) => {
  const held = new Map<string, string>();

  return {
    ...(await importOriginal<typeof import("@norish/shared-server/valkey/client")>()),
    getPublisherClient: async () => ({
      get: async (key: string) => held.get(key) ?? null,
      set: async (key: string, value: string, ...args: unknown[]) => {
        if (args.includes("NX") && held.has(key)) return null;
        held.set(key, value);

        return "OK";
      },
      del: async (key: string) => Number(held.delete(key)),
    }),
  };
});

const DAY = "2027-03-01";
// Another household's row answers exactly like a missing one.
const NOT_FOUND = { code: "NOT_FOUND", message: "Not found" };

describe("household rows through their routers", () => {
  const testBase = new RepositoryTestBase("test_household_rows_routers");
  let helpers: typeof import("@norish/db/__tests__/helpers/db-test-helpers");
  let routers: {
    groceries: typeof import("../src/routers/groceries").groceriesRouter;
    stores: typeof import("../src/routers/stores").storesRouter;
    pantry: typeof import("../src/routers/pantry").pantryRouter;
    calendar: typeof import("../src/routers/calendar").calendarRouter;
  };
  let repositories: {
    stores: typeof import("@norish/db/repositories/stores");
    planned: typeof import("@norish/db/repositories/planned-items");
    households: typeof import("@norish/db/repositories/households");
  };
  let admin: User;
  let housemate: User;
  let stranger: User;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("@norish/db/__tests__/helpers/db-test-helpers");
    routers = {
      groceries: (await import("../src/routers/groceries")).groceriesRouter,
      stores: (await import("../src/routers/stores")).storesRouter,
      pantry: (await import("../src/routers/pantry")).pantryRouter,
      calendar: (await import("../src/routers/calendar")).calendarRouter,
    };
    repositories = {
      stores: await import("@norish/db/repositories/stores"),
      planned: await import("@norish/db/repositories/planned-items"),
      households: await import("@norish/db/repositories/households"),
    };
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();
    const asUser = (row: { id: string; name: string | null }) =>
      ({ ...row, isServerAdmin: false }) as User;

    admin = asUser(stored);
    housemate = asUser(await helpers.createTestUser());
    stranger = asUser(await helpers.createTestUser());
    await helpers.joinTestHousehold(housemate.id, admin.id);
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  /** The context the HTTP path builds: the account and the household read for this request. */
  async function contextOf(user: User, operationId: string | null = null) {
    const household = await repositories.households.getHouseholdForUser(user.id);

    return {
      user,
      household: household && {
        id: household.id,
        name: household.name,
        users: household.users.map(({ id, name }) => ({ id, name: name ?? "" })),
      },
      connectionId: null,
      operationId,
    };
  }

  const as = async <R extends { createCaller: (ctx: never) => unknown }>(
    router: R,
    user: User,
    operationId?: string
  ) =>
    router.createCaller((await contextOf(user, operationId)) as never) as ReturnType<
      R["createCaller"]
    >;

  async function housemateStore() {
    return repositories.stores.createStore(crypto.randomUUID(), {
      householdId: helpers.testHouseholdOf(admin.id),
      userId: housemate.id,
      name: "Markt",
    });
  }

  it("stores: a housemate's Store is the household's, and another household's is out of reach", async () => {
    const store = await housemateStore();
    const mine = await as(routers.stores, admin);
    const theirs = await as(routers.stores, stranger);

    expect((await mine.list()).map((row) => row.id)).toEqual([store.id]);
    expect(await theirs.list()).toEqual([]);
    await expect(
      theirs.update({ id: store.id, version: store.version, name: "Mine now" })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      theirs.delete({ storeId: store.id, version: store.version, grocerySnapshot: [] })
    ).rejects.toMatchObject(NOT_FOUND);
    // A reorder names Stores by id alone; another household's are left as they are.
    await expect(
      theirs.reorder({ stores: [{ id: store.id, version: store.version }] })
    ).resolves.toMatchObject({ stale: true });
    await expect(
      mine.update({ id: store.id, version: store.version, name: "Dirk" })
    ).resolves.toEqual({ success: true, stale: false });
    expect(
      (await repositories.stores.getStoreById(store.id, helpers.testHouseholdOf(admin.id)))?.name
    ).toBe("Dirk");
  });

  it("groceries: the household ticks a housemate's line, another household cannot", async () => {
    const grocery = await helpers.addTestGrocery(housemate.id, { name: "melk" });
    const mine = await as(routers.groceries, admin);
    const theirs = await as(routers.groceries, stranger);

    expect((await mine.list()).groceries.map((row) => row.id)).toEqual([grocery.id]);
    expect((await theirs.list()).groceries).toEqual([]);
    await expect(
      theirs.toggle({ groceries: [{ id: grocery.id, version: grocery.version }], isDone: true })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      theirs.delete({ groceries: [{ id: grocery.id, version: grocery.version }] })
    ).rejects.toMatchObject(NOT_FOUND);
    await mine.toggle({ groceries: [{ id: grocery.id, version: grocery.version }], isDone: true });
    expect((await mine.list()).groceries.map((row) => row.isDone)).toEqual([true]);
  });

  it("recurring groceries: another household cannot delete a household's", async () => {
    const { recurringGrocery } = await helpers.addTestRecurringGrocery(housemate.id, {
      name: "brood",
    });
    const theirs = await as(routers.groceries, stranger);
    const mine = await as(routers.groceries, admin);

    expect((await theirs.list()).recurringGroceries).toEqual([]);
    await expect(
      theirs.deleteRecurring({
        recurringGroceryId: recurringGrocery.id,
        version: recurringGrocery.version,
      })
    ).rejects.toMatchObject(NOT_FOUND);
    expect((await mine.list()).recurringGroceries.map((row) => row.id)).toEqual([
      recurringGrocery.id,
    ]);
  });

  it("pantry: a housemate's item is the household's, another household cannot touch it", async () => {
    const food = await helpers.mintTestFood(helpers.testHouseholdOf(admin.id), "olijfolie");
    const item = await helpers.addTestPantryIngredient(housemate.id, food);
    const mine = await as(routers.pantry, admin);
    const theirs = await as(routers.pantry, stranger);

    expect((await mine.entries()).map((row) => row.id)).toEqual([item.id]);
    expect(await theirs.entries()).toEqual([]);
    const save = (change: object) => ({
      id: item.id,
      entries: [{ id: item.id, version: 1, ...change }],
    });

    await expect(theirs.remove({ id: item.id })).rejects.toMatchObject(NOT_FOUND);
    for (const change of [{ used: true }, { edit: { amount: 9 } }]) {
      await expect(theirs.saveFood(save(change))).rejects.toMatchObject(NOT_FOUND);
    }
    await expect(theirs.saveFood({ ...save({}), remove: true })).rejects.toMatchObject(NOT_FOUND);
    expect(await mine.entries()).toMatchObject([{ id: item.id, amount: null, runOut: false }]);
    await expect(mine.saveFood(save({ edit: { amount: 2 } }))).resolves.toEqual({
      success: true,
      stale: false,
      removedIds: [],
    });
    await expect(mine.saveFood(save({ edit: { amount: 9 } }))).resolves.toMatchObject({
      stale: true,
    });
    expect(await mine.entries()).toMatchObject([{ id: item.id, amount: 2, version: 2 }]);
    const removed = { success: true, stale: false };

    // A client that removes one entry by id names nothing more; one gone already is done.
    await expect(mine.remove({ id: item.id })).resolves.toEqual(removed);
    await expect(mine.remove({ id: item.id })).resolves.toEqual(removed);
    expect(await mine.entries()).toEqual([]);
  });

  it("pantry: lists for the 0.28 app one entry at home for each food", async () => {
    const mine = await as(routers.pantry, admin);
    const theirs = await as(routers.pantry, stranger);
    const addOf = async (name: string, expiryDates: string[]) => {
      const { ingredientId } = await helpers.mintTestFood(helpers.testHouseholdOf(admin.id), name);
      const ids = expiryDates.map(() => crypto.randomUUID());

      for (const [index, expiryDate] of expiryDates.entries()) {
        await mine.add({ id: ids[index], ingredientId, amount: 1, expiryDate });
      }

      return ids;
    };
    const eggs = await addOf("ei", ["2000-01-01", "2099-12-18", "2099-12-22"]);
    const [milk = ""] = await addOf("melk", ["2099-12-18"]);

    await addOf("yoghurt", ["2000-01-01"]);
    await mine.saveFood({ id: milk, entries: [{ id: milk, version: 1, used: true }] });

    expect(await mine.entries()).toHaveLength(5);
    expect((await mine.list()).map((row) => row.id)).toEqual([eggs[1]]);
    expect(await theirs.entries()).toEqual([]);
    expect(await theirs.list()).toEqual([]);
  });

  it("pantry: applies and answers a save sent twice under one operation id once", async () => {
    const food = await helpers.mintTestFood(helpers.testHouseholdOf(admin.id), "olijfolie");
    const { pantry } = await import("@norish/shared-server/realtime/pantry");
    const mine = await as(routers.pantry, admin);
    const [soon, later] = [crypto.randomUUID(), crypto.randomUUID()];
    const { ingredientId } = food;

    await mine.add({ id: soon, ingredientId, amount: 1, expiryDate: "2099-12-18" });
    await mine.add({ id: later, ingredientId, amount: 2, expiryDate: "2099-12-22" });
    vi.mocked(pantry.publish).mockClear();

    const save = {
      id: soon,
      entries: [
        { id: soon, version: 1, edit: { amount: 4 } },
        { id: later, version: 1, used: true },
      ],
    };
    const sent = await as(routers.pantry, admin, crypto.randomUUID());
    const applied = { success: true, stale: false, removedIds: [later] };

    await expect(sent.saveFood(save)).resolves.toEqual(applied);
    await expect(sent.saveFood(save)).resolves.toEqual(applied);
    expect(await mine.entries()).toMatchObject([{ id: soon, amount: 4, version: 2 }]);
    // One event, which says what it removed too.
    expect(pantry.publish).toHaveBeenCalledOnce();
    // Under another operation it is a save of its own, and stale.
    await expect(mine.saveFood(save)).resolves.toMatchObject({ stale: true });
  });

  /** A food that ran out, and the two saves a member made of it offline: a restock with 5 expiring
   * Friday, then `change` of the entry their own screen showed it as. */
  async function restockedThenChanged(change: { edit?: { amount: number }; used?: boolean }) {
    const { ingredientId } = await helpers.mintTestFood(helpers.testHouseholdOf(admin.id), "ei");
    const mine = await as(routers.pantry, admin);
    const [ranOut, restocked] = [crypto.randomUUID(), crypto.randomUUID()];

    await mine.add({ id: ranOut, ingredientId, amount: 2 });
    await mine.saveFood({ id: ranOut, entries: [{ id: ranOut, version: 1, used: true }] });
    const shown = await mine.entries();
    const restock = {
      id: ranOut,
      entries: [],
      restock: { id: restocked, ingredientId, amount: 5, expiryDate: "2099-12-18" },
    };
    // The entry as the optimistic client holds it: one put in at version 1, one changed at the next.
    const { added, updated } = foldPantrySave(shown, restock, "2026-12-14")!;
    const [first] = added;
    const { id, version } = first
      ? { id: first.id, version: 1 }
      : { id: updated[0]!.id, version: shown[0]!.version + 1 };

    return {
      mine,
      ingredientId,
      replay: async () => [
        await mine.saveFood(restock),
        await mine.saveFood({ id, entries: [{ id, version, ...change }] }),
      ],
    };
  }

  it.each([
    ["an edit", { edit: { amount: 6 } }, { amount: 6, runOut: false }],
    ["a use-up", { used: true }, null],
  ])(
    "pantry: %s of one's own unsynced restock never changes the entry a housemate restocked",
    async (_, change, own) => {
      const { ingredientId, replay } = await restockedThenChanged(change);
      const theirs = await as(routers.pantry, housemate);

      await theirs.add({ ingredientId, amount: 3, expiryDate: "2099-12-17" });
      await expect(replay()).resolves.toMatchObject([{ stale: false }, { stale: false }]);
      expect(
        (await theirs.entries()).toSorted((a, b) => a.expiryDate!.localeCompare(b.expiryDate!))
      ).toMatchObject([
        { amount: 3, expiryDate: "2099-12-17", runOut: false },
        ...(own ? [{ ...own, expiryDate: "2099-12-18" }] : []),
      ]);
    }
  );

  it("pantry: a change of one's own restock is refused where a housemate's entry took it in", async () => {
    const { ingredientId, replay } = await restockedThenChanged({ edit: { amount: 6 } });
    const theirs = await as(routers.pantry, housemate);

    await theirs.add({ ingredientId, amount: 3, expiryDate: "2099-12-18" });
    await expect(replay()).resolves.toMatchObject([{ stale: false }, { stale: true }]);
    expect(await theirs.entries()).toMatchObject([{ amount: 8, expiryDate: "2099-12-18" }]);
  });

  it.each([
    ["an edit", { edit: { amount: 6 } }, { amount: 6, runOut: false }],
    ["a use-up", { used: true }, { amount: 5, runOut: true }],
  ])("pantry: %s of one's own unsynced restock lands on it", async (_, change, after) => {
    const { mine, replay } = await restockedThenChanged(change);

    await expect(replay()).resolves.toMatchObject([{ stale: false }, { stale: false }]);
    expect(await mine.entries()).toMatchObject([after]);
  });

  it("pantry: refuses amounts that add up to more than an entry holds, and the year 0", async () => {
    const { ingredientId } = await helpers.mintTestFood(
      helpers.testHouseholdOf(admin.id),
      "olijfolie"
    );
    const mine = await as(routers.pantry, admin);
    const add = (expiryDate?: string) =>
      mine.add({ id: crypto.randomUUID(), ingredientId, amount: 9_999_999, expiryDate });

    await add();
    await expect(add()).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(add("0000-01-01")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await add("0001-01-01");
    expect(await mine.entries()).toMatchObject([{ amount: 9_999_999 }, { amount: 9_999_999 }]);
  });

  it("pantry: stores a unit by its id, so one typed two ways adds up", async () => {
    const { ingredientId } = await helpers.mintTestFood(helpers.testHouseholdOf(admin.id), "rijst");
    const mine = await as(routers.pantry, admin);

    const id = await mine.add({ ingredientId, amount: 1, unit: "kg" });

    await expect(mine.add({ ingredientId, amount: 2, unit: "kilogram" })).resolves.toBe(id);
    expect(await mine.entries()).toMatchObject([{ id, amount: 3, unit: "kilogram", version: 2 }]);

    const edit = (version: number, unit: string) =>
      mine.saveFood({ id, entries: [{ id, version, edit: { unit } }] });

    await edit(2, "gr");
    expect(await mine.entries()).toMatchObject([{ id, amount: 3, unit: "gram" }]);
    await edit(3, "Trossen");
    expect(await mine.entries()).toMatchObject([{ id, unit: "Trossen" }]);
  });

  it("plan: a housemate's entry is the household's, another household cannot delete it", async () => {
    const entry = await repositories.planned.createPlannedItem({
      householdId: helpers.testHouseholdOf(admin.id),
      userId: housemate.id,
      date: DAY,
      slot: "Dinner",
      itemType: "note",
      title: "Soep",
    });
    const mine = await as(routers.calendar, admin);
    const theirs = await as(routers.calendar, stranger);
    const range = { startISO: DAY, endISO: DAY };

    expect((await mine.listItems(range)).map((row) => row.id)).toEqual([entry.id]);
    expect(await theirs.listItems(range)).toEqual([]);
    await expect(
      theirs.deleteItem({ itemId: entry.id, version: entry.version })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(mine.deleteItem({ itemId: entry.id, version: entry.version })).resolves.toEqual({
      success: true,
      stale: false,
    });
  });

  it("another household's ids answer like missing rows on every write that names them", async () => {
    const store = await housemateStore();
    const aisle = await helpers.createTestAisle(store.id, "Zuivel");
    const grocery = await helpers.addTestGrocery(housemate.id, { name: "melk" });
    const food = await helpers.mintTestFood(helpers.testHouseholdOf(admin.id), "olijfolie");
    const item = await helpers.addTestPantryIngredient(housemate.id, food);
    const entry = await repositories.planned.createPlannedItem({
      householdId: helpers.testHouseholdOf(admin.id),
      userId: housemate.id,
      date: DAY,
      slot: "Dinner",
      itemType: "note",
      title: "Soep",
    });
    const strangerStore = await repositories.stores.createStore(crypto.randomUUID(), {
      householdId: helpers.testHouseholdOf(stranger.id),
      userId: stranger.id,
      name: "Eigen",
    });
    const strangerGrocery = await helpers.addTestGrocery(stranger.id, { name: "kaas" });
    const groceriesOf = await as(routers.groceries, stranger);
    const storesOf = await as(routers.stores, stranger);
    const named = [{ id: grocery.id, version: grocery.version }];

    for (const isDone of [true, false]) {
      await expect(groceriesOf.toggle({ groceries: named, isDone })).rejects.toMatchObject(
        NOT_FOUND
      );
    }
    await expect(
      groceriesOf.assignToStore({ groceryId: grocery.id, version: grocery.version, storeId: null })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      groceriesOf.assignToStore({
        groceryId: strangerGrocery.id,
        version: strangerGrocery.version,
        storeId: store.id,
      })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      storesOf.fileGroceryName({ storeId: store.id, name: "melk", aisleId: aisle.id })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      storesOf.fileGroceryName({ storeId: strangerStore.id, name: "melk", aisleId: aisle.id })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      (await as(routers.pantry, stranger)).remove({ id: item.id })
    ).rejects.toMatchObject(NOT_FOUND);
    const calendarOf = await as(routers.calendar, stranger);

    await expect(
      calendarOf.moveItem({
        itemId: entry.id,
        version: entry.version,
        targetDate: DAY,
        targetSlot: "Lunch",
      })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      calendarOf.editItem({ itemId: entry.id, version: entry.version, title: "Mine" })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      calendarOf.deleteItem({ itemId: entry.id, version: entry.version })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      groceriesOf.update({ groceryId: grocery.id, raw: "2 melk", version: grocery.version })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(groceriesOf.delete({ groceries: named })).rejects.toMatchObject(NOT_FOUND);
    await expect(
      groceriesOf.reorderInStore({ updates: [{ ...named[0]!, sortOrder: 0 }] })
    ).rejects.toMatchObject(NOT_FOUND);

    const mine = await as(routers.groceries, admin);

    expect((await mine.list()).groceries.map((row) => [row.id, row.isDone, row.storeId])).toEqual([
      [grocery.id, false, null],
    ]);
    expect((await (await as(routers.pantry, admin)).entries()).map((row) => row.id)).toEqual([
      item.id,
    ]);
    expect(
      (await (await as(routers.calendar, admin)).listItems({ startISO: DAY, endISO: DAY })).map(
        (row) => [row.id, row.slot]
      )
    ).toEqual([[entry.id, "Dinner"]]);
  });

  it("a household the plan is shared with reads its entries and writes none of them", async () => {
    const entry = await repositories.planned.createPlannedItem({
      householdId: helpers.testHouseholdOf(admin.id),
      userId: housemate.id,
      date: DAY,
      slot: "Dinner",
      itemType: "note",
      title: "Soep",
    });

    await helpers
      .getTestDb()
      .insert(householdShares)
      .values({
        sharingHouseholdId: helpers.testHouseholdOf(admin.id),
        receivingHouseholdId: helpers.testHouseholdOf(stranger.id),
        recipes: false,
        mealPlan: true,
        expiryPolicy: "forever",
        inviteTokenHash: crypto.randomUUID(),
        inviteExpiresAt: new Date(),
        acceptedAt: new Date(),
      });
    const calendarOf = await as(routers.calendar, stranger);

    expect(
      (await calendarOf.listItems({ startISO: DAY, endISO: DAY, plan: "all" })).map((row) => [
        row.id,
        row.userId,
        row.title,
      ])
    ).toEqual([[entry.id, null, "Soep"]]);
    await expect(
      calendarOf.moveItem({
        itemId: entry.id,
        version: entry.version,
        targetDate: DAY,
        targetSlot: "Lunch",
      })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      calendarOf.editItem({ itemId: entry.id, version: entry.version, title: "Mine" })
    ).rejects.toMatchObject(NOT_FOUND);
    await expect(
      calendarOf.deleteItem({ itemId: entry.id, version: entry.version })
    ).rejects.toMatchObject(NOT_FOUND);
    expect(
      (await (await as(routers.calendar, admin)).listItems({ startISO: DAY, endISO: DAY })).map(
        (row) => [row.id, row.slot, row.title, row.version]
      )
    ).toEqual([[entry.id, "Dinner", "Soep", entry.version]]);
  });

  it("plan: a household moves, edits and deletes a housemate's entry", async () => {
    const mine = await as(routers.calendar, admin);
    const { id } = await mine.createItem({
      id: crypto.randomUUID(),
      date: DAY,
      slot: "Dinner",
      itemType: "note",
      title: "Soep",
    });
    const range = { startISO: DAY, endISO: "2027-03-02" };
    const read = async () => (await mine.listItems(range)).find((row) => row.id === id)!;

    await expect(
      (await as(routers.calendar, housemate)).moveItem({
        itemId: id,
        version: (await read()).version,
        targetDate: "2027-03-02",
        targetSlot: "Lunch",
      })
    ).resolves.toMatchObject({ success: true, stale: false });
    expect(await read()).toMatchObject({ date: "2027-03-02", slot: "Lunch" });
    await expect(
      mine.editItem({ itemId: id, version: (await read()).version, title: "Linzensoep" })
    ).resolves.toMatchObject({ stale: false });
    expect((await read()).title).toBe("Linzensoep");
    await expect(mine.deleteItem({ itemId: id, version: (await read()).version })).resolves.toEqual(
      { success: true, stale: false }
    );
    expect(await mine.listItems(range)).toEqual([]);
  });

  it("groceries: one toggle ticks several of the household's lines, and unticks them", async () => {
    const lines = [
      await helpers.addTestGrocery(admin.id, { name: "melk" }),
      await helpers.addTestGrocery(housemate.id, { name: "brood" }),
    ];
    const mine = await as(routers.groceries, admin);
    const done = async () =>
      (await mine.list()).groceries.map((row) => [row.id, row.isDone]).sort();

    await mine.toggle({
      groceries: lines.map(({ id, version }) => ({ id, version })),
      isDone: true,
    });
    expect(await done()).toEqual(lines.map(({ id }) => [id, true]).sort());
    const ticked = (await mine.list()).groceries;

    await mine.toggle({
      groceries: ticked.map(({ id, version }) => ({ id, version })),
      isDone: false,
    });
    expect(await done()).toEqual(lines.map(({ id }) => [id, false]).sort());
  });

  it("plan: a reorder within a slot and a delete renumber the slot", async () => {
    const mine = await as(routers.calendar, admin);
    const ids: string[] = [];

    for (const title of ["Soep", "Brood", "Salade"]) {
      ids.push(
        (
          await mine.createItem({
            id: crypto.randomUUID(),
            date: DAY,
            slot: "Dinner",
            itemType: "note",
            title,
          })
        ).id
      );
    }
    const slot = async () =>
      (await mine.listItems({ startISO: DAY, endISO: DAY }))
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((row) => [row.title, row.sortOrder]);
    const versionOf = async (id: string) =>
      (await mine.listItems({ startISO: DAY, endISO: DAY })).find((row) => row.id === id)!.version;

    await expect(
      mine.moveItem({
        itemId: ids[2]!,
        version: await versionOf(ids[2]!),
        targetDate: DAY,
        targetSlot: "Dinner",
        targetIndex: 0,
      })
    ).resolves.toMatchObject({ success: true, moved: true, stale: false });
    expect(await slot()).toEqual([
      ["Salade", 0],
      ["Soep", 1],
      ["Brood", 2],
    ]);
    // A drop where it already is moves nothing.
    await expect(
      mine.moveItem({
        itemId: ids[2]!,
        version: await versionOf(ids[2]!),
        targetDate: DAY,
        targetSlot: "Dinner",
        targetIndex: 0,
      })
    ).resolves.toEqual({ success: true, moved: false, stale: false });
    await mine.deleteItem({ itemId: ids[0]!, version: await versionOf(ids[0]!) });
    expect(await slot()).toEqual([
      ["Salade", 0],
      ["Brood", 1],
    ]);
  });

  it("a member who has left writes into their new household, never the old one", async () => {
    const store = await housemateStore();

    await repositories.households.moveToHouseholdOfOne(
      helpers.testHouseholdOf(admin.id),
      housemate.id,
      "Left household"
    );

    const left = await as(routers.stores, housemate);

    expect(await left.list()).toEqual([]);
    await expect(
      left.update({ id: store.id, version: store.version, name: "Taken" })
    ).rejects.toMatchObject(NOT_FOUND);
    await left.create({ id: crypto.randomUUID(), name: "Eigen" });
    expect((await (await as(routers.stores, admin)).list()).map((row) => row.name)).toEqual([
      "Markt",
    ]);
  });
});
