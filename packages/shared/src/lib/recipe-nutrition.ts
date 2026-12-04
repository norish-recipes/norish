/**
 * A recipe's worked-out nutrition (ADR-0039): its lines' Ingredient
 * Nutrition, summed and divided by its servings, for a recipe that supplies
 * none of its own. Pure arithmetic over what the server resolved for the
 * reader's household, and nothing cleverer:
 *
 * - a weight line converts directly;
 * - a counted line (no unit, a piece, a clove, a slice, a chunk, a size
 *   word such as "large") goes through the Ingredient's piece weight;
 * - a volume line (ml, a teaspoon of 5, a tablespoon of 15, a cup of 240,
 *   the unit table's own sizes) goes through its density, never water's;
 * - a line none of those weigh takes the weight its brackets state, as
 *   many recipes write it ("1 (15 ounce) can", "1 tsp (3 g)"): each
 *   piece's or container's, else the whole measure's;
 * - a line with no unit whose text starts with one, as older imports left
 *   some ("150" of "GR cherrytomaten"), is read with that unit;
 * - anything else is left out of the total and named with the one reason
 *   that stopped it, seasoning (a pinch, a dash, "to taste") included:
 *   nothing is left out without the reader knowing.
 *
 * A total is estimated when the lines that borrowed a fact from a parent
 * food bring at least a tenth of its counted calories, so a borrowed
 * teaspoon of paprika leaves it counted; one no line counted toward is none
 * at all, never a misleading zero.
 *
 * On an instance with AI, the language model may have estimated the lines
 * left out (ADR-0039, ticket 12), seasoning excepted: one share per line,
 * stored apart under the line's key. A line still left out takes its share,
 * so a household whose own correction counts one of those lines keeps the
 * model's numbers for the others. The total is then estimated, and those
 * lines are named as the model's.
 */
import type { UnitsMap } from "@norish/config/zod/server-config";
import type {
  IngredientNutrition,
  NutritionCredit,
  NutritionFact,
  Per100g,
} from "@norish/shared/contracts/ingredient-nutrition";
import type { ExtraNutrient, ExtraNutrients } from "@norish/shared/contracts/nutrients";
import {
  creditOf,
  NUTRITION_CREDIT_NAMES,
  NUTRITION_CREDITS,
} from "@norish/shared/contracts/ingredient-nutrition";
import { EXTRA_NUTRIENTS, knownExtras } from "@norish/shared/contracts/nutrients";
import { foldName } from "@norish/shared/lib/fold-name";

import type { FoodToBuy, LineReadings, LineWithFoods } from "./line-foods";
import type { SpellingRules } from "./spelling-keys";
import { foodsToBuy, linesAsRead } from "./line-foods";
import { BASE_SPELLING_RULES } from "./spelling-keys";
import { resolveUnit } from "./units";

/** What the arithmetic needs of a recipe: its servings, its stored nutrition, its lines. */
export interface RecipeForNutrition {
  servings: number | null;
  systemUsed: string;
  calories: number | null;
  fat: number | string | null;
  carbs: number | string | null;
  protein: number | string | null;
  /** The other nutrients the recipe states per serving, where it states them. */
  nutritionExtras?: ExtraNutrients | null;
  recipeIngredients: ReadonlyArray<
    LineWithFoods & {
      ingredientName: string;
      ingredientId: string | null;
      amount: number | string | null;
      unit: string | null;
      systemUsed: string;
    }
  >;
  /** The language model's stored estimate of the lines left out, where the recipe travels with it. */
  nutritionEstimate?: NutritionGapEstimate | null;
}

/**
 * Whether a recipe stores Nutrition Information of its own: any substantive
 * value makes the group authoritative, and nothing is worked out beside it.
 */
export function suppliesNutrition(recipe: RecipeForNutrition): boolean {
  return [recipe.calories, recipe.fat, recipe.carbs, recipe.protein].some(
    (value) => value !== null && value !== "" && Number.isFinite(Number(value))
  );
}

/**
 * The lines a total is worked out from, as the reader's household reads them (`linesAsRead`): those
 * in the recipe's own measurement system, without the `#` headings, each food as it is counted
 * (`foodsToBuy`). A line read otherwise keeps its stored line's `key`; undefined while not loaded.
 */
