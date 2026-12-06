import { describe, expect, it, vi } from "vitest";

import { withUsableRecipeLinks } from "@norish/shared-server/ingredients/recipe-links";

const usableRecipeIdsOf = vi.hoisted(() => vi.fn());

vi.mock("@norish/db/repositories/recipes", () => ({ usableRecipeIdsOf }));

describe("withUsableRecipeLinks", () => {
  it("keeps a link to a usable recipe and leaves one to another as its name", async () => {
    usableRecipeIdsOf.mockResolvedValue(new Set(["own-1"]));

    const saved = await withUsableRecipeLinks(
      {
        recipeIngredients: [
          { ingredientName: "[Dough](id:own-1)" },
          { ingredientName: "[Sauce](id:shared-2) or salt" },
          {},
        ],
        steps: [{ step: "Top with [Sauce](id:shared-2) and [Dough](id:own-1)" }],
      },
      "household-a"
    );

    expect(usableRecipeIdsOf).toHaveBeenCalledWith("household-a", ["own-1", "shared-2"]);
    expect(saved).toEqual({
      recipeIngredients: [
        { ingredientName: "[Dough](id:own-1)" },
        { ingredientName: "Sauce or salt" },
        {},
      ],
      steps: [{ step: "Top with Sauce and [Dough](id:own-1)" }],
    });
  });

  it("reads nothing for a payload without links", async () => {
    usableRecipeIdsOf.mockClear();
    const payload = { steps: [{ step: "Stir" }] };

    expect(await withUsableRecipeLinks(payload, "household-a")).toBe(payload);
    expect(usableRecipeIdsOf).not.toHaveBeenCalled();
  });
});
