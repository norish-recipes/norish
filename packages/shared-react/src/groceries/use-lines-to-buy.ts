import { useRef, useState } from "react";

import type { PlannedMealRef } from "@norish/shared/contracts/zod";
import type { EditedIngredient, GroceryIngredient } from "@norish/shared/lib/grocery-lines";
import type { FoodToBuy } from "@norish/shared/lib/line-foods";
import {
  isLineOnTheList,
  keptIngredientFor,
  pantryEntriesFor,
  pantryIngredientFor,
} from "@norish/shared/lib/pantry";

import type { GroceryCreateData } from "./types";
import { useSpellingRules } from "../config";
import { toastFailure, usePlatform } from "../platform";
import { useToday } from "../reader";
import { useGroceriesMutations } from "./use-groceries-mutations";
import { usePantryMutations } from "./use-pantry-mutations";
import { usePantryQuery } from "./use-pantry-query";

/** A recipe's food to buy at the servings picked, its amount always a number. */
export type ScaledFood = Omit<FoodToBuy<GroceryIngredient>, "amount"> & { amount: number | null };

/** What puts a line on the list, as edited here; an edited line is the edit's, null included. */
export function groceryOf(
  line: FoodToBuy<GroceryIngredient>,
  edited: EditedIngredient | undefined,
  plannedMeal: PlannedMealRef | undefined
): GroceryCreateData {
  const { name, amount, unit } = edited ?? {
    name: line.ingredientName,
    amount: line.amount,
    unit: line.unit ?? null,
  };

  return {
    name,
    amount,
    unit,
    isDone: false,
    recipeIngredientId: line.lineId,
    // An untouched chip is the line's food, which the server reads through the line.
    lineFoodId: edited ? null : line.ingredientId,
    plannedMeal,
  };
}

/**
 * A recipe's foods to buy, each line as edited here, split by whether the Pantry holds it; and
 * what puts lines on the list. `lines` come from `useRecipeFoodsToBuy`, scaled to the servings of
 * `plannedMeal`, the meal they follow, if any.
 */
export function useLinesToBuy<T extends ScaledFood>(
  lines: T[],
  editedIngredients: Record<string, EditedIngredient>,
  plannedMeal?: PlannedMealRef
) {
  const { toast } = usePlatform();
  const { createGroceriesFromData } = useGroceriesMutations();
  const { addPantryIngredient } = usePantryMutations();
  const today = useToday();
  const pantry = usePantryQuery();
  const rules = useSpellingRules();
  // One add per opened sheet: a second tap before the sheet closes must not mint the lines again.
  const addingRef = useRef(false);
  const [isAdding, setIsAdding] = useState(false);

  // An edited line is only text, matched by its new name.
  const asEdited = (item: GroceryIngredient) => {
    const edited = editedIngredients[item.id]?.name;

    return edited === undefined ? item : { ingredientName: edited };
  };
  const keptFor = (item: GroceryIngredient) =>
    keptIngredientFor(pantry.items, asEdited(item), rules);
  const isOnTheList = (item: GroceryIngredient, onTheList: readonly string[]) =>
    isLineOnTheList(pantry.items, asEdited(item), onTheList, rules);
  const stockOf = (item: GroceryIngredient) =>
    pantryEntriesFor(today, pantry.items, asEdited(item), rules);
  const toBuy: T[] = [];
  const inPantry: T[] = [];

  for (const item of lines) {
    const available = pantryIngredientFor(today, pantry.items, asEdited(item), rules);

    (available ? inPantry : toBuy).push(item);
  }

  /** "We keep this": the line's food, or its edited name's resolved food, goes in the Pantry,
   * whose optimistic row moves the line under "In your pantry" at once. The server reads the food
   * through the line, so a line read as stored still keeps the household's own food. */
  const keepLine = (item: ScaledFood, justEdited?: string) => {
    const edited = justEdited ?? editedIngredients[item.id]?.name;

    void addPantryIngredient(
      edited !== undefined || !item.ingredientId
        ? (edited ?? item.ingredientName)
        : {
            ingredientId: item.ingredientId,
            name: item.ingredientName,
            recipeIngredientId: item.lineId,
          }
    );
  };

  /** Puts these lines on the list, as edited here; true once they are on it, false if not added. */
  const addLines = (picked: Array<FoodToBuy<GroceryIngredient>>, quiet = false) => {
    if (addingRef.current) return Promise.resolve(false);
    addingRef.current = true;
    setIsAdding(true);

    return createGroceriesFromData(
      picked.map((line) => groceryOf(line, editedIngredients[line.id], plannedMeal))
    )
      .then(() => {
        if (!quiet) {
          toast.show({
            severity: "success",
            title: toast.translate("groceries.panel.ingredientsAdded"),
          });
        }

        return true;
      })
      .catch((error: unknown) => {
        toastFailure(toast, error, () =>
          toast.show({
            severity: "warning",
            title: toast.translate("groceries.panel.ingredientsFailed"),
          })
        );
        addingRef.current = false;
        setIsAdding(false);

        return false;
      });
  };

  return { pantry, keptFor, isOnTheList, keepLine, stockOf, toBuy, inPantry, addLines, isAdding };
}