export function nutritionLinesOf(
  recipe: RecipeForNutrition,
  readings: LineReadings
): NutritionLine[];
export function nutritionLinesOf(
  recipe: RecipeForNutrition,
  readings: LineReadings | undefined
): NutritionLine[] | undefined;
export function nutritionLinesOf(
  recipe: RecipeForNutrition,
  readings: LineReadings | undefined
): NutritionLine[] | undefined {
  const own = recipe.recipeIngredients.filter((line) => line.systemUsed === recipe.systemUsed);
  const stored = (own.length > 0 ? own : recipe.recipeIngredients).filter(
    (line) => !line.ingredientName.trim().startsWith("#")
  );
  const asLine = (line: FoodToBuy<(typeof stored)[number]>, index: number): NutritionLine => ({
    id: line.id ?? `line-${index}`,
    name: line.ingredientName,
    amount: line.amount === null || line.amount === "" ? null : Number(line.amount),
    unit: line.unit,
    ingredientId: line.ingredientId,
  });
  const read = linesAsRead(stored, readings);

  if (!read) return undefined;
  // Each read food keeps its place's stored key; the last also keeps those of foods read into it.
  const storedKeys = new Map<string, string[]>();

  foodsToBuy(stored).forEach((food, index) => {
    if (food.lineId) {
      storedKeys.set(food.lineId, [
        ...(storedKeys.get(food.lineId) ?? []),
        lineKey(asLine(food, index)),
      ]);
    }
  });
  const foods = foodsToBuy(read);

  return foods.map((food, index) => {
    const line = asLine(food, index);
    const keys = food.lineId && readings?.[food.lineId] ? storedKeys.get(food.lineId) : undefined;

    if (!keys) return line;
    const place = foods.slice(0, index).filter((one) => one.lineId === food.lineId).length;
    const last = !foods.slice(index + 1).some((one) => one.lineId === food.lineId);
    const mine = keys.slice(place, last ? undefined : place + 1);

    return mine.length > 0 && (mine.length > 1 || mine[0] !== lineKey(line))
      ? { ...line, keys: mine }
      : line;
  });
}

/** One recipe line, as the arithmetic reads it. */
export interface NutritionLine {
  id: string;
  /** The line's text as written, for naming it under the total. */
  name: string;
  amount: number | null;
  /** The unit as the line stores it: a units-map id ("tablespoon", "clove", "to_taste") or a spelling. */
  unit: string | null;
  ingredientId: string | null;
  /** The stored lines it stands for, where the reader's catalogue reads it otherwise (`lineKey`). */
  keys?: string[];
}

/** Calories and macros per serving, and the other nutrients any counted line knew. */
export interface NutritionPerServing {
  calories: number;
  fat: number;
  carbs: number;
  protein: number;
  extras: ExtraNutrients;
}

/**
 * Why a line was left out of a total, the first thing that stopped it:
 * - `seasoning`: a pinch (a generous one, a knife tip), a dash or "to taste", never counted;
 * - `no-amount`: nothing says how much;
 * - `no-size`: a measure with no size of its own (a can, a handful, a sprig);
 * - `no-numbers`: its food has no numbers, or it names no food at all;
 * - `no-spoon-weight`: measured by volume, and its food has no density;
 * - `no-piece-weight`: counted, and its food has no piece weight.
 */
export const LEFT_OUT_REASONS = [
  "seasoning",
  "no-amount",
  "no-size",
  "no-numbers",
  "no-spoon-weight",
  "no-piece-weight",
] as const;

export type LeftOutReason = (typeof LEFT_OUT_REASONS)[number];

/** The reasons whose fix is a fact in the Ingredient's panel: its numbers, a spoon's or a piece's weight. */
export const PANEL_REASONS: ReadonlySet<LeftOutReason> = new Set<LeftOutReason>([
  "no-numbers",
  "no-spoon-weight",
  "no-piece-weight",
]);

/** A line left out of a total, and why; the language model's share may stand in for it. */
export interface LeftOutLine {
  lineId: string;
  name: string;
  ingredientId: string | null;
  /** The line as an estimate recognises it again (`lineKey`). */
  key: string;
  reason: LeftOutReason;
  /** Whether the language model's stored share of the line is in the total. */
  estimatedByAI: boolean;
}

/** A line the total counted, with what it brought, for the whole line rather than per serving. */
export interface CountedLine {
  lineId: string;
  name: string;
  grams: number;
  calories: number;
  fat: number;
  carbs: number;
  protein: number;
}

