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

/** A step's Step Ingredients as its one line names them: the first three named and how many more.
 * A blank name is left out; with none left the line counts them instead. */
export function collapsedStepIngredients<T extends { name: string }>(
  items: readonly T[]
): { shown: T[]; more: number } {
  const named = items.filter((item) => item.name.trim() !== "");

  return {
    shown: named.slice(0, STEP_INGREDIENT_NAMES_SHOWN),
    more: Math.max(0, named.length - STEP_INGREDIENT_NAMES_SHOWN),
  };
}

/** A name ending in its only parenthetical, ASCII or full-width, with something before it. */
const TRAILING_NOTE = /^([^()（）]+)(?:\(([^()（）]+)\)|（([^()（）]+)）)$/;

/**
 * A line's name with a closing parenthetical split off as its note, so "chicken
 * thighs (or breast)" reads as the name over a muted "or breast". Display only.
 */
export function nameAndNote(name: string): { name: string; note: string | null } {
  const match = TRAILING_NOTE.exec(name.trim());
  const head = match?.[1]?.trim().replace(/[,;]$/, "").trim();
  const note = (match?.[2] ?? match?.[3])?.trim();

  return head && note ? { name: head, note } : { name, note: null };
}
