import { describe, expect, it } from "vitest";

import { ingredientRows, lineTick, stepIngredientRows, stepRows } from "../utils/recipe-rows";

describe("ingredientRows", () => {
  const lines = [
    { ingredientName: "salt", systemUsed: "metric", order: 2 },
    { ingredientName: "# Sauce", systemUsed: "metric", order: 1 },
    { ingredientName: "flour", systemUsed: "metric", order: 0 },
    { ingredientName: "cups", systemUsed: "us", order: 0 },
  ];

  it("orders the recipe's own system and indexes only real lines", () => {
    const rows = ingredientRows(lines, "metric");

    expect(rows.map((row) => row.kind)).toEqual(["line", "heading", "line"]);
    expect(rows.map((row) => (row.kind === "line" ? row.index : row.text))).toEqual([
      0,
      "Sauce",
      1,
    ]);
  });
});

describe("ingredientRows foodId", () => {
  it("is the line's food, none for a line that names no food", () => {
    const rows = ingredientRows(
      [
        { ingredientName: "flour", ingredientId: "f1", systemUsed: "metric", order: 0 },
        { ingredientName: "2", ingredientId: "f2", systemUsed: "metric", order: 1 },
        { ingredientName: "water", systemUsed: "metric", order: 2 },
      ],
      "metric"
    );

    expect(rows.map((row) => (row.kind === "line" ? row.foodId : "heading"))).toEqual([
      "f1",
      null,
      null,
    ]);
  });
});

describe("stepRows", () => {
  it("numbers steps and leaves headings unnumbered", () => {
    const rows = stepRows(
      [
        { step: "Chop", systemUsed: "metric", order: 0 },
        { step: "## Cook", systemUsed: "metric", order: 1 },
        { step: "Fry", systemUsed: "metric", order: 2 },
      ],
      "metric"
    );

    expect(rows.map((row) => (row.kind === "step" ? row.number : row.text))).toEqual([
      1,
      "Cook",
      2,
    ]);
  });
});

describe("stepIngredientRows", () => {
  type Line = {
    ingredientName: string;
    amount: number | null;
    amountMax?: number | null;
    systemUsed: string;
    order: number;
  };
  const rows = ingredientRows<Line>(
    [
      { ingredientName: "# Sauce", amount: null, systemUsed: "metric", order: 0 },
      { ingredientName: "flour", amount: 300, amountMax: 400, systemUsed: "metric", order: 1 },
      { ingredientName: "salt", amount: 2, systemUsed: "metric", order: 2 },
      { ingredientName: "milk", amount: 500, systemUsed: "metric", order: 3 },
    ],
    "metric"
  );
  const steps = [
    { stepIngredients: [{ ingredientOrder: 1, share: 0.5 }] },
    {
      stepIngredients: [
        { ingredientOrder: 3, share: 1 },
        { ingredientOrder: 1, share: 0.5 },
      ],
    },
    { stepIngredients: [] },
  ];

  it("keeps the step's lines in the list's order, their indexes and no headings", () => {
    const shown = stepIngredientRows(rows, steps, 1);

    expect(shown.map((row) => row.index)).toEqual([0, 2]);
  });

  it("is empty for a step with none", () => {
    expect(stepIngredientRows(rows, steps, 2)).toEqual([]);
  });

  it("shows the step's share of a line's amount, a range's lower end alone", () => {
    const shown = stepIngredientRows(rows, steps, 1);

    expect(shown.map((row) => [row.line.amount, row.line.amountMax])).toEqual([
      [150, null],
      [500, null],
    ]);
  });

  it("ticks a line the step shares with another step for that step alone", () => {
    const first = stepIngredientRows(rows, steps, 0);
    const second = stepIngredientRows(rows, steps, 1);

    expect(first.map((row) => row.tick)).not.toEqual(
      second.filter((row) => row.index === 0).map((row) => row.tick)
    );
    // A whole line no other step uses keeps the full list's tick.
    expect(second.find((row) => row.index === 2)?.tick).toBe(lineTick(2));
  });
});