/** The language model's per-serving share of one line left out, under the line's `lineKey`. */
export interface EstimatedLine {
  key: string;
  calories: number;
  fat: number;
  carbs: number;
  protein: number;
  extras?: ExtraNutrients;
  /** Added up from shares whose keys met after a move: counted once, not per line of its key. */
  combined?: boolean;
}

/** The language model's estimate of the lines a worked-out total left out: one share per line. */
export interface NutritionGapEstimate {
  lines: EstimatedLine[];
}

export interface WorkedOutNutrition {
  /** Null where no line counted toward a total. */
  perServing: NutritionPerServing | null;
  /** Per extra nutrient in `perServing.extras`, the share (0-1) of counted grams whose food
   * knew it; below 1 the value is low by what the other lines hold. */
  extrasCoverage: Partial<Record<ExtraNutrient, number>>;
  /** Every line left out of the counted total, in the recipe's order, each with why. */
  leftOut: LeftOutLine[];
  /** The lines the total counted. */
  counted: CountedLine[];
  /**
   * Whether the lines that borrowed a fact from a parent food bring at least
   * a tenth of the counted calories, or the language model estimated a line.
   */
  estimated: boolean;
  /** The datasets the counted lines took a fact from, in a fixed order. */
  credits: NutritionCredit[];
  /** Whether a counted line took a fact from the household's own correction. */
  household: boolean;
}

/** Each extra the recipe states wins over its lines' one, known in full (coverage 1). */
export function withStatedExtras(
  statedValues: object | null | undefined,
  worked: Pick<WorkedOutNutrition, "perServing" | "extrasCoverage"> | null
): { nutritionExtras: ExtraNutrients; extrasCoverage: Partial<Record<ExtraNutrient, number>> } {
  const stated = knownExtras(statedValues);

  return {
    nutritionExtras: { ...worked?.perServing?.extras, ...stated },
    extrasCoverage: {
      ...worked?.extrasCoverage,
      ...Object.fromEntries(Object.keys(stated).map((key) => [key, 1])),
    },
  };
}

/** Whom a worked-out total credits: the datasets by name, then the household's numbers. */
export function workedOutSources(
  workedOut: Pick<WorkedOutNutrition, "credits" | "household">,
  householdLabel: string
): string[] {
  return [
    ...workedOut.credits.map((credit) => NUTRITION_CREDIT_NAMES[credit]),
    ...(workedOut.household ? [householdLabel] : []),
  ];
}

/** The units-map entries that measure seasoning: never counted, and listed as seasoning. */
const SEASONING_UNITS = ["pinch", "generous_pinch", "knife_tip", "dash", "to_taste"] as const;

/** The share of a total's counted calories the borrowing lines may bring before it is estimated. */
const ESTIMATED_SHARE = 0.1;

/**
 * The units counted in pieces besides the unit table's own: a garlic's
 * clove, a bread's slice, a chunk (which "stuk" was stored as before it
 * named a piece). A size word a parser stores as a unit ("2 large eggs") is
 * one too, by the ingredient words' sizes: one egg, whatever its size.
 */
const PIECE_UNITS = new Set(["clove", "cloves", "slice", "slices", "chunk", "chunks"]);

/**
 * A weight a line's text states in brackets, in grams: the first bracket
 * that opens with a number and a unit of mass, after an approximation if any
 * ("(15 ounce)", "(about 1 lb.)", "(ongeveer 200 g)", "(~8 ounce)"), or
 * null. A volume there ("(400 ml)") is no weight.
 */
