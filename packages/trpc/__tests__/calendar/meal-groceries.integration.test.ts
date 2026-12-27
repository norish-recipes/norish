// @vitest-environment node
/** Groceries added for a Planned Meal follow its servings and its deletion. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";

vi.mock("@norish/shared-server/realtime/groceries", () => import("../mocks/realtime/groceries"));
vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));
vi.mock("@norish/shared-server/realtime/calendar", () => import("../mocks/realtime/calendar"));

const restRouter = (
  { router }: typeof import("../../src/trpc"),
  { deleteGroceryProcedure }: typeof import("../../src/routers/groceries/groceries")
) => router({ deleteGrocery: deleteGroceryProcedure });

describe("groceries that follow a Planned Meal", () => {
  const testBase = new RepositoryTestBase("test_meal_groceries");
  let helpers: typeof import("@norish/db/__tests__/helpers/db-test-helpers");
  let groceriesRouter: typeof import("../../src/routers/groceries").groceriesRouter;
  let rest: ReturnType<typeof restRouter>;
  let calendarRouter: typeof import("../../src/routers/calendar").calendarRouter;
  let realtime: typeof import("../mocks/realtime/groceries").groceries;
  let db: typeof import("@norish/db");
  let merge: typeof import("@norish/db/repositories/household-merge");
  let user: User;
  let housemate: User;
  let householdId: string;
  let recipeId: string;
  let lineId: string;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("@norish/db/__tests__/helpers/db-test-helpers");
    groceriesRouter = (await import("../../src/routers/groceries")).groceriesRouter;
    calendarRouter = (await import("../../src/routers/calendar")).calendarRouter;
    rest = restRouter(
      await import("../../src/trpc"),
      await import("../../src/routers/groceries/groceries")
    );
    realtime = (await import("../mocks/realtime/groceries")).groceries;
    db = await import("@norish/db");
    merge = await import("@norish/db/repositories/household-merge");
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();

    user = { ...stored, isServerAdmin: false } as User;
    housemate = { ...(await helpers.createTestUser()), isServerAdmin: false } as User;
    householdId = await helpers.joinTestHousehold(housemate.id, user.id);
    recipeId = (await helpers.createTestRecipe(user.id, { servings: 4 })).id;
    const { aliasId } = await helpers.mintTestFood(householdId, "mince");

    lineId = (
      await helpers.insertTestRecipeLine({ recipeId, name: "mince", amount: "500", unit: "gram" }, [
        aliasId,
      ])
    ).id;
    // The pool is reset per suite: warm connections so writes at once really overlap.
    await Promise.all([1, 2, 3, 4].map(() => db.getHouseholdForUser(user.id)));
    vi.spyOn(realtime, "publish").mockClear();
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  async function context(member: User) {
    const household = await db.getHouseholdForUser(member.id);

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
  const groceriesAs = async (member = user) => groceriesRouter.createCaller(await context(member));
  const calendarAs = async (member = user) => calendarRouter.createCaller(await context(member));

  const plan = async (member = user, servings = 4) =>
    (
      await (
        await calendarAs(member)
      ).createItem({ date: "2027-03-01", slot: "Dinner", itemType: "recipe", recipeId, servings })
    ).id;

  type Added = { name?: string; amount?: number | null; unit?: string | null };

  /** Adds mince, 500 g unless said, for the meal, or for none; the line it landed on. */
  async function add(plannedItemId: string | null, over: Added = {}, member = user) {
    const { ids } = await (
      await groceriesAs(member)
    ).create([
      {
        name: "mince",
        amount: 500,
        unit: "gram",
        isDone: false,
        recipeIngredientId: over.name ? null : lineId,
        plannedMeal: plannedItemId ? { id: plannedItemId, servings: 4 } : null,
        ...over,
      },
    ]);

    return ids[0]!;
  }
  const read = async (id: string) => (await helpers.readTestGrocery(id))!;
  const at = async (id: string) => ({ id, version: (await read(id)).version });
  const version = async (itemId: string) =>
    (await db.getPlannedItemById(itemId, householdId))!.version;
  const serve = async (itemId: string, servings: number, member = user) =>
    (await calendarAs(member)).editItem({ itemId, servings, version: await version(itemId) });
  const drop = async (itemId: string) =>
    (await calendarAs()).deleteItem({ itemId, version: await version(itemId) });
  const tick = async (id: string, isDone = true) =>
    (await groceriesAs()).toggle({ groceries: [await at(id)], isDone });
  /** The list as amounts, the open lines first. */
  const list = async () =>
    (await db.listGroceriesByHousehold(householdId))
      .map(({ name, amount, isDone }) => ({ name, amount, isDone }))
      .sort((a, b) => Number(a.isDone) - Number(b.isDone));
  const open = (amount: number | null, name = "mince") => ({ name, amount, isDone: false });
  const done = (amount: number | null, name = "mince") => ({ name, amount, isDone: true });

  it("takes an open line along, tells the household, and undoes to the same amount", async () => {
    const meal = await plan();
    const id = await add(meal);
    const before = await read(id);

    await serve(meal, 6, housemate);
    expect(await read(id)).toMatchObject({ amount: "750.000", version: before.version + 1 });
    expect(realtime.publish).toHaveBeenCalledWith(
      "updated",
      { changedGroceries: [expect.objectContaining({ id, amount: 750 })] },
      { householdId }
    );
    await serve(meal, 3);
    await serve(meal, 4);
    expect(await list()).toEqual([open(500)]);
  });

  it("applies only the difference to a line changed by hand, and keeps its Purchase Amount", async () => {
    const meal = await plan();
    const id = await add(meal);

    await (
      await groceriesAs()
    ).update({ groceryId: id, raw: "600 g mince", purchaseAmount: 2, version: 1 });
    await serve(meal, 6);

    expect(await read(id)).toMatchObject({ amount: "850.000", purchaseAmount: "2.000" });
  });

  it("asks for the extra beside a ticked line, as the same food in its Store", async () => {
    const meal = await plan();
    const id = await add(meal);
    const { id: storeId } = await db.createStore(crypto.randomUUID(), {
      householdId,
      userId: user.id,
      name: "Markt",
    });

    await (await groceriesAs()).assignToStore({ groceryId: id, version: 1, storeId });
    await tick(id);
    await serve(meal, 6, housemate);

    expect(await list()).toEqual([open(250), done(500)]);
    const [extra] = await db.listGroceriesByHousehold(householdId, { includeDone: false });

    expect(extra).toMatchObject({
      recipeIngredientId: lineId,
      storeId,
      ingredientId: expect.any(String),
    });
    expect(await read(extra!.id)).toMatchObject({
      ingredientAliasId: (await read(id)).ingredientAliasId,
      userId: housemate.id,
    });
    expect(realtime.publish).toHaveBeenCalledWith(
      "created",
      { groceries: [expect.objectContaining({ id: extra!.id, amount: 250 })] },
      { householdId }
    );
    await serve(meal, 4);
    expect(await list()).toEqual([done(500)]);
    expect(realtime.publish).toHaveBeenCalledWith(
      "deleted",
      { groceryIds: [extra!.id] },
      { householdId }
    );
  });

  const removals: Array<[string, (id: string) => Promise<unknown>]> = [
    ["deleted", async (id) => (await groceriesAs()).delete({ groceries: [await at(id)] })],
    ["cleared", async (id) => (await groceriesAs()).clear({ groceries: [await at(id)] })],
    [
      "deleted through the REST API",
      async (id) => rest.createCaller(await context(user)).deleteGrocery(await at(id)),
    ],
    [
      "deleted with its Store",
      async (id) => {
        const { id: storeId, version: at } = await db.createStore(crypto.randomUUID(), {
          householdId,
          userId: user.id,
          name: "Markt",
        });

        await db.assignGroceryToStore(id, storeId, householdId);
        await db.deleteStore(householdId, storeId, at, true);
      },
    ],
  ];

  it.each(removals)("a line %s while open stays off", async (_how, remove) => {
    const meal = await plan();

    await remove(await add(meal));
    expect(await list()).toEqual([]);
    await serve(meal, 6);
    await serve(meal, 2);
    await drop(meal);

    expect(await list()).toEqual([]);
  });

  it.each([
    ...removals,
    ["cleaned up when old", () => db.deleteDoneGroceriesBefore("2099-01-01")],
  ] as typeof removals)("a ticked line %s counts as bought", async (_how, remove) => {
    const meal = await plan();
    const id = await add(meal);
    const { ingredientId } = await read(id);

    expect(ingredientId).toEqual(expect.any(String));
    await tick(id);
    await remove(id);
    expect(await list()).toEqual([]);
    await serve(meal, 6);

    expect(await list()).toEqual([open(250)]);
    const [extra] = await db.listGroceriesByHousehold(householdId);

    expect(extra).toMatchObject({ ingredientId, recipeIngredientId: lineId });
  });

  it("takes a deleted meal's line off, ticked lines and other meals' amounts left", async () => {
    const [monday, tuesday] = [await plan(), await plan()];
    const id = await add(monday);

    expect(await add(tuesday)).toBe(id);
    await tick(await add(monday, { name: "salt", amount: 1, unit: null }));
    expect((await read(id)).amount).toBe("1000.000");

    await serve(tuesday, 6);
    expect((await read(id)).amount).toBe("1250.000");
    await drop(monday);
    expect(await list()).toEqual([open(750), done(1, "salt")]);
    await drop(tuesday);
    expect(await list()).toEqual([done(1, "salt")]);
  });

  it("leaves what a recipe page added to the same line, whichever came first", async () => {
    for (const forMealFirst of [true, false]) {
      const meal = await plan();
      const id = await add(forMealFirst ? meal : null);

      expect(await add(forMealFirst ? null : meal)).toBe(id);
      await drop(meal);
      expect(await list()).toEqual([open(500)]);
      await (await groceriesAs()).delete({ groceries: [await at(id)] });
    }
  });

  it("leaves a line without an amount through servings, and takes it with its only meal", async () => {
    const meal = await plan();

    await add(meal, { name: "salt", amount: null, unit: null });
    await serve(meal, 8);
    expect(await list()).toEqual([open(null, "salt")]);
    await drop(meal);
    expect(await list()).toEqual([]);
  });

  it.each([
    ["renamed", "500 g veg mince", "veg mince", null],
    ["given another unit", "2 kg mince", "mince", "kilogram"],
  ])("a line %s follows its meal no more", async (_how, raw, name, unit) => {
    const meal = await plan();
    const id = await add(meal);

    await (await groceriesAs()).update({ groceryId: id, raw, version: 1 });
    const edited = await read(id);

    expect(edited).toMatchObject({ name, ...(unit ? { unit } : {}) });
    await serve(meal, 8);
    await drop(meal);
    expect(await read(id)).toEqual(edited);
    expect(await list()).toHaveLength(1);
  });

  it("follows on after a tick and untick, a reorder and an amount edit", async () => {
    const meal = await plan();
    const id = await add(meal);

    await tick(id);
    await tick(id, false);
    await (await groceriesAs()).reorderInStore({ updates: [{ ...(await at(id)), sortOrder: 3 }] });
    await (
      await groceriesAs()
    ).update({ groceryId: id, raw: "500 grams Mince", version: (await read(id)).version });
    await serve(meal, 6);

    expect((await read(id)).amount).toBe("750.000");
  });

  it("changes no grocery for a stale edit or delete", async () => {
    const meal = await plan();
    const id = await add(meal);
    const calendar = await calendarAs();

    expect(await calendar.editItem({ itemId: meal, servings: 8, version: 7 })).toMatchObject({
      stale: true,
    });
    expect(await calendar.deleteItem({ itemId: meal, version: 7 })).toMatchObject({ stale: true });
    // Past the router's own check too, as when another write lands in between.
    expect(await db.deletePlannedItem(meal, householdId, 7)).toMatchObject({ stale: true });
    expect(await db.editPlannedItem(householdId, meal, { servings: 8 }, 7, user.id)).toMatchObject({
      stale: true,
    });
    expect(await read(id)).toMatchObject({ amount: "500.000", version: 1 });
  });

  it("leaves the groceries alone when the meal moves, its recipe goes, or old plans go", async () => {
    const moved = await plan();
    const id = await add(moved);

    await (await calendarAs()).editItem({ itemId: moved, date: "2027-03-05", version: 1 });
    expect(await read(id)).toMatchObject({ amount: "500.000", version: 1 });
    await db.deletePlannedItemsBefore("2099-01-01");
    expect(await list()).toEqual([open(500)]);

    await add(await plan(), { name: "salt", amount: 1, unit: null });
    await db.deleteRecipeById(recipeId);
    expect(await list()).toEqual(expect.arrayContaining([open(500), open(1, "salt")]));
  });

  it("adds for a meal that is gone without following, and refuses another household's", async () => {
    await add(crypto.randomUUID());
    expect(await list()).toEqual([open(500)]);

    const stranger = { ...(await helpers.createTestUser()), isServerAdmin: false } as User;
    const theirs = await db.createPlannedItem({
      householdId: helpers.testHouseholdOf(stranger.id),
      userId: stranger.id,
      date: "2027-03-01",
      slot: "Dinner",
      itemType: "note",
      title: "Theirs",
    });

    await expect(add(theirs.id, { name: "salt" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await list()).toEqual([open(500)]);
  });

  it("follows on in the household it was merged into", async () => {
    const meal = await plan();
    const ticked = await add(meal);

    await add(meal, { name: "salt", amount: 1, unit: null });
    await tick(ticked);
    const host = await helpers.createTestUser();
    const into = helpers.testHouseholdOf(host.id);

    await db.withTransaction((tx) => merge.mergeHouseholdTx(tx, householdId, into));
    await db.editPlannedItem(into, meal, { servings: 6 }, 1, host.id);

    expect(
      (await db.listGroceriesByHousehold(into))
        .map(({ name, amount, isDone }) => ({ name, amount, isDone }))
        .sort((a, b) => a.amount! - b.amount!)
    ).toEqual([open(1.5, "salt"), open(250), done(500)]);
  });

  it("applies one of two servings changes at once", async () => {
    const meal = await plan();
    const id = await add(meal);
    const answers = await Promise.all([serve(meal, 6), serve(meal, 8, housemate)]);
    const applied = answers.findIndex(({ stale }) => !stale);

    expect(answers.filter(({ stale }) => stale)).toHaveLength(1);
    expect(await read(id)).toMatchObject({
      amount: applied === 0 ? "750.000" : "1000.000",
      version: 2,
    });
  });

  it("asks for the extra or the whole, never both, when a tick races a servings change", async () => {
    for (let round = 0; round < 8; round += 1) {
      const meal = await plan();
      const id = await add(meal);
      const [, toggled] = await Promise.all([serve(meal, 6), tick(id)]);

      // The tick came first, or lost to the line's new version.
      expect(await list()).toEqual(toggled.stale ? [open(750)] : [open(250), done(500)]);
      await (
        await groceriesAs()
      ).delete({
        groceries: (await db.listGroceriesByHousehold(householdId)).map(({ id, version }) => ({
          id,
          version,
        })),
      });
    }
  });

  it("neither deadlocks nor leaves a share behind when adds race the meal's delete", async () => {
    for (let round = 0; round < 8; round += 1) {
      const meal = await plan();
      const itemVersion = await version(meal);
      const calendar = await calendarAs();

      await Promise.all([
        add(meal),
        calendar.deleteItem({ itemId: meal, version: itemVersion }),
        add(meal, {}, housemate),
      ]);
      const left = await db.listGroceriesByHousehold(householdId);

      // What was added before the delete went with it; what came after follows nothing.
      expect([undefined, 500, 1000]).toContain(left[0]?.amount);
      await (
        await groceriesAs()
      ).delete({ groceries: left.map(({ id, version }) => ({ id, version })) });
    }
  });
});
