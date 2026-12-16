import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import type { PantryFood } from "@norish/shared/lib/pantry";

import type { PantryOfferWords } from "./pantry-offers";
import { pantryOffers } from "./pantry-offers";
import { usePantryCatalogue } from "./use-pantry-catalogue";

/** The tiles under the Pantry's field: with a text typed, its kept foods and the catalogue's
 * matches (`matches` too, which Add reads a typed text among); blank, the `suggestions`. */
export function usePantryOffers(
  field: { draft: string; typed: string; known: readonly PantryFood[] },
  items: readonly PantryIngredientDto[],
  words: PantryOfferWords,
  suggestions: readonly PantrySuggestionDto[] = []
) {
  const { matches, loading } = usePantryCatalogue(
    field.typed,
    words.locale,
    new Set(items.map((item) => item.ingredientId))
  );
  const blank = field.draft.trim() === "";

  return {
    offers: pantryOffers(blank ? { suggestions } : { known: field.known, matches }, words),
    matches,
    loading,
  };
}