export function bracketedGrams(
  text: string,
  rules: SpellingRules = BASE_SPELLING_RULES
): number | null {
  for (const match of text.matchAll(/\(([^()]*)/g)) {
    const tokens = match[1]!.trim().split(/\s+/);
    const folded = tokens.map((token) => foldName(token));
    const approximation = rules.approximately.find((phrase) =>
      phrase.every((word, index) => folded[index] === word)
    );
    const at = approximation?.length ?? 0;
    const quantity = /^[~±≈]?(\d+(?:[.,]\d+)?|[.,]\d+)(\p{L}*\.?)$/u.exec(tokens[at] ?? "");

    if (!quantity) continue;

    const value = Number(quantity[1]!.replace(",", "."));
    const unit = resolveUnit(quantity[2] || tokens[at + 1]);

    if (value > 0 && unit?.family === "mass") return value * unit.magnitude;
  }

  return null;
}

/**
 * The phrases of those entries, folded: what marks a line written without a
 * unit as seasoning ("salt to taste", "a pinch of nutmeg").
 */
export function seasoningPhrases(units: UnitsMap | null | undefined): string[] {
  const phrases = new Set<string>();

  for (const id of SEASONING_UNITS) {
    const unit = units?.[id];

    for (const name of [
      id.replace(/_/g, " "),
      ...(unit?.short ?? []).map((form) => form?.name),
      ...(unit?.plural ?? []).map((form) => form?.name),
      ...(unit?.alternates ?? []),
    ]) {
      const fold = foldName(name);

      if (fold.length > 1) phrases.add(fold);
    }
  }

  return [...phrases];
}

/**
 * A line as a stored estimate recognises it again: its food (or text), its
 * amount and its unit. An edit to any of them makes it another line.
 */
export function lineKey(
  line: Pick<NutritionLine, "name" | "amount" | "unit" | "ingredientId">
): string {
  return JSON.stringify([line.ingredientId ?? foldName(line.name), line.amount, line.unit ?? null]);
}

/** Where a move or merge re-pointed each food: old id to new. */
export type FoodTargets = ReadonlyMap<string, string>;

/**
 * Stored shares keyed again after their lines' foods were re-pointed, so a share is still found;
 * two whose keys become one add up. `foods` may differ per share (its line's). Null when none moved.
 */
export function rekeyedShares<S extends EstimatedLine>(
  shares: readonly S[],
  foods: FoodTargets | ((share: S) => FoodTargets)
): S[] | null {
  if (typeof foods !== "function" && foods.size === 0) return null;
  let changed = false;
  const byKey = new Map<string, S>();

  for (const share of shares) {
    const targets = typeof foods === "function" ? foods(share) : foods;
    const parsed: unknown = targets.size > 0 ? JSON.parse(share.key) : null;
    const food =
      Array.isArray(parsed) && typeof parsed[0] === "string" ? targets.get(parsed[0]) : undefined;
    const key =
      food === undefined ? share.key : JSON.stringify([food, ...(parsed as unknown[]).slice(1)]);
    const earlier = byKey.get(key);

    changed ||= food !== undefined;
    byKey.set(key, earlier ? addedShares(earlier, share) : { ...share, key });
  }

  return changed ? [...byKey.values()] : null;
}

/** A rewritten line's share keys: the keys it was counted by, the keys it is counted by now, and
 * whether it has one food before and after (false for none or several). */
export interface ShareCopy {
  from: readonly string[];
  to: readonly string[];
  singleFood: boolean;
}

/** Whether two `lineKey`s name the same food and amount and differ only in their unit. */
function onlyUnitChanged(from: string, to: string): boolean {
  const a: unknown = JSON.parse(from);
  const b: unknown = JSON.parse(to);

  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === 3 &&
    b.length === 3 &&
    typeof a[0] === "string" &&
    a[0] === b[0] &&
    a[1] === b[1] &&
    a[2] !== b[2]
  );
}

/**
 * Stored shares with a `from` share copied to `to` only when the line has one food before and
 * after (`singleFood`), the same food and amount with only the unit changed, the share is not
 * `combined`, and no share exists under `to`; an old key no line still has (`held`, or any `to`)
 * goes. Null when nothing changed.
 */
export function sharesCopied<S extends EstimatedLine>(
  shares: readonly S[],
  copies: readonly ShareCopy[],
  held: ReadonlySet<string>
): S[] | null {
  const stored = new Set(shares.map((share) => share.key));
  const targets = new Set(copies.flatMap((copy) => copy.to));
  const result: S[] = [];

  for (const share of shares) {
    const lines = copies.filter((copy) => copy.from.includes(share.key));

    if (lines.length === 0 || held.has(share.key) || targets.has(share.key)) result.push(share);
    if (share.combined) continue;
    for (const { from, to, singleFood } of lines) {
      if (!singleFood || from.length !== 1 || to.length !== 1) continue;
      const key = to[0]!;

      if (!onlyUnitChanged(from[0]!, key) || stored.has(key)) continue;
      stored.add(key);
      result.push({ ...share, key });
    }
  }

  return result.length === shares.length && result.every((share, index) => share === shares[index])
    ? null
    : result;
}

