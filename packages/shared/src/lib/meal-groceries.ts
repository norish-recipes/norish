/** How a Planned Meal's groceries follow it: what its servings, or its deletion, do to the list. */

import { groupBy } from "./group-by";

/** What one add put on the list for a meal: its share of one grocery line. */
export interface MealShare {
  id: string;
  /** The line it is on, kept once that line is gone; null once the line was renamed. */
  groceryId: string | null;
  recipeIngredientId: string | null;
  name: string | null;
  unit: string | null;
  /** The amount added at `servings`; null for a food without one, 0 on a line made for an extra. */
  amount: number | null;
  servings: number;
  /** What the line holds for the meal now, worked out at `heldServings`. */
  held: number;
  heldServings: number;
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
  /** What each share the change was worked out for holds at the new servings, unchanged or not. */
  held: Map<string, number>;
}

/** The most a grocery's amount can be stored as. */
const MAX_AMOUNT = 9_999_999.999;
const rounded = (amount: number) => Math.round(amount * 1000) / 1000;

/** Two shares of one food: the same recipe line, name and unit, both with an amount or both without. */
const foodKey = ({ recipeIngredientId, name, unit, amount }: MealShare) =>
  JSON.stringify([
    recipeIngredientId,
    name?.trim().toLowerCase(),
    unit?.trim().toLowerCase(),
    amount === null,
  ]);

/**
 * What a meal at `servings` (0 once deleted) does to its lines: its total there, less what is ticked
 * or bought, is what its open lines hold, and each line changes by the difference (ADR-0030 `amount`).
 */
export function followServings(
  shares: readonly MealShare[],
  lines: readonly FollowedLine[],
  servings: number
): MealGroceryChanges {
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const foods = groupBy(shares, foodKey);
  const result: MealGroceryChanges = { changed: [], gone: [], added: [], held: new Map() };
  const openLineOf = ({ groceryId, off }: MealShare) => {
    const line = groceryId && !off ? lineById.get(groceryId) : undefined;

    return line?.isDone ? undefined : line;
  };

  for (const food of foods.values()) {
    const open = food.filter(openLineOf);

    if (food[0]!.amount === null) {
      for (const share of open) result.held.set(share.id, servings > 0 ? share.held : 0);
      continue;
    }
    let perServing = 0;
    let bought = 0;

    for (const share of food) {
      perServing += share.amount! / share.servings;
      if (share.off) {
        perServing -= share.held / share.heldServings;
      } else if (!openLineOf(share)) {
        bought += share.held;
        result.held.set(share.id, share.held);
      }
    }
    const needed = Math.max(0, perServing * servings - bought);

    if (open.length === 0) {
      const amount = Math.min(rounded(needed), MAX_AMOUNT);

      if (amount > 0) result.added.push({ share: food.find((s) => !s.off) ?? food[0]!, amount });
      continue;
    }
    // The first line takes a rise; a drop comes off the last lines first, as they hold the extras.
    let change = needed - open.reduce((sum, share) => sum + share.held, 0);

    for (const share of change > 0 ? open : [...open].reverse()) {
      const next = Math.max(0, share.held + change);

      change -= next - share.held;
      result.held.set(share.id, next);
    }
  }

  for (const [lineId, own] of groupBy(shares.filter(openLineOf), (s) => s.groceryId!)) {
    const line = lineById.get(lineId)!;
    const next = (share: MealShare) => rounded(result.held.get(share.id)!);
    const change = own.reduce((sum, share) => sum + next(share) - rounded(share.held), 0);

    if (!line.shared && own.every((s) => next(s) === 0) && (servings === 0 || change < 0)) {
      result.gone.push(lineId);
    } else if (line.amount !== null && rounded(change) !== 0) {
      const amount = rounded(line.amount + change);

      // A line cut by hand to less than the difference stays as it is, and so do its shares.
      if (amount > 0 && amount <= MAX_AMOUNT) result.changed.push({ id: lineId, amount });
      else for (const share of own) result.held.delete(share.id);
    }
  }

  return result;
}
