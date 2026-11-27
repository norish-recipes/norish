// @vitest-environment node
/** Pricing reads the list with its done lines, and an Archived Grocery is not on it. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { User } from "@norish/shared/contracts";

import { RepositoryTestBase } from "../../../db/__tests__/helpers/repository-test-base";

vi.mock("@norish/shared-server/realtime/stores", () => import("../mocks/realtime/stores"));

describe("pricing the list", () => {
  const testBase = new RepositoryTestBase("test_pricing_archived");
  let helpers: typeof import("../../../db/__tests__/helpers/db-test-helpers");
  let router: typeof import("../../src/routers/stores").storesRouter;
  let repositories: {
    groceries: typeof import("@norish/db/repositories/groceries");
    households: typeof import("@norish/db/repositories/households");
    products: typeof import("@norish/db/repositories/store-products");
    stores: typeof import("@norish/db/repositories/stores");
  };
  let user: User;

  beforeAll(async () => {
    await testBase.setup();
    helpers = await import("../../../db/__tests__/helpers/db-test-helpers");
    router = (await import("../../src/routers/stores")).storesRouter;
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
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  it("prices a done line but not one cleared off the list", async () => {
    const householdId = helpers.testHouseholdOf(user.id);
    const household = await repositories.households.getHouseholdForUser(user.id);
    const store = await repositories.stores.createStore(crypto.randomUUID(), {
      householdId,
      userId: user.id,
      name: "Markt",
    });
    const [kept, cleared] = [
      await helpers.mintTestFood(householdId, "kaas"),
      await helpers.mintTestFood(householdId, "melk"),
    ];
    const { created } = await repositories.groceries.createGroceries(
      [kept, cleared].map((food) => ({
        id: crypto.randomUUID(),
        groceries: {
          householdId,
          userId: user.id,
          name: food.text,
          unit: null,
          amount: null,
          isDone: true,
          recipeIngredientId: null,
          recurringGroceryId: null,
          storeId: store.id,
          ingredientId: food.ingredientId,
          ingredientAliasId: food.aliasId,
        },
      })),
      household!.id
    );

    for (const food of [kept, cleared]) {
      await repositories.products.upsertProductLink(store.id, food.ingredientId, null);
    }
    const clearedRow = created.find((row) => row.ingredientId === cleared.ingredientId)!;

    await repositories.groceries.archiveDoneInStore(household!.id, store.id, [clearedRow]);

    const caller = router.createCaller({
      user,
      household: {
        id: household!.id,
        name: household!.name,
        users: household!.users.map(({ id, name }) => ({ id, name: name ?? "" })),
      },
      connectionId: null,
      operationId: null,
    } as never);
    const prices = await caller.groceryPrices();

    expect(prices.map((link) => link.ingredientId)).toEqual([kept.ingredientId]);
  });
});