/** Two shares of one line as one: every number added. */
function addedShares<S extends EstimatedLine>(a: S, b: S): S {
  const extras = { ...a.extras };

  for (const [nutrient, value] of Object.entries(b.extras ?? {}) as Array<
    [keyof ExtraNutrients, number | undefined]
  >) {
    if (value !== undefined) extras[nutrient] = (extras[nutrient] ?? 0) + value;
  }

  return {
    ...a,
    combined: true,
    calories: a.calories + b.calories,
    fat: a.fat + b.fat,
    carbs: a.carbs + b.carbs,
    protein: a.protein + b.protein,
    ...(a.extras || b.extras ? { extras } : {}),
  };
}

function isSeasoning(line: NutritionLine, seasoning: readonly string[]): boolean {
  if (line.unit && (SEASONING_UNITS as readonly string[]).includes(line.unit)) return true;
  if (line.amount !== null && line.unit) return false;

  const name = foldName(line.name);

  return seasoning.some(
    (phrase) => name.startsWith(`${phrase} `) || name.endsWith(` ${phrase}`) || name === phrase
  );
}

/**
 * What one line weighs, and the facts it took to know; or the first thing
 * that stopped it: its amount, then its measure, then its food's numbers,
 * then the weight its measure goes through. A weight its brackets state
 * stands in for a measure or a fact the line lacks, never for one it has.
 */
function weigh(
  line: NutritionLine,
  facts: IngredientNutrition | undefined,
  rules: SpellingRules
):
  | { grams: number; through: NutritionFact<number> | null; numbers: NutritionFact<Per100g> }
  | { reason: LeftOutReason } {
  const { amount } = line;

  if (amount === null || !(amount > 0)) return { reason: "no-amount" };

  const unit = resolveUnit(line.unit);
  const counted = line.unit
    ? unit?.family === "count" ||
      PIECE_UNITS.has(line.unit.toLowerCase()) ||
      rules.sizes.has(foldName(line.unit))
    : true;
  const measured = !counted && (unit?.family === "mass" || unit?.family === "volume") ? unit : null;
  const written = bracketedGrams(line.name, rules);

  if (!counted && !measured && written === null) return { reason: "no-size" };
  if (!facts?.numbers) return { reason: "no-numbers" };

  const { numbers, pieceWeight, density } = facts;

  // A can or a jar holds what its brackets say: "1 can (400 g)".
  if (!counted && !measured) return { grams: amount * written!, through: null, numbers };
  if (!measured) {
    const pieces = amount * (unit?.magnitude ?? 1);

    if (pieceWeight) return { grams: pieces * pieceWeight.value, through: pieceWeight, numbers };

    // Each piece weighs what the brackets say: "2 (8 ounce) chicken breasts".
    return written === null
      ? { reason: "no-piece-weight" }
      : { grams: pieces * written, through: null, numbers };
  }
  if (measured.family === "mass") {
    return { grams: amount * measured.magnitude, through: null, numbers };
  }
  if (density) {
    return { grams: amount * measured.magnitude * density.value, through: density, numbers };
  }

  // The brackets weigh the whole measure: "2 tbsp (30 g) oil".
  return written === null
    ? { reason: "no-spoon-weight" }
    : { grams: written, through: null, numbers };
}

