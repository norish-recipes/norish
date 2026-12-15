import type { PantrySuggestionDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { shownSuggestions } from "@norish/shared/lib/pantry";

/** How many tiles lie side by side: three, one once the text is too large for three. */
export const tileColumns = (large: boolean) => (large ? 1 : 3);

export type PantryCardFood = { food: PantryFood; onList: boolean };

/** A row; `foodId` is an Ingredient whose icon it shows, null for rows that name no food. */
export type PantryRow = { key: string; foodId: string | null } & (
  | { type: "foods"; foods: PantryCardFood[]; columns: number }
  | { type: "note"; text: "empty" | "noMatch" }
  | { type: "suggestions"; open: boolean }
  | { type: "tiles"; foods: readonly PantrySuggestionDto[]; columns: number }
  | { type: "more" }
);

/** The foods the Pantry's lists are made of. */
type PantryFoods = {
  /** Everything the household keeps, in the Pantry's order. */
  foods: readonly PantryFood[];
  /** What the field narrows it to. */
  found: readonly PantryFood[];
  isOnTheList: (food: PantryFood) => boolean;
  offered: readonly PantrySuggestionDto[];
};

/** What the reader has typed and opened, and how the window holds the cards: `columns` cards side
 * by side, on each half of an unfolded Duo. */
type PantryView = {
  typed: string;
  suggestionsOpen: boolean;
  showAll: boolean;
  columns: number;
  unfolded: boolean;
};

/** The Pantry's rows, flat so one virtualised list holds them: rows of food cards (or why there
 * are none), and while the field is empty "From your recipes". */
export function pantryRows(
  { foods, found, isOnTheList, offered }: PantryFoods,
  { typed, suggestionsOpen, showAll, columns, unfolded }: PantryView
): PantryRow[] {
  const rows: PantryRow[] = [];
  const perRow = unfolded ? columns * 2 : columns;

  if (foods.length === 0) rows.push({ key: "note", foodId: null, type: "note", text: "empty" });
  else if (found.length === 0)
    rows.push({ key: "note", foodId: null, type: "note", text: "noMatch" });
  else {
    for (let start = 0; start < found.length; start += perRow) {
      const cards = found.slice(start, start + perRow).map((food) => ({
        food,
        onList: isOnTheList(food),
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

      // One card a row is text too large for three tiles.
      const across = tileColumns(columns === 1);
      const perTileRow = unfolded ? across * 2 : across;

      for (let start = 0; start < shown.length; start += perTileRow) {
        const tiles = shown.slice(start, start + perTileRow);

        rows.push({
          key: `tiles:${tiles[0]!.ingredientId}`,
          foodId: tiles[0]!.ingredientId,
          type: "tiles",
          foods: tiles,
          columns: across,
        });
      }
      if (more) rows.push({ key: "more", foodId: null, type: "more" });
    }
  }

  return rows;
}
