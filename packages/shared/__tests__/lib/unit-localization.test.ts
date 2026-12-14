/**
 * Unit Localization Tests
 *
 * Tests for the ACTUAL production code used in the app:
 * - normalizeUnit: converts user input => canonical ID (used when saving ingredients)
 * - formatUnit: converts canonical ID => localized display (used in UI)
 * - flattenForLibrary: prepares config for parse-ingredient library
 */

import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import defaultUnits from "@norish/config/units.default.json";
import { parseIngredientLine } from "@norish/shared/lib/ingredient-line";
import {
  createUnitFormatter,
  flattenForLibrary,
  foldUnitWord,
  formatUnit,
  normalizeUnit,
} from "@norish/shared/lib/unit-localization";

const unitsConfig = defaultUnits as UnitsMap;

/**
 * The map as a server reads it back from its jsonb column, which stores an
 * object's keys shortest first and then byte by byte: "box" before "dozen",
 * "chunk" before "piece", "teaspoon" before "tablespoon".
 */
const storedMap = Object.fromEntries(
  Object.entries(unitsConfig).sort(
    ([a], [b]) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)
  )
) as UnitsMap;

describe("every word of the default units map names one unit", () => {
  it("has no word two units claim, as an id, a short form, a plural or an alternate", () => {
    const claims = new Map<string, Set<string>>();

    for (const [unitId, unit] of Object.entries(unitsConfig)) {
      const words = [
        unitId,
        ...unit.short.map((form) => form.name),
        ...unit.plural.map((form) => form.name),
        ...unit.alternates,
      ];

      for (const word of words) {
        const owners = claims.get(foldUnitWord(word)) ?? new Set<string>();

        owners.add(unitId);
        claims.set(foldUnitWord(word), owners);
      }
    }

    const shared = [...claims].filter(([, owners]) => owners.size > 1);

    expect(Object.fromEntries(shared.map(([word, owners]) => [word, [...owners]]))).toEqual({});
  });

  it.each([
    ["T", "tablespoon"],
    ["t", "teaspoon"],
    ["stuk", "piece"],
    ["stuks", "piece"],
    ["Stück", "piece"],
    ["Stücke", "piece"],
    ["pezzo", "piece"],
    ["pezzi", "piece"],
    ["scheutje", "splash"],
    ["scheutjes", "splash"],
    ["dozen", "dozen"],
  ])("reads %s as a %s, whatever order a server reads the map in", (word, unitId) => {
    expect(normalizeUnit(word, unitsConfig)).toBe(unitId);
    expect(normalizeUnit(word, storedMap)).toBe(unitId);
  });

  it.each([
    ["1 T olive oil", "tablespoon", "olive oil"],
    ["1 t salt", "teaspoon", "salt"],
    ["2 heaped tsp cumin seeds", "heaping_teaspoon", "cumin seeds"],
    ["4 heaped tbsp Greek-style yogurt", "heaping_tablespoon", "Greek-style yogurt"],
  ])("stores %s in a %s", (line, unitId, description) => {
    const parsed = parseIngredientLine(line, storedMap);

    expect(parsed?.unit).toBe(unitId);
    expect(parsed?.name).toBe(description);
  });
});

describe("foldUnitWord", () => {
  it("drops the trailing dots and folds the case, except T and t", () => {
    expect(foldUnitWord(" Tbsp.. ")).toBe("tbsp");
    expect(foldUnitWord("fl.  oz.")).toBe("fl. oz");
    expect(foldUnitWord("T.")).toBe("T");
    expect(foldUnitWord("...")).toBe("");
  });
});

