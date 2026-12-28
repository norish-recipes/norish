/** What _Add planned meals_ starts ticked, and its lines a food at a time. */
import type { UnitsMap } from "@norish/config/zod/server-config";
import type { PantryIngredientDto } from "@norish/shared/contracts";
import {
  groupingUnit,
  normalizeIngredientNameForGrouping,
  totalDecimals,
  totalOf,
} from "@norish/shared/lib/grocery-grouping";

import type { ScaledFood } from "./use-lines-to-buy";

/** A meal's food to buy, its id told apart from the same recipe's in another meal. */
export type MealFood = ScaledFood & { mealId: string };

/** One food of one meal, as edited in the panel. */
export type MealLine = {
  id: string;
  mealId: string;
  food: MealFood;
  name: string;
  amount: number | null;
  unit: string | null;
  /** An edited line is only text, so it shows no food's icon. */
  ingredientId: string | null;
  /** The entries at home that cover it, soonest first; none for a line to buy. */
  stock: PantryIngredientDto[];
};

export type TickState = "all" | "some" | "none";

/** One food over every meal that uses it, with what its ticked lines add up to. */
export type FoodRow = Pick<MealLine, "name" | "amount" | "unit" | "ingredientId"> & {
  id: string;
  lines: MealLine[];
  /** The meals that use it, each once. */
  mealIds: string[];
  ticked: TickState;
  /** What its amount shows, as the grocery list shows the total of these lines. */
  decimals: 1 | 2;
};

/** The stock a line is told short against: its entries and measure, and how much of it they hold.
 * Null where the two can't be compared, as where either says no amount. */
function measuredStock({ stock, amount, unit }: MealLine, units: UnitsMap) {
  if (stock.length === 0 || amount === null) return null;
  const { measure, size } = groupingUnit(unit, units);
  let held = 0;

  for (const entry of stock) {
    const of = groupingUnit(entry.unit, units);

    if (entry.amount === null || of.measure !== measure) return null;
    held += entry.amount * of.size;
  }
  const ids = stock.map((entry) => entry.id).sort((a, b) => a.localeCompare(b));

  return { key: JSON.stringify([measure, ...ids]), held, needed: amount * size };
}

/** The lines of the meals `isOn` that start ticked: what to buy, and what the Pantry holds less of
 * than those meals need of it together. */
export function linesToTick(
  lines: readonly MealLine[],
  isOn: (mealId: string) => boolean,
  units: UnitsMap
): Set<string> {
  const on = lines
    .filter((line) => isOn(line.mealId))
    .map((line) => ({ line, stock: measuredStock(line, units) }));
  const needed = new Map<string, number>();

  for (const { stock } of on) {
    if (stock) needed.set(stock.key, (needed.get(stock.key) ?? 0) + stock.needed);
  }

  return new Set(
    on.flatMap(({ line, stock }) =>
      // The margin is the float noise of adding amounts up.
      line.stock.length === 0 || (stock && needed.get(stock.key)! > stock.held + 1e-6)
        ? [line.id]
        : []
    )
  );
}

export const tickStateOf = (lines: readonly MealLine[], ticked: ReadonlySet<string>): TickState => {
  const count = lines.filter((line) => ticked.has(line.id)).length;

  return count === 0 ? "none" : count === lines.length ? "all" : "some";
};

/** "3 of 8 selected": one ticked in part counts. */
export const countOf = (states: readonly TickState[]) => ({
  selected: states.filter((state) => state !== "none").length,
  total: states.length,
});

/** These lines a food at a time, grouped and added up as the grocery list does, by name. */
export function foodRows(
  lines: readonly MealLine[],
  ticked: ReadonlySet<string>,
  units: UnitsMap,
  locale: string
): FoodRow[] {
  const groups = new Map<string, MealLine[]>();

  for (const line of lines) {
    const { measure } = groupingUnit(line.unit, units);
    const key = `${normalizeIngredientNameForGrouping(line.name)}|${measure}`;

    groups.set(key, [...(groups.get(key) ?? []), line]);
  }

  return [...groups]
    .map(([id, own]): FoodRow => {
      const state = tickStateOf(own, ticked);
      const counted = state === "none" ? own : own.filter((line) => ticked.has(line.id));
      const total = counted.every((line) => line.amount === null)
        ? { amount: null, unit: counted[0]!.unit }
        : totalOf(
            counted.map((line) => ({
              amount: line.amount ?? 1,
              unit: groupingUnit(line.unit, units).unit,
            }))
          );

      return {
        id,
        name: own[0]!.name,
        amount: total.amount,
        unit: total.unit || null,
        ingredientId: own[0]!.ingredientId,
        lines: own,
        mealIds: [...new Set(own.map(({ mealId }) => mealId))],
        ticked: state,
        decimals: totalDecimals(counted),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}
