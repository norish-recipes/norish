import { describe, expect, it } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import { foodsToBuy } from "@norish/shared/lib/line-foods";
import {
  groceriesOnTheList,
  groceryOnTheList,
  pantryIngredientFor,
  searchPantry,
  shownSuggestions,
  sortPantryIngredients,
  SUGGESTIONS_SHOWN,
  uncoveredSuggestions,
} from "@norish/shared/lib/pantry";

function item(
  name: string,
  normalizedName: string,
  ancestorIds: string[] = []
): PantryIngredientDto {
  return {
    id: `id-${normalizedName}`,
    userId: "u1",
    ingredientId: `i-${normalizedName}`,
    name,
    version: 1,
    ancestorIds,
    localeNames: {},
  };
}

const pantry = [
  item("Olive Oil", "olive oil"),
  item("Salt", "salt"),
  item("Crème fraîche", "creme fraiche"),
];

describe("pantryIngredientFor", () => {
  const text = (ingredientName: string | null) => ({ ingredientName });

  it("covers a line of the same Ingredient, whatever either is spelled", () => {
    expect(
      pantryIngredientFor(pantry, { ingredientId: "i-olive oil", ingredientName: "EVOO, cold" })
        ?.name
    ).toBe("Olive Oil");
  });

  it("covers a line for a food the Pantry Ingredient is a kind of, never the reverse", () => {
    const red = item("red onion", "red onion", ["i-onion", "i-allium"]);

    expect(pantryIngredientFor([red], { ingredientId: "i-onion" })?.name).toBe("red onion");
    expect(pantryIngredientFor([red], { ingredientId: "i-allium" })?.name).toBe("red onion");
    expect(
      pantryIngredientFor([item("onion", "onion", ["i-allium"])], { ingredientId: "i-red onion" })
    ).toBeNull();
  });

  it("never covers a line of another Ingredient, even one spelled alike", () => {
    expect(pantryIngredientFor(pantry, { ingredientId: "i-other", ingredientName: "salt" })).toBe(
      null
    );
  });

  it("covers a line by name while the Pantry Ingredient itself is not resolved yet", () => {
    // Added offline: the optimistic row knows its name and not its Ingredient.
    const offline = { ...item("Oat milk", "oat milk"), ingredientId: "" };

    expect(
      pantryIngredientFor([offline], { ingredientId: "i-oat", ingredientName: "Oat Milk" })
    ).toBe(offline);
  });

  it("matches a text nothing has resolved on its folded name", () => {
    expect(pantryIngredientFor(pantry, text("olive oil"))?.name).toBe("Olive Oil");
    expect(pantryIngredientFor(pantry, text("  OLIVE  OIL! "))?.name).toBe("Olive Oil");
    expect(pantryIngredientFor(pantry, text("creme fraîche"))?.name).toBe("Crème fraîche");
  });

  it("never matches a text on part of a name", () => {
    expect(pantryIngredientFor(pantry, text("extra virgin olive oil"))).toBeNull();
    expect(pantryIngredientFor(pantry, text("salted butter"))).toBeNull();
    expect(pantryIngredientFor(pantry, text("sea salt"))).toBeNull();
  });

  it("covers an or line where any of its foods is kept, and an and line food by food", () => {
    const butterOrOil = foodsToBuy([
      {
        id: "l1",
        ingredientId: "i-butter",
        ingredientName: "boter of olie",
        joined: "alternatives" as const,
        foods: [
          { ingredientId: "i-butter", name: "boter" },
          { ingredientId: "i-olive oil", name: "olie" },
        ],
      },
    ]);
    const saltAndPepper = foodsToBuy([
      {
        id: "l2",
        ingredientId: "i-salt",
        ingredientName: "zout en peper",
        joined: "together" as const,
        foods: [
          { ingredientId: "i-salt", name: "zout" },
          { ingredientId: "i-pepper", name: "peper" },
        ],
      },
    ]);

    expect(butterOrOil.map((line) => pantryIngredientFor(pantry, line)?.name)).toEqual([
      "Olive Oil",
    ]);
    expect(pantryIngredientFor([item("lard", "lard")], butterOrOil[0]!)).toBeNull();
    expect(saltAndPepper.map((line) => pantryIngredientFor(pantry, line)?.name ?? null)).toEqual([
      "Salt",
      null,
    ]);
  });

  it("is null for nothing at all", () => {
    expect(pantryIngredientFor(pantry, text(""))).toBeNull();
    expect(pantryIngredientFor(pantry, text("   "))).toBeNull();
    expect(pantryIngredientFor(pantry, text(null))).toBeNull();
    expect(pantryIngredientFor([], text("salt"))).toBeNull();
  });
});

describe("sortPantryIngredients", () => {
  it("orders by name regardless of case and leaves the input alone", () => {
    const input = [item("salt", "salt"), item("Flour", "flour"), item("eggs", "eggs")];
    const sorted = sortPantryIngredients(input, "en");

    expect(sorted.map((i) => i.name)).toEqual(["eggs", "Flour", "salt"]);
    expect(input.map((i) => i.name)).toEqual(["salt", "Flour", "eggs"]);
  });

  it("orders in the reader's alphabet, not the runtime's", () => {
    const input = [item("Zucchini", "zucchini"), item("Öl", "ol")];

    expect(sortPantryIngredients(input, "de").map((i) => i.name)).toEqual(["Öl", "Zucchini"]);
    expect(sortPantryIngredients(input, "sv").map((i) => i.name)).toEqual(["Zucchini", "Öl"]);
  });
});