describe("Unit Localization", () => {
  describe("normalizeUnit - input => canonical ID", () => {
    it("normalizes German 'EL' to canonical 'tablespoon'", () => {
      expect(normalizeUnit("EL", unitsConfig)).toBe("tablespoon");
    });

    it("normalizes German 'TL' to canonical 'teaspoon'", () => {
      expect(normalizeUnit("TL", unitsConfig)).toBe("teaspoon");
    });

    it("normalizes Dutch 'el' to canonical 'tablespoon'", () => {
      expect(normalizeUnit("el", unitsConfig)).toBe("tablespoon");
    });

    it("normalizes alternate 'gr' to canonical 'gram'", () => {
      expect(normalizeUnit("gr", unitsConfig)).toBe("gram");
    });

    it("normalizes English 'tbsp' to canonical 'tablespoon'", () => {
      expect(normalizeUnit("tbsp", unitsConfig)).toBe("tablespoon");
    });

    it("returns canonical ID unchanged", () => {
      expect(normalizeUnit("gram", unitsConfig)).toBe("gram");
      expect(normalizeUnit("tablespoon", unitsConfig)).toBe("tablespoon");
    });

    it("returns unknown units as-is", () => {
      expect(normalizeUnit("unknownUnit", unitsConfig)).toBe("unknownUnit");
    });

    it("handles empty string", () => {
      expect(normalizeUnit("", unitsConfig)).toBe("");
    });
  });

  describe("formatUnit - canonical ID => localized display", () => {
    describe("German locale (de)", () => {
      it("formats 'gram' as 'g'", () => {
        expect(formatUnit("gram", "de", unitsConfig)).toBe("g");
      });

      it("formats 'tablespoon' as 'EL'", () => {
        expect(formatUnit("tablespoon", "de", unitsConfig)).toBe("EL");
      });

      it("formats 'teaspoon' as 'TL'", () => {
        expect(formatUnit("teaspoon", "de", unitsConfig)).toBe("TL");
      });
    });

    describe("English locale (en)", () => {
      it("formats 'gram' as 'g'", () => {
        expect(formatUnit("gram", "en", unitsConfig)).toBe("g");
      });

      it("formats 'tablespoon' as 'tbsp'", () => {
        expect(formatUnit("tablespoon", "en", unitsConfig)).toBe("tbsp");
      });
    });

    describe("Dutch locale (nl)", () => {
      it("formats 'tablespoon' as 'el'", () => {
        expect(formatUnit("tablespoon", "nl", unitsConfig)).toBe("el");
      });

      it("formats 'teaspoon' as 'tl'", () => {
        expect(formatUnit("teaspoon", "nl", unitsConfig)).toBe("tl");
      });
    });

    describe("Locale variants", () => {
      it("normalizes de-formal to de", () => {
        expect(formatUnit("tablespoon", "de-formal", unitsConfig)).toBe("EL");
      });

      it("normalizes de-informal to de", () => {
        expect(formatUnit("tablespoon", "de-informal", unitsConfig)).toBe("EL");
      });
    });

    describe("Fallback behavior", () => {
      it("falls back to English for unknown locale", () => {
        // Spanish stood here until it became a language the vocabulary knows
        // (#504); the fallback is for languages Norish is not translated into.
        expect(formatUnit("tablespoon", "ja", unitsConfig)).toBe("tbsp");
      });

      it("returns unitId for unknown units", () => {
        expect(formatUnit("unknownUnit", "de", unitsConfig)).toBe("unknownUnit");
      });
    });

    describe("Quantity-based form selection", () => {
      it("uses plural when quantity is greater than 1", () => {
        expect(formatUnit("gram", "en", unitsConfig, 2)).toBe("grams");
        expect(formatUnit("tablespoon", "en", unitsConfig, 2)).toBe("tablespoons");
      });

      it("writes the unit of exactly one out too, and keeps the short form below it", () => {
        expect(formatUnit("gram", "en", unitsConfig, 1)).toBe("gram");
        expect(formatUnit("heaping_tablespoon", "nl", unitsConfig, 1)).toBe("ruime eetlepel");
        expect(formatUnit("cup", "en", unitsConfig, 1)).toBe("cup");
        expect(formatUnit("gram", "en", unitsConfig, 0.5)).toBe("g");
      });

      it("writes one in the language its other amounts are in, or short where that has no word", () => {
        expect(formatUnit("gram", "de", unitsConfig, 1)).toBe("g");
        expect(formatUnit("gram", "pt-BR", unitsConfig, 1)).toBe("grama");
        expect(formatUnit("gram", "ja", unitsConfig, 1)).toBe("gram");
        // An administrator's map from before units had a singular.
        const { singular: _singular, ...gram } = unitsConfig.gram!;

        expect(formatUnit("gram", "en", { gram }, 1)).toBe("g");
      });

      it("uses short/singular when quantity is missing", () => {
        expect(formatUnit("gram", "en", unitsConfig, null)).toBe("g");
        expect(formatUnit("gram", "en", unitsConfig)).toBe("g");
      });
    });
  });

  describe("the languages the vocabulary used to be missing (#504)", () => {
    // A Spanish shopping list read "500 grams" because the unit had no Spanish
    // form and formatUnit falls back to English. Per-unit coverage is asserted
    // in shared-server; these hold the shape of a few, in both directions.
    it.each([
      ["es", "gramos"],
      ["pt-BR", "gramas"],
      ["ru", "граммы"],
      ["pl", "gramy"],
      ["bg", "грама"],
      ["fr", "grammes"],
    ])("names a unit in %s rather than falling back to English", (locale, expected) => {
      expect(formatUnit("gram", locale, unitsConfig, 500)).toBe(expected);
    });

    it("still falls back to English for a language it has no forms for", () => {
      expect(formatUnit("gram", "ja", unitsConfig, 500)).toBe("grams");
    });

    it.each([
      ["2 litros de leche", "liter", "de leche"],
      ["1 cucharada de aceite", "tablespoon", "de aceite"],
      ["3 colheres de sopa de azeite", "tablespoon", "de azeite"],
      ["2 столовые ложки масла", "tablespoon", "масла"],
      ["2 łyżki oliwy", "tablespoon", "oliwy"],
      ["3 brins de thym", "sprig", "de thym"],
    ])("reads %s as a unit written in that language", (line, unitId, description) => {
      const parsed = parseIngredientLine(line, unitsConfig);

      expect(parsed?.unit).toBe(unitId);
      expect(parsed?.name).toBe(description);
    });

    it("spells a unit out for one and for more", () => {
      expect(formatUnit("liter", "es", unitsConfig, 1)).toBe("litro");
      expect(formatUnit("liter", "es", unitsConfig, 2)).toBe("litros");
    });
  });

  describe("Swedish units", () => {
    it("uses Swedish abbreviations and plural forms", () => {
      expect(formatUnit("teaspoon", "sv", unitsConfig)).toBe("tsk");
      expect(formatUnit("teaspoon", "sv", unitsConfig, 1)).toBe("tesked");
      expect(formatUnit("tablespoon", "sv", unitsConfig, 2)).toBe("matskedar");
      expect(formatUnit("gram", "sv", unitsConfig, 500)).toBe("gram");
    });

    it.each([
      ["2 tsk salt", 2, "teaspoon", "salt"],
      ["2 matskedar olja", 2, "tablespoon", "olja"],
      ["2 dl mjöl", 2, "deciliter", "mjöl"],
      ["3 klyftor vitlök", 3, "clove", "vitlök"],
    ])("parses %s", (line, quantity, unitId, description) => {
      const parsed = parseIngredientLine(line, unitsConfig);

      expect(parsed?.amount).toBe(quantity);
      expect(parsed?.unit).toBe(unitId);
      expect(parsed?.name).toBe(description);
    });
  });

  describe("flattenForLibrary - prepare config for parser", () => {
    it("flattens locale-aware config to simple format", () => {
      const flattened = flattenForLibrary(unitsConfig);

      expect(flattened.gram).toEqual({
        short: "g",
        plural: "grams", // Different from short - parser needs both forms
        alternates: expect.arrayContaining(["gr", "grammen"]),
      });
    });

    it("provides both short and plural forms for parser", () => {
      const flattened = flattenForLibrary(unitsConfig);

      // Parser needs BOTH forms to recognize "2 tbsp" AND "2 tablespoons"
      expect(flattened.tablespoon.short).toBe("tbsp");
      expect(flattened.tablespoon.plural).toBe("tablespoons");
    });

    it("preserves alternates array", () => {
      const flattened = flattenForLibrary(unitsConfig);

      expect(Array.isArray(flattened.gram.alternates)).toBe(true);
    });
  });

  describe("formatUnit abbreviated", () => {
    const units = defaultUnits as UnitsMap;

    it("keeps an abbreviation at any amount", () => {
      expect(formatUnit("gram", "en", units, 500, "abbreviated")).toBe("g");
      expect(formatUnit("milliliter", "en", units, 250, "abbreviated")).toBe("ml");
      expect(formatUnit("tablespoon", "en", units, 2, "abbreviated")).toBe("tbsp");
      expect(formatUnit("heaping_tablespoon", "en", units, 2, "abbreviated")).toBe("heaping tbsp");
      expect(formatUnit("tablespoon", "nl", units, 2, "abbreviated")).toBe("el");
    });

    it("writes one as it writes other amounts", () => {
      expect(formatUnit("liter", "en", units, 1, "abbreviated")).toBe("l");
      expect(formatUnit("piece", "pl", units, 1, "abbreviated")).toBe("szt.");
    });

    it("still pluralises a unit whose short form is a word", () => {
      expect(formatUnit("cup", "en", units, 2, "abbreviated")).toBe("cups");
      expect(formatUnit("leaf", "en", units, 3, "abbreviated")).toBe("leaves");
      expect(formatUnit("clove", "nl", units, 3, "abbreviated")).toBe("tenen");
    });

    it("writes units out by default", () => {
      expect(formatUnit("gram", "en", units, 500)).toBe("grams");
    });

    it("abbreviates milligram in Arabic", () => {
      expect(formatUnit("milligram", "ar", units, 500, "abbreviated")).toBe("مغ");
    });
  });

  describe("milligram forms across languages", () => {
    it.each([
      "mgs",
      "milligrammen",
      "밀리그람",
      "мг.",
      "миллиграммов",
      "miligramów",
      "міліграмів",
      "مغ",
      "ملليغرامات",
      "ملليجرام",
      "مجم",
    ])("reads 500 %s salt as milligram", (form) => {
      const parsed = parseIngredientLine(`500 ${form} salt`, unitsConfig);

      expect(parsed?.amount).toBe(500);
      expect(parsed?.unit).toBe("milligram");
      expect(parsed?.name).toBe("salt");
    });
  });
});

