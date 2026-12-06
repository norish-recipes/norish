import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FullRecipeDTO } from "@norish/shared/contracts";
import { convertRecipeDataWithAI } from "@norish/shared-server/ai/enrichment/unit-converter";
import { generateStructured } from "@norish/shared-server/ai/runtime/runtime";

// @vitest-environment node

vi.mock("@norish/shared-server/ai/runtime/runtime", () => ({
  generateStructured: vi.fn(),
}));

const line = (order: number, amount: number | null, amountMax: number | null | undefined) => ({
  id: `line-${order}`,
  ingredientId: null,
  ingredientName: `food ${order}`,
  amount,
  ...(amountMax === undefined ? {} : { amountMax }),
  unit: "gram",
  systemUsed: "metric" as const,
  order,
  version: 1,
});

const recipe = {
  id: "recipe-1",
  name: "Ranges",
  systemUsed: "metric",
  recipeIngredients: [line(0, 400, 500), line(1, 200, null), line(2, 100, undefined)],
  steps: [],
} as unknown as FullRecipeDTO;

describe("convertRecipeDataWithAI", () => {
  beforeEach(() => {
    vi.mocked(generateStructured).mockReset();
  });

  it("sends each line's upper amount and keeps the one it gets back", async () => {
    vi.mocked(generateStructured).mockResolvedValueOnce({
      ingredients: [
        {
          ingredientName: "food 0",
          amount: 14,
          amountMax: 18,
          unit: "oz",
          systemUsed: "us",
          order: 0,
        },
        {
          ingredientName: "food 1",
          amount: 7,
          // A line with one amount gets no range back, whatever the model invents.
          amountMax: 8,
          unit: "oz",
          systemUsed: "us",
          order: 1,
        },
        // A range that is not one comes back as one amount.
        {
          ingredientName: "food 2",
          amount: 4,
          amountMax: 3,
          unit: "oz",
          systemUsed: "us",
          order: 2,
        },
      ],
      steps: [],
    });

    const result = await convertRecipeDataWithAI(recipe, "us");
    const [{ sections }] = vi.mocked(generateStructured).mock.calls[0] as unknown as [
      { sections: string[] },
    ];
    const sent = JSON.parse(sections[0]!) as { ingredients: Array<{ amountMax: number | null }> };

    expect(sent.ingredients.map((sentLine) => sentLine.amountMax)).toEqual([500, null, null]);
    expect(result.ingredients.map(({ amount, amountMax }) => [amount, amountMax])).toEqual([
      [14, 18],
      [7, null],
      [4, null],
    ]);
  });
});
