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
  /** What its line holds for the meal, or held when it was ticked or left the list. */
  held: number;
  /** What members cut from that by hand: the meal asks for it no more, as if bought. */
  cut: number;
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
 * What a line's shares hold and had cut once a member makes its amount `amount`: a cut below what they
 * hold is shared out over them by size, this once. More than they hold is the member's own.
 */
export function shareOutCut(
  shares: ReadonlyArray<Pick<MealShare, "id" | "held" | "cut">>,
  amount: number
): Map<string, Pick<MealShare, "held" | "cut">> {
  const parts = new Map<string, Pick<MealShare, "held" | "cut">>();
  let pool = rounded(shares.reduce((sum, share) => sum + rounded(share.held), 0));
  let left = Math.max(0, amount);

  if (left >= pool) return parts;
  for (const share of shares) {
    const part = rounded(share.held);

    if (part === 0) continue;
    const held = rounded((part * left) / pool);

    parts.set(share.id, { held, cut: share.cut + share.held - held });
    pool = rounded(pool - part);
    left = rounded(left - held);
  }

  return parts;
}

/**
 * What a meal at `servings` (0 once deleted) does to its lines: its total there, less what is ticked,
 * bought or cut by hand, is what its open lines hold; each changes by the difference (ADR-0030 `amount`).
 */
export function followServings(
  shares: readonly MealShare[],
  lines: readonly FollowedLine[],
  servings: number
): MealGroceryChanges {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  // A merge counts a line without an amount as one.
  const amounts = new Map(lines.map((line) => [line.id, line.amount ?? 1]));
  const result: MealGroceryChanges = { changed: [], gone: [], added: [], held: new Map() };
  const lineOf = ({ groceryId }: MealShare) => (groceryId ? lineById.get(groceryId) : undefined);
  const isOpen = (share: MealShare) => lineOf(share)?.isDone === false;

  if (servings === 0) {
    for (const [lineId, own] of groupBy(shares.filter(isOpen), (share) => share.groceryId!)) {
      const { amount, shared } = lineById.get(lineId)!;
      const left = rounded(
        (amount ?? 0) - own.reduce((sum, share) => sum + rounded(share.held), 0)
      );

      if (!shared || (amount !== null && left <= 0)) result.gone.push(lineId);
      else if (amount !== null && left !== amount)
        result.changed.push({ id: lineId, amount: left });
    }

    return result;
  }

  for (const food of groupBy(shares, foodKey).values()) {
    if (food[0]!.amount === null) continue;
    const open = food.filter(isOpen);
    const covered = food.reduce(
      (sum, share) => sum + (isOpen(share) ? 0 : share.held) + share.cut,
      0
    );
    const wanted = food.reduce(
      (sum, share) => sum + (share.amount! * servings) / share.servings,
      0
    );
    const needed = Math.max(0, wanted - covered);

    if (open.length === 0) {
      const amount = Math.min(rounded(needed), MAX_AMOUNT);

      if (amount > 0) result.added.push({ share: food.find(lineOf) ?? food[0]!, amount });
      continue;
    }
    // Off the last lines first, as they hold the extras, and back onto the last: there and back is equal.
    const holding = open.filter((share) => share.held !== 0);
    const order = [...(holding.length > 0 ? holding : open)].reverse();
    let change = needed - open.reduce((sum, share) => sum + share.held, 0);

    for (const share of order) {
      if (rounded(change) === 0) break;
      const id = share.groceryId!;
      const left = share.held + change;
      const next = rounded(left) > 0 ? left : 0;
      const amount = rounded(amounts.get(id)! + rounded(next) - rounded(share.held));

      if (amount > MAX_AMOUNT) continue;
      change -= next - share.held;
      result.held.set(share.id, next);
      amounts.set(id, amount);
    }
  }

  for (const { id, amount: before } of lines) {
    const amount = amounts.get(id)!;

    if (amount === (before ?? 1)) continue;
    if (amount <= 0) result.gone.push(id);
    else result.changed.push({ id, amount });
  }

  return result;
}
