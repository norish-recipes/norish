import type { MacroKey } from "@norish/shared/lib/nutrition-macros";
import { macroCalorieShares } from "@norish/shared/lib/nutrition-macros";

/**
 * How the recipe page's sections lay out what they show, shared by web and
 * native so both draw the same thing. Pure: no text is parsed into a line here.
 */

/** The nutrition bar's segments, left to right. */
const BAR_ORDER: MacroKey[] = ["protein", "carbs", "fat"];

export type NutritionBarSegment = {
  key: MacroKey;
  /** The stored grams, before any portions. */
  grams: number;
  /** Whole percent of the macros' calories; the segments sum to 100. */
  percent: number;
};

/**
 * One split bar: each stored macro a segment sized by the calories it
 * contributes. Percents round by largest remainder, so they always sum to 100.
 */
export function nutritionBarSegments(macros: {
  fat?: number | string | null;
  carbs?: number | string | null;
  protein?: number | string | null;
}): NutritionBarSegment[] {
  const shares = macroCalorieShares(macros).sort(
    (a, b) => BAR_ORDER.indexOf(a.key) - BAR_ORDER.indexOf(b.key)
  );
  const floors = shares.map((macro) => Math.floor(macro.share * 100));
  const left = 100 - floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = shares
    .map((macro, index) => ({ index, remainder: macro.share * 100 - floors[index]! }))
    .sort((a, b) => b.remainder - a.remainder)
    .slice(0, left)
    .map(({ index }) => index);

  return shares.map((macro, index) => ({
    key: macro.key,
    grams: macro.grams,
    percent: floors[index]! + (byRemainder.includes(index) ? 1 : 0),
  }));
}

/** How many Step Ingredients a step's line names before it says "+N". */
export const STEP_INGREDIENT_NAMES_SHOWN = 3;

/** A step's Step Ingredients as its one line names them: the first three and how many more. */
export function collapsedStepIngredients<T>(items: readonly T[]): { shown: T[]; more: number } {
  return {
    shown: items.slice(0, STEP_INGREDIENT_NAMES_SHOWN),
    more: Math.max(0, items.length - STEP_INGREDIENT_NAMES_SHOWN),
  };
}

/**
 * A line's name with a closing parenthetical split off as its note, so "chicken
 * thighs (or breast)" reads as the name over a muted "or breast". Display only.
 */
export function nameAndNote(name: string): { name: string; note: string | null } {
  const text = name.trim();

  if (!text.endsWith(")")) return { name, note: null };

  let depth = 0;

  for (let index = text.length - 1; index >= 0; index--) {
    if (text[index] === ")") depth++;
    if (text[index] === "(") depth--;
    if (depth !== 0) continue;

    const head = text
      .slice(0, index)
      .trim()
      .replace(/[,;]$/, "")
      .trim();
    const note = text.slice(index + 1, -1).trim();

    return head && note ? { name: head, note } : { name, note: null };
  }

  return { name, note: null };
}
