import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import type { FoundFood, PantryFood } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import { sameListedFood } from "@norish/shared/lib/pantry";
import { foodKey } from "@norish/shared/lib/spelling-keys";

/** A food a tile offers: a kept name the server has not resolved, or the Ingredient. */
type OfferedFood =
  | string
  | { ingredientId: string; name: string; localeNames?: LocaleNames; ancestorIds?: string[] };

/** A kept entry as a food to add; one the server has not resolved yet goes by its name. */
function keptFood({
  ingredientId,
  name,
  localeNames,
  ancestorIds,
}: PantryIngredientDto): OfferedFood {
  return ingredientId ? { ingredientId, name, localeNames, ancestorIds } : name;
}

/** A food on offer as a tile draws it, in both apps. */
export interface PantryOffer {
  key: string;
  kind: "suggestion" | "kept" | "match" | "typed";
  food: OfferedFood;
  /** The Ingredient whose icon it shows; null for a kept name the server has not resolved. */
  ingredientId: string | null;
  /** A catalogue match's own icon, where it has one. */
  icon: string | null;
  name: string;
  /** The tile's second line. */
  detail: string;
  /** What its entry step says under the name. */
  stepDetail?: string;
}

/** The words an offer is written in: `say` writes a message under `groceries.pantry`, and `stock`
 * a kept food's second line, as the Pantry card words it. */
export interface PantryOfferWords {
  locale: string;
  say: (
    message: "inRecipes" | "fromCatalogue" | "fromYourRecipes" | "asTyped",
    values?: { count: number }
  ) => string;
  stock?: (food: PantryFood) => string;
}

/** The tiles' foods: suggestions from the household's recipes, then the kept foods of a typed
 * name (their second line the Pantry card's `stock`), then the catalogue's matches, and last the
 * `typed` food itself where no tile above has its name. */
export function pantryOffers(
  {
    suggestions = [],
    known = [],
    matches = [],
    typed,
  }: {
    suggestions?: readonly PantrySuggestionDto[];
    known?: readonly PantryFood[];
    matches?: readonly (FoundFood & { icon?: string | null })[];
    typed?: { name: string; rules: SpellingRules };
  },
  { locale, say, stock = () => "" }: PantryOfferWords
): PantryOffer[] {
  const offers = listedOffers({ suggestions, known, matches }, { locale, say, stock });

  if (!typed) return offers;
  const key = foodKey(typed.name, typed.rules);
  // The rule the "to add" list finds a food's row by, so a tile and its row agree.
  const named = offers.some((offer) => sameListedFood(typed.name, offer.food, typed.rules));

  if (key === "" || named) return offers;

  return [
    ...offers,
    {
      key: `typed:${key}`,
      kind: "typed",
      food: typed.name,
      ingredientId: null,
      icon: null,
      name: typed.name,
      detail: say("asTyped"),
    },
  ];
}

function listedOffers(
  {
    suggestions,
    known,
    matches,
  }: {
    suggestions: readonly PantrySuggestionDto[];
    known: readonly PantryFood[];
    matches: readonly (FoundFood & { icon?: string | null })[];
  },
  { locale, say, stock }: Required<PantryOfferWords>
): PantryOffer[] {
  return [
    ...suggestions.map(({ ingredientId, name, localeNames, recipeCount }): PantryOffer => ({
      key: `suggestion:${ingredientId}`,
      kind: "suggestion",
      food: { ingredientId, name, localeNames },
      ingredientId,
      icon: null,
      name: ingredientDisplayName({ name, localeNames }, locale),
      detail: say("inRecipes", { count: recipeCount }),
      stepDetail: say("fromYourRecipes"),
    })),
    ...known.map((food): PantryOffer => {
      const entry = food.entries[0]!;
      const held = stock(food);

      return {
        key: `kept:${food.key}`,
        kind: "kept",
        food: keptFood(entry),
        ingredientId: entry.ingredientId || null,
        icon: null,
        name: ingredientDisplayName(entry, locale),
        detail: held,
        stepDetail: held,
      };
    }),
    ...matches.map(({ id, name, localeNames, icon }): PantryOffer => ({
      key: `match:${id}`,
      kind: "match",
      food: { ingredientId: id, name, localeNames },
      ingredientId: id,
      icon: icon ?? null,
      name: ingredientDisplayName({ name, localeNames }, locale),
      detail: say("fromCatalogue"),
    })),
  ];
}
