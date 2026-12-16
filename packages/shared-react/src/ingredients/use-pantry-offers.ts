import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import { readTypedFoods } from "@norish/shared/lib/pantry";

import type { PantryOfferWords } from "./pantry-offers";
import { useSpellingRules } from "../config";
import { pantryOffers } from "./pantry-offers";
import { usePantryCatalogue } from "./use-pantry-catalogue";

/** The tiles under the Pantry's field: with a text typed, its kept foods and the catalogue's
 * matches (`matches` too, which Add reads a typed text among); blank, the `suggestions`. With
 * `asTyped`, a text that is one food ends them with a tile of its own once the search for that text is done. */
export function usePantryOffers(
  field: { draft: string; typed: string; known: readonly PantryFood[] },
  items: readonly PantryIngredientDto[],
  words: PantryOfferWords,
  {
    suggestions = [],
    asTyped = false,
  }: { suggestions?: readonly PantrySuggestionDto[]; asTyped?: boolean } = {}
) {
  const rules = useSpellingRules();
  const { matches, searching, loading } = usePantryCatalogue(
    field.typed,
    words.locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const blank = field.draft.trim() === "";
  const { foods } = readTypedFoods(field.typed, items, rules);
  const [only] = foods;
  // Not while the matches shown are an earlier text's, which may still name it.
  const one = asTyped && !searching && foods.length === 1 && !namesNoFood(only) ? only : undefined;

  return {
    offers: pantryOffers(
      blank
        ? { suggestions }
        : { known: field.known, matches, ...(one && { typed: { name: one, rules } }) },
      words
    ),
    matches,
    loading,
  };
}