describe("createUnitFormatter", () => {
  const { formatAmountUnit, formatUnitOnly } = createUnitFormatter({
    locale: "en",
    units: unitsConfig,
  });

  it("joins an amount to a short unit and spaces it from a longer one", () => {
    const abbreviated = createUnitFormatter({
      locale: "en",
      units: unitsConfig,
      unitStyle: "abbreviated",
    });

    expect(abbreviated.formatAmountUnit(500, "gram")).toBe("500g");
    expect(abbreviated.formatAmountUnit(1.25, "tablespoon")).toBe("1.3 tbsp");
    expect(formatAmountUnit(500, "gram")).toBe("500 grams");
  });

  it("writes one liter beside two as two are written", () => {
    expect(formatAmountUnit(1, "liter")).toBe("1 liter");
    expect(formatAmountUnit(2, "liter")).toBe("2 liters");
    expect(formatAmountUnit(1, "kilogram")).toBe("1 kilogram");
  });

  it("keeps the space before a short unit when spaced", () => {
    const abbreviated = createUnitFormatter({
      locale: "en",
      units: unitsConfig,
      unitStyle: "abbreviated",
    });

    expect(abbreviated.formatSpacedAmountUnit(500, "gram")).toBe("500 g");
    expect(abbreviated.formatSpacedAmountUnit(3, null)).toBe("3\u00D7");
    expect(abbreviated.formatSpacedAmountUnit(null, "gram")).toBe("g");
  });

  it("reads a unitless amount as a count, and shows a unit with no amount alone", () => {
    expect(formatAmountUnit(3, null)).toBe("3\u00D7");
    expect(formatAmountUnit(0, null)).toBe("0\u00D7");
    expect(formatAmountUnit(null, null)).toBe("");
    expect(formatAmountUnit(null, "cup")).toBe("cup");
  });

  it("never writes an amount that is not zero as 0", () => {
    expect(formatAmountUnit(0.001, "kilogram")).toBe("0.001kg");
    expect(formatAmountUnit(0.025, "kilogram")).toBe("0.025kg");
    expect(formatAmountUnit(0.04, null)).toBe("0.04\u00D7");
    expect(formatAmountUnit(0.05, "kilogram")).toBe("0.1kg");
    expect(formatAmountUnit(-123.4, "gram")).toBe("-123.4g");
  });

  it("formats a unit alone, in the reader's style", () => {
    expect(formatUnitOnly(null)).toBe("");
    expect(formatUnitOnly("tablespoon", 2)).toBe("tablespoons");
    expect(
      createUnitFormatter({
        locale: "en",
        units: unitsConfig,
        unitStyle: "abbreviated",
      }).formatUnitOnly("tablespoon", 2)
    ).toBe("tbsp");
  });
});
