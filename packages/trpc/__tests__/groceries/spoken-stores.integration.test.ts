// @vitest-environment node
/** The Store a spoken row shows is the one the add then gives it, and one picked is remembered. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";

import type { Context } from "../../src/context";

vi.mock("@norish/shared-server/realtime/groceries", () => import("../mocks/realtime/groceries"));
vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));

type Line = { name: string; unit?: string; storeId?: string };

describe("the Stores of spoken groceries", () => {
  const testBase = new RepositoryTestBase("test_spoken_stores");
  let groceriesRouter: typeof import("../../src/routers/groceries").groceriesRouter;
  let speechRouter: typeof import("../../src/routers/speech").speechRouter;
  let stores: typeof import("@norish/db/repositories/stores");
  let resolver: typeof import("@norish/shared-server/ingredients/resolver");
  let user: User;
  let householdId: string;
  let context: Context;

  beforeAll(async () => {
    await testBase.setup();
    groceriesRouter = (await import("../../src/routers/groceries")).groceriesRouter;
    speechRouter = (await import("../../src/routers/speech")).speechRouter;
    stores = await import("@norish/db/repositories/stores");
    resolver = await import("@norish/shared-server/ingredients/resolver");
  });

  beforeEach(async () => {
    const [stored] = await testBase.beforeEachTest();
    const households = await import("@norish/db/repositories/households");

    user = { ...stored, isServerAdmin: false } as User;
    const household = (await households.getHouseholdForUser(user.id))!;

    householdId = household.id;
    context = {
      user,
      household: { id: householdId, name: household.name, users: [{ id: user.id, name: "" }] },
      connectionId: null,
      operationId: null,
    };
  });

  afterAll(() => testBase.teardown());

  const store = async (name: string) =>
    (
      await stores.createStore(crypto.randomUUID(), {
        userId: user.id,
        householdId,
        name,
        color: "primary",
        sortOrder: 0,
      })
    ).id;
  const idOf = (name: string) =>
    resolver
      .resolveIngredient(name, { userId: user.id, householdId })
      .then((food) => food!.ingredientId);
  const prefer = async (name: string, storeId: string) =>
    stores.upsertIngredientStorePreference(householdId, user.id, await idOf(name), storeId);
  const add = (...lines: Line[]) =>
    groceriesRouter.createCaller(context).create(
      lines.map(({ name, unit = null, storeId }) => ({
        name,
        unit,
        amount: 1,
        isDone: false,
        storeId: storeId ?? null,
      }))
    );
  const shown = async (...lines: Line[]) => {
    const asked = lines.map(({ name, unit = null, storeId = null }) => ({
      id: crypto.randomUUID(),
      name,
      unit,
      storeId,
    }));
    const answers = await speechRouter.createCaller(context).groceryStores(asked);

    expect(answers.map(({ id }) => id)).toEqual(asked.map(({ id }) => id));

    return answers.map(({ storeId }) => storeId);
  };
  const list = async () => {
    const { groceries } = await groceriesRouter.createCaller(context).list();

    return new Map(groceries.map(({ name, storeId }) => [name, storeId]));
  };

  it("leaves an open line without a Store where it is, and shows it so", async () => {
    await add({ name: "milk" });
    await prefer("milk", await store("Dairy"));

    expect(await shown({ name: "milk" })).toEqual([null]);
    await add({ name: "milk" });
    expect(await list()).toEqual(new Map([["milk", null]]));
  });

  it("shows for every line the Store its add then gives it", async () => {
    const [dairy, bakery] = [await store("Dairy"), await store("Bakery")];

    await prefer("milk", dairy);
    await prefer("breadcrumbs", bakery);
    await add({ name: "cheese", storeId: bakery });
    const lines = [
      { name: "milk" },
      // The add's own fuzzy match, for a food it does not know.
      { name: "panko breadcrumbs" },
      { name: "cheese" },
      { name: "cheese", unit: "kilogram" },
      { name: "zanzibar root" },
      // One picked by hand takes the row it merges with along.
      { name: "tea" },
      { name: "tea", storeId: dairy },
    ];
    const stores = await shown(...lines);

    expect(stores).toEqual([dairy, bakery, bakery, bakery, null, dairy, dairy]);
    const { returnedGroceries } = await add(...lines);

    expect(returnedGroceries.map(({ storeId }) => storeId)).toEqual(stores);
  });

  it("takes no food into the catalogue and puts nothing on the list", async () => {
    const { findIngredientFor } = resolver;

    await shown({ name: "zanzibar root" });
    expect(await findIngredientFor(householdId, "zanzibar root")).toBeNull();
    expect((await list()).size).toBe(0);
  });

  it("remembers a Store picked for an add, and not one the server chose", async () => {
    const bakery = await store("Bakery");

    await prefer("breadcrumbs", bakery);
    await add({ name: "bread", storeId: bakery }, { name: "panko breadcrumbs" });

    const remembered = async (name: string) =>
      (await stores.findBestIngredientStorePreference(householdId, { id: await idOf(name), name }))
        ?.isExactMatch;

    expect(await remembered("bread")).toBe(true);
    expect(await remembered("panko breadcrumbs")).toBe(false);
  });

  it("remembers the Store picked for a repeating grocery", async () => {
    const bakery = await store("Bakery");

    await groceriesRouter.createCaller(context).createRecurring({
      name: "bread",
      amount: null,
      unit: null,
      recurrenceRule: "week",
      recurrenceInterval: 1,
      recurrenceWeekday: 1,
      nextPlannedFor: "2027-01-04",
      storeId: bakery,
    });
    expect(
      await stores.findBestIngredientStorePreference(householdId, {
        id: await idOf("bread"),
        name: "bread",
      })
    ).toMatchObject({ isExactMatch: true, preference: { storeId: bakery } });
  });
});
