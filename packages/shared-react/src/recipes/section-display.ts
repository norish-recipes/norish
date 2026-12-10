import type { ExtraNutrient, ExtraNutrients } from "@norish/shared/contracts/nutrients";
import type { CookingTimeSegment } from "@norish/shared/lib/cooking-time";
import type { MacroKey, ReferenceIntakeNutrient } from "@norish/shared/lib/nutrition-macros";
import type { WorkedOutNutrition } from "@norish/shared/lib/recipe-nutrition";
import type {
  ResolvedStepIngredient,
  StepIngredientRefLike,
} from "@norish/shared/lib/step-ingredients";
import { EXTRA_NUTRIENT_UNITS, knownExtras } from "@norish/shared/contracts/nutrients";
import { reconcileCookingTime } from "@norish/shared/lib/cooking-time";
import { namesNoFood } from "@norish/shared/lib/ingredient-text";
import {
  macroCalorieShares,
  storedGrams,
  suppliesNutrition,
} from "@norish/shared/lib/nutrition-macros";
import { withStatedExtras } from "@norish/shared/lib/recipe-nutrition";
import { resolveStepIngredients } from "@norish/shared/lib/step-ingredients";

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

/** A step's linked lines as display items, each with its line and whether it names a food.
 * An empty or missing amount is none. */
export function stepIngredientItems<
  L extends {
    ingredientName: string;
    amount?: number | string | null;
    unit?: string | null;
    systemUsed: string;
    order: number;
  },
>(
  refs: readonly StepIngredientRefLike[],
  lines: readonly L[],
  systemUsed: string
): (ResolvedStepIngredient & { line: L; named: boolean })[] {
  // The line resolveStepIngredients picked: the first non-heading of that order in the system.
  const lineAt = (order: number) =>
    lines.find(
      (line) =>
        line.systemUsed === systemUsed &&
        line.order === order &&
        !line.ingredientName.trim().startsWith("#")
    )!;
  const resolved = resolveStepIngredients(
    refs,
    lines.map((line) => ({
      ingredientName: line.ingredientName,
      amount: line.amount == null || line.amount === "" ? null : Number(line.amount),
      unit: line.unit ?? null,
      systemUsed: line.systemUsed,
      order: line.order,
    })),
    systemUsed
  );

  return resolved.map((item) => ({
    ...item,
    line: lineAt(item.ingredientOrder),
    named: !namesNoFood(item.name),
  }));
}

/** A step's Step Ingredients as its one line names them: the first `count` and how many more;
 * blank names are left out, and with none left the line counts them instead. */
export function collapsedStepIngredients<T extends { name: string }>(
  items: readonly T[],
  count = Infinity
): { shown: T[]; more: number } {
  const shown = items.filter((item) => item.name.trim() !== "").slice(0, count);

  return { shown, more: shown.length ? items.length - shown.length : 0 };
}

/** How many of a line's names show whole: the most whose width, from `widthOf`, is within
 * `available`. Never none while there is a name: the first one then truncates. */
export function fittedNameCount(
  total: number,
  available: number,
  widthOf: (count: number) => number
): number {
  for (let count = total; count > 1; count--) {
    if (widthOf(count) <= available) return count;
  }

  return Math.min(total, 1);
}

/** A name ending in its only parenthetical: ASCII after a space ("egg(s)" is no note), or full-width. */
const TRAILING_NOTE = /^([^()（）]+)(?:\s\(([^()（）]+)\)|（([^()（）]+)）)$/;

/** Where a name's first comma outside brackets sits, or -1; a decimal comma ("3,5%") is none. */
function noteComma(name: string): number {
  let depth = 0;

  for (let i = 0; i < name.length; i++) {
    const char = name[i]!;

    if ("([（".includes(char)) depth++;
    else if (")]）".includes(char)) depth = Math.max(0, depth - 1);
    else if (depth === 0 && ",，،".includes(char)) {
      if (!/\d[,，]\d/.test(name.slice(i - 1, i + 2))) return i;
    }
  }

  return -1;
}

