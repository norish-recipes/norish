import { describe, expect, it } from "vitest";

import { parseNutritionValue, recipeNutritionOf } from "@norish/shared/lib/nutrition-values";

describe("a stated nutrition value", () => {
  it.each([
    ["300 kcal", 300],
    [" 12,5 g", 12.5],
    [42, 42],
    [Number.NaN, null],
    ["", null],
    ["about 3", null],
    [null, null],
  ])("reads %j as %j", (raw, value) => {
    expect(parseNutritionValue(raw)).toBe(value);
  });
});

describe("stated nutrition as a recipe stores it", () => {
  it("rounds calories, writes the macros as text and keeps only known extras", () => {
    expect(
      recipeNutritionOf({
        calories: 420.6,
        fat: 12.5,
        carbs: null,
        protein: 30,
        extras: { sodium: 600, fiber: null, unsaturatedFat: 3, sugars: -1 },
      })
    ).toEqual({
      calories: 421,
      fat: "12.5",
      carbs: null,
      protein: "30",
      nutritionExtras: { sodium: 600 },
    });
  });

  it("stores no extras when none is known", () => {
    expect(
      recipeNutritionOf({ calories: null, fat: null, carbs: null, protein: null }).nutritionExtras
    ).toBeNull();
  });
});
