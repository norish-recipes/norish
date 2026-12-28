/** How a Planned Meal's groceries follow it: what its servings, or its deletion, do to the list. */

import { mergeKey } from "./grocery-names";
import { groupBy } from "./group-by";

/** What one add put on the list for a meal: its live share of one grocery line. */
export interface MealShare {
  id: string;
  /** The line it is on, kept once that is gone: bought, or no longer needed. */
  groceryId: string | null;
  recipeIngredientId: string | null;
  name: string | null;
  unit: string | null;
  /** The amount added at `servings`, never rewritten; null for none, 0 on a line made for an extra. */
  amount: number | null;
  servings: number;
  /** What its line holds for the meal, or held when it was ticked or left the list; on a line that
   * went as servings fell, what was cut from it by hand. */
  held: number;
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
export const foodKey = ({
  recipeIngredientId,
  name,
  unit,
  amount,
}: Pick<MealShare, "recipeIngredientId" | "name" | "unit" | "amount">) =>
  JSON.stringify([recipeIngredientId, mergeKey(name), mergeKey(unit), amount === null]);

/**
 * What a meal at `servings` (0 once deleted) does to its lines: its total there, less what is ticked
 * or bought, is what its open lines hold; each changes by the difference (ADR-0030 `amount`).
 */
export function followServings(
  shares: readonly MealShare[],
  lines: readonly FollowedLine[],
  servings: number
): MealGroceryChanges {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const amounts = new Map(lines.map((line) => [line.id, line.amount]));
  const result: MealGroceryChanges = { changed: [], gone: [], added: [], held: new Map() };
  const lineOf = ({ groceryId }: MealShare) => (groceryId ? lineById.get(groceryId) : undefined);
  const isOpen = (share: MealShare) => lineOf(share)?.isDone === false;

  if (servings === 0) {
    for (const [lineId, own] of groupBy(shares.filter(isOpen), (share) => share.groceryId!)) {
      const { amount, shared } = lineById.get(lineId)!;
      const left = rounded(
        (amount ?? 0) - own.reduce((sum, share) => sum + rounded(share.held), 0)
      );

      if (!shared) result.gone.push(lineId);
      // Cut by hand to no more than this meal's part, it keeps its amount for the others.
      else if (left > 0 && left !== amount) result.changed.push({ id: lineId, amount: left });
    }

    return result;
  }

  for (const food of groupBy(shares, foodKey).values()) {
    if (food[0]!.amount === null) continue;
    // An open line whose amount was removed by hand takes no change, and covers what it held.
    const open = food.filter((share) => isOpen(share) && lineOf(share)!.amount !== null);
    const covered = food.reduce((sum, share) => sum + (open.includes(share) ? 0 : share.held), 0);
    const wanted = food.reduce(
      (sum, share) => sum + (share.amount! * servings) / share.servings,
      0
    );
    const needed = Math.max(0, wanted - covered);

    if (open.length === 0) {
      const amount = Math.min(rounded(needed), MAX_AMOUNT);

      // Left alone while all of the food is on open lines without an amount.
      if (amount > 0 && !food.every(isOpen)) {
        result.added.push({ share: food.find(lineOf) ?? food[0]!, amount });
      }
      continue;
    }
    // Off the last lines first, as they hold the extras, and back onto the last: there and back is equal.
    const holding = open.filter((share) => share.held !== 0);
    const order = [...(holding.length > 0 ? holding : open)].reverse();
    let change = needed - open.reduce((sum, share) => sum + share.held, 0);

    // Twice: a shared line that can't give all that is asked may still give what the others leave.
    for (const share of [...order, ...order]) {
      if (rounded(change) === 0) break;
      const { id, shared } = lineOf(share)!;
      const held = result.held.get(share.id) ?? share.held;
      const left = held + change;
      const next = rounded(left) > 0 ? left : 0;
      const amount = rounded(amounts.get(id)! + rounded(next) - rounded(held));

      if (amount > MAX_AMOUNT || (shared && amount <= 0)) continue;
      // What was cut by hand can't come off again: it stays held, as if bought.
      const kept = next - Math.min(0, amount);

      change -= kept - held;
      result.held.set(share.id, kept);
      amounts.set(id, Math.max(0, amount));
    }
  }

  for (const { id, amount: before } of lines) {
    const amount = amounts.get(id)!;

    if (amount === before) continue;
    if (amount === 0) result.gone.push(id);
    else result.changed.push({ id, amount });
  }

  return result;
}
