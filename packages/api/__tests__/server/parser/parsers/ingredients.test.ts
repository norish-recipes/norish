/**
 * Ingredient Parser Tests (TDD)
 *
 * Tests for parsing ingredients from JSON-LD recipe data.
 */

// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { UnitsMap } from "@norish/config/zod/server-config";
import { parseIngredients } from "@norish/api/parser/parsers/ingredients";
import defaultUnits from "@norish/config/units.default.json";
import { GOLDEN_LINES } from "@norish/shared/__tests__/lib/golden-lines";

describe("parseIngredients", () => {
  const emptyUnits = {};

  it.each(GOLDEN_LINES)("stores what the shared parse returns: $text", ({ text, line }) => {
    const [stored] = parseIngredients(
      { recipeIngredient: [text] },
      defaultUnits as UnitsMap
    ).ingredients;

    expect(stored).toMatchObject({
      ingredientName: line.name,
      amount: line.amount,
      unit: line.unit,
    });
  });

  describe("the page's language", () => {
    const amount = (json: Record<string, unknown>) =>
      parseIngredients(json, defaultUnits as UnitsMap).ingredients[0]?.amount;

    it("reads the lines in the page's inLanguage where they vote for none", () => {
      expect(amount({ recipeIngredient: ["1.000 g Mehl"], inLanguage: "de-DE" })).toBe(1000);
      expect(amount({ recipeIngredient: ["1.000 g Mehl"], inLanguage: "en" })).toBe(1);
      expect(amount({ recipeIngredient: ["1.000 g Mehl"], inLanguage: "zh-CN" })).toBe(1);
      expect(amount({ recipeIngredient: ["1.000 g Mehl"] })).toBe(1);
    });

    it("follows the lines' vote over the page's language", () => {
      const recipeIngredient = ["1.000 g Mehl", "2 EL Öl", "1 Prise Salz", "1 Bund Petersilie"];

      expect(amount({ recipeIngredient, inLanguage: "en" })).toBe(1000);
    });
  });

  describe("headings written into the source's list", () => {
    const names = (recipeIngredient: string[]) =>
      parseIngredients({ recipeIngredient }, emptyUnits).ingredients.map((i) => i.ingredientName);

    it("reads them as headings", () => {
      expect(
        names(["For the sauce:", "FOR THE PASTRY", "DIPPING SAUCE:", "To garnish:", "# Topping:"])
      ).toEqual([
        "# For the sauce",
        "# FOR THE PASTRY",
        "# DIPPING SAUCE",
        "# To garnish",
        "# Topping",
      ]);
    });

    it("tidies how the source wrote them", () => {
      expect(names(["## SAUCE", "Pour la pâte :"])).toEqual(["# SAUCE", "# Pour la pâte"]);
    });

    it("leaves lines that name a food alone", () => {
      const lines = [
        "For serving: vegan vanilla ice cream",
        "For frying, oil",
        "Forest mushrooms",
        "Salt",
      ];

      expect(names(lines)).toEqual(lines);
    });
  });

  describe("basic parsing", () => {
    it("parses recipeIngredient array", () => {
      const json = {
        recipeIngredient: ["2 cups flour", "1 cup sugar"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients).toHaveLength(2);
      expect(result.ingredients[0].amount).toBe(2);
      expect(result.ingredients[0].ingredientName).toBe("flour");
      expect(result.ingredients[1].amount).toBe(1);
    });

    it("handles empty recipeIngredient", () => {
      const json = {
        recipeIngredient: [],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients).toHaveLength(0);
    });

    it("falls back to ingredients field", () => {
      const json = {
        ingredients: ["1 tablespoon oil"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients).toHaveLength(1);
    });

    it("reads an object entry by its text, else its name, and drops any other entry", () => {
      const json = {
        recipeIngredient: [
          { "@type": "HowToSupply", name: "2 el sojasaus" },
          { text: "1 komkommer" },
          "5 bosuitjes",
          { "@type": "HowToSupply" },
          { name: { value: "zout" } },
          42,
        ],
      };

      const units = {
        tablespoon: {
          short: [{ locale: "nl", name: "el" }],
          plural: [{ locale: "nl", name: "el" }],
          alternates: ["el"],
        },
      };

      const result = parseIngredients(json, units);

      expect(
        result.ingredients.map(({ ingredientName, amount, unit }) => [ingredientName, amount, unit])
      ).toEqual([
        ["sojasaus", 2, "tablespoon"],
        ["komkommer", 1, null],
        ["bosuitjes", 5, null],
      ]);
    });
  });

  describe("grammatically correct unit forms", () => {
    it("returns plural unit when quantity > 1", () => {
      const json = {
        recipeIngredient: ["2 cups flour"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients[0].unit).toBe("cups");
    });

    it("returns singular unit when quantity = 1", () => {
      const json = {
        recipeIngredient: ["1 cup flour"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients[0].unit).toBe("cup");
    });

    it("returns singular unit when quantity < 1", () => {
      const json = {
        recipeIngredient: ["0.5 cup milk"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients[0].unit).toBe("cup");
    });

    it("returns plural for grams when quantity > 1", () => {
      const json = {
        recipeIngredient: ["450 grams flour"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients[0].unit).toBe("grams");
    });

    it("normalizes custom units to canonical ID", () => {
      const customUnits = {
        stuk: {
          short: [{ locale: "nl", name: "st" }],
          plural: [{ locale: "nl", name: "stuks" }],
          alternates: ["stuk"],
        },
      };
      const json = {
        recipeIngredient: ["2 stuk appel"],
      };

      const result = parseIngredients(json, customUnits);

      // After normalization, should return canonical ID "stuk"
      expect(result.ingredients[0].unit).toBe("stuk");
    });

    it("returns singular for custom units when quantity = 1", () => {
      const customUnits = {
        stuk: {
          short: [{ locale: "nl", name: "st" }],
          plural: [{ locale: "nl", name: "stuks" }],
          alternates: ["stuk"],
        },
      };
      const json = {
        recipeIngredient: ["1 stuk appel"],
      };

      const result = parseIngredients(json, customUnits);

      expect(result.ingredients[0].unit).toBe("stuk");
    });
  });

  describe("measurement system detection", () => {
    it("detects metric system for grams", () => {
      const json = {
        recipeIngredient: ["500 grams flour", "200 ml water"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.systemUsed).toBe("metric");
    });

    it("detects US system for cups", () => {
      const json = {
        recipeIngredient: ["2 cups flour", "1 tablespoon oil"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.systemUsed).toBe("us");
    });

    it("does not infer US units from spoon measurements alone", () => {
      const json = {
        recipeIngredient: ["2 tablespoons olive oil", "1 teaspoon salt"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.systemUsed).toBe("metric");
    });
  });

  describe("unit normalization to canonical IDs", () => {
    it("normalizes Dutch 'scheut' to canonical 'splash'", () => {
      const unitsConfig = {
        splash: {
          short: [
            { locale: "en", name: "splash" },
            { locale: "nl", name: "scheut" },
          ],
          plural: [
            { locale: "en", name: "splashes" },
            { locale: "nl", name: "scheuten" },
          ],
          alternates: ["scheut", "scheuten", "scheutje", "scheutjes", "splash", "splashes"],
        },
      };

      const json = {
        recipeIngredient: ["1 scheut olie"],
      };

      const result = parseIngredients(json, unitsConfig);

      expect(result.ingredients[0].unit).toBe("splash");
      expect(result.ingredients[0].ingredientName).toBe("olie");
    });

    it("gives no unit when the parser recognises none", () => {
      const json = {
        recipeIngredient: ["1 unknown-unit flour"],
      };

      const result = parseIngredients(json, emptyUnits);

      expect(result.ingredients[0].unit).toBeNull();
    });
  });
});
