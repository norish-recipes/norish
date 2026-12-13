// @vitest-environment node
/**
 * Catalogue moves racing Pantry adds and a household join, against a real database: a move holds
 * the ingredient tree, an add shares it, so neither ever loses a deadlock (`lockTree`).
 */
import { setTimeout as sleep } from "node:timers/promises";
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
import { RepositoryTestBase } from "@norish/db/__tests__/helpers/repository-test-base";
import { isStaleIngredientReference } from "@norish/db/repositories/constraint-violation";
import { joinHousehold } from "@norish/db/repositories/households";
import { listAIChanges } from "@norish/db/repositories/ingredient-ai-changes";
import {
  addPantryIngredients,
  listPantryIngredientsByHousehold,
} from "@norish/db/repositories/pantry";
import {
  mergeByAI,
  parentByAI,
  splitByAI,
  undoAIChange,
} from "@norish/shared-server/ingredients/ai-changes";
import { moveAlias } from "@norish/shared-server/ingredients/catalogue";
import { cleanUpCatalogueOnFirstStart } from "@norish/shared-server/ingredients/seed/first-start-cleanup";

type Food = Awaited<ReturnType<typeof mintTestFood>>;

const ROUNDS = 20;
const ADDS = 8;

describe("Pantry races", () => {
  const testBase = new RepositoryTestBase("test_pantry_races");

  let actor: CatalogueActor;

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    actor = { userId: user.id, householdId: testHouseholdOf(user.id), isServerAdmin: false };
    // A warmed pool, so the first round's transactions already overlap.
    await Promise.all(
      Array.from({ length: ADDS + 1 }, () => listPantryIngredientsByHousehold(actor.householdId))
    );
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

  /** The move and adds started a millisecond apart, so some land on each of the move's steps. */
  async function raceAdds<T>(round: number, move: () => Promise<T>, ...foods: Food[]): Promise<T> {
    const [moved] = await Promise.all([
      move(),
      ...Array.from({ length: ADDS }, (_, index) =>
        sleep(index + (round % 4)).then(() => add(...foods))
      ),
    ]);

    return moved;
  }

  async function changeOf(food: Food): Promise<string> {
    const changes = await listAIChanges(actor);

    return changes.find((change) => change.ingredient?.id === food.ingredientId)!.id;
  }

  it("never deadlocks when undoing AI's parent races an add of the food and its former parent", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const [former, food] = await twoFoods(`parent ${round}`);
      const answer = await mintTestFood(actor.householdId, `answer ${round}`);

      await openToAI(food, former.ingredientId);
      await parentByAI(food.ingredientId, answer.ingredientId, true);
      const changeId = await changeOf(food);

      await raceAdds(round, () => undoAIChange(actor, changeId), former, food);
      expect((await readTestIngredient(food.ingredientId))?.parentId).toBe(former.ingredientId);
    }
  });

  it("never deadlocks when undoing AI's merge races an add of the food and the parent", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const [parent, target] = await twoFoods(`merge ${round}`);
      const source = await mintTestFood(actor.householdId, `source ${round}`);

      await openToAI(source, parent.ingredientId);
      await mergeByAI(source.ingredientId, target.ingredientId, true);
      const changeId = await changeOf(target);

      await raceAdds(round, () => undoAIChange(actor, changeId), parent, target);
    }
  });

  it("never deadlocks when moving a spelling to the food named for it races an add of both", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const [named, source] = await twoFoods(`spelling ${round}`);

      await setTestIngredients(named.ingredientId, { name: `named ${round}` });
      const spellingId = await addTestSpelling(source.ingredientId, `named ${round}`, {
        householdId: actor.householdId,
      });

      // A person asks for a new food, so one of that name refuses the move once it is locked.
      const refusal = await raceAdds(
        round,
        () => moveAlias(actor, spellingId, null).catch((error: unknown) => error),
        named,
        source
      );

      expect(refusal).toMatchObject({ refusal: "name-taken" });
    }
  });

  it("never deadlocks when a split of a food in the Pantry races a join", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const joined = await mintTestFood(actor.householdId, `salt and pepper ${round}`);
      const salt = await mintTestFood(actor.householdId, `salt ${round}`);
      const pepper = await mintTestFood(actor.householdId, `pepper ${round}`);
      const joiner = (await createTestUser())!;

      await openToAI(joined);
      await add(joined);
      const [split] = await Promise.all([
        splitByAI(
          joined.ingredientId,
          [
            { ...salt, text: "salt" },
            { ...pepper, text: "pepper" },
          ],
          "together"
        ),
        sleep(round % 14).then(() => joinHousehold(joiner.id, { householdId: actor.householdId })),
      ]);

      expect(split).toBe("applied");
    }
  });

  it("never deadlocks when the first-start cleanup's merges race adds of their targets", async () => {
    for (let round = 0; round < 3; round++) {
      const foods: Food[] = [];

      // Each "food ((ontdooid))" has only its dirty spelling, so it merges into the clean-named food.
      for (let index = 0; index < 20; index++) {
        const name = `food${"abc"[round]}${String.fromCharCode(97 + index)}`;

        foods.push(await mintTestFood(actor.householdId, name));
        await mintTestFood(actor.householdId, `${name} ((ontdooid))`);
      }
      await clearTestSeedState();
      let cleaning = true;
      const cleanup = cleanUpCatalogueOnFirstStart().finally(() => (cleaning = false));
      const adding = Array.from({ length: ADDS }, async (_, adder) => {
        for (let turn = adder; cleaning; turn++) {
          const pair = [foods[turn % 20]!, foods[(turn * 7 + 3) % 20]!];

          // The cleanup's last step deletes foods nothing names; an add after that finds none.
          await add(...pair).catch((error: unknown) => {
            if (!isStaleIngredientReference(error)) throw error;
          });
        }
      });
      const [outcome] = await Promise.all([cleanup, ...adding]);

      expect(outcome?.removed).toBe(20);
    }
  });
});
