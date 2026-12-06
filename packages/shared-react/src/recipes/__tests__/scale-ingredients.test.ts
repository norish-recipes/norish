import { describe, expect, it } from "vitest";

import { scaleIngredients } from "../scale-ingredients";

const lines = [
  { id: "flour", amount: 100 },
  { id: "salt", amount: null },
  { id: "eggs", amount: 1 },
];

describe("scaleIngredients", () => {
  it("scales each amount, rounded to four decimals", () => {
    expect(scaleIngredients(lines, 3, 2).map((line) => line.amount)).toEqual([
      66.6667,
      null,
      0.6667,
    ]);
  });

  it("hands back the same lines when the servings don't change or are unknown", () => {
    expect(scaleIngredients(lines, 2, 2)).toBe(lines);
    expect(scaleIngredients(lines, 0, 4)).toBe(lines);
  });

  it("keeps a line without an amount as it is", () => {
    expect(scaleIngredients(lines, 2, 4)[1]).toBe(lines[1]);
  });

  it("scales both ends of a range, and leaves a line without one without one", () => {
    const ranged = [
      { id: "oil", amount: 1, amountMax: 2 },
      { id: "flour", amount: 100, amountMax: null },
      { id: "eggs", amount: 2 },
    ];

    expect(scaleIngredients(ranged, 2, 3)).toEqual([
      { id: "oil", amount: 1.5, amountMax: 3 },
      { id: "flour", amount: 150, amountMax: null },
      { id: "eggs", amount: 3 },
    ]);
  });
});
