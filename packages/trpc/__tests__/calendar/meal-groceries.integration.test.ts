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
  procedures: typeof import("../../src/routers/groceries/groceries")
) =>
  router({
    deleteGrocery: procedures.deleteGroceryProcedure,
    markGroceryUndone: procedures.markGroceryUndoneProcedure,
  });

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

  type Added = {
    name?: string;
    amount?: number | null;
    unit?: string | null;
    /** The servings the amount is for, and the meal's as the adding device knew them. */
    servings?: number;
    mealServings?: number;
    recurringGroceryId?: string;
  };

  /** Adds mince, 500 g unless said, for the meal, or for none; the line it landed on. */
  async function add(
    plannedItemId: string | null,
    { servings = 4, mealServings = 4, ...over }: Added = {},
    member = user
  ) {
    const { ids } = await (
      await groceriesAs(member)
    ).create([
      {
        name: "mince",
        amount: 500,
        unit: "gram",
        isDone: false,
        recipeIngredientId: over.name ? null : lineId,
        plannedMeal: plannedItemId ? { id: plannedItemId, servings, mealServings } : null,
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

  /** A repeating mince whose line on the list is the meal's alone: 300 g at 4. */
  async function addRepeating(meal: string) {
    const { grocery, recurringGrocery } = await (
      await groceriesAs()
    ).createRecurring({
      name: "mince",
      amount: 300,
      unit: "gram",
      recurrenceRule: "week",
      recurrenceInterval: 1,
      recurrenceWeekday: null,
      nextPlannedFor: "2027-03-08",
    });

    await (await groceriesAs()).delete({ groceries: [await at(grocery.id)] });

    return {
      id: await add(meal, { amount: 300, recurringGroceryId: recurringGrocery.id }),
      recurring: recurringGrocery,
    };
  }

  const unticks: Array<
    [string, (id: string, recurring: { id: string; version: number }) => Promise<unknown>]
  > = [
    ["unticked", (id) => tick(id, false)],
    [
      "unticked with others",
      async (id) => {
        const other = await add(null, { name: "salt", amount: 1, unit: null });

        await tick(other);
        await (
          await groceriesAs()
        ).toggle({ groceries: [await at(other), await at(id)], isDone: false });
        await (await groceriesAs()).delete({ groceries: [await at(other)] });
      },
    ],
    [
      "unticked through the REST API",
      async (id) => {
        const { grocery, stale } = await rest
          .createCaller(await context(user))
          .markGroceryUndone(await at(id));

        expect({ grocery, stale }).toEqual({
          grocery: expect.objectContaining({ id, amount: 75, ...(await at(id)) }),
          stale: false,
        });
      },
    ],
    [
      "unticked as a repeating grocery",
      async (id, recurring) =>
        (await groceriesAs()).checkRecurring({
          recurringGroceryId: recurring.id,
          recurringVersion: recurring.version,
          groceryId: id,
          groceryVersion: (await read(id)).version,
          isDone: false,
        }),
    ],
  ];

  it.each(unticks)(
    "a line %s asks for what its meal needs now, and a rise never lowers it",
    async (_how, untick) => {
      const meal = await plan();
      const { id, recurring } = await addRepeating(meal);

      await tick(id);
      await serve(meal, 1);
      expect(await list()).toEqual([done(300)]);
      vi.mocked(realtime.publish).mockClear();
      await untick(id, recurring);
      expect(await list()).toEqual([open(75)]);
      expect(realtime.publish).toHaveBeenCalledWith(
        "updated",
        { changedGroceries: expect.arrayContaining([expect.objectContaining({ id, amount: 75 })]) },
        { householdId }
      );
      for (const [servings, amount] of [
        [2, 150],
        [4, 300],
        [2, 150],
      ] as const) {
        await serve(meal, servings);
        expect(await list()).toEqual([open(amount)]);
      }
    }
  );

  it("opens a repeating line at its own amount when it is due again, for its meal no more", async () => {
    const { uncheckGrocery } = await import("@norish/db/repositories/recurring-groceries");
    const meal = await plan();
    const { id } = await addRepeating(meal);

    await tick(await add(meal));
    await tick(id);
    await serve(meal, 1);
    await uncheckGrocery(id, householdId);
    expect(await list()).toEqual([open(300), done(500)]);
    await serve(meal, 2);
    expect(await list()).toEqual([open(300), done(500)]);
    // The 800 g ticked for 4 still counts as bought.
    await serve(meal, 8);
    expect(await list()).toEqual(expect.arrayContaining([open(300), open(800), done(500)]));
    await drop(meal);
    expect(await list()).toEqual([open(300), done(500)]);
    expect((await read(id)).recurringGroceryId).toEqual(expect.any(String));
  });

  it("keeps a repeating line a member reopened first following its meal as it comes due", async () => {
    const { uncheckGrocery } = await import("@norish/db/repositories/recurring-groceries");
    const meal = await plan();
    const { id } = await addRepeating(meal);

    await tick(id);
    await tick(id, false);
    await uncheckGrocery(id, householdId);
    await serve(meal, 8);
    expect(await list()).toEqual([open(600)]);
  });

  it("takes an unticked line off where other ticked lines cover the meal", async () => {
    const { meal, g2 } = await withExtra();

    await tick(g2);
    await serve(meal, 4);
    expect(await list()).toEqual(expect.arrayContaining([done(500), done(250)]));
    const version = (await read(g2)).version;

    expect(
      await rest.createCaller(await context(user)).markGroceryUndone({ id: g2, version })
    ).toEqual({ grocery: null, stale: false });
    expect(await list()).toEqual([done(500)]);
    expect(realtime.publish).toHaveBeenCalledWith("deleted", { groceryIds: [g2] }, { householdId });
    await serve(meal, 6);
    expect(await list()).toEqual([open(250), done(500)]);
  });

  it("brings every meal on an unticked line to its servings of now, in one event", async () => {
    const [monday, tuesday] = [await plan(), await plan()];
    const id = await add(monday);

    await add(tuesday);
    await tick(id);
    await serve(monday, 2);
    await serve(tuesday, 1);
    vi.mocked(realtime.publish).mockClear();
    await tick(id, false);
    expect(await list()).toEqual([open(375)]);
    expect(realtime.publish).toHaveBeenCalledExactlyOnceWith(
      "updated",
      { changedGroceries: [expect.objectContaining({ id, amount: 375, isDone: false })] },
      { householdId }
    );
  });

  it("changes nothing for a stale untick", async () => {
    const meal = await plan();
    const id = await add(meal);

    await tick(id);
    await serve(meal, 2);
    expect(
      await (await groceriesAs()).toggle({ groceries: [{ id, version: 1 }], isDone: false })
    ).toEqual({ success: true, stale: true });
    expect(await list()).toEqual([done(500)]);
  });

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

  const doneRemovals: typeof removals = [
    ...removals,
    ["cleaned up when old", () => db.deleteDoneGroceriesBefore("2099-01-01")],
  ];

  it.each(doneRemovals)(
    "a ticked line whose amount was removed ends its food for the meal, also once %s",
    async (_how, remove) => {
      const { meal, g1 } = await withExtra();

      await renamed(g1, "mince");
      await serve(meal, 8);
      expect(await list()).toEqual([open(250), done(null)]);
      await remove(g1);
      await serve(meal, 10);
      await drop(meal);
      expect(await list()).toEqual([open(250)]);
    }
  );

  it.each(doneRemovals)("a ticked line %s counts as bought", async (_how, remove) => {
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

  it.each([
    [[2], 100],
    [[6, 2], 100],
    [[2, 3], 100],
    [[2, 4], 200],
    [[6], 450],
  ])("shares a line's cut by hand out over its two meals, at %s", async (path, amount) => {
    const [monday, tuesday] = [await plan(), await plan()];
    const id = await add(monday);

    await add(tuesday);
    await renamed(id, "200 g mince");
    for (const servings of path) await serve(monday, servings);
    expect(await list()).toEqual([open(amount)]);
    // Each meal's part is its own: with Monday gone, Tuesday's 100 g is left.
    await drop(monday);
    expect(await list()).toEqual([open(100)]);
    await serve(tuesday, 6);
    expect(await list()).toEqual([open(350)]);
  });

  it("keeps a cut after the line is raised by hand again, as the member's own amount", async () => {
    const meal = await plan();
    const id = await add(meal);

    await renamed(id, "100 g mince");
    await renamed(id, "300 g mince");
    await serve(meal, 2);
    expect(await list()).toEqual([open(200)]);
    await serve(meal, 6);
    expect(await list()).toEqual([open(550)]);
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

  it("takes a line with its last meal, though a meal that needs none of it is on it too", async () => {
    const [a, b] = [await plan(), await plan()];

    await tick(await add(a));
    await serve(a, 6);
    const extra = await add(b, { amount: 250 });

    expect(await list()).toEqual([open(500), done(500)]);
    await serve(a, 4);
    expect((await read(extra)).amount).toBe("250.000");
    await drop(b);
    expect(await list()).toEqual([done(500)]);
  });

  const openLines = async () => db.listGroceriesByHousehold(householdId, { includeDone: false });
  /** 500 g at 4 on `g1`, ticked, and the 250 g more for 6 on `g2`. */
  async function withExtra() {
    const meal = await plan();
    const g1 = await add(meal);

    await tick(g1);
    await serve(meal, 6);

    return { meal, g1, g2: (await openLines())[0]!.id };
  }
  const renamed = async (id: string, raw: string) =>
    (await groceriesAs()).update({ groceryId: id, raw, version: (await read(id)).version });

  it.each(removals)(
    "an open line %s ends its food for the meal, whatever is ticked after",
    async (_how, remove) => {
      const { meal, g1, g2 } = await withExtra();

      await remove(g2);
      for (const servings of [8, 6, 2, 12]) {
        await serve(meal, servings);
        expect(await list()).toEqual([done(500)]);
      }
      await tick(g1, false);
      for (const servings of [4, 6, 8, 6]) {
        await serve(meal, servings);
        expect(await list()).toEqual([open(500)]);
      }
      await drop(meal);
      expect(await list()).toEqual([open(500)]);
    }
  );

  it.each([
    ["renamed", "250 g veg mince", { name: "veg mince", amount: 250 }],
    ["given another unit", "2 kg mince", { name: "mince", amount: 2 }],
  ])("a line %s ends its food for the meal", async (_how, raw, edited) => {
    const { meal, g1, g2 } = await withExtra();

    await renamed(g2, raw);
    await tick(g1, false);
    for (const servings of [8, 2, 6]) await serve(meal, servings);
    await drop(meal);

    expect(await list()).toHaveLength(2);
    expect(await list()).toEqual(expect.arrayContaining([open(500), { ...edited, isDone: false }]));
  });

  it("keeps every line as it is after an extra of several was deleted", async () => {
    const { meal, g1, g2: e1 } = await withExtra();

    await tick(e1);
    await serve(meal, 8);
    const [e2] = await openLines();

    await (await groceriesAs()).delete({ groceries: [await at(e2!.id)] });
    await tick(e1, false);
    await serve(meal, 10);
    expect(await list()).toEqual([open(250), done(500)]);
    await (await groceriesAs()).delete({ groceries: [await at(e1)] });
    await tick(g1, false);
    for (const servings of [8, 6, 8]) {
      await serve(meal, servings);
      expect(await list()).toEqual([open(500)]);
    }
  });

  it("ends both adds on a deleted line, and the ticked line beside it", async () => {
    const { meal, g1, g2 } = await withExtra();

    expect(await add(meal, { amount: 750, servings: 6, mealServings: 6 })).toBe(g2);
    await serve(meal, 8);
    await (await groceriesAs()).delete({ groceries: [await at(g2)] });
    await tick(g1, false);
    await serve(meal, 4);

    expect(await list()).toEqual([open(500)]);
  });

  it.each([
    [[3], 625],
    [[2, 3], 625],
    [[1], 375],
    [[2, 1], 375],
  ])("follows only what was added again beside an ended part, at %s", async (path, amount) => {
    const { meal, g1, g2 } = await withExtra();

    await tick(g1, false);
    await (await groceriesAs()).delete({ groceries: [await at(g1)] });
    await serve(meal, 8);
    await serve(meal, 6);
    expect(await list()).toEqual([open(250)]);
    expect(await add(meal, { amount: 750, servings: 6, mealServings: 6 })).toBe(g2);
    for (const servings of path) await serve(meal, servings);

    expect(await list()).toEqual([open(amount)]);
    // The part that follows nothing outlives the meal.
    await drop(meal);
    expect(await list()).toEqual([open(250)]);
  });

  it.each([
    [
      "deleted",
      async (id: string) => (await groceriesAs()).delete({ groceries: [await at(id)] }),
      [],
    ],
    ["renamed", (id: string) => renamed(id, "500 g veg mince"), [open(500, "veg mince")]],
  ])("scales only the groceries added again after a line was %s", async (_how, remove, left) => {
    const meal = await plan();

    await remove(await add(meal));
    await add(meal);
    await serve(meal, 6);
    expect(await list()).toEqual(expect.arrayContaining([open(750), ...left]));
    await serve(meal, 4);
    await serve(meal, 2);
    expect(await list()).toEqual(expect.arrayContaining([open(250), ...left]));
    await serve(meal, 6);
    expect(await list()).toEqual(expect.arrayContaining([open(750), ...left]));
    expect(await list()).toHaveLength(1 + left.length);
  });

  it("leaves another meal following on the line a deleted food's part stays on", async () => {
    const { meal: monday, g1, g2 } = await withExtra();
    const tuesday = await plan();

    expect(await add(tuesday)).toBe(g2);
    await tick(g1, false);
    await (await groceriesAs()).delete({ groceries: [await at(g1)] });
    await serve(monday, 8);
    expect(await list()).toEqual([open(750)]);
    await serve(tuesday, 6);
    expect(await list()).toEqual([open(1000)]);
    await drop(monday);
    expect(await list()).toEqual([open(1000)]);
    await drop(tuesday);
    expect(await list()).toEqual([open(250)]);
  });

  it.each([
    ["deleted", async (id: string) => (await groceriesAs()).delete({ groceries: [await at(id)] })],
    ["renamed", (id: string) => renamed(id, "250 g veg mince")],
  ])(
    "ends its food also for a meal that needs none of the line that is %s",
    async (_how, remove) => {
      // `a` has a second add on the line, `b` an extra: neither needs any of it once both are lowered.
      const [a, b, other] = [await plan(), await plan(), await plan()];

      await tick(await add(a));
      await tick(await add(b));
      const g2 = await add(a);

      await serve(b, 6);
      const [extra] = (await openLines()).filter((line) => line.id !== g2);

      await serve(b, 4);
      expect(await add(other, { amount: 250 })).toBe(g2);
      await serve(a, 2);
      expect(await openLines()).toMatchObject([{ id: g2, amount: 250 }]);
      expect(extra).toBeDefined();
      await remove(g2);
      const left = await list();

      await serve(a, 4);
      await serve(a, 8);
      await serve(other, 8);
      expect(await list()).toEqual(left);
      // `b` had no part of that line, so it follows on.
      await serve(b, 6);
      expect(await list()).toHaveLength(left.length + 1);
      expect(await list()).toEqual(expect.arrayContaining([...left, open(250)]));
    }
  );

  it("ends its food for a meal whose extra on the deleted line needs nothing any more", async () => {
    const { meal, g2 } = await withExtra();

    expect(await add(await plan(), { amount: 250 })).toBe(g2);
    await serve(meal, 4);
    expect(await list()).toEqual([open(250), done(500)]);
    await (await groceriesAs()).delete({ groceries: [await at(g2)] });
    await serve(meal, 8);
    expect(await list()).toEqual([done(500)]);
  });

  it("keeps an amount raised by hand once its meal needs none of the line", async () => {
    const { meal, g2 } = await withExtra();

    await renamed(g2, "350 g mince");
    await serve(meal, 4);
    expect(await list()).toEqual([open(100), done(500)]);
    await serve(meal, 6);
    expect(await read(g2)).toMatchObject({ amount: "350.000" });
  });

  it.each([
    [[2], []],
    [[1, 2], []],
    [[8], [600]],
    [[1, 8], [600]],
  ])("takes a line cut by hand along at %s, gone on the way or not", async (path, amounts) => {
    const meal = await plan();

    await renamed(await add(meal), "100 g mince");
    for (const servings of path) await serve(meal, servings);
    expect(await list()).toEqual(amounts.map((amount) => open(amount)));
  });

  it("asks for nothing more beside a ticked line whose amount was removed", async () => {
    const { meal, g1 } = await withExtra();

    await serve(meal, 8);
    await renamed(g1, "mince");
    for (const servings of [6, 4, 8]) {
      await serve(meal, servings);
      expect(await list()).toEqual([open(500), done(null)]);
    }
  });

  it("follows on under the name a food's split gives its lines", async () => {
    const { meal, g1, g2 } = await withExtra();
    const { aliasId, ingredientId } = await helpers.mintTestFood(householdId, "veg mince");
    const { writeGroceryParts } = await import("@norish/db/repositories/ingredient-relocation");

    // The bought line is cleared, so only its share still says what was bought.
    await (await groceriesAs()).clear({ groceries: [await at(g1)] });
    await db.withTransaction((tx) =>
      writeGroceryParts(tx, "groceries", [
        { id: g2, name: "mince", parts: [{ name: "veg mince", aliasId, ingredientId }] },
      ])
    );
    await serve(meal, 8);
    expect(await list()).toEqual([open(500, "veg mince")]);
    await renamed(g2, "600 g veg mince");
    await serve(meal, 10);
    expect(await list()).toEqual([open(850, "veg mince")]);
    await drop(meal);
    expect(await list()).toEqual([]);
  });

  it("takes an open line without an amount with its meal after a ticked one was cleared", async () => {
    const meal = await plan();
    const salt = { name: "salt", amount: null, unit: null };
    const bought = await add(meal, salt);

    await tick(bought);
    await add(meal, salt);
    await (await groceriesAs()).clear({ groceries: [await at(bought)] });
    await drop(meal);

    expect(await list()).toEqual([]);
  });

  it("ends its food for the meal when an open line's amount is removed, also if it is written back", async () => {
    const meal = await plan();
    const id = await add(meal, { name: "salt", amount: 2, unit: null });

    await renamed(id, "salt");
    await serve(meal, 6);
    expect(await list()).toEqual([open(null, "salt")]);
    await renamed(id, "2 salt");
    await serve(meal, 8);
    await drop(meal);
    expect(await list()).toEqual([open(2, "salt")]);
  });

  it("follows a line added without an amount on through an edit that gives it none", async () => {
    const meal = await plan();
    const id = await add(meal, { name: "salt", amount: null, unit: null });

    await renamed(id, "Salt");
    await drop(meal);
    expect(await list()).toEqual([]);
  });

  it("files an extra for a cleared line under its food and Store, read as any add is", async () => {
    const meal = await plan();
    // Not a spelling the catalogue holds: only an add's own reading finds the food.
    const id = await add(meal, { name: "mince (organic)" });
    const { ingredientId } = await read(id);
    const { id: storeId } = await db.createStore(crypto.randomUUID(), {
      householdId,
      userId: user.id,
      name: "Markt",
    });

    expect(ingredientId).toEqual(expect.any(String));
    await db.upsertIngredientStorePreference(householdId, user.id, ingredientId!, storeId);
    await tick(id);
    await (await groceriesAs()).clear({ groceries: [await at(id)] });
    await serve(meal, 6);

    const [extra] = await db.listGroceriesByHousehold(householdId);

    expect(extra).toMatchObject({ amount: 250, storeId });
    expect(await read(extra!.id)).toMatchObject({ ingredientId });
  });

  it("files each line of one add, and its meal's extras, in the Store of its food", async () => {
    const store = async (name: string) =>
      (await db.createStore(crypto.randomUUID(), { householdId, userId: user.id, name })).id;
    const [market, bakery, chemist] = [
      await store("Markt"),
      await store("Bakker"),
      await store("Drogist"),
    ];
    const prefer = async (name: string, storeId: string) => {
      const { ingredientId } = await helpers.mintTestFood(householdId, name);

      await db.upsertIngredientStorePreference(householdId, user.id, ingredientId, storeId);
    };

    await prefer("whole milk", market);
    await prefer("sourdough bread", bakery);
    await prefer("toothpaste", chemist);
    const meal = await plan();
    const line = (name: string, over: object = {}) => ({
      name,
      amount: 2,
      unit: null,
      plannedMeal: { id: meal, servings: 4, mealServings: 4 },
      ...over,
    });
    const filed = async () =>
      Object.fromEntries(
        (await openLines()).map(({ name, amount, storeId }) => [name, [amount, storeId]])
      );

    await (
      await groceriesAs()
    ).create([
      line("whole milk"),
      line("milk"),
      line("Bread"),
      line("toothpaste", { storeId: bakery }),
      line("anchovies"),
    ]);
    expect(await filed()).toEqual({
      "whole milk": [2, market],
      milk: [2, market],
      Bread: [2, bakery],
      toothpaste: [2, bakery],
      anchovies: [2, null],
    });
    for (const { id } of await openLines()) await tick(id);
    await serve(meal, 6);
    expect(await filed()).toEqual({
      "whole milk": [1, market],
      milk: [1, market],
      Bread: [1, bakery],
      toothpaste: [1, chemist],
      anchovies: [1, null],
    });
  });

  it("brings an add that lands after new servings to them", async () => {
    const meal = await plan();

    await serve(meal, 6, housemate);
    vi.mocked(realtime.publish).mockClear();
    const answer = await (
      await groceriesAs()
    ).create([
      {
        name: "mince",
        amount: 500,
        unit: "gram",
        isDone: false,
        recipeIngredientId: lineId,
        plannedMeal: { id: meal, servings: 4, mealServings: 4 },
      },
    ]);
    const landed = expect.objectContaining({ id: answer.ids[0], amount: 750, version: 2 });

    expect(answer.createdGroceries).toEqual([landed]);
    expect(await list()).toEqual([open(750)]);
    expect(realtime.publish).toHaveBeenCalledExactlyOnceWith(
      "created",
      { groceries: [landed] },
      { householdId }
    );
    await serve(meal, 4);
    expect(await list()).toEqual([open(500)]);
  });

  it("brings an add for a random meal to the servings its toast gave it meanwhile", async () => {
    const meal = await plan();
    const id = await add(meal);

    // "Add at once" waited for the recipe while the toast went from 4 to 5 to 6.
    await serve(meal, 5);
    await serve(meal, 6);
    expect(await add(meal, { name: "salt", amount: 2, unit: null })).not.toBe(id);

    expect(await list()).toEqual(expect.arrayContaining([open(750), open(3, "salt")]));
  });

  describe("an add Queued offline that another device was ahead of", () => {
    type Line = [name: string, amount: number, meal: string | null, addedBefore?: boolean];

    const addAll = async (lines: Line[], member = user) =>
      (await groceriesAs(member)).create(
        lines.map(([name, amount, meal, addedBefore]) => ({
          name,
          amount,
          unit: "gram",
          isDone: false,
          recipeIngredientId: name === "mince" ? lineId : null,
          plannedMeal: meal && { id: meal, servings: 4, mealServings: 4, addedBefore },
        }))
      );
    const names = async () => (await list()).sort((a, b) => a.name!.localeCompare(b.name!));

    it("buys no food of a meal twice, and adds what that device left out", async () => {
      const [meal, other] = [await plan(), await plan()];

      await addAll([["mince", 500, meal, false]], housemate);
      const { ids, added } = await addAll([
        ["mince", 500, meal, false],
        ["salt", 5, meal, false],
        ["leek", 200, other, false],
        ["leek", 100, null],
      ]);

      expect(await names()).toEqual([open(300, "leek"), open(500), open(5, "salt")]);
      expect(ids).toHaveLength(3);
      expect(added.shareIds).toHaveLength(2);
      await serve(meal, 8);
      expect(await names()).toEqual([open(300, "leek"), open(1000), open(10, "salt")]);
    });

    it("leaves bought what was bought, and off what was taken off", async () => {
      const meal = await plan();

      await addAll(
        [
          ["mince", 500, meal, false],
          ["salt", 5, meal, false],
        ],
        housemate
      );
      const lines = await db.listGroceriesByHousehold(householdId);
      const idOf = (name: string) => lines.find((line) => line.name === name)!.id;

      await tick(idOf("mince"));
      await (await groceriesAs()).delete({ groceries: [await at(idOf("salt"))] });
      const again = await addAll([
        ["mince", 500, meal, false],
        ["salt", 5, meal, false],
      ]);

      expect([again.ids, again.added.shareIds]).toEqual([[], []]);
      expect(await list()).toEqual([done(500)]);
    });

    it("adds the meal again where the member saw it was added before", async () => {
      const meal = await plan();

      await addAll([["mince", 500, meal, false]], housemate);
      await addAll([["mince", 500, meal, true]]);
      expect(await list()).toEqual([open(1000)]);
    });

    /** Adds these foods of one line for the meal, as a device unaware of another add. */
    const addOf = async (line: string | null, names: string[], meal: string, member = user) =>
      (await groceriesAs(member)).create(
        names.map((name) => ({
          name,
          amount: 1,
          unit: null,
          isDone: false,
          recipeIngredientId: line,
          plannedMeal: { id: meal, servings: 4, mealServings: 4, addedBefore: false },
        }))
      );

    it("adds the food that device left out of a line naming two", async () => {
      const meal = await plan();
      const { id: line } = await helpers.insertTestRecipeLine({
        recipeId,
        name: "salt and pepper",
      });

      await addOf(line, ["salt"], meal, housemate);
      await addOf(line, ["salt", "pepper"], meal);
      expect(await names()).toEqual([open(1, "pepper"), open(1, "salt")]);
    });

    it("lands the foods of a line gone since following nothing, and every other as usual", async () => {
      const meal = await plan();
      const { id: gone } = await helpers.insertTestRecipeLine({ recipeId, name: "leek" });

      await helpers.deleteTestRecipeLine(gone);
      const [leek] = (await addOf(gone, ["leek"], meal)).ids;

      expect((await read(leek!)).recipeIngredientId).toBeNull();
      const { ids, added } = await (
        await groceriesAs()
      ).create(
        [
          ["mince", lineId, 500],
          ["celery", gone, 3],
        ].map(([name, recipeIngredientId, amount]) => ({
          name: name as string,
          amount: amount as number,
          unit: null,
          isDone: false,
          recipeIngredientId: recipeIngredientId as string,
          plannedMeal: { id: meal, servings: 4, mealServings: 4, addedBefore: false },
        }))
      );

      expect([ids.length, added.shareIds.length]).toEqual([2, 1]);
      await serve(meal, 8);
      expect(await names()).toEqual([open(3, "celery"), open(1, "leek"), open(1000)]);
    });

    /** A line of the recipe naming flour, as the two below do. */
    const flourLine = async () =>
      (await helpers.insertTestRecipeLine({ recipeId, name: "flour" })).id;

    it("buys nothing twice where the line was replaced between the two adds", async () => {
      const [before, after] = [await plan(), await plan()];
      const old = await flourLine();

      await addOf(old, ["flour"], before, housemate);
      await addOf(old, ["flour"], after, housemate);
      const bought = await list();

      await helpers.deleteTestRecipeLine(old);
      // One device read the line as it is now, the other as it was.
      await addOf(await flourLine(), ["flour"], before);
      await addOf(old, ["flour"], after);
      expect(await list()).toEqual(bought);
    });

    it.each(["left out", "added"] as const)(
      "adds the food of the line that device left out, the one it %s deleted since",
      async (which) => {
        const meal = await plan();
        const [other, own] = [await flourLine(), await flourLine()];

        await addOf(other, ["flour"], meal, housemate);
        await helpers.deleteTestRecipeLine(which === "added" ? other : own);
        await addOf(own, ["flour"], meal);
        expect(await list()).toEqual([open(1, "flour"), open(1, "flour")]);
        // What stands of the two is still bought once.
        await addOf(which === "added" ? own : other, ["flour"], meal);
        expect(await list()).toHaveLength(2);
      }
    );

    /** Adds one line each for the meal in one add; the names given are the lines' own. */
    const addLines = async (lines: Array<string | null>, meal: string, member = user) =>
      (await groceriesAs(member)).create(
        lines.map((line) => ({
          name: "flour",
          amount: 1,
          unit: null,
          isDone: false,
          recipeIngredientId: line,
          plannedMeal: { id: meal, servings: 4, mealServings: 4, addedBefore: false },
        }))
      );
    const flours = async () => (await names()).filter((line) => line.name === "flour").length;

    it("buys nothing twice where one device shows the recipe's other measurements", async () => {
      const meal = await plan();
      const usLine = async () =>
        (await helpers.insertTestRecipeLine({ recipeId, name: "flour", systemUsed: "us" })).id;
      const [metric, first, second] = [await flourLine(), await usLine(), await usLine()];

      await addLines([metric], meal, housemate);
      // Two lines name it there: the one left out before is still bought.
      await addLines([first, second], meal);
      expect(await flours()).toBe(2);
      await addLines([first, second], meal, housemate);
      expect(await flours()).toBe(2);
    });

    it("buys a line gone since once where two devices Queued it, and counts the meal", async () => {
      const meal = await plan();
      const gone = await flourLine();

      await helpers.deleteTestRecipeLine(gone);
      await flourLine();
      const { ids, put, added } = await addLines([gone], meal, housemate);

      expect([ids.length, put, added.shareIds]).toEqual([1, [], []]);
      expect((await addLines([gone], meal)).ids).toEqual([]);
      expect(await list()).toEqual([open(1, "flour")]);
      expect(await (await groceriesAs()).addedMeals({ from: "2027-03-01" })).toEqual([meal]);

      // It follows nothing: not new servings, an Undo of its clear, nor the meal's end.
      await serve(meal, 8);
      expect(await list()).toEqual([open(1, "flour")]);
      await drop(meal);
      expect(await list()).toEqual([open(1, "flour")]);
    });

    // The known limit: bought twice, as a line beside the gone one can't be told from its replacement.
    it("buys a replaced line twice where its own add lands first, after it was replaced", async () => {
      const meal = await plan();
      const old = await flourLine();

      await helpers.deleteTestRecipeLine(old);
      const now = await flourLine();

      await addLines([old], meal, housemate);
      await addLines([now], meal);
      expect(await flours()).toBe(2);
    });

    it("adds the line that stood beside a gone one, whose own late add landed first", async () => {
      const meal = await plan();
      const [gone, beside] = [await flourLine(), await flourLine()];

      await helpers.deleteTestRecipeLine(gone);
      await addLines([gone], meal, housemate);
      await addLines([beside], meal);
      expect(await flours()).toBe(2);
    });

    it("leaves a gone line's food and its meal's mark through an Undo, taking the rest off", async () => {
      const meal = await plan();
      const { id: gone } = await helpers.insertTestRecipeLine({ recipeId, name: "leek" });
      const kept = await flourLine();

      await helpers.deleteTestRecipeLine(gone);
      const api = await groceriesAs();
      const { added } = await api.create(
        [
          ["leek", gone],
          ["flour", kept],
        ].map(([name, recipeIngredientId]) => ({
          name: name!,
          amount: 1,
          unit: null,
          isDone: false,
          recipeIngredientId,
          plannedMeal: { id: meal, servings: 4, mealServings: 4, addedBefore: false },
        }))
      );

      await api.undoAdd(added);
      expect(await list()).toEqual([open(1, "leek")]);
      expect(await api.addedMeals({ from: "2027-03-01" })).toEqual([meal]);
    });

    it.each(["replaced", "gone"] as const)(
      "adds the second of two lines of one food that device left out, once both are %s",
      async (now) => {
        const meal = await plan();
        const old = [await flourLine(), await flourLine()];

        await addLines([old[0]!], meal, housemate);
        for (const line of old) await helpers.deleteTestRecipeLine(line);
        const late = now === "gone" ? old : [await flourLine(), await flourLine()];

        await addLines(late, meal);
        const amount = (await names()).reduce((sum, line) => sum + (line.amount ?? 0), 0);

        expect(amount).toBe(2);
      }
    );

    it("attaches nothing of another household's line, whatever it is sent for", async () => {
      const { setConfig } = await import("@norish/db/repositories/server-config");
      const { ServerConfigKeys } = await import("@norish/config/zod/server-config");
      const policy = { view: "household", edit: "household", delete: "household" } as const;

      await setConfig(ServerConfigKeys.RECIPE_PERMISSION_POLICY, policy, null, false);
      const stranger = await helpers.createTestUser();
      const theirs = await helpers.createTestRecipe(stranger.id);
      const { id: line } = await helpers.insertTestRecipeLine({
        recipeId: theirs.id,
        name: "saffron",
      });
      const alone = await (
        await groceriesAs()
      ).create([{ name: "thyme", amount: 1, unit: null, isDone: false, recipeIngredientId: line }]);
      const forMeal = await addOf(line, ["saffron"], await plan());

      for (const id of [...alone.ids, ...forMeal.ids]) {
        expect((await read(id)).recipeIngredientId).toBeNull();
      }
      expect([alone.ids.length, forMeal.ids.length]).toEqual([1, 1]);
    });

    it("answers what each line got for the meals, so an Undo shows right at once", async () => {
      const meal = await plan();
      const pepper = await add(null, { name: "pepper", amount: 2, unit: null });

      await addAll([["mince", 500, meal, false]], housemate);
      const { put, added } = await (
        await groceriesAs()
      ).create(
        ["mince", "pepper"].map((name) => ({
          name,
          amount: 3,
          unit: null,
          isDone: false,
          recipeIngredientId: name === "mince" ? lineId : null,
          plannedMeal: { id: meal, servings: 4, mealServings: 4, addedBefore: false },
        }))
      );

      expect(put).toEqual([{ id: pepper, amount: 3 }]);
      await (await groceriesAs()).undoAdd(added);
      expect(await names()).toEqual([open(500), open(2, "pepper")]);
    });
  });

  it("keeps an add at the panel's own servings while the meal's are as the panel knew", async () => {
    const meal = await plan();

    await add(meal, { amount: 750, servings: 6 });
    expect(await list()).toEqual([open(750)]);
  });

  it("takes a late add off again where what was bought covers the meal", async () => {
    const meal = await plan(user, 8);

    await tick(await add(meal, { amount: 1000, servings: 8, mealServings: 8 }));
    await serve(meal, 2);
    vi.mocked(realtime.publish).mockClear();
    const { ids, createdGroceries } = await (
      await groceriesAs()
    ).create([
      {
        name: "mince",
        amount: 1000,
        unit: "gram",
        isDone: false,
        recipeIngredientId: lineId,
        plannedMeal: { id: meal, servings: 8, mealServings: 8 },
      },
    ]);

    expect({ ids, createdGroceries }).toEqual({ ids: [], createdGroceries: [] });
    expect(await list()).toEqual([done(1000)]);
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
    await db.deleteRecipesByIds([{ id: recipeId, version: 1 }]);
    expect(await list()).toEqual(expect.arrayContaining([open(500), open(1, "salt")]));
  });

  it("keeps a cleaned up meal's part of a line when the other meal on it is deleted", async () => {
    const [old, next] = [await plan(), await plan()];
    const id = await add(old);

    expect(await add(next)).toBe(id);
    await (await calendarAs()).editItem({ itemId: old, date: "2020-01-01", version: 1 });
    expect(await db.deletePlannedItemsBefore("2021-01-01")).toBe(1);
    expect(await list()).toEqual([open(1000)]);
    await drop(next);
    expect(await list()).toEqual([open(500)]);
  });

  it("keeps a deleted recipe's part of a line when another recipe's meal on it goes", async () => {
    const other = await helpers.createTestRecipe(user.id, { servings: 4 });
    const theirs = await (
      await calendarAs()
    ).createItem({ date: "2027-03-01", slot: "Lunch", itemType: "recipe", recipeId: other.id });
    const salt = { name: "salt", amount: 1, unit: null };

    expect(await add(await plan(), salt)).toBe(await add(theirs.id, salt));
    await db.deleteRecipesByIds([{ id: recipeId, version: 1 }]);
    await drop(theirs.id);
    expect(await list()).toEqual([open(1, "salt")]);
  });

  it("ends a meal's shares as its recipe's account is deleted, and leaves its groceries", async () => {
    // The owner shares the recipe's household, whose plan keeps the entry as a note.
    const owned = await helpers.createTestRecipe(housemate.id, { servings: 4 });
    const { id: meal } = await (
      await calendarAs()
    ).createItem({ date: "2027-03-01", slot: "Lunch", itemType: "recipe", recipeId: owned.id });

    await add(meal, { name: "salt", amount: 1, unit: null });
    await db.deleteAccount(housemate.id);
    expect(await db.getPlannedItemById(meal, householdId)).toMatchObject({ itemType: "note" });
    await add(meal, { name: "rice", amount: 200 });
    await drop(meal);

    expect(await list()).toEqual(expect.arrayContaining([open(1, "salt"), open(200, "rice")]));
  });

  it.each(["recipe", "account"] as const)(
    "keeps a deleted %s's part of a line another meal is adding to meanwhile",
    async (gone) => {
      const { holdRow, raceBehind } = await import("@norish/db/__tests__/helpers/lock-race");
      const owned = await helpers.createTestRecipe(housemate.id, { servings: 4 });
      const { id: theirs } = await (
        await calendarAs()
      ).createItem({ date: "2027-03-01", slot: "Lunch", itemType: "recipe", recipeId: owned.id });
      const meal = await plan();
      const salt = { name: "salt", amount: 1, unit: null };
      const id = await add(theirs, salt);
      // What the delete takes last, once it has ended the shares.
      const [held, remove] =
        gone === "recipe"
          ? [
              holdRow("plannedItems", theirs),
              () => db.deleteRecipesByIds([{ id: owned.id, version: 1 }]),
            ]
          : [holdRow("users", housemate.id), () => db.deleteAccount(housemate.id)];

      const settled = await raceBehind(held, [remove, () => add(meal, salt)]);

      expect(settled.map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
      expect(await read(id)).toMatchObject({ amount: "2.000" });
      await drop(meal);
      expect(await list()).toEqual([open(1, "salt")]);
    }
  );

  it("lets an add for a meal through as the recipe's owner leaves the household", async () => {
    const { holdRow, raceBehind, waitOutDeadlockChecks } =
      await import("@norish/db/__tests__/helpers/lock-race");
    const owned = await helpers.createTestRecipe(housemate.id, { servings: 4 });
    const { id: meal } = await (
      await calendarAs()
    ).createItem({ date: "2027-03-01", slot: "Lunch", itemType: "recipe", recipeId: owned.id });

    // The add holds the recipe and waits on the meal; the leave moves the recipe.
    const settled = await raceBehind(
      holdRow("plannedItems", meal),
      [
        () => add(meal, { name: "salt", amount: 1, unit: null }),
        () => db.moveToHouseholdOfOne(householdId, housemate.id, "Left household"),
      ],
      waitOutDeadlockChecks
    );

    expect(settled.map(({ status }) => status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await list()).toEqual([open(1, "salt")]);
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

  it("changes servings and deletes a meal as an edit drops the recipe lines they need", async () => {
    for (let round = 0; round < 8; round += 1) {
      const recipe = await helpers.createTestRecipe(user.id, { servings: 4 });
      const lines = await Promise.all(
        ["leek", "beet", "kale"].map((name) =>
          helpers.insertTestRecipeLine({ recipeId: recipe.id, name, amount: "1", unit: null }, [])
        )
      );
      const [meal, other] = await Promise.all(
        [1, 2].map(async () => {
          const input = { date: "2027-03-01", slot: "Dinner", itemType: "recipe" } as const;

          return (await (await calendarAs()).createItem({ ...input, recipeId: recipe.id })).id;
        })
      );
      const groceries = await groceriesAs();
      const rows = (id: string) =>
        lines.map((line) => ({
          name: line.name!,
          amount: 1,
          unit: null,
          isDone: false,
          recipeIngredientId: line.id,
          plannedMeal: { id, servings: 4, mealServings: 4 },
        }));
      const { ids } = await groceries.create(rows(meal!));

      await groceries.create(rows(other!));
      for (const id of ids) await tick(id);

      const writes = await Promise.allSettled([
        db.updateRecipeWithRefs(recipe.id, user.id, {
          recipeIngredients: [],
          systemUsed: "metric",
        }),
        serve(meal!, 6),
        drop(other!),
        groceries.create(rows(meal!)),
      ]);

      // Only the add of a line that just went may be refused.
      expect(writes.slice(0, 3).map(({ status }) => status)).toEqual(Array(3).fill("fulfilled"));
    }
  });

  describe("undoing a clear", () => {
    /** Clears these lines; its Undo. */
    async function clear(...ids: string[]) {
      const clearId = crypto.randomUUID();

      await (await groceriesAs()).clear({ id: clearId, groceries: await Promise.all(ids.map(at)) });

      return async () => (await groceriesAs()).undoClear({ clearId });
    }
    const salt = { name: "salt", amount: 1, unit: null };
    /** Meal A's 500 g on a line of its own, and 500 g each of A and B on another. */
    async function sharedLine() {
      const [a, b] = [await plan(), await plan()];
      const shared = await add(a);

      await add(b);
      await tick(shared);
      const own = await add(a);

      await tick(shared, false);

      return { a, b, shared, own };
    }

    it("has the open line follow its meal again, at the servings of now", async () => {
      const meal = await plan();
      const undo = await clear(await add(meal), await add(meal, salt));

      await serve(meal, 8);
      expect(await list()).toEqual([]);
      const { restoredGroceries } = await undo();

      expect(restoredGroceries.map(({ amount }) => amount).sort()).toEqual([1000, 2]);
      await serve(meal, 2);
      expect(await list()).toEqual(expect.arrayContaining([open(250), open(0.5, "salt")]));
      await drop(meal);
      expect(await list()).toEqual([]);
    });

    it("counts a ticked line as bought before and after", async () => {
      const meal = await plan();
      const id = await add(meal);

      await tick(id);
      const undo = await clear(id);

      await serve(meal, 6);
      await undo();
      expect(await list()).toEqual([open(250), done(500)]);
      await serve(meal, 4);
      expect(await list()).toEqual([done(500)]);
      await tick(id, false);
      await serve(meal, 6);
      expect(await list()).toEqual([open(750)]);
    });

    it("leaves nothing behind on a shared line that stayed", async () => {
      const { a, b, own } = await sharedLine();

      await (
        await clear(own)
      )();
      await drop(a);
      expect(await list()).toEqual([open(500)]);
      await drop(b);
      expect(await list()).toEqual([]);
    });

    it("brings both meals of a shared line back to it", async () => {
      const { a, b, shared, own } = await sharedLine();

      await (
        await clear(shared, own)
      )();
      await serve(b, 2);
      await drop(a);
      expect(await list()).toEqual([open(250)]);
      await drop(b);
      expect(await list()).toEqual([]);
    });

    it.each([
      [
        "deleted",
        async (id: string) => (await groceriesAs()).delete({ groceries: [await at(id)] }),
      ],
      ["renamed", (id: string) => renamed(id, "500 g pork")],
      ["ticked", (id: string) => tick(id)],
    ])("follows no more once the food's other line was %s", async (_how, change) => {
      const { a, shared, own } = await sharedLine();
      const undo = await clear(own);

      await change(shared);
      await undo();
      const before = await list();

      expect((await read(own)).amount).toBe("500.000");
      await serve(a, 8);
      expect(await list()).toEqual(before);
    });

    it("follows no more once the food was added again, whose own line does", async () => {
      const meal = await plan();
      const first = await add(meal);
      const undo = await clear(first);
      const second = await add(meal);

      await undo();
      await serve(meal, 6);
      expect((await read(first)).amount).toBe("500.000");
      expect((await read(second)).amount).toBe("750.000");
      await (await groceriesAs()).delete({ groceries: [await at(second)] });
      await serve(meal, 4);
      expect((await read(first)).amount).toBe("500.000");
    });

    it("follows no more onto a line an earlier clear's Undo brought back, renamed since", async () => {
      const meal = await plan();
      const bought = await add(meal);

      await tick(bought);
      const undoBought = await clear(bought);

      await serve(meal, 6);
      const rest = (await db.listGroceriesByHousehold(householdId))[0]!;
      const undoRest = await clear(rest.id);

      await undoBought();
      await tick(bought, false);
      await renamed(bought, "500 g pork");
      await undoRest();
      await serve(meal, 2);
      expect(await list()).toEqual(expect.arrayContaining([open(500, "pork"), open(250)]));
    });

    it.each([
      ["deleted", async () => {}],
      [
        "renamed, bought and deleted",
        async (id: string) => {
          await renamed(id, "500 g pork");
          await tick(id);
        },
      ],
    ])("follows no more once a line an earlier Undo brought back was %s", async (_how, change) => {
      const meal = await plan();
      const bought = await add(meal);

      await tick(bought);
      const undoBought = await clear(bought);

      await serve(meal, 6);
      const undoRest = await clear((await db.listGroceriesByHousehold(householdId))[0]!.id);

      await undoBought();
      await tick(bought, false);
      await change(bought);
      await (await groceriesAs()).delete({ groceries: [await at(bought)] });
      await undoRest();
      await serve(meal, 8);
      expect(await list()).toEqual([open(250)]);
    });

    it("follows no more once an add on the food's other line was undone", async () => {
      const meal = await plan();
      const { ids, added } = await (
        await groceriesAs()
      ).create([
        {
          name: "mince",
          amount: 500,
          unit: "gram",
          isDone: false,
          recipeIngredientId: lineId,
          plannedMeal: { id: meal, servings: 4, mealServings: 4 },
        },
      ]);
      const kept = ids[0]!;

      await tick(kept);
      const own = await add(meal);

      await tick(kept, false);
      const undo = await clear(own);

      await (await groceriesAs()).undoAdd(added!);
      await undo();
      const before = await list();

      await serve(meal, 8);
      expect(await list()).toEqual(before);
    });

    it("keeps the part of a meal deleted since, beside one that still follows", async () => {
      const [a, b] = [await plan(), await plan()];
      const id = await add(a);

      await add(b);
      const undo = await clear(id);

      await drop(a);
      await undo();
      await serve(b, 2);
      expect(await list()).toEqual([open(750)]);
      await drop(b);
      expect(await list()).toEqual([open(500)]);
    });

    it("keeps what an earlier deletion left, and a cut by hand", async () => {
      const [a, b] = [await plan(), await plan()];
      const shared = await add(a);

      await add(b);
      await renamed(shared, "600 g mince");
      await (
        await clear(shared)
      )();
      await serve(a, 2);
      expect(await list()).toEqual([open(350)]);
      await serve(a, 4);
      expect(await list()).toEqual([open(600)]);
    });

    it("restores whole beside servings, ticks and adds at once", async () => {
      for (let round = 0; round < 5; round += 1) {
        const [a, b] = [await plan(), await plan()];
        const id = await add(a);
        const undo = await clear(id, await add(b, salt));

        const writes = await Promise.allSettled([undo(), serve(a, 6), drop(b), add(b, salt)]);

        expect(writes.map(({ status }) => status)).toEqual(Array(4).fill("fulfilled"));
        expect((await read(id)).amount).toBe("750.000");
        await clear(...(await db.listGroceriesByHousehold(householdId)).map((line) => line.id));
      }
    });
  });

  describe("usuals", () => {
    const usuals = async () => (await groceriesAs()).usuals();
    const clearAll = async () => {
      const ids = (await db.listGroceriesByHousehold(householdId)).map(({ id }) => id);

      await (await groceriesAs()).clear({ groceries: await Promise.all(ids.map(at)) });
      expect(await list()).toEqual([]);
    };

    it("count no food of one add of planned meals, on the list or once cleared", async () => {
      const meal = await plan();
      const onions = await Promise.all(
        [1, 2, 3].map(async () => {
          const recipe = await helpers.createTestRecipe(user.id, { servings: 4 });

          return helpers.insertTestRecipeLine({ recipeId: recipe.id, name: "onion", amount: "1" });
        })
      );

      await (
        await groceriesAs()
      ).create(
        onions.map(({ id }) => ({
          name: "onion",
          amount: 1,
          unit: null,
          recipeIngredientId: id,
          plannedMeal: { id: meal, servings: 4, mealServings: 4 },
        }))
      );
      expect(await list()).toHaveLength(3);
      expect(await usuals()).toEqual([]);
      await clearAll();
      expect(await usuals()).toEqual([]);
      expect(await (await groceriesAs()).names()).toEqual(["onion"]);
    });

    it("count no extra line of raised servings, though it names no recipe line", async () => {
      const meal = await plan();

      await tick(await add(meal, { name: "leek", amount: 2, unit: null }));
      await serve(meal, 6);
      expect(await list()).toEqual([open(1, "leek"), done(2, "leek")]);
      expect(await usuals()).toEqual([]);
      await clearAll();
      expect(await usuals()).toEqual([]);
    });

    it("count a name typed twice, on the list and once cleared", async () => {
      const milk = { name: "milk", amount: null, unit: null };

      await tick(await add(null, milk));
      await add(null, milk);
      expect(await usuals()).toEqual(["milk"]);
      await clearAll();
      expect(await usuals()).toEqual(["milk"]);
    });
  });

  describe("undoing an add", () => {
    /** Adds these foods in one go, each for a meal or for none; what the add answers for its Undo. */
    const addAll = async (
      lines: Array<{ meal: string | null; name: string; amount?: number | null }>
    ) =>
      (
        await (
          await groceriesAs()
        ).create(
          lines.map(({ meal, name, amount = null }) => ({
            name,
            amount,
            unit: null,
            plannedMeal: meal ? { id: meal, servings: 4, mealServings: 4 } : null,
          }))
        )
      ).added;
    const undo = async (added: Awaited<ReturnType<typeof addAll>>, member = user) =>
      (await groceriesAs(member)).undoAdd(added);
    const addedMeals = async (from = "2027-03-01", member = user) =>
      (await groceriesAs(member)).addedMeals({ from });

    it("takes the add's lines and shares off, once, and tells the household", async () => {
      const [meal, other] = [await plan(), await plan()];
      const added = await addAll([
        { meal, name: "leek", amount: 2 },
        { meal: other, name: "leek", amount: 3 },
        { meal, name: "salt" },
      ]);

      expect((await addedMeals()).sort()).toEqual([meal, other].sort());
      const ids = (await db.listGroceriesByHousehold(householdId)).map(({ id }) => id);

      await undo(added);
      expect(await list()).toEqual([]);
      expect(await addedMeals()).toEqual([]);
      const [event, payload] = realtime.publish.mock.calls.at(-1)!;

      expect(event).toBe("deleted");
      expect((payload as { groceryIds: string[] }).groceryIds.sort()).toEqual(ids.sort());
      await undo(added);
      await serve(meal, 8);
      expect(await list()).toEqual([]);
    });

    it("leaves what was on the list before as it was", async () => {
      const meal = await plan();

      await addAll([
        { meal: null, name: "leek", amount: 2 },
        { meal: null, name: "salt" },
      ]);
      const first = await addAll([{ meal, name: "beet", amount: 1 }]);
      const added = await addAll([
        { meal, name: "leek", amount: 5 },
        { meal, name: "salt" },
        { meal, name: "beet", amount: 4 },
      ]);

      await undo(added);
      expect(await list()).toEqual(
        expect.arrayContaining([open(2, "leek"), open(null, "salt"), open(1, "beet")])
      );
      // The meal's earlier add still counts, and still follows it.
      expect(await addedMeals()).toEqual([meal]);
      await serve(meal, 8);
      expect(await list()).toContainEqual(open(2, "beet"));
      await undo(first);
      expect(await addedMeals()).toEqual([]);
    });

    it("leaves a line ticked since, which was bought", async () => {
      const meal = await plan();
      const added = await addAll([
        { meal, name: "leek", amount: 2 },
        { meal, name: "beet", amount: 1 },
      ]);
      const leek = (await db.listGroceriesByHousehold(householdId)).find(
        ({ name }) => name === "leek"
      )!;

      await tick(leek.id);
      await undo(added);
      expect(await list()).toEqual([done(2, "leek")]);
      expect(await addedMeals()).toEqual([meal]);
    });

    it("counts a meal whose line was deleted, until the add is undone", async () => {
      const meal = await plan();
      const added = await addAll([{ meal, name: "leek", amount: 2 }]);
      const [leek] = await db.listGroceriesByHousehold(householdId);

      await (await groceriesAs()).delete({ groceries: [await at(leek!.id)] });
      expect(await addedMeals()).toEqual([meal]);
      await undo(added);
      expect(await addedMeals()).toEqual([]);
    });

    it.each([
      ["renamed", "2 baby leek"],
      ["given another unit", "2 kg leek"],
      ["left without its amount", "leek"],
    ])("counts a meal whose line was %s, which follows only a new add", async (_how, raw) => {
      const meal = await plan();
      const added = await addAll([{ meal, name: "leek", amount: 2 }]);
      const [leek] = await db.listGroceriesByHousehold(householdId);

      await renamed(leek!.id, raw);
      expect(await addedMeals()).toEqual([meal]);
      const [kept] = await list();

      await addAll([{ meal, name: "beet", amount: 1 }]);
      await serve(meal, 8);
      expect(await list()).toEqual(expect.arrayContaining([kept, open(2, "beet")]));
      await undo(added);
      expect(await list()).toContainEqual(kept);
      await drop(meal);
      expect(await list()).toEqual([kept]);
    });

    it("refuses another household's add, and names it no meal nor one before the day", async () => {
      const meal = await plan();
      const added = await addAll([{ meal, name: "leek", amount: 2 }]);
      const stranger = { ...(await helpers.createTestUser()), isServerAdmin: false } as User;

      await expect(undo(added, stranger)).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(await list()).toEqual([open(2, "leek")]);
      expect(await addedMeals("2027-03-01", stranger)).toEqual([]);
      expect(await addedMeals("2027-03-02")).toEqual([]);
    });
  });
});
