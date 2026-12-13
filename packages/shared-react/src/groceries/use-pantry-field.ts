import { useState } from "react";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { ingredientDisplayName } from "@norish/shared/lib/ingredient-names";
import {
  normalizePantryUnit,
  PANTRY_AMOUNT_MAX,
  PANTRY_AMOUNT_MIN,
  pantryIngredientFor,
  pantryStock,
} from "@norish/shared/lib/pantry";
import { readPantryText } from "@norish/shared/lib/pantry-text";
import { foodKey } from "@norish/shared/lib/spelling-keys";

import type { PickedFood } from "./types";
import { useUnitsQuery } from "../config";
import { useToday } from "../reader/use-today";
import { usePantryMutations } from "./use-pantry-mutations";

/** The Pantry's one field: its text, the name left in it (`typed`), and the amount, unit and date,
 * which follow the text until set by hand. `keep` adds a name or picked food with them,
 * `keepPlain` without; both empty all. */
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
  const { amount, unit, expiryDate } = { ...read, ...changed };
  const holdable = amount === null || (amount >= PANTRY_AMOUNT_MIN && amount <= PANTRY_AMOUNT_MAX);
  // A typed name the entry can't hold; a picked food sends its id, not its name.
  const fits = (food: string | PickedFood) =>
    typeof food !== "string" || food.trim().length <= PANTRY_INGREDIENT_NAME_MAX_LENGTH;
  // A food still at home can be added again only as an entry of its own.
  const plain = amount === null && expiryDate === null;
  const canAdd =
    foodKey(typed, rules) !== "" &&
    holdable &&
    fits(typed) &&
    !(plain && pantryIngredientFor(today, items, { ingredientName: typed }, rules));

  const setStock = (stock: Partial<PantryStock>) => setChanged((held) => ({ ...held, ...stock }));

  const add = (food: string | PickedFood, stock: PantryStock) => {
    const name = typeof food === "string" ? food : ingredientDisplayName(food, locale);

    void addPantryIngredient(food, name, stock);
    setDraft("");
    setChanged({});
  };

  /** False where nothing was added: an amount or a name the entry can't hold. */
  const keep = (food: string | PickedFood) => {
    const held = holdable && fits(food);

    if (held) add(food, pantryStock({ amount, unit: normalizePantryUnit(unit), expiryDate }));

    return held;
  };
  const keepPlain = (food: string | PickedFood) => add(food, pantryStock({}));

  return { draft, setDraft, typed, amount, unit, expiryDate, setStock, canAdd, keep, keepPlain };
}
