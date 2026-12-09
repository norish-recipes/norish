import { describe, expect, it } from "vitest";

import {
  collapsedStepIngredients,
  nameAndNote,
  nutritionBarSegments,
} from "@norish/shared-react/recipes";

describe("nutritionBarSegments", () => {
  it("sizes protein, carbs and fat by their calories, in that order", () => {
    // 21 g protein = 84 kcal, 7 g carbs = 28, 14 g fat = 126; 238 in all.
    expect(nutritionBarSegments({ protein: 21, carbs: 7, fat: 14 })).toEqual([
      { key: "protein", grams: 21, percent: 35 },
      { key: "carbs", grams: 7, percent: 12 },
      { key: "fat", grams: 14, percent: 53 },
    ]);
  });

  it("rounds so the percents always sum to 100", () => {
    const segments = nutritionBarSegments({ protein: 10, carbs: 10, fat: 10 });

    expect(segments.reduce((sum, segment) => sum + segment.percent, 0)).toBe(100);
  });

  it("draws only the macros the recipe stores, and nothing for none or zeroes", () => {
    expect(nutritionBarSegments({ protein: "12", carbs: null, fat: 0 })).toEqual([
      { key: "protein", grams: 12, percent: 100 },
      { key: "fat", grams: 0, percent: 0 },
    ]);
    expect(nutritionBarSegments({ protein: null, carbs: null, fat: null })).toEqual([]);
    expect(nutritionBarSegments({ protein: 0, carbs: 0, fat: 0 })).toEqual([]);
  });
});

const named = (...names: string[]) => names.map((name) => ({ name }));

describe("collapsedStepIngredients", () => {
  it("names up to three and counts the rest", () => {
    expect(collapsedStepIngredients(named("a", "b"))).toEqual({ shown: named("a", "b"), more: 0 });
    expect(collapsedStepIngredients(named("a", "b", "c", "d", "e"))).toEqual({
      shown: named("a", "b", "c"),
      more: 2,
    });
  });

  it("counts every row the expanded list draws beyond those shown", () => {
    const items = [{ name: "" }, ...named("a", "b", "c", "d")];
    const { shown, more } = collapsedStepIngredients(items);

    expect(shown.length + more).toBe(items.length);
    expect(collapsedStepIngredients([{ name: "" }, { name: " " }])).toEqual({ shown: [], more: 0 });
  });

  it("leaves blank names out", () => {
    expect(
      collapsedStepIngredients([{ name: "" }, { name: "salt" }, { name: "  " }, { name: "oil" }])
    ).toEqual({ shown: [{ name: "salt" }, { name: "oil" }], more: 2 });
  });
});

describe("nameAndNote", () => {
  it("keeps an optional plural suffix with its name", () => {
    expect(nameAndNote("egg(s)")).toEqual({ name: "egg(s)", note: null });
    expect(nameAndNote("tomato(es)")).toEqual({ name: "tomato(es)", note: null });
    expect(nameAndNote("rice（cooked）")).toEqual({ name: "rice", note: "cooked" });
  });

  it("splits a closing parenthetical off as the note", () => {
    expect(nameAndNote("boneless chicken thighs (or chicken breast cutlets)")).toEqual({
      name: "boneless chicken thighs",
      note: "or chicken breast cutlets",
    });
    expect(nameAndNote("cooked rice (and green beans, for serving)")).toEqual({
      name: "cooked rice",
      note: "and green beans, for serving",
    });
  });

  it("splits a closing full-width parenthetical", () => {
    expect(nameAndNote("小麦粉（薄力粉）")).toEqual({ name: "小麦粉", note: "薄力粉" });
  });

  it("splits only a name with exactly one parenthetical, at its end", () => {
    for (const name of [
      "flour (plain) or (self-raising)",
      "flour (type 00 (or plain))",
      "flour (plain）",
      "小麦粉（薄力粉）（または中力粉）",
    ]) {
      expect(nameAndNote(name)).toEqual({ name, note: null });
    }
  });

  it("leaves a name alone when nothing closes it, or nothing stands before the bracket", () => {
    expect(nameAndNote("green onions")).toEqual({ name: "green onions", note: null });
    expect(nameAndNote("tomatoes (ripe) chopped")).toEqual({
      name: "tomatoes (ripe) chopped",
      note: null,
    });
    expect(nameAndNote("(optional)")).toEqual({ name: "(optional)", note: null });
    expect(nameAndNote("salt ()")).toEqual({ name: "salt ()", note: null });
    expect(nameAndNote("oil)")).toEqual({ name: "oil)", note: null });
  });
});
