import { describe, expect, it } from "vitest";

import {
  parseMilligrams,
  parseNutritionValue,
  recipeNutritionOf,
} from "@norish/shared/lib/nutrition-values";

describe("a stated nutrition value", () => {
  it.each([
    ["300 kcal", 300],
    [" 12,5 g", 12.5],
    ["1,200 mg", 1200],
    ["1,250.5 kcal", 1250.5],
    [42, 42],
    [Number.NaN, null],
    ["", null],
    ["about 3", null],
    [null, null],
  ])("reads %j as %j", (raw, value) => {
    expect(parseNutritionValue(raw)).toBe(value);
  });

  it.each([
    ["480 mg", 480],
    ["0.48 g", 480],
    ["480", 480],
    ["1200 µg", 1.2],
    ["500 μg", 0.5],
    [480, 480],
  ])("reads %j as %j milligrams", (raw, mg) => {
    expect(parseMilligrams(raw)).toBe(mg);
  });
});

describe("stated nutrition as a recipe stores it", () => {
  it("rounds calories, writes the macros as text and keeps only known extras", () => {
    expect(
      recipeNutritionOf({
        calories: 420.6,
        fat: 12.3456,
        carbs: null,
        protein: 30,
        extras: { sodium: 600, fiber: null, unsaturatedFat: 3, sugars: -1 },
      })
    ).toEqual({
      calories: 421,
      fat: "12.35",
      carbs: null,
      protein: "30",
      nutritionExtras: { sodium: 600 },
    });
  });

  it("drops a value the recipe can't store rather than fail the recipe", () => {
    expect(
      recipeNutritionOf({
        calories: 3e9,
        fat: 10000,
        carbs: 9999.996,
        protein: -5,
        extras: { sodium: 1 },
      })
    ).toEqual({
      calories: null,
      fat: null,
      carbs: null,
      protein: null,
      nutritionExtras: { sodium: 1 },
    });
    expect(recipeNutritionOf({ calories: -50, fat: 9999.99, carbs: null, protein: null })).toEqual({
      calories: null,
      fat: "9999.99",
      carbs: null,
      protein: null,
    });
  });

  it("states nothing when the source states nothing, so an overwrite keeps the recipe's own", () => {
    expect(
      recipeNutritionOf({ calories: null, fat: null, carbs: null, protein: null, extras: {} })
    ).toEqual({});
  });

  it("leaves the extras alone for a source that has none to state", () => {
    expect(
      recipeNutritionOf({ calories: 300, fat: null, carbs: null, protein: null })
    ).not.toHaveProperty("nutritionExtras");
  });
});
