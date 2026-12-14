import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";

import { useGroceriesMutations } from "./use-groceries-mutations";

/** A kept food, as much of it as putting it on the list needs. */
type KeptFood = { name: string; localeNames?: LocaleNames } & Partial<
  Pick<PantryIngredientDto, "amount" | "unit" | "runOut">
>;

/** Running out of a kept food: one grocery named as the reader reads it, with the amount a run-out
 * food last had, no Store, optimistic, and sent after the Pantry write it may come of. */
export function usePutOnTheList(locale: string) {
  const { createGroceriesFromData } = useGroceriesMutations();

  const put = (food: KeptFood): void => {
    const name = ingredientDisplayName(food, locale);
    const { amount = null, unit = null } = food.runOut ? food : {};

    // A failed create says so itself, and puts the list back.
    createGroceriesFromData([{ name, amount, unit }], { afterPantry: true }).catch(() => undefined);
  };

  return { put };
}
