/**
 * Multi-word unit names, against the real shipped units configuration.
 *
 * `parse-ingredient` tests only the first word after a quantity, and that word
 * joined to the next, against its unit table. A French recipe writes
 * "cuillères à soupe" and got nothing, while the abbreviation "càs" — which
 * Norish itself renders back as "cuillères à soupe" — was recognised (#535).
 *
 * These assert the whole seam every caller uses, not the helpers underneath:
 * what matters is what the parser returns for a line a person actually typed.
 */

import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseIngredientLine, storedUnit } from "@norish/shared/lib/ingredient-line";
import { collectMultiWordUnits, findLeadingUnit } from "@norish/shared/lib/unit-localization";

const unitsConfig = defaultUnits as UnitsMap;

function parse(line: string) {
  return parseIngredientLine(line, unitsConfig)!;
}

describe("multi-word units", () => {
  it("reads the French name the app itself displays", () => {
    const parsed = parse("1 cuillères à soupe de miel");

    expect(parsed.unit).toBe("tablespoon");
    expect(parsed.amount).toBe(1);
    expect(parsed.name).toBe("de miel");
    // The unit is stored from the unit text, so the text came back from the placeholder.
    expect(parsed.unit).toBe(storedUnit("cuillères à soupe", unitsConfig));
    expect(JSON.stringify(parsed)).not.toContain("norishmultiwordunit");
  });

  it("reads the singular French name too", () => {
    expect(parse("1 cuillère à café de sucre").unit).toBe("teaspoon");
  });

  it("agrees with the abbreviation it is displayed as", () => {
    expect(parse("1 càs de miel").unit).toBe(parse("1 cuillères à soupe de miel").unit);
  });

  it("still reads the quantity in every shape the parser accepts", () => {
    expect(parse("½ cuillère à soupe d'huile").amount).toBe(0.5);
    expect(parse("1-2 cuillères à soupe de miel").amount).toBe(1);
    expect(parse("1,5 cuillères à soupe de miel").amount).toBe(1.5);
  });

  it("reads the Arabic spoon a recipe shortens to its first letter", () => {
    // "ملعقة ك" is "ملعقة كبيرة" cut short, as Arabic recipes often write it.
    const parsed = parse("1 ملعقة ك نعناع يابس");

    expect(parsed.unit).toBe("tablespoon");
    expect(parsed.name).toBe("نعناع يابس");
    expect(parse("2 م ص ملح").unit).toBe("teaspoon");
  });

  it("reads a Hebrew abbreviation, with a gershayim or the quote a keyboard types", () => {
    // The parser's word split cuts at the mark: "ק״ג" read as "ק" and a stray "״ג".
    for (const line of ["1 ק״ג תפוחי אדמה", '1 ק"ג תפוחי אדמה']) {
      expect(parse(line)).toMatchObject({ amount: 1, unit: "kilogram", name: "תפוחי אדמה" });
    }
    expect(parse("250 מ״ל חלב")).toMatchObject({ unit: "milliliter", name: "חלב" });
    expect(parse("200 גר׳ שוקולד מריר")).toMatchObject({ unit: "gram", name: "שוקולד מריר" });
    expect(parse("200 גר' שוקולד מריר")).toMatchObject({ unit: "gram", name: "שוקולד מריר" });
  });

  it("never reads a Hebrew abbreviation inside a word", () => {
    // "ג׳" is grams, and "ג׳ינג׳ר" is ginger.
    expect(parse("1 ג׳ינג׳ר")).toMatchObject({ unit: null, name: "ג׳ינג׳ר" });
    expect(parse("2 ס״מ ג׳ינג׳ר")).toMatchObject({ unit: "centimeter", name: "ג׳ינג׳ר" });
  });

  it("prefers the longest name a line starts with", () => {
    // "spiseskefuld" alone is a tablespoon; with "med top" it is a heaped one.
    expect(parse("1 spiseskefuld med top sukker").unit).toBe("heaping_tablespoon");
    expect(parse("1 spiseskefuld sukker").unit).toBe("tablespoon");
  });

  it("reads a name carrying punctuation the parser's word split drops", () => {
    const parsed = parse("2 el, gehäuft Zucker");

    expect(parsed.unit).toBe("heaping_tablespoon");
    expect(parsed.name).toBe("Zucker");
  });

  it("reads a vague amount named without a quantity, and keeps a measure as written", () => {
    expect(parse("pincée de sel").unit).toBe("pinch");
    expect(parse("cuillères à soupe de miel")).toMatchObject({
      unit: null,
      name: "cuillères à soupe de miel",
    });
  });

  it("leaves a line that is only a unit as its own name", () => {
    // Same refusal the parser makes for "2 tbsp": consuming it would leave an
    // ingredient with no name at all.
    const parsed = parse("1 cuillères à soupe");

    expect(parsed.unit).toBeNull();
    expect(parsed.name).toBe("cuillères à soupe");
  });

  it("leaves single- and two-word units exactly as they were", () => {
    expect(parse("2 tbsp honey")).toMatchObject({
      unit: storedUnit("tbsp", unitsConfig),
      name: "honey",
    });
    expect(storedUnit("tbsp", unitsConfig)).toBe("tablespoon");
    expect(parse("1 cup of flour")).toMatchObject({ unit: "cup", name: "flour" });
    expect(parse("1 gehäufte prise Salz").unit).toBe("generous_pinch");
    expect(parse("3 pommes")).toMatchObject({ unit: null, name: "pommes" });
  });
});

describe("findLeadingUnit", () => {
  const phrases = collectMultiWordUnits(unitsConfig);

  it("collects names the parser cannot read as one word, longest first", () => {
    expect(phrases.every((p) => /[\s'"׳״]/u.test(p.phrase))).toBe(true);
    expect(phrases.map((p) => p.phrase.length)).toEqual(
      [...phrases.map((p) => p.phrase.length)].sort((a, b) => b - a)
    );
  });

  it("only matches a name where a unit belongs", () => {
    // The name is in the line, but as part of what the dish is, not as a unit.
    expect(findLeadingUnit("miel au parfum de cuillères à soupe", phrases)).toBeNull();
  });

  it("only matches a whole name", () => {
    expect(findLeadingUnit("2 a pincher of nothing", phrases)).toBeNull();
  });

  it("reads a multi-word unit after a range written with an en or em dash", () => {
    for (const line of ["1–2 cuillères à soupe d'huile", "1 — 2 cuillères à soupe d'huile"]) {
      expect(parse(line)).toEqual({
        amount: 1,
        amountMax: 2,
        unit: "tablespoon",
        name: "d'huile",
      });
    }
  });
});
