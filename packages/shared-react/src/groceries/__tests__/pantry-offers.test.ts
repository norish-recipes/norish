import { describe, expect, it } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";

import { pantryOffers } from "../pantry-offers";

const entry = (over: Partial<PantryIngredientDto>): PantryIngredientDto => ({
  id: "e",
  userId: "u",
  ingredientId: "i-egg",
  name: "Eggs",
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
  ...over,
});
const words = {
  locale: "nl",
  say: (message: string, values?: { count: number }) =>
    [message, values?.count].filter((part) => part !== undefined).join(" "),
  stock: () => "6×",
};

describe("pantryOffers", () => {
  it("offers a suggestion with its recipe count, the step saying where it came from", () => {
    const [offer] = pantryOffers(
      {
        suggestions: [
          { ingredientId: "i-milk", name: "Milk", localeNames: { nl: "Melk" }, recipeCount: 4 },
        ],
      },
      words
    );

    expect(offer).toEqual({
      key: "suggestion:i-milk",
      kind: "suggestion",
      food: { ingredientId: "i-milk", name: "Milk", localeNames: { nl: "Melk" } },
      ingredientId: "i-milk",
      icon: null,
      name: "Melk",
      detail: "inRecipes 4",
      stepDetail: "fromYourRecipes",
    });
  });

  it("puts kept foods, by their stock, before the catalogue's matches", () => {
    const offers = pantryOffers(
      {
        known: [
          { key: "k-egg", entries: [entry({})] },
          { key: "k-tahini", entries: [entry({ ingredientId: "", name: "tahini" })] },
        ],
        matches: [{ id: "i-oil", name: "Oil", localeNames: {}, icon: "/oil.svg" }],
      },
      words
    );

    expect(
      offers.map(({ kind, food, detail, stepDetail, icon }) => [
        kind,
        food,
        detail,
        stepDetail,
        icon,
      ])
    ).toEqual([
      [
        "kept",
        { ingredientId: "i-egg", name: "Eggs", localeNames: {}, ancestorIds: [] },
        "6×",
        "6×",
        null,
      ],
      ["kept", "tahini", "6×", "6×", null],
      [
        "match",
        { ingredientId: "i-oil", name: "Oil", localeNames: {} },
        "fromCatalogue",
        undefined,
        "/oil.svg",
      ],
    ]);
    expect(offers[1]!.ingredientId).toBeNull();
  });
});
