import { useQueryClient } from "@tanstack/react-query";

import type { PantryIngredientDto } from "@norish/shared/contracts";
import type { FoundFood, PantryStock } from "@norish/shared/lib/pantry";
import type { SpellingRules } from "@norish/shared/lib/spelling-keys";
import { pantryEntryEdit, pantryStock } from "@norish/shared/lib/pantry";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { PickedFood } from "./types";
import type { ToAddRow } from "./use-pantry-to-add";
import { markHousehold, mayRestore } from "../offline/optimistic-updates";
import { usePantryField } from "./use-pantry-field";
import { usePantryToAdd } from "./use-pantry-to-add";

type Food = string | PickedFood;

/** A food at its amount, unit and date step: one to put on the list, or the row it already is.
 * It belongs to the household it opened in. */
export interface PantryAddStep extends HouseholdMark {
  food: Food;
  initial: PantryStock;
  /** The row and what it held as the step opened, which Done's changes are told against. */
  row?: { key: string; held: PantryStock };
}

/** The Add screen of both apps: the Pantry's field over the "to add" list, and what a tile, the
 * entry step and Add do with them. */
export function usePantryAddScreen(
  items: readonly PantryIngredientDto[],
  locale: string,
  rules: SpellingRules,
  /** A food its list opens with. */
  first: Food | null = null
) {
  const queryClient = useQueryClient();
  const field = usePantryField(items, locale, rules);
  const list = usePantryToAdd(locale, rules, first);
  // A food picked while a text is typed takes the text's amount, unit and date.
  const typedStock = () => pantryStock(field.draft.trim() === "" ? {} : field);
  const put = (food: Food, stock: PantryStock) => {
    const added = list.add(food, stock);

    if (added) field.clear();

    return added;
  };
  const canAdd = list.canSave || field.canAdd;
  const rowStep = (row: Extract<ToAddRow, { status: "food" }>): PantryAddStep => ({
    ...markHousehold(queryClient),
    food: row.food,
    initial: pantryStock(row),
    row: { key: row.key, held: pantryStock(row) },
  });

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
    /** A tile's tap: the food's step, or its row's where it is on the list, over it what is typed. */
    stepFor: (food: Food): PantryAddStep => {
      const row = list.rowOf(food);
      const typed = typedStock();

      if (row?.status !== "food") return { ...markHousehold(queryClient), food, initial: typed };
      const step = rowStep(row);
      const { amount, unit, expiryDate } = typed;

      return {
        ...step,
        initial: {
          ...step.initial,
          ...((amount !== null || unit !== null) && { amount, unit }),
          ...(expiryDate !== null && { expiryDate }),
        },
      };
    },
    rowStep,
    /** The step's Done. False where the list refused it; a step from before a household switch
     * changes nothing. */
    finish: (step: PantryAddStep, stock: PantryStock) => {
      const { food, row } = step;

      if (!mayRestore(queryClient, step)) return true;
      if (!row) return put(food, stock);
      // Only what changed, so an untouched amount stays a scanned row's own.
      const edited = list.edit(row.key, pantryEntryEdit(row.held, stock) ?? {});

      if (edited) field.clear();

      return edited;
    },
    /** Add: saves the list and a typed text that can be added. Null where there was nothing to
     * add; `left` says rows or a text that can't be added stayed behind. A typed text is shown as read among `catalogue`. */
    add: (catalogue: readonly FoundFood[]): { left: boolean } | null => {
      if (!canAdd) return null;
      const { left } = list.save();

      if (!field.canAdd) return { left: left || field.draft.trim() !== "" };
      field.keep(field.typed, catalogue);

      return { left };
    },
  };
}
