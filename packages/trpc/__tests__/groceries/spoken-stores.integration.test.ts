// @vitest-environment node
/** The Store a spoken row shows is the one the add then gives it. */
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
  const known = async (text: string, ingredientId: string) =>
    (await import("@norish/db/repositories/ingredient-aliases")).addIngredientAliases({
      householdId,
      ingredientId,
      aliases: [{ text, fold: text }],
      ownerId: user.id,
      locale: null,
    });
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

    expect(stores).toEqual([dairy, bakery, bakery, null, null, dairy, dairy]);
    const { returnedGroceries } = await add(...lines);

    expect(returnedGroceries.map(({ storeId }) => storeId)).toEqual(stores);
  });

  it("shows a misspelled name the Store of the food its add takes it for, and keeps no spelling", async () => {
    const [market, bakery] = [await store("Market"), await store("Bakery")];

    await prefer("cucumber", market);
    await known("komkommer", await idOf("cucumber"));
    await prefer("chicken breast", bakery);
    await prefer("bread", market);
    await known("breast", await idOf("chicken breast"));
    const lines = [{ name: "komkomer" }, { name: "breat" }];
    const seen = await shown(...lines);

    expect(seen[0]).toBe(market);
    expect(await resolver.findIngredientFor(householdId, "komkomer")).toBeNull();
    const { returnedGroceries } = await add(...lines);

    expect(returnedGroceries.map(({ storeId }) => storeId)).toEqual(seen);
  });

  it("says nothing of a name the add splits, nor of one too long for a row", async () => {
    const ask = (...names: string[]) =>
      speechRouter
        .createCaller(context)
        .groceryStores(
          names.map((name) => ({ id: crypto.randomUUID(), name, unit: null, storeId: null }))
        );

    await prefer("salt", await store("Market"));
    await idOf("pepper");
    expect((await ask("salt and pepper", "milk")).map(({ name }) => name)).toEqual(["milk"]);
    await expect(ask("a".repeat(101))).rejects.toThrow();
  });

  it("takes no food into the catalogue and puts nothing on the list", async () => {
    const { findIngredientFor } = resolver;

    await shown({ name: "zanzibar root" });
    expect(await findIngredientFor(householdId, "zanzibar root")).toBeNull();
    expect((await list()).size).toBe(0);
  });
});
