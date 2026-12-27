/** How a Planned Meal's groceries follow it: what its servings, or its deletion, do to the list. */

import { mergeKey } from "./grocery-names";
import { groupBy } from "./group-by";

/** What one add put on the list for a meal: its share of one grocery line. */
export interface MealShare {
  id: string;
  /** The line it is on, kept once that line is gone; null once the line was renamed. */
  groceryId: string | null;
  recipeIngredientId: string | null;
  name: string | null;
  unit: string | null;
  /** The amount added at `servings`, never rewritten; null for none, 0 on a line made for an extra. */
  amount: number | null;
  /** For an extra, the meal's servings when `held` was last written. */
  servings: number;
  /** What its line holds for the meal, or held when it was ticked or left the list. */
  held: number;
  /** Its line left the list open, or was renamed: that part of the food stays off. */
  off: boolean;
}

/** A line shares are on; one that left the list ticked is in no list of these. */
export interface FollowedLine {
  id: string;
  amount: number | null;
  isDone: boolean;
  /** It also holds another meal's share, or an add no meal follows. */
  shared: boolean;
}

export interface MealGroceryChanges {
  changed: Array<{ id: string; amount: number }>;
  /** Lines that were only for this meal, which needs nothing of them any more. */
  gone: string[];
  /** Extra needed where no open line is left to raise: a new line like `share`'s. */
  added: Array<{ share: MealShare; amount: number }>;
  /** What the shares that hold another amount now hold. */
  held: Map<string, number>;
}

/** The most a grocery's amount can be stored as. */
const MAX_AMOUNT = 9_999_999.999;
const rounded = (amount: number) => Math.round(amount * 1000) / 1000;

/** Two shares of one food: the same recipe line, name and unit, both with an amount or both without. */
const foodKey = ({ recipeIngredientId, name, unit, amount }: MealShare) =>
  JSON.stringify([recipeIngredientId, mergeKey(name), mergeKey(unit), amount === null]);

const addedAt = (shares: readonly MealShare[], servings: number) =>
  shares.reduce((sum, share) => sum + (share.amount! * servings) / share.servings, 0);

/**
 * What a food needs at `servings`, less what was declined of it. A declined add drops out whole, unless
 * the first live share is an extra or holds nothing: then that one needs what the add didn't cover.
 */
function wantedAt(food: readonly MealShare[], servings: number): number {
  const first = food.findIndex((share) => !share.off && share.amount !== 0 && share.held !== 0);
  const before = first < 0 ? food : food.slice(0, first);
  const carried = before.some((share) => !share.off) ? before : [];
  const live = food.slice(before.length).filter((share) => !share.off);
  const declined = carried.reduce(
    (sum, share) => sum + (share.off && share.amount !== 0 ? share.held : 0),
    0
  );
  let wanted = Math.max(0, addedAt(carried, servings) - declined) + addedAt(live, servings);

  // A declined extra covers only the part of the need it was asked for: what it held, up to its servings.
  for (const extra of food.filter((share) => share.off && share.amount === 0)) {
    const earlier = food.slice(0, food.indexOf(extra));
    const adds = earlier.filter((share) => carried.includes(share) || live.includes(share));
    const from = Math.max(0, addedAt(adds, extra.servings) - extra.held);

    wanted -= Math.min(extra.held, Math.max(0, addedAt(adds, servings) - from));
  }

  return wanted;
}

/**
 * What a meal at `servings` (0 once deleted) does to its lines: its total there, less what is ticked,
 * bought or declined, is what its open lines hold; each changes by the difference (ADR-0030 `amount`).
 */
export function followServings(
  shares: readonly MealShare[],
  lines: readonly FollowedLine[],
  servings: number
): MealGroceryChanges {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const result: MealGroceryChanges = { changed: [], gone: [], added: [], held: new Map() };
  const lineOf = ({ groceryId, off }: MealShare) =>
    groceryId && !off ? lineById.get(groceryId) : undefined;
  const isOpen = (share: MealShare) => lineOf(share)?.isDone === false;
  const heldNow = (share: MealShare) => result.held.get(share.id) ?? share.held;
  const hold = (share: MealShare, amount: number) => {
    if (amount !== share.held) result.held.set(share.id, amount);
  };

  for (const food of groupBy(shares, foodKey).values()) {
    if (servings === 0) {
      for (const share of food.filter(isOpen)) hold(share, 0);
      continue;
    }
    if (food[0]!.amount === null || food.every((share) => share.off)) continue;
    // A line whose amount was removed by hand takes no change, and covers what it held.
    const open = food.filter((share) => isOpen(share) && lineOf(share)!.amount !== null);
    const bought = food.filter((share) => !share.off && !open.includes(share));
    const covered = bought.reduce((sum, share) => sum + share.held, 0);
    const needed = Math.max(0, wantedAt(food, servings) - covered);

    if (open.length === 0) {
      const amount = Math.min(rounded(needed), MAX_AMOUNT);

      if (amount > 0 && !food.some((share) => lineOf(share)?.amount === null)) {
        result.added.push({ share: food.find(lineOf) ?? food.find((s) => !s.off)!, amount });
      }
      continue;
    }
    // The first line takes a rise; a drop comes off the last lines first, as they hold the extras.
    let change = needed - open.reduce((sum, share) => sum + share.held, 0);

    for (const share of change > 0 ? open : [...open].reverse()) {
      const next = Math.max(0, share.held + change);

      change -= next - share.held;
      hold(share, next);
    }
  }

  for (const [lineId, own] of groupBy(shares.filter(isOpen), (s) => s.groceryId!)) {
    const line = lineById.get(lineId)!;
    const change = rounded(
      own.reduce((sum, share) => sum + rounded(heldNow(share)) - rounded(share.held), 0)
    );
    const amount = line.amount === null ? null : rounded(line.amount + change);
    const unneeded = own.every((share) => rounded(heldNow(share)) === 0);

    // Also a line cut by hand to no more than what comes off it; another's part keeps it.
    if (!line.shared && (servings === 0 || (change < 0 && (unneeded || amount! <= 0)))) {
      result.gone.push(lineId);
    } else if (amount !== null && change !== 0) {
      if (amount > 0 && amount <= MAX_AMOUNT) result.changed.push({ id: lineId, amount });
      // A line that can't take the change keeps its amount, and its shares what they held of it.
      else for (const share of own) result.held.delete(share.id);
    }
  }

  return result;
}
