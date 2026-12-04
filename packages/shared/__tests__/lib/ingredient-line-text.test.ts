import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseIngredientLines } from "@norish/shared/lib/ingredient-line";

const units = defaultUnits as UnitsMap;

describe("parseIngredientLines reads text", () => {
  it("parses simple ingredient", () => {
    const result = parseIngredientLines("2 cups flour", units);

    expect(result).toHaveLength(1);
    expect(result[0].amount).toBe(2);
    expect(result[0].unit).toBe("cup");
    expect(result[0].name).toBe("flour");
  });

  it("parses ingredient without unit", () => {
    const result = parseIngredientLines("3 eggs", units);

    expect(result).toHaveLength(1);
    expect(result[0].amount).toBe(3);
    expect(result[0].name).toContain("egg");
  });

  it("parses array of ingredients", () => {
    const result = parseIngredientLines(["1 cup sugar", "2 tbsp butter"], units);

    expect(result).toHaveLength(2);
  });

  it("handles empty input", () => {
    const result = parseIngredientLines("", units);

    expect(result).toHaveLength(0);
  });

  it("handles European comma decimals", () => {
    const result = parseIngredientLines("1,5 cups flour", units);

    expect(result[0].amount).toBe(1.5);
  });

  it("parses and returns canonical unit IDs", () => {
    const result = parseIngredientLines("500 grams flour", units);

    // Returns canonical unit ID from parse-ingredient library
    expect(result[0].unit).toBe("gram");
    expect(result[0].amount).toBe(500);
  });

  it("parses custom units with locale-aware schema", () => {
    const customUnits: UnitsMap = {
      piece: {
        short: [{ locale: "en", name: "pc" }],
        plural: [{ locale: "en", name: "pcs" }],
        alternates: ["piece", "pieces", "pc", "pcs"],
      },
    };

    const result = parseIngredientLines("2 pieces apple", customUnits);

    // Parser returns canonical ID - display formatting happens at UI layer
    expect(result[0].unit).toBe("piece");
    expect(result[0].amount).toBe(2);
  });

  // A pasted list often keeps its bullets. The parser read the dash as the
  // start of a range and the others as text, so a bullet is taken off first.
  it.each([
    ["- 2 cups flour", 2, "cup", "flour"],
    ["• 1 tbsp oil", 1, "tablespoon", "oil"],
    ["* 3 eggs", 3, null, "eggs"],
    ["– 100 g sugar", 100, "gram", "sugar"],
    ["- 1/2 tsp salt", 0.5, "teaspoon", "salt"],
    // No amount is negative: a dash against the number is a bullet too. The
    // parser read "-1 egg" as 1 of nothing and "-2 tbsp butter" as plain text.
    ["-1 egg", 1, null, "egg"],
    ["-2 tbsp butter", 2, "tablespoon", "butter"],
    ["–1 cup flour", 1, "cup", "flour"],
  ])("reads the bulleted line %j as the line without its bullet", (line, amount, unit, name) => {
    const [result] = parseIngredientLines(line, units);

    expect(result).toMatchObject({
      amount,
      amountMax: null,
      unit: unit,
      name: name,
    });
  });

  it("keeps ranges, a dash inside the line, and skips blank lines", () => {
    expect(parseIngredientLines("2-3 cloves garlic", units)[0]).toMatchObject({
      amount: 2,
      amountMax: 3,
      unit: "clove",
      name: "garlic",
    });
    expect(parseIngredientLines("2 - 3 cloves garlic", units)[0]).toMatchObject({
      amount: 2,
      amountMax: 3,
      name: "garlic",
    });
    expect(parseIngredientLines("salt - to taste", units)[0]).toMatchObject({
      amount: null,
      name: "salt - to taste",
    });
    expect(
      parseIngredientLines(["1 cup milk", "", "2 eggs"], units).map((line) => line.name)
    ).toEqual(["milk", "eggs"]);
  });
});

