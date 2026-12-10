import { describe, expect, it } from "vitest";

import {
  collapsedStepIngredients,
  fittedNameCount,
  labelMargins,
  nameAndNote,
  nutritionBarSegments,
  nutritionDetails,
  nutritionShown,
  nutritionValues,
  recipeTimes,
  segmentStarts,
  stepIngredientItems,
} from "@norish/shared-react/recipes";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";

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
  it("names up to the asked count and counts the rest", () => {
    expect(collapsedStepIngredients(named("a", "b"), 3)).toEqual({
      shown: named("a", "b"),
      more: 0,
    });
    expect(collapsedStepIngredients(named("a", "b", "c", "d", "e"), 3)).toEqual({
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

describe("fittedNameCount", () => {
  // Names 50 wide each, "+N" 20 wide while any are left out.
  const widthOf = (count: number) => count * 50 + (count < 4 ? 20 : 0);

  it("shows the most whole names that fit beside the count of the rest", () => {
    expect(fittedNameCount(4, 200, widthOf)).toBe(4);
    expect(fittedNameCount(4, 199, widthOf)).toBe(3);
    expect(fittedNameCount(4, 120, widthOf)).toBe(2);
  });

  it("keeps one name, to truncate, when none fits, and none when there is none", () => {
    expect(fittedNameCount(4, 10, widthOf)).toBe(1);
    expect(fittedNameCount(0, 10, widthOf)).toBe(0);
  });
});

describe("nameAndNote", () => {
  it("splits at the comma and keeps a trailing parenthetical in the note", () => {
    expect(nameAndNote("garlic, minced (optional)")).toEqual({
      name: "garlic",
      note: "minced (optional)",
    });
    expect(nameAndNote("lime, juiced (optional)")).toEqual({
      name: "lime, juiced",
      note: "optional",
    });
  });

  it("leaves a lone parenthetical after the comma to the trailing rule", () => {
    for (const [name, head, note] of [
      ["garlic, (peeled and minced)", "garlic", "peeled and minced"],
      ["lime, (juiced)", "lime", "juiced"],
      ["tortillas, (up to 15)", "tortillas", "up to 15"],
      [
        "cauliflower, (small, cut or broken into florets)",
        "cauliflower",
        "small, cut or broken into florets",
      ],
      ["chicken breasts, (diced)", "chicken breasts", "diced"],
    ]) {
      expect(nameAndNote(name!)).toEqual({ name: head, note });
    }
    expect(nameAndNote("garlic, ()")).toEqual({ name: "garlic, ()", note: null });
    expect(nameAndNote("butter, melted (regular or vegan)")).toEqual({
      name: "butter",
      note: "melted (regular or vegan)",
    });
  });

  it("splits at an Arabic comma like any other, under the same guard", () => {
    expect(nameAndNote("الثوم، مفروم")).toEqual({ name: "الثوم", note: "مفروم" });
    expect(nameAndNote("بصل، مقطع إلى شرائح")).toEqual({ name: "بصل، مقطع إلى شرائح", note: null });
  });

  it("keeps a full-width decimal comma whole", () => {
    expect(nameAndNote("yoghurt 3，5% vet")).toEqual({ name: "yoghurt 3，5% vet", note: null });
  });

  it("does not split at the enumeration comma, which separates list items", () => {
    expect(nameAndNote("塩、こしょう")).toEqual({ name: "塩、こしょう", note: null });
  });

  it("splits at the first comma outside brackets", () => {
    expect(nameAndNote("garlic, minced")).toEqual({ name: "garlic", note: "minced" });
    expect(nameAndNote("Fresh parsley, chopped, for garnish")).toEqual({
      name: "Fresh parsley",
      note: "chopped, for garnish",
    });
    expect(nameAndNote("tomatoes (ripe, soft), diced")).toEqual({
      name: "tomatoes (ripe, soft)",
      note: "diced",
    });
  });

  it("keeps a name whole where one word leads a longer rest", () => {
    for (const name of ["boneless, skinless chicken breasts", "Broccoli, bloemkool"]) {
      expect(nameAndNote(name)).toEqual({ name, note: null });
    }
  });

  it("keeps a decimal comma and a comma with nothing on one side", () => {
    for (const name of ["Griekse yoghurt 3,5% vet", ", eggs", "flour,"]) {
      expect(nameAndNote(name)).toEqual({ name, note: null });
    }
  });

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

describe("recipeTimes", () => {
  it("leads with the reconciled total and splits prep, cook and Other Time", () => {
    const { totalMinutes, parts } = recipeTimes({
      prepMinutes: 10,
      cookMinutes: 20,
      totalMinutes: 45,
    });

    expect(totalMinutes).toBe(45);
    expect(parts.map((part) => [part.kind, part.minutes])).toEqual([
      ["prep", 10],
      ["cook", 20],
      ["other", 15],
    ]);
  });

  it("keeps a lone prep time as a part, and a lone total as none", () => {
    expect(recipeTimes({ prepMinutes: 15 }).parts.map((part) => part.kind)).toEqual(["prep"]);
    expect(recipeTimes({ totalMinutes: 30 })).toEqual({ totalMinutes: 30, parts: [] });
    expect(recipeTimes({})).toEqual({ totalMinutes: null, parts: [] });
  });
});

describe("nutritionValues", () => {
  it("scales every figure by the portions", () => {
    const { hasData, values, extras } = nutritionValues(
      { calories: 200, fat: "5", carbs: 10, protein: null, nutritionExtras: { fiber: 3 } },
      2
    );

    expect(hasData).toBe(true);
    expect(values).toEqual({ calories: 400, fat: 10, carbs: 20, protein: null });
    expect(extras).toEqual({ fiber: 6 });
  });

  it("reads an empty stored macro as none, never NaN", () => {
    expect(
      nutritionValues({ calories: 200, fat: "", carbs: null, protein: "4" }, 1).values
    ).toEqual({ calories: 200, fat: null, carbs: null, protein: 4 });
  });

  it("has nothing to show for zero macros and no calories", () => {
    expect(nutritionValues({ calories: null, fat: 0, carbs: 0, protein: 0 }, 1).hasData).toBe(
      false
    );
  });
});

describe("nutritionShown", () => {
  const workedOut = {
    perServing: { calories: 300, fat: 10, carbs: 30, protein: 20, extras: { fiber: 4 } },
    extrasCoverage: { fiber: 0.5 },
    leftOut: [],
    counted: [],
    estimated: false,
    credits: [],
    household: false,
  };

  it("keeps stored figures over a worked-out total", () => {
    const { stored, shown } = nutritionShown(
      { calories: 500, fat: null, carbs: null, protein: null },
      workedOut
    );

    expect(stored).toBe(true);
    expect(shown?.calories).toBe(500);
  });

  it("falls back to the worked-out total with its extras", () => {
    const { stored, shown } = nutritionShown(
      { calories: null, fat: 0, carbs: 0, protein: 0 },
      workedOut
    );

    expect(stored).toBe(false);
    expect(shown).toMatchObject({
      calories: 300,
      nutritionExtras: { fiber: 4 },
      extrasCoverage: { fiber: 0.5 },
    });
    expect(
      nutritionShown({ calories: null, fat: null, carbs: null, protein: null }, null).shown
    ).toBeNull();
  });
});

describe("nutritionDetails", () => {
  it("lists calories, each macro with its part beneath it, then fiber and sodium", () => {
    const { rows, starNote } = nutritionDetails(
      {
        calories: 400,
        fat: 10,
        carbs: 20,
        protein: 30,
        nutritionExtras: { saturatedFat: 4, sugars: 6, fiber: 2.04, sodium: 500 },
        extrasCoverage: { fiber: 0.5 },
      },
      1,
      false
    );

    expect(rows.map((row) => [row.nutrient, row.sub])).toEqual([
      ["calories", false],
      ["protein", false],
      ["carbs", false],
      ["sugars", true],
      ["fat", false],
      ["saturatedFat", true],
      ["fiber", false],
      ["sodium", false],
    ]);
    expect(rows.find((row) => row.nutrient === "fiber")?.shown).toEqual({
      value: 2,
      unit: "g",
      partial: true,
    });
    expect(starNote).toBe(true);
  });

  it("drops a partial value that rounds to nothing, and leaves the star to a marked section", () => {
    const { rows, starNote } = nutritionDetails(
      {
        calories: 100,
        fat: null,
        carbs: null,
        protein: null,
        nutritionExtras: { fiber: 0.01, sodium: 20 },
        extrasCoverage: { fiber: 0.5, sodium: 0.5 },
      },
      1,
      true
    );

    expect(rows.map((row) => row.nutrient)).toEqual(["calories", "sodium"]);
    expect(starNote).toBe(false);
  });
});

describe("stepIngredientItems", () => {
  const line = (order: number, amount: number | string | null, ingredientName = "flour") => ({
    ingredientName,
    amount,
    unit: "g",
    systemUsed: "metric",
    order,
  });

  it("reads an empty or missing amount as none, and a stored string as its number", () => {
    const items = stepIngredientItems(
      [
        { ingredientOrder: 0, share: 1 },
        { ingredientOrder: 1, share: 1 },
        { ingredientOrder: 2, share: 0.5 },
      ],
      [line(0, ""), line(1, null), line(2, "200")],
      "metric"
    );

    expect(items.map((item) => item.amount)).toEqual([null, null, 100]);
  });

  it("keeps each item's line and says whether its name is a food", () => {
    const lines = [line(0, 1, "salt"), line(1, 1, "to taste")];
    const items = stepIngredientItems(
      [
        { ingredientOrder: 0, share: 1 },
        { ingredientOrder: 1, share: 1 },
      ],
      lines,
      "metric"
    );

    expect(items.map((item) => [item.line, item.named])).toEqual([
      [lines[0], true],
      [lines[1], !namesNoFood("to taste")],
    ]);
  });
});

describe("split bar label placement", () => {
  it("starts each segment after the weights and gaps before it", () => {
    expect(segmentStarts([1, 0, 3], 104, 4)).toEqual([0, 29, 29]);
  });

  it("starts each label under its own segment when there is room", () => {
    expect(labelMargins([0, 100, 200], [60, 60, 60], 10, 300)).toEqual([0, 30, 30]);
  });

  it("pushes a label only as far as its neighbour needs, and back inside the bar", () => {
    expect(labelMargins([0, 100, 104], [60, 60, 60], 10, 300)).toEqual([0, 30, 0]);
    expect(labelMargins([0, 200, 290], [60, 60, 60], 10, 300)).toEqual([0, 100, 0]);
  });

  it("leaves labels that cannot share a line to wrap", () => {
    expect(labelMargins([0, 100, 200], [110, 110, 110], 10, 300)).toBeNull();
  });
});
