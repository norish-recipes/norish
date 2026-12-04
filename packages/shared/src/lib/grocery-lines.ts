import type { UnitsMap } from "@norish/config/zod/server-config";

import type { LineWithFoods } from "./line-foods";
import { parseIngredientLine } from "./ingredient-line";
import { linkedRecipeIds } from "./recipe-links";

/** A recipe's ingredient line as the groceries panel reads it. */
export type GroceryIngredient = LineWithFoods & {
  id: string;
  ingredientName: string;
  amount: number | null;
  unit: string | null;
  systemUsed: string;
  order: number;
};

/** A line as the person edited it in the panel: only text, matched to a food by its name. */
export type EditedIngredient = {
  name: string;
  amount: number | null;
  unit: string | null;
};

/** The ids of the recipes a set of lines links to, each once. */
export function extractLinkedRecipeIds(ingredients: GroceryIngredient[]) {
  return linkedRecipeIds(ingredients.map((ingredient) => ingredient.ingredientName ?? ""));
}

/** Whether a line names a food: not a heading, not a link to a recipe, not a tool. */
export function isGroceryIngredient(ingredient: GroceryIngredient) {
  const name = ingredient.ingredientName?.trim() ?? "";

  return !name.startsWith("#") && !name.includes("(id:") && name && ingredient.ingredientId;
}

/**
 * An edited line's text back into amount, unit and name. With no amount in the text, the line keeps
 * its amount and unit; with no name, its name.
 */
export function editedIngredientOf(
  value: string,
  fallback: GroceryIngredient,
  units: UnitsMap
): EditedIngredient {
  // An amount alone ("4") is the line's food in that amount.
  const text = /\p{L}/u.test(value) ? value : `${value} ${fallback.ingredientName}`;
  const line = parseIngredientLine(text, units);
  const said = line?.amount != null;

  return {
    amount: said ? line.amount : (fallback.amount ?? null),
    unit: said ? line.unit : (fallback.unit ?? null),
    name: line?.name.trim() || fallback.ingredientName,
  };
}

/** A line as the text field starts from: amount, the unit as `formatUnit` shows it, and name. */
export function formatEditableIngredient(
  line: { amount: number | null; unit: string | null; name: string | null },
  formatUnit: (unit: string, amount: number | null) => string
) {
  return [line.amount, line.unit && formatUnit(line.unit, line.amount), line.name]
    .filter(Boolean)
    .join(" ");
}
