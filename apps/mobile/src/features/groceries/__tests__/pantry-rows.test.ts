import { describe, expect, it } from "vitest";

import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import { pantryFoods, SUGGESTIONS_SHOWN } from "@norish/shared/lib/pantry";

import { pantryRows as rowsOf } from "../utils/pantry-rows";

const kept = (name: string): PantryIngredientDto => ({
  id: `p-${name}`,
  userId: "u",
  ingredientId: `i-${name}`,
  name,
  amount: null,
  unit: null,
  expiryDate: null,
  runOut: false,
  version: 1,
  ancestorIds: [],
  localeNames: {},
});
const suggestion = (name: string): PantrySuggestionDto => ({
  ingredientId: `s-${name}`,
  name,
  localeNames: {},
  recipeCount: 2,
});

const base = {
  items: [] as PantryIngredientDto[],
  kept: [] as PantryIngredientDto[],
  onTheList: [] as string[],
  offered: [] as PantrySuggestionDto[],
  typed: "",
  suggestionsOpen: true,
  showAll: false,
};
/** The rows of a state given as one flat object, two cards a row unless said otherwise. */
const pantryRows = ({
  items,
  kept,
  typed,
  suggestionsOpen,
  showAll,
  columns = 2,
  unfolded = false,
  onTheList,
  offered,
}: typeof base & { columns?: number; unfolded?: boolean }) =>
  rowsOf(
    {
      foods: pantryFoods(items, "en"),
      found: pantryFoods(kept, "en"),
      isOnTheList: (food) => food.entries.some((entry) => onTheList.includes(entry.id)),
      offered,
    },
    { typed, suggestionsOpen, showAll, columns, unfolded }
  );
/** The names on each row of cards. */
const cardRows = (rows: ReturnType<typeof pantryRows>) =>
  rows.flatMap((row) =>
    row.type === "foods" ? [row.foods.map(({ food }) => food.entries[0]!.name)] : []
  );
const types = (rows: ReturnType<typeof pantryRows>) => rows.map((row) => row.type);

const tiles = (rows: ReturnType<typeof pantryRows>) =>
  rows.flatMap((row) => (row.type === "tiles" ? row.foods : []));

describe("pantryRows", () => {
  it("says an empty Pantry is empty, and a search with no hit has no results", () => {
    expect(pantryRows(base)).toMatchObject([{ type: "note", text: "empty" }]);
    expect(pantryRows({ ...base, items: [kept("salt")], typed: "x" })).toMatchObject([
      { type: "note", text: "noMatch" },
    ]);
  });

  it("holds one card a food, in the Pantry's order, and marks the ones on the list", () => {
    const out = { ...kept("salt"), runOut: true };
    const late = { ...kept("eggs"), expiryDate: "2030-01-09" };
    const soon = { ...kept("eggs"), id: "p-eggs-2", expiryDate: "2030-01-02" };
    const items = [kept("apple"), late, out, soon];
    const rows = pantryRows({ ...base, items, kept: items, onTheList: [late.id] });

    expect(cardRows(rows)).toEqual([["salt", "eggs"], ["apple"]]);
    expect(
      rows.flatMap((row) => (row.type === "foods" ? row.foods.map((card) => card.onList) : []))
    ).toEqual([false, true, false]);
  });

  it("puts one card a row at large text, and two on each half of an unfolded Duo", () => {
    const items = ["a", "b", "c", "d", "e"].map(kept);

    expect(cardRows(pantryRows({ ...base, items, kept: items, columns: 1 }))).toHaveLength(5);
    expect(cardRows(pantryRows({ ...base, items, kept: items, unfolded: true }))).toEqual([
      ["a", "b", "c", "d"],
      ["e"],
    ]);
  });

  it("offers suggestions only for an empty field", () => {
    const offered = [suggestion("rice")];
    const searching = pantryRows({
      ...base,
      items: [kept("salt")],
      kept: [kept("salt")],
      offered,
      typed: "sa",
    });

    expect(types(searching)).toEqual(["foods"]);
    expect(
      types(pantryRows({ ...base, items: [kept("salt")], kept: [kept("salt")], offered }))
    ).toEqual(["foods", "suggestions", "tiles"]);
  });

  it("folds the suggestions, and shows a handful before Show more", () => {
    const offered = Array.from({ length: SUGGESTIONS_SHOWN + 2 }, (_, i) => suggestion(`f${i}`));

    expect(types(pantryRows({ ...base, offered, suggestionsOpen: false }))).toEqual([
      "note",
      "suggestions",
    ]);
    const rows = pantryRows({ ...base, offered });

    expect(tiles(rows)).toHaveLength(SUGGESTIONS_SHOWN);
    expect(types(rows).at(-1)).toBe("more");
    expect(tiles(pantryRows({ ...base, offered, showAll: true }))).toHaveLength(
      SUGGESTIONS_SHOWN + 2
    );
  });

  it.each([
    [2, false, [3, 3]],
    [1, false, [1, 1, 1, 1, 1, 1]],
    [2, true, [6]],
  ])("lays the tiles out for %i cards a row, unfolded: %s", (columns, unfolded, perRow) => {
    const offered = Array.from({ length: SUGGESTIONS_SHOWN }, (_, i) => suggestion(`f${i}`));
    const rows = pantryRows({ ...base, offered, columns, unfolded });

    expect(rows.flatMap((row) => (row.type === "tiles" ? [row.foods.length] : []))).toEqual(perRow);
  });
});

describe("a row's foodId", () => {
  it("is the food it shows the icon of, and null for rows naming no food", () => {
    const rows = pantryRows({
      ...base,
      items: [kept("salt")],
      kept: [kept("salt")],
      offered: [suggestion("kale")],
    });

    expect(rows.map((row) => [row.type, row.foodId])).toEqual([
      ["foods", "i-salt"],
      ["suggestions", null],
      ["tiles", "s-kale"],
    ]);
  });

  it("names the suggestion's food and none for the more row", () => {
    const offered = Array.from({ length: SUGGESTIONS_SHOWN + 1 }, (_, i) => suggestion(`f${i}`));
    const rows = pantryRows({ ...base, items: [kept("a")], kept: [kept("a")], offered });

    expect(rows.find((row) => row.type === "tiles")?.foodId).toBe("s-f0");
    expect(rows.at(-1)).toMatchObject({ type: "more", foodId: null });
  });
});
