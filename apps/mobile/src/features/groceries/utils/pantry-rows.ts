import type { Edge } from "@/lib/card-edges";
import { edgeAt } from "@/lib/card-edges";

import type { PantrySuggestionDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { shownSuggestions } from "@norish/shared/lib/pantry";

export type PantryCardFood = { food: PantryFood; onList: boolean };

/** A row; `foodId` is an Ingredient whose icon it shows, null for rows that name no food. */
export type PantryRow = { key: string; foodId: string | null } & (
  | { type: "foods"; foods: PantryCardFood[]; columns: number }
  | { type: "note"; text: "empty" | "noMatch" }
  | { type: "suggestions"; open: boolean }
  | { type: "suggestion"; food: PantrySuggestionDto; edge: Edge }
  | { type: "more" }
);

/** The foods the Pantry's lists are made of. */
export type PantryFoods = {
  /** Everything the household keeps, in the Pantry's order. */
  foods: readonly PantryFood[];
  /** What the field narrows it to. */
  kept: readonly PantryFood[];
  onTheList: readonly string[];
  offered: readonly PantrySuggestionDto[];
};

/** What the reader has typed and opened, and how the window holds the cards: `columns` cards side
 * by side, on each half of an unfolded Duo. */
export type PantryView = {
  typed: string;
  suggestionsOpen: boolean;
  showAll: boolean;
  columns: number;
  unfolded: boolean;
};

/** The Pantry's rows, flat so one virtualised list holds them: rows of food cards (or why there
 * are none), and while the field is empty "From your recipes". */
export function pantryRows(
  { foods, kept, onTheList, offered }: PantryFoods,
  { typed, suggestionsOpen, showAll, columns, unfolded }: PantryView
): PantryRow[] {
  const rows: PantryRow[] = [];
  const perRow = unfolded ? columns * 2 : columns;

  if (foods.length === 0) rows.push({ key: "note", foodId: null, type: "note", text: "empty" });
  else if (kept.length === 0)
    rows.push({ key: "note", foodId: null, type: "note", text: "noMatch" });
  else {
    for (let start = 0; start < kept.length; start += perRow) {
      const cards = kept.slice(start, start + perRow).map((food) => ({
        food,
        onList: food.entries.some((entry) => onTheList.includes(entry.id)),
      }));

      rows.push({
        key: `foods:${cards[0]!.food.key}`,
        foodId: cards.map(({ food }) => food.entries[0]!.ingredientId).find(Boolean) ?? null,
        type: "foods",
        foods: cards,
        columns,
      });
    }
  }

  if (typed === "" && offered.length > 0) {
    rows.push({ key: "suggestions", foodId: null, type: "suggestions", open: suggestionsOpen });
    if (suggestionsOpen) {
      const { shown, more } = shownSuggestions(offered, showAll);

      shown.forEach((food, index) =>
        rows.push({
          key: `suggestion:${food.ingredientId}`,
          foodId: food.ingredientId,
          type: "suggestion",
          food,
          edge: edgeAt(index, shown.length),
        })
      );
      if (more) rows.push({ key: "more", foodId: null, type: "more" });
    }
  }

  return rows;
}
