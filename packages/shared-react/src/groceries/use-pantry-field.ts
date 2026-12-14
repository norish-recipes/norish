import { useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { HeldFood, PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import {
  isInPantry,
  isPlainPantryAdd,
  PANTRY_AMOUNT_MAX,
  PANTRY_AMOUNT_MIN,
  pantryStock,
  readTypedFoods,
} from "@norish/shared/lib/pantry";
import { readPantryText } from "@norish/shared/lib/pantry-text";
import { foodKey } from "@norish/shared/lib/spelling-keys";

import type { PickedFood } from "./types";
import { useUnitsQuery } from "../config";
import { useToday } from "../reader/use-today";
import { usePantryMutations } from "./use-pantry-mutations";

/** The Pantry's one field: its text, the name in it (`typed`) and the stock, which follows the text
 * until set by hand. `keep` adds a food with that stock, `keepPlain` without; both empty all. */
export function usePantryField(
  items: readonly PantryIngredientDto[],
  locale: string,
  rules: SpellingRules
) {
  const { addPantryIngredient } = usePantryMutations();
  const { units } = useUnitsQuery();
  const today = useToday();
  const [draft, setDraft] = useState("");
  const [changed, setChanged] = useState<Partial<PantryStock>>({});
  const { name: typed, ...read } = readPantryText(draft, locale, units);
  const stock: PantryStock = { ...read, ...changed };
  const { amount, unit, expiryDate } = stock;
  const holdable = amount === null || (amount >= PANTRY_AMOUNT_MIN && amount <= PANTRY_AMOUNT_MAX);
  // A typed name the entry can't hold; a picked food sends its id, not its name.
  const fits = (food: string | PickedFood) =>
    typeof food !== "string" || food.trim().length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH;
  const { foods, named } = readTypedFoods(typed, items, rules);
  // A food still at home can be added again only as an entry of its own. A list always can.
  const canAdd =
    foodKey(typed, rules) !== "" &&
    foods.length > 0 &&
    holdable &&
    fits(typed) &&
    !(isPlainPantryAdd(stock) && named.some((item) => isInPantry(item, today)));

  const setStock = (given: Partial<PantryStock>) => setChanged((held) => ({ ...held, ...given }));

  const add = (food: string | PickedFood, given: PantryStock, catalogue?: readonly HeldFood[]) => {
    const name = typeof food === "string" ? food : ingredientDisplayName(food, locale);

    void addPantryIngredient(food, name, given, { splitCommas: true, locale, catalogue });
    setDraft("");
    setChanged({});
  };

  /** False where nothing was added: an amount or a name the entry can't hold. A typed text is shown
   * as read among the `catalogue` foods found too. */
  const keep = (food: string | PickedFood, catalogue?: readonly HeldFood[]) => {
    const held = holdable && fits(food);

    if (held) add(food, stock, catalogue);

    return held;
  };
  const keepPlain = (food: string | PickedFood) => add(food, pantryStock({}));

  return { draft, setDraft, typed, amount, unit, expiryDate, setStock, canAdd, keep, keepPlain };
}
