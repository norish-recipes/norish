import { describe, expect, it } from "vitest";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryFoldEntry } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { PantryIngredientAddSchema } from "@norish/shared/contracts/zod/pantry";
import { foodsToBuy } from "@norish/shared/lib/line-foods";
import {
  expiringEntryFor,
  foldPantryAdd,
  foldPantryEntries,
  foldPantrySave,
  groceriesOnTheList,
  isHoldablePantryAmount,
  isPantryEntryExpired,
  joinedByAnd,
  keptIngredientFor,
  lastUsedUp,
  mayBeSeveralFoods,
  opensPantryFood,
  PANTRY_AMOUNT_MIN,
  pantryEntriesFor,
  pantryExpiryState,
  pantryFoods,
  pantryIngredientFor,
  readTypedFoods,
  roundPantryAmount,
  searchPantry,
  shownSuggestions,
  sortPantryIngredients,
  SUGGESTIONS_SHOWN,
  textNamesFood,
  uncoveredSuggestions,
} from "@norish/shared/lib/pantry";
import {
  BASE_SPELLING_RULES,
  DEFAULT_INGREDIENT_WORDS,
  foodKey,
  notedParts,
  sameFood,
  spellingRules,
} from "@norish/shared/lib/spelling-keys";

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
    amount: null,
    unit: null,
    expiryDate: null,
    runOut: false,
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

  it("keeps unavailable foods but only shops around stock good today", () => {
    const expired = { ...item("Salt", "salt"), expiryDate: "2026-12-12" };
    const empty = { ...item("Oil", "oil"), runOut: true };
    const fresh = { ...expired, expiryDate: "2026-12-13" };
    const line = { ingredientId: "i-oil", alternativeIds: ["i-salt"] };

    expect(keptIngredientFor([expired], line)).toBe(expired);
    expect(keptIngredientFor([empty], line)).toBe(empty);
    expect(uncoveredSuggestions([expired, empty], [expired, empty])).toEqual([]);
    expect(pantryIngredientFor("2026-12-13", [expired, empty], line)).toBeNull();
    expect(pantryIngredientFor("2026-12-13", [expired, fresh], line)).toBe(fresh);
    expect(pantryIngredientFor("2026-12-14", [fresh], line)).toBeNull();
  });

  it("covers a line of the same Ingredient, whatever either is spelled", () => {
    expect(
      pantryIngredientFor("2026-12-13", pantry, {
        ingredientId: "i-olive oil",
        ingredientName: "EVOO, cold",
      })?.name
    ).toBe("Olive Oil");
  });

  it("covers a line for a food the Pantry Ingredient is a kind of, never the reverse", () => {
    const red = item("red onion", "red onion", ["i-onion", "i-allium"]);

    expect(pantryIngredientFor("2026-12-13", [red], { ingredientId: "i-onion" })?.name).toBe(
      "red onion"
    );
    expect(pantryIngredientFor("2026-12-13", [red], { ingredientId: "i-allium" })?.name).toBe(
      "red onion"
    );
    expect(
      pantryIngredientFor("2026-12-13", [item("onion", "onion", ["i-allium"])], {
        ingredientId: "i-red onion",
      })
    ).toBeNull();
  });

  it("never covers a line of another Ingredient, even one spelled alike", () => {
    expect(
      pantryIngredientFor("2026-12-13", pantry, { ingredientId: "i-other", ingredientName: "salt" })
    ).toBe(null);
  });

  it("covers a line by name while the Pantry Ingredient itself is not resolved yet", () => {
    // Added offline: the optimistic row knows its name and not its Ingredient.
    const offline = { ...item("Oat milk", "oat milk"), ingredientId: "" };

    expect(
      pantryIngredientFor("2026-12-13", [offline], {
        ingredientId: "i-oat",
        ingredientName: "Oat Milk",
      })
    ).toBe(offline);
  });

  it("matches a text nothing has resolved on its folded name", () => {
    expect(pantryIngredientFor("2026-12-13", pantry, text("olive oil"))?.name).toBe("Olive Oil");
    expect(pantryIngredientFor("2026-12-13", pantry, text("  OLIVE  OIL! "))?.name).toBe(
      "Olive Oil"
    );
    expect(pantryIngredientFor("2026-12-13", pantry, text("creme fraîche"))?.name).toBe(
      "Crème fraîche"
    );
  });

  it("never matches a text on part of a name", () => {
    expect(pantryIngredientFor("2026-12-13", pantry, text("extra virgin olive oil"))).toBeNull();
    expect(pantryIngredientFor("2026-12-13", pantry, text("salted butter"))).toBeNull();
    expect(pantryIngredientFor("2026-12-13", pantry, text("sea salt"))).toBeNull();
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

    expect(
      butterOrOil.map((line) => pantryIngredientFor("2026-12-13", pantry, line)?.name)
    ).toEqual(["Olive Oil"]);
    expect(pantryIngredientFor("2026-12-13", [item("lard", "lard")], butterOrOil[0]!)).toBeNull();
    expect(
      saltAndPepper.map((line) => pantryIngredientFor("2026-12-13", pantry, line)?.name ?? null)
    ).toEqual(["Salt", null]);
  });

  it("is null for nothing at all", () => {
    expect(pantryIngredientFor("2026-12-13", pantry, text(""))).toBeNull();
    expect(pantryIngredientFor("2026-12-13", pantry, text("   "))).toBeNull();
    expect(pantryIngredientFor("2026-12-13", pantry, text(null))).toBeNull();
    expect(pantryIngredientFor("2026-12-13", [], text("salt"))).toBeNull();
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

/** A grocery as the list holds it: its text, its food once resolved, and its tick. */
function grocery(
  name: string,
  ingredientId: string | null,
  isDone = false
): { id: string; name: string; ingredientId: string | null; isDone: boolean } {
  return { id: `g-${name}`, name, ingredientId, isDone };
}

const onions = item("onions", "onion");

describe("groceriesOnTheList", () => {
  it("returns every unchecked line of the same food, resolved or typed", () => {
    const resolved = grocery("olijfolie", "i-onion");
    const typed = grocery("Onions", null);

    expect(groceriesOnTheList([resolved, grocery("milk", "i-milk"), typed], onions)).toEqual([
      resolved,
      typed,
    ]);
  });

  it("returns a typed line with no food by its name, and nothing for a different name", () => {
    expect(groceriesOnTheList([grocery("onions, diced", null)], onions)).toHaveLength(1);
    expect(groceriesOnTheList([grocery("onion rings", null)], onions)).toEqual([]);
  });

  it("never returns a checked line", () => {
    expect(groceriesOnTheList([grocery("onions", "i-onion", true)], onions)).toEqual([]);
  });

  it("never counts a kind of the food, either way, unlike a recipe line", () => {
    const redOnions = item("red onions", "red onion", ["i-onion"]);

    // Red onions bought for one recipe restock nobody's onions...
    expect(groceriesOnTheList([grocery("red onions", "i-red onion")], onions)).toEqual([]);
    // ...and kept red onions are not on the list for an "onions" grocery,
    // though they would cover a recipe's onions.
    expect(groceriesOnTheList([grocery("onions", "i-onion")], redOnions)).toEqual([]);
    expect(pantryIngredientFor("2026-12-13", [redOnions], { ingredientId: "i-onion" })).toBe(
      redOnions
    );
  });

  it("matches a grocery nothing has resolved yet on its food key", () => {
    // Added offline, or a moment ago: the line knows its text and not its food.
    const typed = grocery("Onions, chopped", null);

    expect(groceriesOnTheList([typed], onions)).toEqual([typed]);
    expect(groceriesOnTheList([grocery("onion rings", null)], onions)).toEqual([]);
  });

  it("matches an unresolved grocery on the food's name in any language", () => {
    const typed = grocery("uien", null);

    expect(groceriesOnTheList([typed], { ...onions, localeNames: { nl: "ui" } })).toEqual([typed]);
  });
});

describe("matching by name with its keys held", () => {
  const names = [
    ...["onions", "Onion, diced", "ui", "uien", "red onions", "onion rings", "olie", "", "!!!"],
    ...["olie om te bakken", "avocado's", "avocado", "kip met rijst", "kip", "½ onion", "cebolla"],
  ];
  const foods = names.map((name, at) => ({
    ...item(name, at % 3 === 0 ? "" : `food ${at}`),
    ingredientId: at % 3 === 0 ? "" : `i-${at}`,
    localeNames: at % 2 === 0 ? { nl: "uien", es: "cebollas" } : { nl: name },
  }));
  const list = names.flatMap((name, at) => [
    grocery(name, null),
    grocery(name, `i-${at}`, at % 5 === 0),
  ]);
  // Reads every key again: only `foodKey` itself is held.
  const readAgain = (text: string | null | undefined, rules?: SpellingRules) =>
    foodKey(text, rules);
  const same = (a: string, b: string, rules: SpellingRules) => sameFood(a, b, rules, readAgain);
  const plain = spellingRules({}, { en: DEFAULT_INGREDIENT_WORDS.en });

  it.each([
    ["the shipped rules", BASE_SPELLING_RULES],
    ["another household's", plain],
  ])("answers as reading them again does, by %s", (_, rules) => {
    for (const food of foods) {
      const called = [food.name, ...Object.values(food.localeNames)];

      expect(groceriesOnTheList(list, food, rules)).toEqual(
        list.filter(
          (own) =>
            !own.isDone &&
            (own.ingredientId && food.ingredientId
              ? own.ingredientId === food.ingredientId
              : foodKey(own.name, rules) !== "" &&
                called.some((name) => same(name, own.name, rules)))
        )
      );
      for (const text of names) {
        const key = foodKey(text, rules);
        const head = notedParts(key, rules)?.head;

        expect(textNamesFood(text, food, rules), `${text} is ${food.name}`).toBe(
          key !== "" &&
            called.some(
              (name) => same(name, text, rules) || (head !== undefined && same(name, head, rules))
            )
        );
      }
    }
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

function entry(id: string, overrides: Partial<Omit<PantryFoldEntry, "id">> = {}): PantryFoldEntry {
  return {
    id,
    amount: null,
    unit: null,
    expiryDate: null,
    runOut: false,
    ...overrides,
  };
}

const TODAY = "2026-12-13";

describe("isPantryEntryExpired", () => {
  it("marks dated entries expired from the day after their expiry date", () => {
    expect(isPantryEntryExpired({ expiryDate: "2026-12-12", runOut: false }, TODAY)).toBe(true);
    expect(isPantryEntryExpired({ expiryDate: "2026-12-13", runOut: false }, TODAY)).toBe(false);
    expect(isPantryEntryExpired({ expiryDate: "2026-12-14", runOut: false }, TODAY)).toBe(false);
    expect(isPantryEntryExpired({ expiryDate: null, runOut: false }, TODAY)).toBe(false);
    expect(isPantryEntryExpired({ expiryDate: "2026-12-12", runOut: true }, TODAY)).toBe(false);
  });
});

describe("foldPantryAdd", () => {
  it("inserts a new entry when the food has none", () => {
    expect(
      foldPantryAdd([], { id: "e1", amount: 2, unit: null, expiryDate: "2026-12-18" }, TODAY)
    ).toEqual({
      action: "insert",
      entryId: "e1",
      fields: { amount: 2, unit: null, expiryDate: "2026-12-18", runOut: false },
      deleteIds: [],
    });
  });

  it("leaves an unexpired food untouched on a plain add", () => {
    const plain = entry("plain");
    const dated = entry("dated", { amount: 2, unit: "loaf", expiryDate: "2026-12-18" });
    const expiresToday = entry("today", { amount: 1, unit: "loaf", expiryDate: TODAY });

    expect(
      foldPantryAdd([plain], { id: "new", amount: null, unit: null, expiryDate: null }, TODAY)
    ).toEqual({ action: "noop", entryId: "plain" });
    expect(
      foldPantryAdd([dated], { id: "new", amount: null, unit: null, expiryDate: null }, TODAY)
    ).toEqual({ action: "noop", entryId: "dated" });
    expect(
      foldPantryAdd(
        [expiresToday],
        { id: "new", amount: null, unit: null, expiryDate: null },
        TODAY
      )
    ).toEqual({ action: "noop", entryId: "today" });
    expect(
      foldPantryAdd([dated], { id: "new", amount: null, unit: "loaf", expiryDate: null }, TODAY)
    ).toEqual({ action: "noop", entryId: "dated" });
  });

  it("inserts a plain entry when the only existing entry has expired", () => {
    const expired = entry("old", { amount: 2, unit: "loaf", expiryDate: "2026-12-10" });

    expect(
      foldPantryAdd([expired], { id: "new", amount: null, unit: null, expiryDate: null }, TODAY)
    ).toEqual({
      action: "insert",
      entryId: "new",
      fields: { amount: null, unit: null, expiryDate: null, runOut: false },
      deleteIds: [],
    });
  });

  it("folds same date and unit together, summing known amounts and letting a known amount win", () => {
    const plain = entry("plain");

    // "2 bread" on top of plain "bread" gives that entry the amount 2.
    expect(
      foldPantryAdd([plain], { id: "new", amount: 2, unit: null, expiryDate: null }, TODAY)
    ).toEqual({
      action: "update",
      entryId: "plain",
      fields: { amount: 2, unit: null, expiryDate: null, runOut: false },
      deleteIds: [],
    });

    const dated = entry("d1", { amount: 0.1, unit: "kg", expiryDate: "2026-12-18" });

    expect(
      foldPantryAdd(
        [dated],
        { id: "new", amount: 0.2, unit: "KG", expiryDate: "2026-12-18" },
        TODAY
      )
    ).toEqual({
      action: "update",
      entryId: "d1",
      fields: { amount: 0.3, unit: "kg", expiryDate: "2026-12-18", runOut: false },
      deleteIds: [],
    });

    // Known amount wins over unknown on a dated entry without bumping anything when already known.
    expect(
      foldPantryAdd(
        [dated],
        { id: "new", amount: null, unit: "kg", expiryDate: "2026-12-18" },
        TODAY
      )
    ).toEqual({ action: "noop", entryId: "d1" });
  });

  it("creates a separate entry when date or unit differs", () => {
    const dated = entry("d1", { amount: 2, unit: "loaf", expiryDate: "2026-12-18" });

    expect(
      foldPantryAdd([dated], { id: "d2", amount: 1, unit: "loaf", expiryDate: "2026-12-22" }, TODAY)
    ).toEqual({
      action: "insert",
      entryId: "d2",
      fields: { amount: 1, unit: "loaf", expiryDate: "2026-12-22", runOut: false },
      deleteIds: [],
    });

    expect(
      foldPantryAdd([dated], { id: "d3", amount: 500, unit: "g", expiryDate: "2026-12-18" }, TODAY)
    ).toEqual({
      action: "insert",
      entryId: "d3",
      fields: { amount: 500, unit: "g", expiryDate: "2026-12-18", runOut: false },
      deleteIds: [],
    });
  });

  it("restocks a run-out food under the new id, in the place of its run-out entry", () => {
    const out = entry("out", { amount: 2, unit: "L", expiryDate: null, runOut: true });

    expect(
      foldPantryAdd([out], { id: "new", amount: 1, unit: "L", expiryDate: "2026-12-20" }, TODAY)
    ).toEqual({
      action: "insert",
      entryId: "new",
      fields: { amount: 1, unit: "L", expiryDate: "2026-12-20", runOut: false },
      deleteIds: ["out"],
    });

    // A run-out staple can also be restocked with neither amount nor date.
    expect(
      foldPantryAdd([out], { id: "new", amount: null, unit: null, expiryDate: null }, TODAY)
    ).toEqual({
      action: "insert",
      entryId: "new",
      fields: { amount: null, unit: null, expiryDate: null, runOut: false },
      deleteIds: ["out"],
    });
  });
});

describe("foldPantryEntries", () => {
  it("sums matching slots and keeps distinct dates or units on both sides", () => {
    const target = [
      entry("t1", { amount: 2, unit: "loaf", expiryDate: "2026-12-18" }),
      entry("t2", { amount: null, unit: null, expiryDate: null }),
    ];
    const incoming = [
      entry("i1", { amount: 1, unit: "loaf", expiryDate: "2026-12-18" }),
      entry("i2", { amount: 3, unit: null, expiryDate: null }),
      entry("i3", { amount: 1, unit: "loaf", expiryDate: "2026-12-22" }),
    ];

    expect(foldPantryEntries(target, incoming)).toEqual({
      updated: [
        {
          id: "t1",
          source: "target",
          fields: { amount: 3, unit: "loaf", expiryDate: "2026-12-18", runOut: false },
        },
        {
          id: "t2",
          source: "target",
          fields: { amount: 3, unit: null, expiryDate: null, runOut: false },
        },
      ],
      distinctIncoming: [
        {
          id: "i3",
          fields: { amount: 1, unit: "loaf", expiryDate: "2026-12-22", runOut: false },
        },
      ],
      deleteTargetIds: [],
      deleteIncomingIds: ["i1", "i2"],
    });
  });

  it("lets active entries beat run-out entries on either side", () => {
    const active = [entry("a1", { amount: 1, unit: "L", expiryDate: "2026-12-20" })];
    const runOut = [entry("r1", { amount: 2, unit: "L", expiryDate: null, runOut: true })];

    // Target active, incoming run-out -> target wins.
    expect(foldPantryEntries(active, runOut)).toEqual({
      updated: [],
      distinctIncoming: [],
      deleteTargetIds: [],
      deleteIncomingIds: ["r1"],
    });

    // Target run-out, incoming active -> incoming wins.
    expect(foldPantryEntries(runOut, active)).toEqual({
      updated: [],
      distinctIncoming: [
        {
          id: "a1",
          fields: { amount: 1, unit: "L", expiryDate: "2026-12-20", runOut: false },
        },
      ],
      deleteTargetIds: ["r1"],
      deleteIncomingIds: [],
    });
  });

  it("keeps one run-out entry when both sides have run out, keeping target id and known amount", () => {
    const tOut = entry("t1", { amount: 1, unit: "L", runOut: true });
    const iOut = entry("i1", { amount: 2, unit: "L", runOut: true });
    const tUnknown = entry("t2", { amount: null, unit: null, runOut: true });

    expect(foldPantryEntries([tOut], [iOut])).toEqual({
      updated: [],
      distinctIncoming: [],
      deleteTargetIds: [],
      deleteIncomingIds: ["i1"],
    });

    expect(foldPantryEntries([tUnknown], [iOut])).toEqual({
      updated: [
        {
          id: "t2",
          source: "target",
          fields: { amount: 2, unit: "L", expiryDate: null, runOut: true },
        },
      ],
      distinctIncoming: [],
      deleteTargetIds: [],
      deleteIncomingIds: ["i1"],
    });

    expect(foldPantryEntries([], [iOut])).toEqual({
      updated: [],
      distinctIncoming: [
        { id: "i1", fields: { amount: 2, unit: "L", expiryDate: null, runOut: true } },
      ],
      deleteTargetIds: [],
      deleteIncomingIds: [],
    });
  });

  it("folds duplicate slots inside incoming when target is empty", () => {
    const incoming = [
      entry("i1", { amount: 1, unit: "g", expiryDate: "2026-12-20" }),
      entry("i2", { amount: 2, unit: "g", expiryDate: "2026-12-20" }),
    ];

    expect(foldPantryEntries([], incoming)).toEqual({
      updated: [
        {
          id: "i1",
          source: "incoming",
          fields: { amount: 3, unit: "g", expiryDate: "2026-12-20", runOut: false },
        },
      ],
      distinctIncoming: [],
      deleteTargetIds: [],
      deleteIncomingIds: ["i2"],
    });
  });
});

describe("a Pantry amount", () => {
  it("is held to three decimals, from the column's least", () => {
    expect(roundPantryAmount(1 / 3)).toBe(0.333);
    expect(PANTRY_AMOUNT_MIN).toBe(0.001);
    const add = (amount: number) =>
      PantryIngredientAddSchema.safeParse({ id: crypto.randomUUID(), name: "salt", amount })
        .success;

    expect(add(PANTRY_AMOUNT_MIN)).toBe(true);
    expect(add(PANTRY_AMOUNT_MIN / 2)).toBe(false);
  });
});

describe("joinedByAnd", () => {
  it("joins with a word of the reader's language, so no food at home is named by the whole", () => {
    expect(joinedByAnd(["brood", "melk 1,5%", "kaas"], "nl")).toBe("brood en melk 1,5% en kaas");
    expect(joinedByAnd(["Brot", "Milch"], "de-formal")).toBe("Brot und Milch");
    expect(joinedByAnd(["brød", "melk"], "no")).toBe("brød og melk");
    expect(joinedByAnd(["bread", "milk"], "xx")).toBe("bread and milk");
    expect(joinedByAnd(["bread"], "en")).toBe("bread");
    for (const locale of Object.keys(DEFAULT_INGREDIENT_WORDS)) {
      const joined = joinedByAnd(["coconut", "milk"], locale);

      expect(textNamesFood(joined, { name: "coconut milk" }), joined).toBe(false);
      expect(textNamesFood(joined, { name: "coconut" }), joined).toBe(false);
    }
  });
});

describe("the kept foods a typed text names", () => {
  const milk = { ...item("Milk", "milk"), localeNames: { nl: "Melk" } };
  const egg = item("Egg", "egg");
  const cafe = item("Café", "cafe");
  const onions = item("Onions", "onions");
  const named = (typed: string, ...kept: PantryIngredientDto[]) =>
    readTypedFoods(typed, kept, BASE_SPELLING_RULES).named.map(({ name }) => name);

  it.each([
    ["melk", milk],
    ["milk", milk],
    ["eggs", egg],
    ["onion", onions],
    ["cafe", cafe],
    ["ONIONS", onions],
    ["Onions,", onions],
    ["onions (diced)", onions],
  ])("is the food for %s: any language, plural, case, accent or note", (typed, food) => {
    expect(named(typed, food, item("Salt", "salt"))).toEqual([food.name]);
  });

  it.each(["onions, milk", "Onions, diced", "oat milk", ""])("is none for %j", (typed) => {
    expect(named(typed, onions, milk)).toEqual([]);
  });
});

describe("opensPantryFood", () => {
  it("opens a food, but no unsynced text that may name several", () => {
    const opens = (entry: PantryIngredientDto) =>
      opensPantryFood({ key: entry.id, entries: [entry] }, BASE_SPELLING_RULES);

    expect(opens(item("bread and milk", "bread and milk"))).toBe(true);
    expect(opens({ ...item("bread", "bread"), ingredientId: "" })).toBe(true);
    expect(opens({ ...item("bread and milk", "bread and milk"), ingredientId: "" })).toBe(false);
  });
});

describe("mayBeSeveralFoods", () => {
  const unsynced = (name: string) => ({ ...item(name, name), ingredientId: "", userId: "" });

  it.each([
    ["bread and milk", true],
    [joinedByAnd(["bread", "milk"], "nl"), true],
    [joinedByAnd(["salt or pepper", "bread"], "en"), true],
    ["olive oil", false],
    ["salt (fine and coarse)", false],
  ])("reads an unsynced %s as several: %s", (name, expected) => {
    expect(mayBeSeveralFoods(unsynced(name))).toBe(expected);
    // Resolved, it is the one food it was resolved to.
    expect(mayBeSeveralFoods(item(name, name))).toBe(false);
  });

  it("reads a list as it is shown, and a text by the administrator's words too", () => {
    const { en, ...others } = DEFAULT_INGREDIENT_WORDS;
    const rules = spellingRules(null, { ...others, en: { ...en!, together: ["with"] } });
    const list = unsynced(readTypedFoods("milk, pear", [], rules).entry.name);

    expect(list.name).toBe("milk and pear");
    expect(mayBeSeveralFoods(list, rules)).toBe(true);
    expect(opensPantryFood({ key: list.id, entries: [list] }, rules)).toBe(false);
    expect(mayBeSeveralFoods(unsynced("milk with pear"), rules)).toBe(true);
  });
});

describe("pantryExpiryState", () => {
  it.each([
    ["2026-12-13", "expired"],
    ["2026-12-14", "today"],
    ["2026-12-15", "tomorrow"],
    ["2026-12-20", "soon"],
    ["2026-12-21", "later"],
  ] as const)("reads %s on 14 December as %s", (date, state) => {
    expect(pantryExpiryState(date, "2026-12-14")).toBe(state);
  });
});

describe("pantryFoods", () => {
  const entry = (name: string, over: Partial<PantryIngredientDto> = {}) => ({
    ...item(name, name),
    ...over,
  });
  const listed = (items: PantryIngredientDto[]) =>
    pantryFoods(items, "en").map((food) => [
      food.entries[0]!.name,
      food.entries.map((each) => each.expiryDate),
    ]);

  it("lists run-out foods, then dated ones by their soonest date, then the rest A-Z", () => {
    expect(
      listed([
        entry("salt"),
        entry("milk", { id: "m1", expiryDate: "2026-12-18" }),
        entry("oil", { runOut: true }),
        entry("eggs"),
        entry("eggs", { id: "e2", expiryDate: "2026-12-24" }),
        entry("eggs", { id: "e3", expiryDate: "2026-12-11" }),
        entry("butter", { runOut: true }),
        entry("cumin"),
      ])
    ).toEqual([
      ["butter", [null]],
      ["oil", [null]],
      ["eggs", ["2026-12-11", "2026-12-24", null]],
      ["milk", ["2026-12-18"]],
      ["cumin", [null]],
      ["salt", [null]],
    ]);
  });

  it("puts an entry not resolved yet with the food it names", () => {
    const foods = pantryFoods(
      [entry("eggs"), entry("eggs", { id: "new", ingredientId: "", expiryDate: "2026-12-20" })],
      "en"
    );

    expect(foods).toHaveLength(1);
    expect(foods[0]).toMatchObject({ key: "i-eggs", entries: [{ id: "new" }, { id: "id-eggs" }] });
  });

  const unsynced = (id: string, name: string) => entry(name, { id, ingredientId: "" });

  it.each([
    ["in another language", entry("milk", { localeNames: { nl: "melk" } }), "melk"],
    ["with a note", entry("olie"), "olie om te bakken"],
    ["unsynced itself, with a note", unsynced("olie", "olie"), "olie om te bakken"],
  ])("is one food with a text naming it %s, whichever comes first", (_, held, name) => {
    const added = unsynced("new", name);

    for (const items of [
      [held, added],
      [added, held],
    ])
      expect(pantryFoods(items, "en").map(({ entries }) => entries)).toEqual([[held, added]]);
  });

  it.each([
    ["chicken", "chicken, diced", false],
    ["chicken, diced", "chicken, diced", true],
    ["onions, diced", "onions", true],
  ])(
    "reads an unsynced %s beside a kept %s by the field's rule: one food %s",
    (text, kept, one) => {
      const held = entry(kept);

      expect(pantryFoods([held, unsynced("new", text)], "en")).toHaveLength(one ? 1 : 2);
    }
  );

  it("holds an entry that may be several foods alone, so its food's first entry tells", () => {
    const several = unsynced("several", "coconut & milk");
    const others = [
      entry("coconut & milk", { id: "synced" }),
      entry("coconut milk"),
      unsynced("one", "coconut milk"),
      unsynced("again", "coconut & milk"),
      unsynced("part", "coconut"),
    ];
    const foods = [...others.keys()].flatMap((at) => [
      ...pantryFoods([...others.slice(at), several, ...others.slice(0, at)], "en"),
    ]);

    for (const { entries } of foods)
      if (entries.some((each) => mayBeSeveralFoods(each))) expect(entries).toHaveLength(1);
    expect(foods.filter(({ entries }) => entries.includes(several))).toHaveLength(others.length);
  });

  it("keeps a text that may name several foods apart, with no entry joining it", () => {
    const listedIds = (...items: PantryIngredientDto[]) =>
      pantryFoods(items, "en").map(({ entries }) => entries.map(({ id }) => id));

    expect(
      listedIds(entry("coconut milk", { id: "held" }), unsynced("text", "coconut & milk"))
    ).toEqual([["text"], ["held"]]);
    expect(listedIds(unsynced("text", "coconut & milk"), unsynced("one", "coconut milk"))).toEqual([
      ["text"],
      ["one"],
    ]);
  });
});

describe("pantryEntriesFor", () => {
  const eggs = item("eggs", "eggs");

  it("gives the entries at home that cover a line, soonest first", () => {
    const items = [
      { ...eggs, id: "plain" },
      { ...eggs, id: "old", expiryDate: "2026-12-13" },
      { ...eggs, id: "soon", expiryDate: "2026-12-15" },
      item("salt", "salt"),
    ];

    expect(
      pantryEntriesFor("2026-12-14", items, { ingredientId: "i-eggs" }).map((each) => each.id)
    ).toEqual(["soon", "plain"]);
  });
});

describe("expiringEntryFor", () => {
  const food = (name: string) => ({ ingredientId: `i-${name}`, name });
  const held = (name: string, expiryDate: string | null, kindOf: string[] = []) => ({
    ...item(name, name, kindOf),
    expiryDate,
  });
  const items = [
    held("red onion", "2026-12-16", ["i-onion"]),
    held("butter", "2026-12-15"),
    held("flour", "2026-12-21"),
    held("plum", "2026-12-13"),
    held("salt", null),
  ];
  const reason = (...lines: Parameters<typeof expiringEntryFor>[2]) =>
    expiringEntryFor("2026-12-14", items, lines)?.name;

  it("names the kind or the alternative at home that expires soonest", () => {
    expect(reason({ joined: null, foods: [food("onion")] })).toBe("red onion");
    expect(
      reason({ joined: null, foods: [food("onion")] }, { joined: null, foods: [food("butter")] })
    ).toBe("butter");
    expect(reason({ joined: "alternatives", foods: [food("oil"), food("butter")] })).toBe("butter");
  });

  it("names nothing of a line missing a food, or of one expired, undated or past the week", () => {
    expect(reason({ joined: "together", foods: [food("butter"), food("oil")] })).toBeUndefined();
    expect(reason({ joined: "together", foods: [food("butter"), food("salt")] })).toBe("butter");
    for (const name of ["flour", "plum", "salt"])
      expect(reason({ joined: null, foods: [food(name)] })).toBeUndefined();
  });
});

describe("foldPantrySave", () => {
  const MON = "2026-12-14";
  const TUE = "2026-12-15";
  const WED = "2026-12-16";
  type Save = Parameters<typeof foldPantrySave>[1];
  type Changes = Record<string, Omit<Save["entries"][number], "id" | "version">>;
  const at = (version: number, held: PantryFoldEntry) => ({ ...held, version });
  const eggs = [
    at(1, entry("mon", { amount: 2, expiryDate: MON })),
    at(4, entry("tue", { amount: 3, expiryDate: TUE })),
    at(1, entry("wed", { amount: 4, expiryDate: WED })),
  ];
  const changed = (held: typeof eggs, changes: Changes) =>
    held.flatMap(({ id, version }) => (changes[id] ? [{ id, version, ...changes[id] }] : []));
  const save = (held: typeof eggs, changes: Changes, more: Partial<Save> = {}) => ({
    id: held[0]!.id,
    entries: changed(held, changes),
    ...more,
  });
  /** The food as the save leaves it, the same whichever way round its changes are sent. */
  const left = (held: typeof eggs, sent: Save) => {
    const plans = [sent, { ...sent, entries: [...sent.entries].reverse() }].map((each) =>
      foldPantrySave(held, each, TODAY)!
    );

    expect(plans[1]).toEqual(plans[0]);
    const { updated, added, removedIds } = plans[0]!;

    return [
      ...held
        .filter(({ id }) => !removedIds.includes(id))
        .map(({ version: _, ...row }) => ({
          ...row,
          ...updated.find(({ id }) => id === row.id)?.fields,
        })),
      ...added.map(({ id, fields }) => ({ id, ...fields })),
    ]
      .map(({ id, amount, expiryDate, runOut }) => [id, amount, runOut ? "run out" : expiryDate])
      .sort((a, b) => String(a[2]).localeCompare(String(b[2])));
  };

  it.each<[string, Changes, unknown]>([
    [
      "a chain",
      { mon: { edit: { expiryDate: TUE } }, tue: { edit: { expiryDate: WED } } },
      [
        ["mon", 2, TUE],
        ["wed", 7, WED],
      ],
    ],
    [
      "two trading places, a third moved to a date long past",
      {
        mon: { edit: { expiryDate: TUE } },
        tue: { edit: { expiryDate: MON } },
        wed: { edit: { expiryDate: "2000-01-01" } },
      },
      [
        ["wed", 4, "2000-01-01"],
        ["tue", 3, MON],
        ["mon", 2, TUE],
      ],
    ],
    [
      "a circle",
      {
        mon: { edit: { expiryDate: TUE } },
        tue: { edit: { expiryDate: WED } },
        wed: { edit: { expiryDate: MON } },
      },
      [
        ["wed", 4, MON],
        ["mon", 2, TUE],
        ["tue", 3, WED],
      ],
    ],
    [
      "two into one place",
      { mon: { edit: { expiryDate: null } }, tue: { edit: { expiryDate: null } } },
      [
        ["wed", 4, WED],
        ["mon", 5, null],
      ],
    ],
    [
      "one into a place whose amount changes, another used up",
      { mon: { edit: { expiryDate: TUE } }, tue: { edit: { amount: 9 } }, wed: { used: true } },
      [["mon", 11, TUE]],
    ],
    [
      "one into an entry left alone",
      { mon: { edit: { expiryDate: TUE } } },
      [
        ["tue", 5, TUE],
        ["wed", 4, WED],
      ],
    ],
  ])("ends %s where the member put each entry", (_, changes, expected) => {
    expect(left(eggs, save(eggs, changes))).toEqual(expected);
  });

  it("leaves the last entry used as run out, with the amount the member gave it", () => {
    const all = { mon: { used: true }, tue: { used: true } };

    expect(left(eggs, save(eggs, { ...all, wed: { used: true } }))).toEqual([
      ["wed", 4, "run out"],
    ]);
    expect(left(eggs, save(eggs, { ...all, wed: { used: true, edit: { amount: 1 } } }))).toEqual([
      ["wed", 1, "run out"],
    ]);
  });

  it("restocks a run-out food under the restock's id, and beside an entry back already", () => {
    const out = [at(2, entry("out", { amount: 6, runOut: true }))];
    const restock = { id: "new", amount: 12, expiryDate: WED };

    expect(left(out, save(out, {}, { restock }))).toEqual([["new", 12, WED]]);
    expect(left(eggs, save(eggs, {}, { restock: { ...restock, expiryDate: null } }))).toEqual([
      ["mon", 2, MON],
      ["tue", 3, TUE],
      ["wed", 4, WED],
      ["new", 12, null],
    ]);
    expect(left(eggs, save(eggs, {}, { restock }))).toContainEqual(["wed", 16, WED]);
  });

  it("changes nothing for an edit to what an entry is", () => {
    expect(foldPantrySave(eggs, save(eggs, { mon: { edit: { amount: 2 } } }), TODAY)).toEqual({
      updated: [],
      added: [],
      removedIds: [],
    });
  });

  it("refuses the whole save where one entry changed or went since", () => {
    const sent = save(eggs, { mon: { edit: { amount: 9 } }, wed: { used: true } });

    expect(foldPantrySave(eggs, sent, TODAY)).not.toBeNull();
    for (const now of [
      eggs.map((each) => (each.id === "wed" ? at(2, each) : each)),
      eggs.filter(({ id }) => id !== "mon"),
      [],
    ])
      expect(foldPantrySave(now, sent, TODAY)).toBeNull();
  });

  it("takes an entry used up that has run out already as it is, and nothing more of it", () => {
    const out = [at(2, entry("mon", { amount: 2, runOut: true }))];
    const sent = (change: object, more: Partial<Save> = {}): Save => ({
      id: "mon",
      entries: [{ id: "mon", version: 1, ...change }],
      ...more,
    });

    expect(foldPantrySave(out, sent({ used: true }), TODAY)).toEqual({
      updated: [],
      added: [],
      removedIds: [],
    });
    const edited = { used: true, edit: { amount: 9 } };

    expect(foldPantrySave(out, sent(edited), TODAY)).toBeNull();
    expect(foldPantrySave(out, sent({ ...edited, version: 2 }), TODAY)).toBeNull();
    expect(foldPantrySave(out, sent({ edit: { amount: 9 }, version: 2 }), TODAY)).toBeNull();
    expect(foldPantrySave(out, sent({ used: true }, { remove: true }), TODAY)).toBeNull();
    expect(
      foldPantrySave(out, sent({ used: true, version: 2 }, { remove: true }), TODAY)
    ).toMatchObject({ removedIds: ["mon"] });
  });

  it("restocks under a new id, and refuses that of an entry the food has", () => {
    const out = [at(2, entry("out", { amount: 6, runOut: true }))];
    const restock = { amount: 12, expiryDate: WED };

    expect(
      foldPantrySave(out, save(out, {}, { restock: { id: "out", ...restock } }), TODAY)
    ).toBeNull();
    for (const changes of [{}, { mon: { used: true } }, { mon: { edit: { amount: 1 } } }])
      expect(
        foldPantrySave(eggs, save(eggs, changes, { restock: { id: "mon", ...restock } }), TODAY)
      ).toBeNull();
  });

  it("remembers one amount of entries used up together that tie on date", () => {
    const tied = [
      at(1, entry("b", { amount: 2, unit: "kilogram" })),
      at(1, entry("a", { amount: 5, unit: "gram" })),
      at(1, entry("d")),
      at(1, entry("c", { amount: 7, expiryDate: WED })),
    ];
    const used = {
      a: { used: true },
      b: { used: true },
      c: { used: true },
      d: { used: true },
    };

    for (const held of [tied, [...tied].reverse()]) {
      expect(left(held, save(held, used))).toEqual([["b", 2, "run out"]]);
      expect(lastUsedUp(held)).toMatchObject({ id: "b", amount: 2 });
    }
  });

  it("removes a food, its other changes with it, only as the member saw it", () => {
    const all = save(eggs, { mon: { edit: { amount: 9 } }, tue: {}, wed: { used: true } });
    const remove = { ...all, remove: true };

    expect(foldPantrySave(eggs, remove, TODAY)).toEqual({
      updated: [],
      added: [],
      removedIds: ["mon", "tue", "wed"],
    });
    expect(foldPantrySave([...eggs, at(1, entry("new"))], remove, TODAY)).toBeNull();
    // Entries gone may be folded into others, under this food or the one it was merged into.
    expect(foldPantrySave([], remove, TODAY)).toBeNull();
  });
});

describe("isHoldablePantryAmount", () => {
  it("holds nothing or an amount within the column", () => {
    expect([null, PANTRY_AMOUNT_MIN, 0, 1e9, Number.NaN].map(isHoldablePantryAmount)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
