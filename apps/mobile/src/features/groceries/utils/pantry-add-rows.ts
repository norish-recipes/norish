import type { Edge } from "@/lib/card-edges";
import { edgeAt } from "@/lib/card-edges";

import type { PickedFood } from "@norish/shared-react/groceries";
import type { IngredientItem } from "@norish/shared-react/ingredients";
import type { PantrySuggestionDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { shownSuggestions } from "@norish/shared/lib/pantry";

/** A catalogue food a search found, or a suggested one with how many recipes use it. */
type Match = Pick<IngredientItem, "id" | "name" | "localeNames"> & { recipeCount?: number };

/** A row of the Add to pantry sheet, a food already kept or one to keep. */
export type PantryAddRow = {
  key: string;
  foodId: string | null;
  name: string;
  /** What its + keeps; null for a food already kept. */
  keeps: PickedFood | null;
  /** How many of the household's recipes use a suggested food; null for any other row. */
  recipeCount: number | null;
  /** The row's own and its + button's. */
  testIDs: { row: string; button: string };
  edge: Edge;
};

/** The sheet's rows: the kept foods the text names, then the catalogue foods found. */
function pantryAddRows(
  known: readonly PantryFood[],
  matches: readonly Match[],
  locale: string
): PantryAddRow[] {
  const count = known.length + matches.length;
  const kept = known.map(({ key, entries }, index) => ({
    key: `kept:${key}`,
    foodId: entries[0]!.ingredientId || null,
    name: ingredientDisplayName(entries[0]!, locale),
    keeps: null,
    recipeCount: null,
    testIDs: { row: `pantry-known-row-${index}`, button: `pantry-known-${index}` },
    edge: edgeAt(index, count),
  }));
  const found = matches.map((food, index) => ({
    key: `match:${food.id}`,
    foodId: food.id,
    name: ingredientDisplayName(food, locale),
    keeps: { ingredientId: food.id, name: food.name, localeNames: food.localeNames },
    recipeCount: food.recipeCount ?? null,
    testIDs: { row: `pantry-match-row-${food.id}`, button: `pantry-match-${food.id}` },
    edge: edgeAt(known.length + index, count),
  }));

  return [...kept, ...found];
}

/** What the sheet lists and what it typed and opened. */
type PantryAddInput = {
  /** Whether the field holds nothing. */
  blank: boolean;
  /** Whether the Pantry is read: until then nothing is suggested, as the field takes nothing. */
  isRead: boolean;
  /** The suggested foods the Pantry does not cover. */
  offered: readonly PantrySuggestionDto[];
  showAll: boolean;
  known: readonly PantryFood[];
  matches: readonly Match[];
};

/** The sheet's list: with the field blank "From your recipes" (the header shows and Show more
 * while some are hidden), otherwise the foods the text names and finds. */
export function pantryAddList(
  { blank, isRead, offered, showAll, known, matches }: PantryAddInput,
  locale: string
): { rows: PantryAddRow[]; fromYourRecipes: boolean; more: boolean } {
  if (!blank) {
    return {
      rows: pantryAddRows(known, matches, locale),
      fromYourRecipes: false,
      more: false,
    };
  }
  if (!isRead || offered.length === 0) return { rows: [], fromYourRecipes: false, more: false };

  const { shown, more } = shownSuggestions(offered, showAll);
  const suggested = shown.map((food) => ({
    id: food.ingredientId,
    name: food.name,
    localeNames: food.localeNames,
    recipeCount: food.recipeCount,
  }));

  return { rows: pantryAddRows([], suggested, locale), fromYourRecipes: true, more };
}
