import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { FoundFood, PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { pantryStock } from "@norish/shared/lib/pantry";

import type { PickedFood } from "./types";
import type { ToAddRow } from "./use-pantry-to-add";
import { usePantryField } from "./use-pantry-field";
import { usePantryToAdd } from "./use-pantry-to-add";

type Food = string | PickedFood;

/** A food at its amount, unit and date step: one to put on the list, or the row it already is. */
export interface PantryAddStep {
  food: Food;
  initial: PantryStock;
  rowKey?: string;
}

/** A kept entry as a food to add; one the server has not resolved yet goes by its name. */
export function keptFood({
  ingredientId,
  name,
  localeNames,
  ancestorIds,
}: PantryIngredientDto): Food {
  return ingredientId ? { ingredientId, name, localeNames, ancestorIds } : name;
}

/** Only what the step changed, so an untouched amount stays a scanned row's own. */
function changedStock(from: PantryStock, to: PantryStock): Partial<PantryStock> {
  return {
    ...(to.amount !== from.amount && { amount: to.amount }),
    ...(to.unit !== from.unit && { unit: to.unit }),
    ...(to.expiryDate !== from.expiryDate && { expiryDate: to.expiryDate }),
  };
}

/** The Add screen of both apps: the Pantry's field over the "to add" list, and what a tile, the
 * entry step and Add do with them. */
export function usePantryAddScreen(
  items: readonly PantryIngredientDto[],
  locale: string,
  rules: SpellingRules
) {
  const field = usePantryField(items, locale, rules);
  const list = usePantryToAdd(locale, rules);
  // A food picked while a text is typed takes the text's amount, unit and date.
  const typedStock = () => pantryStock(field.draft.trim() === "" ? {} : field);
  const put = (food: Food, stock: PantryStock) => {
    const added = list.add(food, stock);

    if (added) field.clear();

    return added;
  };
  const canAdd = list.canSave || field.canAdd;

  return {
    field,
    list,
    canAdd,
    /** A tile's +, or its check: the food onto the list, or its row off it. */
    toggle: (food: Food) => {
      const row = list.rowOf(food);

      if (row) list.remove(row.key);
      else put(food, typedStock());
    },
    stepFor: (food: Food): PantryAddStep => ({ food, initial: typedStock() }),
    rowStep: (row: Extract<ToAddRow, { status: "food" }>): PantryAddStep => ({
      food: row.food,
      initial: pantryStock(row),
      rowKey: row.key,
    }),
    /** The step's Done. False where the list refused it. */
    finish: ({ food, initial, rowKey }: PantryAddStep, stock: PantryStock) =>
      rowKey ? list.edit(rowKey, changedStock(initial, stock)) : put(food, stock),
    /** Add: saves the list and a typed text that can be added. Null where there was nothing to
     * add; `left` says rows stayed behind. A typed text is shown as read among `catalogue`. */
    add: (catalogue: readonly FoundFood[]): { left: boolean } | null => {
      if (!canAdd) return null;
      const { left } = list.save();

      if (field.canAdd) field.keep(field.typed, catalogue);
      field.clear();

      return { left };
    },
  };
}
