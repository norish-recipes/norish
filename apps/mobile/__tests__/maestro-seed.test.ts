import { describe, expect, it } from "vitest";

import { seeder } from "../scripts/maestro-seed.mjs";

describe("the Maestro seeder", () => {
  it("makes a recipe's Tags and Categories before saving it, as the form's save only attaches", async () => {
    const calls: string[] = [];
    const trpc = async (path: string, input: { kind?: string; name?: string }) => {
      calls.push(input.kind ? `${path} ${input.kind} ${input.name}` : path);

      return "recipe-1";
    };
    const seed = seeder({ trpc, query: async () => ({}) });

    await seed.createRecipe({ name: "Soup", tags: ["soup"], categories: ["Brunch"] });

    expect(calls).toEqual(["lists.add tag soup", "lists.add category Brunch", "recipes.create"]);
  });

  it("links each step to the lines `uses` names, and none to a step it leaves out", async () => {
    const saved: unknown[] = [];
    const trpc = async (path: string, input: unknown) => {
      if (path === "recipes.create") saved.push(input);

      return "recipe-1";
    };
    const seed = seeder({ trpc, query: async () => ({}) });

    await seed.createRecipe({
      name: "Soup",
      ingredients: ["2 onions", "1 l stock"],
      steps: ["Chop.", "Simmer.", "Serve."],
      uses: [[0], [0, 1]],
    });

    expect(saved).toMatchObject([
      {
        steps: [
          { step: "Chop.", stepIngredients: [{ ingredientOrder: 0, share: 1 }] },
          {
            step: "Simmer.",
            stepIngredients: [
              { ingredientOrder: 0, share: 1 },
              { ingredientOrder: 1, share: 1 },
            ],
          },
          { step: "Serve.", stepIngredients: [] },
        ],
      },
    ]);
  });
});