describe("groceryOnTheList", () => {
  /** A grocery as the list holds it: its text, its food once resolved, and its tick. */
  function grocery(
    name: string,
    ingredientId: string | null,
    isDone = false
  ): { id: string; name: string; ingredientId: string | null; isDone: boolean } {
    return { id: `g-${name}`, name, ingredientId, isDone };
  }

  const onions = item("onions", "onion");

  it("finds the grocery of the same food still to buy, however it is spelled", () => {
    const line = grocery("onions, diced", "i-onion");

    expect(groceryOnTheList([grocery("milk", "i-milk"), line], onions)).toBe(line);
  });

  it("never counts a grocery already ticked off: ticking it was the restock", () => {
    expect(groceryOnTheList([grocery("onions", "i-onion", true)], onions)).toBeNull();
  });

  it("never counts a kind of the food, either way, unlike a recipe line", () => {
    const redOnions = item("red onions", "red onion", ["i-onion"]);

    // Red onions bought for one recipe restock nobody's onions...
    expect(groceryOnTheList([grocery("red onions", "i-red onion")], onions)).toBeNull();
    // ...and kept red onions are not on the list for an "onions" grocery,
    // though they would cover a recipe's onions.
    expect(groceryOnTheList([grocery("onions", "i-onion")], redOnions)).toBeNull();
    expect(pantryIngredientFor([redOnions], { ingredientId: "i-onion" })).toBe(redOnions);
  });

  it("matches a grocery nothing has resolved yet on its food key", () => {
    // Added offline, or a moment ago: the line knows its text and not its food.
    const typed = grocery("Onions, chopped", null);

    expect(groceryOnTheList([typed], onions)).toBe(typed);
    expect(groceryOnTheList([grocery("onion rings", null)], onions)).toBeNull();
  });

  it("matches an unresolved grocery on the food's name in any language", () => {
    const typed = grocery("uien", null);

    expect(groceryOnTheList([typed], { ...onions, localeNames: { nl: "ui" } })).toBe(typed);
  });
});

describe("groceriesOnTheList", () => {
  const onions = item("onions", "onion");
  const line = (name: string, ingredientId: string | null, isDone = false) => ({
    name,
    ingredientId,
    isDone,
  });

  it("returns every unchecked line of the same food, resolved or typed", () => {
    const resolved = line("olijfolie", "i-onion");
    const typed = line("Onions", null);

    expect(groceriesOnTheList([resolved, line("milk", "i-milk"), typed], onions)).toEqual([
      resolved,
      typed,
    ]);
  });

  it("returns a typed line with no food by its name, and nothing for a different name", () => {
    expect(groceriesOnTheList([line("onions, diced", null)], onions)).toHaveLength(1);
    expect(groceriesOnTheList([line("onion rings", null)], onions)).toEqual([]);
  });

  it("never returns a checked line", () => {
    expect(groceriesOnTheList([line("onions", "i-onion", true)], onions)).toEqual([]);
  });
});

describe("searchPantry", () => {
  const kept = [
    { ...item("Olive Oil", "olive oil"), localeNames: { nl: "Olijfolie" } },
    item("Salt", "salt"),
  ];

  it("keeps everything, in order, for no text", () => {
    expect(searchPantry(kept, "  ", "en").map((i) => i.name)).toEqual(["Olive Oil", "Salt"]);
  });

  it("matches a name contained in any language, folded", () => {
    expect(searchPantry(kept, "OLIJF", "en").map((i) => i.name)).toEqual(["Olive Oil"]);
    expect(searchPantry(kept, "alt", "en").map((i) => i.name)).toEqual(["Salt"]);
  });

  it("matches when every typed word is in one name, in any order", () => {
    expect(searchPantry(kept, "oil olive", "en").map((i) => i.name)).toEqual(["Olive Oil"]);
    expect(searchPantry(kept, " ol  OIL ", "en").map((i) => i.name)).toEqual(["Olive Oil"]);
    expect(searchPantry(kept, "olive salt", "en")).toEqual([]);
    expect(searchPantry(kept, "red oil", "en")).toEqual([]);
    expect(searchPantry(kept, "salt a", "en").map((i) => i.name)).toEqual(["Salt"]);
  });

  it("matches a text that names the food, and nothing else", () => {
    expect(searchPantry(kept, "salt to taste", "en").map((i) => i.name)).toEqual(["Salt"]);
    expect(searchPantry(kept, "pepper", "en")).toEqual([]);
  });
});

describe("shownSuggestions", () => {
  const offered = Array.from({ length: SUGGESTIONS_SHOWN + 2 }, (_, index) => index);

  it("shows the first few with Show more, then all", () => {
    expect(shownSuggestions(offered, false)).toEqual({
      shown: offered.slice(0, SUGGESTIONS_SHOWN),
      more: true,
    });
    expect(shownSuggestions(offered, true)).toEqual({ shown: offered, more: false });
  });

  it("offers no Show more when all fit", () => {
    expect(shownSuggestions([1, 2], false)).toEqual({ shown: [1, 2], more: false });
  });
});

describe("uncoveredSuggestions", () => {
  it("drops the foods the Pantry covers, by Ingredient or by name", () => {
    const kept = [item("Salt", "salt")];
    const suggested = [
      { ingredientId: "i-salt", name: "Salt" },
      { ingredientId: "i-rice", name: "Rice" },
    ];

    expect(uncoveredSuggestions(kept, suggested)).toEqual([
      { ingredientId: "i-rice", name: "Rice" },
    ]);
  });
});
