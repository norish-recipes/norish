/** A recipe's foods to buy: its lines at the servings picked, the linked recipes' included. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useRecipeFoodsToBuy } from "../use-recipe-foods-to-buy";

const state = vi.hoisted(() => ({
  lines: [] as unknown[],
  linked: [] as unknown[],
  linkedAskedFor: [] as string[][],
  linkedLoading: false,
  readings: {} as Record<string, unknown> | undefined,
  readingsAskedFor: [] as string[][],
}));

vi.mock("../use-recipe-ingredients", () => ({
  useRecipeIngredients: () => ({
    ingredients: state.lines,
    systemUsed: "metric",
    isLoading: false,
  }),
}));
vi.mock("../use-linked-recipe-ingredients", () => ({
  useLinkedRecipeIngredients: (ids: string[]) => {
    state.linkedAskedFor.push(ids);

    return { ingredients: state.linked, isLoading: state.linkedLoading };
  },
}));

vi.mock("../use-line-readings", () => ({
  useLineReadings: (ids: string[]) => {
    state.readingsAskedFor.push(ids);

    return state.readings;
  },
}));

const line = (id: string, name: string, amount: number | null, over: object = {}) => ({
  id,
  ingredientId: `i-${name}`,
  ingredientName: name,
  amount,
  unit: amount === null ? null : "g",
  systemUsed: "metric",
  order: 0,
  ...over,
});

describe("useRecipeFoodsToBuy", () => {
  beforeEach(() => {
    state.lines = [line("l-oil", "olive oil", 2), line("l-chicken", "chicken breast", 500)];
    state.linked = [];
    state.linkedAskedFor = [];
    state.linkedLoading = false;
    state.readings = {};
    state.readingsAskedFor = [];
  });

  it("scales the amounts to the servings picked", () => {
    const { result } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 4));

    expect(result.current.scaledIngredients.map((item) => item.amount)).toEqual([4, 1000]);

    act(() => result.current.decrementServings());

    expect(result.current.servings).toBeLessThan(4);
    expect(result.current.scaledIngredients[1]!.amount).toBeLessThan(1000);
  });

  it("buys a range's upper amount, scaled, and a line without one as before", () => {
    state.lines = [
      line("l-oil", "olive oil", 1, { amountMax: 2 }),
      line("l-chicken", "chicken breast", 500, { amountMax: null }),
      line("l-salt", "salt", 5),
    ];
    const { result } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 4));

    expect(result.current.scaledIngredients.map((item) => item.amount)).toEqual([4, 1000, 10]);
  });

  it("leaves out a line that names no food, such as a tool", () => {
    state.lines = [
      ...(state.lines as object[]),
      line("l-tin", "springvorm (26 cm)", null, { ingredientId: null }),
    ];
    const { result } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 2));

    expect(result.current.scaledIngredients.map((item) => item.id)).toEqual(["l-oil", "l-chicken"]);
  });

  it("asks for the ingredients of each recipe a line links to, once", () => {
    state.lines = [
      line("i-sauce", "[Sauce](id:recipe-1)", null),
      line("i-two", "[Sauce](id:recipe-1) or [Pesto](id:recipe-2)", null),
    ];
    renderHook(() => useRecipeFoodsToBuy("r1", 2, 2));

    expect(state.linkedAskedFor.at(-1)).toEqual(["recipe-1", "recipe-2"]);
  });

  it("adds the linked recipes' lines", () => {
    state.linked = [line("l-pesto", "basil", 30)];
    const { result } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 2));

    expect(result.current.scaledIngredients.map((item) => item.id)).toContain("l-pesto");
  });

  it("is loading until the recipes a line links to have answered", () => {
    state.lines = [line("i-sauce", "[Sauce](id:recipe-1)", null)];
    state.linkedLoading = true;
    const { result, rerender } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 2));

    expect(result.current.isLoading).toBe(true);

    state.linkedLoading = false;
    rerender();

    expect(result.current.isLoading).toBe(false);
  });

  describe("a line naming several foods", () => {
    const several = (id: string, text: string, joined: string, foods: string[]) =>
      line(id, text, 2, {
        ingredientId: `i-${foods[0]}`,
        unit: "el",
        joined,
        foods: foods.map((name) => ({ ingredientId: `i-${name}`, name })),
      });

    it("has each food of an and line at the line's amount, and an or line's first", () => {
      state.lines = [
        several("l-bake", "boter en suiker", "together", ["boter", "suiker"]),
        several("l-fry", "boter of olie", "alternatives", ["boter", "olie"]),
      ];
      const { result } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 2));

      expect(
        result.current.scaledIngredients.map(({ ingredientName, amount, lineId }) => ({
          ingredientName,
          amount,
          lineId,
        }))
      ).toEqual([
        { ingredientName: "boter", amount: 2, lineId: "l-bake" },
        { ingredientName: "suiker", amount: 2, lineId: "l-bake" },
        { ingredientName: "boter", amount: 2, lineId: "l-fry" },
      ]);
    });
  });

  describe("a line naming a food outside the reader's catalogue", () => {
    it("is bought as the reader's food, the recipe and its linked recipes read so", () => {
      state.lines = [line("l-ui", "ui", 1), line("i-sauce", "[Sauce](id:recipe-1)", null)];
      state.readings = {
        "l-ui": {
          ingredientId: "mine-ui",
          joined: null,
          foods: [{ ingredientId: "mine-ui", name: "ui" }],
        },
      };
      const { result } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 2));

      expect(state.readingsAskedFor.at(-1)).toEqual(["r1", "recipe-1"]);
      expect(result.current.scaledIngredients[0]).toMatchObject({
        lineId: "l-ui",
        ingredientId: "mine-ui",
        ingredientName: "ui",
      });
    });

    it("is loading until the readings answer", () => {
      state.readings = undefined;
      const { result } = renderHook(() => useRecipeFoodsToBuy("r1", 2, 2));

      expect(result.current.isLoading).toBe(true);
    });
  });
});