/** What follows the first comma, unless one word leads a longer rest ("boneless, skinless …"). */
function commaNote(name: string): { name: string; note: string } | null {
  const at = noteComma(name);
  if (at < 0) return null;

  const head = name.slice(0, at).trim();
  const note = name.slice(at + 1).trim();
  // The guard weighs the words after the comma, not a closing parenthetical.
  const words = note.replace(/(\([^()]*\)|（[^（）]*）)$/, "").trim();
  const keepWhole = !head || !words || (!/\s/.test(head) && words.length > head.length);

  return keepWhole ? null : { name: head, note };
}

/**
 * A line's name with its note split off, at the first comma or else at a closing parenthetical, so
 * "chicken thighs (or breast)" reads as the name over a muted "or breast". Display only.
 */
export function nameAndNote(name: string): { name: string; note: string | null } {
  const split = commaNote(name.trim());
  if (split) return split;

  const match = TRAILING_NOTE.exec(name.trim());
  const head = match?.[1]?.trim().replace(/[,;]$/, "").trim();
  const note = (match?.[2] ?? match?.[3])?.trim();

  return head && note ? { name: head, note } : { name, note: null };
}

/** A part of the time bar: prep, cook or Other Time. */
export type TimePart = CookingTimeSegment & { kind: "prep" | "cook" | "other" };

/** A recipe's times as the Glance Bar and the bar under it show them: the headline total, and
 * the parts of the split. A lone total has no parts, so it draws no bar. */
export function recipeTimes(times: {
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  totalMinutes?: number | null;
}): { totalMinutes: number | null; parts: TimePart[] } {
  const reconciled = reconcileCookingTime(times);

  return {
    totalMinutes: reconciled?.totalMinutes ?? null,
    parts: (reconciled?.segments ?? []).filter(
      (segment): segment is TimePart => segment.kind !== "total"
    ),
  };
}

/** The figures the Nutrition section draws, per serving. */
export type NutritionFigures = {
  calories: number | null;
  fat: number | string | null;
  carbs: number | string | null;
  protein: number | string | null;
  /** The other nutrients per serving, only those known. */
  nutritionExtras?: ExtraNutrients | null;
  /** For a worked-out extra, the share of the counted lines' weight whose food knew it. */
  extrasCoverage?: Partial<Record<ExtraNutrient, number>>;
};

/** The figures at `portions`; `hasData` is false when zero macros and no calories leave nothing to draw. */
export function nutritionValues(recipe: NutritionFigures, portions: number) {
  const scale = (value: number | null) => (value != null ? value * portions : null);

  return {
    hasData: suppliesNutrition(recipe),
    values: {
      calories: scale(storedGrams(recipe.calories)),
      fat: scale(storedGrams(recipe.fat)),
      carbs: scale(storedGrams(recipe.carbs)),
      protein: scale(storedGrams(recipe.protein)),
    },
    extras: Object.fromEntries(
      Object.entries(knownExtras(recipe.nutritionExtras)).map(([key, value]) => [
        key,
        value * portions,
      ])
    ) as ExtraNutrients,
  };
}

/** What Nutrition shows: the stored figures when they draw anything, else the total worked out
 * from the lines (ADR-0039), with the extras either states. */
export function nutritionShown(
  recipe: NutritionFigures,
  workedOut: WorkedOutNutrition | null
): { stored: boolean; shown: NutritionFigures | null } {
  const stored = nutritionValues(recipe, 1).hasData;
  const extras = withStatedExtras(recipe.nutritionExtras, workedOut);
  const perServing = workedOut?.perServing;

  if (stored) return { stored, shown: { ...recipe, ...extras } };

  return {
    stored,
    shown: perServing
      ? {
          calories: perServing.calories,
          fat: perServing.fat,
          carbs: perServing.carbs,
          protein: perServing.protein,
          ...extras,
        }
      : null,
  };
}

/** The part of a macro listed beneath it: saturates under fat, sugars under carbs. */
const PART_OF: Partial<Record<MacroKey, "saturatedFat" | "sugars">> = {
  fat: "saturatedFat",
  carbs: "sugars",
};

/** The nutrients listed after the macros, in this order. */
const MORE_NUTRIENTS = ["fiber", "sodium"] as const satisfies ExtraNutrient[];

