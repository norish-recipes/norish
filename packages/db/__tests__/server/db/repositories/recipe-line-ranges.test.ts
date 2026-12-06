// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { getRecipeFull } from "@norish/db/repositories/recipes";

import { getRecipeIngredients } from "../../../helpers/db-test-helpers";
import { createRecipeWithRefs, updateRecipeWithRefs } from "../../../helpers/recipe-writes";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

describe("recipe line ranges", () => {
  let userId: string;
  const testBase = new RepositoryTestBase("test_recipe_line_ranges");

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user] = await testBase.beforeEachTest();

    userId = user.id;
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  const line = (amount: number | null, amountMax: number | null | undefined, order = 0) => ({
    ingredientId: null,
    ingredientName: `oil ${order}`,
    amount,
    ...(amountMax === undefined ? {} : { amountMax }),
    unit: "tablespoon",
    systemUsed: "metric" as const,
    order,
  });

  async function recipeWith(lines: ReturnType<typeof line>[]) {
    const id = crypto.randomUUID();

    await createRecipeWithRefs(id, userId, {
      name: "Ranges",
      systemUsed: "metric",
      recipeIngredients: lines,
      steps: [],
      tags: [],
    });

    return id;
  }

  const storedLines = async (recipeId: string) =>
    (await getRecipeIngredients(recipeId))
      .sort((a, b) => Number(a.order) - Number(b.order))
      .map(({ id, amount, amountMax }) => ({ id, amount, amountMax }));

  it("stores and reads the upper amount, and null for a line without one", async () => {
    const id = await recipeWith([line(1, 2, 0), line(3, null, 1), line(4, undefined, 2)]);

    expect((await storedLines(id)).map(({ amountMax }) => amountMax)).toEqual([
      "2.000",
      null,
      null,
    ]);
    expect(
      (await getRecipeFull(id))?.recipeIngredients.map(({ amount, amountMax }) => [
        amount,
        amountMax,
      ])
    ).toEqual([
      [1, 2],
      [3, null],
      [4, null],
    ]);
  });

  it("drops an upper amount that is not above the amount, or comes without one", async () => {
    const id = await recipeWith([line(2, 2, 0), line(2, 1, 1), line(null, 2, 2)]);

    expect((await storedLines(id)).map(({ amountMax }) => amountMax)).toEqual([null, null, null]);
  });

  it("keeps a stored range when a client older than ranges saves the line unchanged", async () => {
    const id = await recipeWith([line(1, 2, 0), line(1, 2, 1), line(1, 2, 2)]);
    const [same, changed, cleared] = await storedLines(id);

    await updateRecipeWithRefs(id, userId, {
      systemUsed: "metric",
      recipeIngredients: [
        { ...line(1, undefined, 0), id: same!.id },
        { ...line(3, undefined, 1), id: changed!.id },
        { ...line(1, null, 2), id: cleared!.id },
        line(1, undefined, 3),
      ],
    });

    expect((await storedLines(id)).map(({ amount, amountMax }) => [amount, amountMax])).toEqual([
      ["1.000", "2.000"],
      ["3.000", null],
      ["1.000", null],
      ["1.000", null],
    ]);
  });

  it("drops a kept range once the line's unit changes", async () => {
    const id = await recipeWith([line(1, 2, 0)]);
    const [stored] = await storedLines(id);

    await updateRecipeWithRefs(id, userId, {
      systemUsed: "metric",
      recipeIngredients: [{ ...line(1, undefined, 0), id: stored!.id, unit: "teaspoon" }],
    });

    expect((await storedLines(id))[0]?.amountMax).toBeNull();
  });
});