describe("parseIngredientLines keeps every word of a line (#635)", () => {
  const parse = (line: string) => parseIngredientLines(line, units)[0];
  const asWritten = (name: string) => ({
    amount: null,
    unit: null,
    name,
  });

  it("reads past a list marker, and drops a line that is only one", () => {
    expect(parse("• 2 uova")).toMatchObject({ amount: 2, name: "uova" });
    expect(parse("●1 limone")).toMatchObject({ amount: 1, name: "limone" });
    expect(parse("- sale e pepe")).toMatchObject(asWritten("sale e pepe"));
    expect(parseIngredientLines(["•", "2 uova"], units)).toHaveLength(1);
    expect(parse("•⚫3 peperoni")).toMatchObject({ amount: 3, name: "peperoni" });
  });

  it('reads a "." before a digit as a marker in a list whose lines carry markers', () => {
    const list = parseIngredientLines(["•2 uova", ".80 g di Pecorino", "• .5 l latte"], units);

    expect(list.map(({ amount }) => amount)).toEqual([2, 80, 0.5]);
    expect(parse(".5 cup milk")).toMatchObject({ amount: 0.5 });
  });

  it("still reads an amount and unit written at the end", () => {
    expect(parse("Burro 20 g")).toMatchObject({
      amount: 20,
      unit: "gram",
      name: "Burro",
    });
    expect(parse("limoni 0,5")).toMatchObject({ amount: 0.5, name: "limoni" });
  });

  it("keeps the word after an amount at the end of a line, and the amount so it scales", () => {
    expect(parse("Scorsa di 1 limone")).toMatchObject({
      amount: 1,
      name: "Scorsa di limone",
    });
    expect(parse("patate dolci 4 grandi")).toMatchObject({
      amount: 4,
      name: "patate dolci grandi",
    });
  });

  it("reads an amount written mid-line, with its unit, and leaves one in brackets", () => {
    expect(parse("patate 400 g lesse")).toMatchObject({
      amount: 400,
      unit: "gram",
      name: "patate lesse",
    });
    expect(parse("melanzane 3 medio grandi")).toMatchObject({
      amount: 3,
      unit: null,
      name: "melanzane medio grandi",
    });
    expect(parse("farina 00 50 g per infarinare")).toMatchObject({
      amount: 50,
      unit: "gram",
      name: "farina 00 per infarinare",
    });
    expect(parse("SPECK (50gr a persona)")).toMatchObject(asWritten("SPECK (50gr a persona)"));
    expect(parse("Crema: 150g Mascarpone")).toMatchObject({
      amount: 150,
      unit: "gram",
      name: "Crema: Mascarpone",
    });
    expect(parse("INGREDIENTI per 12 persone:")).toMatchObject(
      asWritten("# INGREDIENTI per 12 persone")
    );
  });

  it("reads a range as both ends, a slash too unless it is a fraction", () => {
    expect(parse("2-3 rametti di menta")).toMatchObject({ amount: 2, amountMax: 3 });
    expect(parse("10/15 pomodorini")).toMatchObject({
      amount: 10,
      amountMax: 15,
      name: "pomodorini",
    });
    expect(parse("1/2 limone")).toMatchObject({ amount: 0.5, amountMax: null });
    expect(parse("2/3 tazza di burro")?.amount).toBeCloseTo(0.667, 3);
  });

  it("keeps a zero amount without a unit as written, and drops one beside a unit", () => {
    expect(parse("farina 00")).toMatchObject(asWritten("farina 00"));
    expect(parse("0 to_taste Sale")).toMatchObject({
      amount: null,
      unit: "to_taste",
      name: "Sale",
    });
  });

  it("reads a unit without a number only where it means an amount", () => {
    expect(parse("q.b. sale")).toMatchObject({ unit: "to_taste", name: "sale" });
    expect(parse("un pizzico di sale")).toMatchObject({ unit: "pinch" });
    expect(parse("un po' di olio per ungere")).toMatchObject(
      asWritten("un po' di olio per ungere")
    );
    expect(parse("in una sola fetta")).toMatchObject(asWritten("in una sola fetta"));
  });

  it("never reads a unit that leaves no words", () => {
    expect(parse("Per decorare:")).toMatchObject(asWritten("# Per decorare"));
  });
});