/** Grams to a tenth, as labels give them; milligrams and micrograms whole. */
function roundedAmount(nutrient: ExtraNutrient, value: number) {
  return EXTRA_NUTRIENT_UNITS[nutrient] === "g" ? Math.round(value * 10) / 10 : Math.round(value);
}

/** One row of the open Details: a nutrient's share of its reference intake, and for one of the
 * other nutrients its rounded amount, starred when `partial` says it may be higher. */
export type NutritionDetailRow = {
  nutrient: ReferenceIntakeNutrient;
  amount: number;
  /** Listed under its macro, indented. */
  sub: boolean;
  shown: { value: number; unit: string; partial: boolean } | null;
};

/** What Nutrition draws at `portions`: bar segments, scaled values, Details rows, and whether
 * Details explains the star (`marked` says the section does). */
export function nutritionDetails(recipe: NutritionFigures, portions: number, marked: boolean) {
  // The bar reads the stored macros, so portions move the grams and not the split.
  const segments = nutritionBarSegments(recipe);
  const { values, extras } = nutritionValues(recipe, portions);
  const partial = (key: ExtraNutrient) => (recipe.extrasCoverage?.[key] ?? 1) < 1;
  // A value that may be higher and rounds to nothing says nothing, so it has no row.
  const hasValue = (key: ExtraNutrient) => {
    const value = extras[key];

    return value !== undefined && !(partial(key) && roundedAmount(key, value) === 0);
  };
  const extraRow = (
    key: (typeof MORE_NUTRIENTS)[number] | "saturatedFat" | "sugars",
    sub: boolean
  ) => {
    const amount = extras[key]!;

    return {
      nutrient: key,
      amount,
      sub,
      shown: {
        value: roundedAmount(key, amount),
        unit: EXTRA_NUTRIENT_UNITS[key],
        partial: partial(key),
      },
    };
  };
  const more = MORE_NUTRIENTS.filter(hasValue);
  const parts = segments.flatMap((segment) => PART_OF[segment.key] ?? []).filter(hasValue);
  const rows: NutritionDetailRow[] = [
    ...(values.calories != null
      ? [{ nutrient: "calories" as const, amount: values.calories, sub: false, shown: null }]
      : []),
    ...segments.flatMap((segment) => {
      const part = PART_OF[segment.key];

      return [
        { nutrient: segment.key, amount: values[segment.key] ?? 0, sub: false, shown: null },
        ...(part && hasValue(part) ? [extraRow(part, true)] : []),
      ];
    }),
    ...more.map((key) => extraRow(key, false)),
  ];

  return {
    segments,
    values,
    rows,
    // Lines left out explain the star elsewhere; otherwise Details says it.
    starNote: !marked && [...parts, ...more].some(partial),
  };
}

/** Where each segment of a split bar `width` wide starts; a zero weight draws nothing. */
export function segmentStarts(weights: readonly number[], width: number, gap: number) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const drawn = weights.filter((weight) => weight > 0).length;
  const barWidth = width - gap * Math.max(drawn - 1, 0);
  let before = 0;
  let drawnBefore = 0;

  return weights.map((weight) => {
    const start = (total ? (before / total) * barWidth : 0) + gap * drawnBefore;

    before += weight;
    drawnBefore += weight > 0 ? 1 : 0;

    return start;
  });
}

/**
 * Each label's left margin in a flex row: under its own segment's start, pushed along only as far
 * as its neighbours need. Null when the labels cannot share one line.
 */
export function labelMargins(starts: number[], widths: number[], gap: number, width: number) {
  const used = widths.reduce((sum, next) => sum + next + gap, -gap);

  if (used > width) return null;

  let end = -gap;
  const lefts = widths.map((own, index) => {
    const left = Math.max(starts[index] ?? 0, end + gap);

    end = left + own;

    return left;
  });
  let limit = width + gap;

  for (let index = lefts.length - 1; index >= 0; index--) {
    lefts[index] = Math.min(lefts[index]!, limit - gap - widths[index]!);
    limit = lefts[index]!;
  }

  return lefts.map((left, index) =>
    index === 0 ? left : left - lefts[index - 1]! - widths[index - 1]! - gap
  );
}
