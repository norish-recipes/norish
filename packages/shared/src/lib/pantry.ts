import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { foldName, nameWords } from "@norish/shared/lib/fold-name";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import {
  BASE_SPELLING_RULES,
  foodKey,
  notedParts,
  sameFood,
} from "@norish/shared/lib/spelling-keys";

/**
 * The Pantry Ingredient that covers a line, or null where the household has
 * none. The one rule for "is this in the pantry", asked by the add-to-groceries
 * panel and by the Pantry panel's own duplicate check alike (ADR-0037): a line
 * the resolver has seen is covered by a Pantry Ingredient of the same
 * Ingredient, whatever either is spelled — "onions" covers "onions, diced" —
 * or of a food it is a kind of: "red onion" covers "onion", never the reverse.
 * A text nothing has resolved yet (typed or edited on this screen, or added
 * to the Pantry offline) is matched on the keys the resolver's first two
 * rungs use (`sameFood`, with the units map and the ingredient words)
 * against the Ingredient's name or its name in a language, so "onions,
 * diced", "salt to taste" and "uien" are covered offline as they will be
 * once synced, and on nothing looser: "salt" never covers "salted butter",
 * because Norish never guesses from words. A line of alternatives (`foodsToBuy`)
 * is covered by any of its foods.
 */
export function pantryIngredientFor(
  items: readonly PantryIngredientDto[],
  line: {
    ingredientId?: string | null;
    ingredientName?: string | null;
    alternativeIds?: readonly string[];
  },
  rules: SpellingRules = BASE_SPELLING_RULES
): PantryIngredientDto | null {
  const ids = line.ingredientId ? [line.ingredientId, ...(line.alternativeIds ?? [])] : [];

  return (
    items.find((item) =>
      // A Pantry Ingredient added offline has no Ingredient until it syncs,
      // and meanwhile is matched on its name like any unresolved text.
      ids.length > 0 && item.ingredientId
        ? ids.some((id) => item.ingredientId === id || item.ancestorIds.includes(id))
        : textNamesFood(line.ingredientName, item, rules)
    ) ?? null
  );
}

/** Whether `text` names `food` by spelling alone, the rule `pantryIngredientFor` uses for text:
 * any of the food's names, plurals counted, read up to a note. */
export function textNamesFood(
  text: string | null | undefined,
  food: { name: string; localeNames?: LocaleNames },
  rules: SpellingRules = BASE_SPELLING_RULES
): boolean {
  const key = foodKey(text, rules);
  // Read up to a note as the resolver does ("olie om te bakken" is olie); only the resolver knows
  // whether the words after it name a food ("kip met rijst"), which syncing settles.
  const noted = notedParts(key, rules)?.head;

  return (
    key !== "" &&
    [food.name, ...Object.values(food.localeNames ?? {})].some(
      (name) => sameFood(name, text, rules) || (noted !== undefined && sameFood(name, noted, rules))
    )
  );
}

/**
 * The grocery that puts a kept food _on the list_, or null where none does:
 * a grocery of the same Ingredient still to buy, however it got there
 * (typed, added from a recipe, or put there from the Pantry). Asked by the
 * Pantry page, the Ingredient panel and the add-to-groceries panel alike.
 *
 * It deliberately differs from `pantryIngredientFor` (ADR-0036): only the
 * same food counts, never a kind of it, because red onions bought for one
 * recipe restock nobody's onions; and a ticked grocery
 * never counts, because ticking it off was the restock. A grocery nothing
 * has resolved yet (added offline, or a moment ago), or a kept food added
 * offline, is matched on its food key against the food's name or its name in
 * a language, the fallback coverage uses, and on nothing looser.
 */
export function groceryOnTheList<
  G extends { name?: string | null; ingredientId?: string | null; isDone: boolean },
>(
  groceries: readonly G[],
  item: Pick<PantryIngredientDto, "ingredientId" | "name"> & { localeNames?: LocaleNames },
  rules: SpellingRules = BASE_SPELLING_RULES
): G | null {
  return groceriesOnTheList(groceries, item, rules)[0] ?? null;
}

/** Every grocery `groceryOnTheList` counts, not just the first, so the mark and Remove agree. */
export function groceriesOnTheList<
  G extends { name?: string | null; ingredientId?: string | null; isDone: boolean },
>(
  groceries: readonly G[],
  item: Pick<PantryIngredientDto, "ingredientId" | "name"> & { localeNames?: LocaleNames },
  rules: SpellingRules = BASE_SPELLING_RULES
): G[] {
  const names = [item.name, ...Object.values(item.localeNames ?? {})];

  return groceries.filter((grocery) => {
    if (grocery.isDone) return false;
    if (grocery.ingredientId && item.ingredientId) {
      return grocery.ingredientId === item.ingredientId;
    }

    return (
      foodKey(grocery.name, rules) !== "" &&
      names.some((name) => sameFood(name, grocery.name, rules))
    );
  });
}

/**
 * The Pantry as a person reads it: by the name they see, in their own
 * language and alphabet. The locale is the reader's, not the runtime's — "ö"
 * files with "o" in German and after "z" in Swedish, and a server and a
 * browser must not disagree about it.
 */
export function sortPantryIngredients<
  T extends Pick<PantryIngredientDto, "name"> & { localeNames?: LocaleNames },
>(items: readonly T[], locale: string): T[] {
  return [...items].sort((a, b) =>
    ingredientDisplayName(a, locale).localeCompare(ingredientDisplayName(b, locale), locale, {
      sensitivity: "base",
    })
  );
}

/** Whether a kept food goes by a name, in any language, containing every one of the folded words. */
function hasNameContaining(item: PantryIngredientDto, words: readonly string[]): boolean {
  return [item.name, ...Object.values(item.localeNames)].some((name) => {
    const folded = foldName(name);

    return words.every((word) => folded.includes(word));
  });
}

/** The kept foods with a name, in any language, holding every word of the text, or that the text
 * names as a food, in the reader's order; no text keeps them all. */
export function searchPantry(
  items: readonly PantryIngredientDto[],
  text: string,
  locale: string,
  rules: SpellingRules = BASE_SPELLING_RULES
): PantryIngredientDto[] {
  const words = nameWords(text);

  return sortPantryIngredients(items, locale).filter(
    (item) =>
      words.length === 0 ||
      hasNameContaining(item, words) ||
      pantryIngredientFor([item], { ingredientName: text }, rules) !== null
  );
}

/** How many suggested foods show before Show more. */
export const SUGGESTIONS_SHOWN = 6;

/** The suggested foods shown: the first `SUGGESTIONS_SHOWN` until Show more, and whether it shows. */
export function shownSuggestions<T>(
  offered: readonly T[],
  showAll: boolean
): { shown: T[]; more: boolean } {
  const more = !showAll && offered.length > SUGGESTIONS_SHOWN;

  return { shown: more ? offered.slice(0, SUGGESTIONS_SHOWN) : [...offered], more };
}

/** The suggested foods the Pantry does not cover, by the rule the server used to suggest them. */
export function uncoveredSuggestions<T extends { ingredientId: string; name: string }>(
  items: readonly PantryIngredientDto[],
  suggestions: readonly T[],
  rules: SpellingRules = BASE_SPELLING_RULES
): T[] {
  return suggestions.filter(
    (food) =>
      pantryIngredientFor(
        items,
        { ingredientId: food.ingredientId, ingredientName: food.name },
        rules
      ) === null
  );
}