export function workOutNutrition({
  lines,
  servings,
  nutrition,
  seasoning,
  rules = BASE_SPELLING_RULES,
  estimate = null,
}: {
  lines: readonly NutritionLine[];
  servings: number | null;
  nutrition: ReadonlyMap<string, IngredientNutrition>;
  /** `seasoningPhrases` of the units map. */
  seasoning: readonly string[];
  /** The units map and ingredient words, for the sizes and the approximations a line is read by. */
  rules?: SpellingRules;
  /** The language model's stored share of the lines left out, if any. */
  estimate?: NutritionGapEstimate | null;
}): WorkedOutNutrition {
  const total = { calories: 0, fat: 0, carbs: 0, protein: 0 };
  const extras: ExtraNutrients = {};
  const knownGrams: Partial<Record<ExtraNutrient, number>> = {};
  let countedGrams = 0;
  const leftOut: LeftOutLine[] = [];
  const storedKeysOf = new Map<LeftOutLine, string[]>();
  const counted: CountedLine[] = [];
  const credits = new Set<NutritionCredit>();
  let borrowedCalories = 0;
  let household = false;

  for (const line of lines) {
    const weighed: ReturnType<typeof weigh> = isSeasoning(line, seasoning)
      ? { reason: "seasoning" }
      : weigh(line, line.ingredientId ? nutrition.get(line.ingredientId) : undefined, rules);

    if ("reason" in weighed) {
      const keys = line.keys ?? [lineKey(line)];
      const out: LeftOutLine = {
        lineId: line.id,
        name: line.name,
        ingredientId: line.ingredientId,
        key: keys[0]!,
        reason: weighed.reason,
        estimatedByAI: false,
      };

      leftOut.push(out);
      storedKeysOf.set(out, keys);
      continue;
    }

    const share = weighed.grams / 100;
    const used = [weighed.numbers, ...(weighed.through ? [weighed.through] : [])];
    const brought = {
      calories: weighed.numbers.value.kcal * share,
      fat: weighed.numbers.value.fat * share,
      carbs: weighed.numbers.value.carbs * share,
      protein: weighed.numbers.value.protein * share,
    };

    total.calories += brought.calories;
    total.fat += brought.fat;
    total.carbs += brought.carbs;
    total.protein += brought.protein;
    countedGrams += weighed.grams;
    for (const key of EXTRA_NUTRIENTS) {
      const per100g = weighed.numbers.value.extras?.[key];

      if (per100g === undefined) continue;
      extras[key] = (extras[key] ?? 0) + per100g * share;
      knownGrams[key] = (knownGrams[key] ?? 0) + weighed.grams;
    }
    counted.push({ lineId: line.id, name: line.name, grams: weighed.grams, ...brought });
    // AI's estimate is as much a guess as a parent's numbers.
    if (used.some((fact) => fact.borrowedFrom || fact.source.kind === "ai")) {
      borrowedCalories += brought.calories;
    }
    for (const fact of used) {
      const credit = creditOf(fact.source);

      if (credit) credits.add(credit);
      else if (fact.source.kind === "household") household = true;
    }
  }

  // Each line still left out takes the model's stored share of it, if there
  // is one. A line a household's own correction made countable simply counts;
  // the other lines keep their shares, and a line the share never covered,
  // or one edited since, stays listed as left out. Seasoning is never asked.
  const shareOf = new Map((estimate?.lines ?? []).map((line) => [line.key, line]));
  const share = { calories: 0, fat: 0, carbs: 0, protein: 0 };
  const sharedExtras: ExtraNutrients = {};
  const countedCombined = new Set<string>();

  for (const line of leftOut) {
    if (line.reason === "seasoning") continue;
    // A food two stored foods read as takes both their shares.
    for (const key of storedKeysOf.get(line) ?? []) {
      const stored = shareOf.get(key);

      if (!stored) continue;
      line.estimatedByAI = true;
      // A combined share already holds every line of its key.
      if (stored.combined && countedCombined.has(key)) continue;
      if (stored.combined) countedCombined.add(key);
      share.calories += stored.calories;
      share.fat += stored.fat;
      share.carbs += stored.carbs;
      share.protein += stored.protein;
      for (const nutrient of EXTRA_NUTRIENTS) {
        const value = stored.extras?.[nutrient];

        if (value !== undefined) sharedExtras[nutrient] = (sharedExtras[nutrient] ?? 0) + value;
      }
    }
  }

  const estimatedByAI = leftOut.some((line) => line.estimatedByAI);
  const divisor = servings && servings > 0 ? servings : 1;
  const perServing =
    counted.length > 0 || estimatedByAI
      ? {
          calories: total.calories / divisor + share.calories,
          fat: total.fat / divisor + share.fat,
          carbs: total.carbs / divisor + share.carbs,
          protein: total.protein / divisor + share.protein,
          extras: Object.fromEntries(
            EXTRA_NUTRIENTS.flatMap((key) =>
              extras[key] === undefined && sharedExtras[key] === undefined
                ? []
                : [[key, (extras[key] ?? 0) / divisor + (sharedExtras[key] ?? 0)]]
            )
          ),
        }
      : null;
  // A share the model estimated covers its own line; the dataset lines'
  // coverage is by weight, as only they have one.
  const extrasCoverage: Partial<Record<ExtraNutrient, number>> = Object.fromEntries(
    Object.keys(perServing?.extras ?? {}).map((key) => [
      key,
      countedGrams > 0 ? (knownGrams[key as ExtraNutrient] ?? 0) / countedGrams : 1,
    ])
  );

  return {
    perServing,
    extrasCoverage,
    leftOut,
    counted,
    estimated:
      estimatedByAI ||
      (borrowedCalories > 0 && borrowedCalories >= ESTIMATED_SHARE * total.calories),
    credits: NUTRITION_CREDITS.filter((credit) => credits.has(credit)),
    household,
  };
}
