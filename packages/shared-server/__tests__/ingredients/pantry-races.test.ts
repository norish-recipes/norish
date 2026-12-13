// @vitest-environment node
/**
 * Catalogue moves racing Pantry adds and a household join, against a real database: a move holds
 * the ingredient tree, an add shares it, so neither ever loses a deadlock (`lockTree`).
 */
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { CatalogueActor } from "@norish/shared-server/ingredients/catalogue";
import {
  addTestSpelling,
  clearTestSeedState,
  createTestUser,
  mintTestFood,
  nameInATestRecipe,
  readTestIngredient,
  setTestIngredients,
  testHouseholdOf,
} from "@norish/db/__tests__/helpers/db-test-helpers";
import { raceBehind, waitOutDeadlockChecks } from "@norish/db/__tests__/helpers/lock-race";
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { joinHousehold } from "@norish/db/repositories/households";
import { listAIChanges } from "@norish/db/repositories/ingredient-ai-changes";
import { addPantryIngredients } from "@norish/db/repositories/pantry";
import { ingredients } from "@norish/db/schema";
import {
  mergeByAI,
  parentByAI,
  splitByAI,
  undoAIChange,
} from "@norish/shared-server/ingredients/ai-changes";
import { moveAlias } from "@norish/shared-server/ingredients/catalogue";
import { cleanUpCatalogueOnFirstStart } from "@norish/shared-server/ingredients/seed/first-start-cleanup";

type Food = Awaited<ReturnType<typeof mintTestFood>>;

describe("Pantry races", () => {
  const testBase = new RepositoryTestBase("test_pantry_races");

  let actor: CatalogueActor;

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    actor = { userId: user.id, householdId: testHouseholdOf(user.id), isServerAdmin: false };
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  const add = (...foods: Food[]) =>
    addPantryIngredients(
      foods.map((food) => ({
        id: crypto.randomUUID(),
        ingredientAliasId: food.aliasId,
        ingredientId: food.ingredientId,
      })),
      { userId: actor.userId, householdId: actor.householdId, today: "2026-12-13" }
    );

  /** Two foods, the one whose id sorts first in front: an add takes them in that order. */
  async function twoFoods(name: string): Promise<[Food, Food]> {
    const a = await mintTestFood(actor.householdId, `${name} a`);
    const b = await mintTestFood(actor.householdId, `${name} b`);

    return a.ingredientId < b.ingredientId ? [a, b] : [b, a];
  }

  /** A food AI may change: a line names it, and no person decided about it. */
  async function openToAI(food: Food, parentId: string | null = null) {
    await setTestIngredients(food.ingredientId, {
      parentId,
      flagged: true,
      flagReason: "ai-unsure",
    });
    await nameInATestRecipe(actor.userId, food.aliasId, "line");
  }

  /**
   * Stops `move` inside its transaction at `food`, which the test shares as an added entry does,
   * until `write` waits too; answers the move's result, throwing what either threw.
   */
  async function raceMove(
    food: Food,
    move: () => Promise<unknown>,
    write: () => Promise<unknown>,
    beforeRelease?: () => Promise<unknown>
  ): Promise<unknown> {
    const settled = await raceBehind(
      (tx) =>
        tx.select().from(ingredients).where(eq(ingredients.id, food.ingredientId)).for("key share"),
      [move, write],
      beforeRelease
    );

    for (const run of settled) if (run.status === "rejected") throw run.reason;

    return (settled[0] as PromiseFulfilledResult<unknown>).value;
  }

  async function changeOf(food: Food): Promise<string> {
    const changes = await listAIChanges(actor);

    return changes.find((change) => change.ingredient?.id === food.ingredientId)!.id;
  }

  it("never deadlocks when undoing AI's parent races an add of the food and its former parent", async () => {
    const [former, food] = await twoFoods("parent");
    const answer = await mintTestFood(actor.householdId, "answer");

    await openToAI(food, former.ingredientId);
    await parentByAI(food.ingredientId, answer.ingredientId, true);
    const changeId = await changeOf(food);

    await raceMove(
      former,
      () => undoAIChange(actor, changeId),
      () => add(former, food)
    );
    expect((await readTestIngredient(food.ingredientId))?.parentId).toBe(former.ingredientId);
  });

  it("never deadlocks when undoing AI's merge races an add of the food and the parent", async () => {
    const [parent, target] = await twoFoods("merge");
    const source = await mintTestFood(actor.householdId, "source");

    await openToAI(source, parent.ingredientId);
    await mergeByAI(source.ingredientId, target.ingredientId, true);
    const changeId = await changeOf(target);

    await raceMove(
      parent,
      () => undoAIChange(actor, changeId),
      () => add(parent, target)
    );
  });

  it("never deadlocks when moving a spelling to the food named for it races an add of both", async () => {
    const [named, source] = await twoFoods("spelling");

    await setTestIngredients(named.ingredientId, { name: "named" });
    const spellingId = await addTestSpelling(source.ingredientId, "named", {
      householdId: actor.householdId,
    });

    // A person asks for a new food, so one of that name refuses the move once it is locked.
    const refusal = await raceMove(
      named,
      () => moveAlias(actor, spellingId, null).catch((error: unknown) => error),
      () => add(named, source)
    );

    expect(refusal).toMatchObject({ refusal: "name-taken" });
  });

  it("never deadlocks when a split of a food in the Pantry races a join", async () => {
    const joined = await mintTestFood(actor.householdId, "salt and pepper");
    const salt = await mintTestFood(actor.householdId, "salt");
    const pepper = await mintTestFood(actor.householdId, "pepper");
    const joiner = (await createTestUser())!;

    await openToAI(joined);
    await add(joined);
    const split = await raceMove(
      salt,
      () =>
        splitByAI(
          joined.ingredientId,
          [
            { ...salt, text: "salt" },
            { ...pepper, text: "pepper" },
          ],
          "together"
        ),
      () => joinHousehold(joiner.id, { householdId: actor.householdId }),
      // A join that loses a deadlock tries again, hiding it; the split does not.
      waitOutDeadlockChecks
    );

    expect(split).toBe("applied");
  });

  it("never deadlocks when the first-start cleanup's merges race an add of their targets", async () => {
    const first = await mintTestFood(actor.householdId, "food a");
    const second = await mintTestFood(actor.householdId, "food b");

    // Each has only its dirty spelling, so the cleanup merges it into the clean-named food, in turn.
    await mintTestFood(actor.householdId, "food a ((ontdooid))");
    await mintTestFood(actor.householdId, "food b ((ontdooid))");
    await clearTestSeedState();

    const outcome = await raceMove(second, cleanUpCatalogueOnFirstStart, () => add(second, first));

    expect(outcome).toMatchObject({ removed: 2 });
  });
});
