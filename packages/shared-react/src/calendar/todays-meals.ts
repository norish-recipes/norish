import type { PlannedItemFromQuery, Slot } from "@norish/shared/contracts";

import type { CalendarEntry } from "./plan-entries";
import { byPlanOrder } from "./plan-entries";

export const TODAY_MEAL_SLOTS: Slot[] = ["Breakfast", "Lunch", "Dinner", "Snack"];

export const slotTranslationKeys: Record<Slot, "breakfast" | "lunch" | "dinner" | "snack"> = {
  Breakfast: "breakfast",
  Lunch: "lunch",
  Dinner: "dinner",
  Snack: "snack",
};

type PlannedItemSubtitleLabels = {
  note: string;
  serving: string;
  servings: string;
};

/** Whether a planned recipe is one the household may not view (any more): its title alone shows. */
export function isRecipeOutOfView(item: Pick<PlannedItemFromQuery, "itemType" | "recipeId">) {
  return item.itemType === "recipe" && item.recipeId === null;
}

/** Whether a planned item opens a recipe; a note, or a recipe out of view, has none. */
export function isRecipeItem(
  item: PlannedItemFromQuery
): item is PlannedItemFromQuery & { recipeId: string } {
  return item.itemType === "recipe" && item.recipeId !== null;
}

/** The planned meal's servings where they are not the recipe's own. */
export function ownServings(item: Pick<PlannedItemFromQuery, "servings" | "recipeServings">) {
  return item.servings && item.servings !== item.recipeServings ? item.servings : undefined;
}

/** The servings a meal is planned at: those asked for, else the recipe's; whole, from one (a
 * page's may be a half). Undefined while neither is known: the server takes the recipe's. */
export function servingsToPlan(asked: number | undefined, recipeServings?: number | null) {
  const servings = asked ?? recipeServings;

  return servings ? Math.max(1, Math.round(servings)) : undefined;
}

export function getPlannedItemTitle(item: PlannedItemFromQuery | undefined, fallback: string) {
  if (!item) return fallback;

  return item.recipeName ?? item.title ?? fallback;
}

/** A recipe entry's details apart, so a screen can set its servings off from the rest. */
export function plannedItemDetails(
  item: PlannedItemFromQuery,
  labels: PlannedItemSubtitleLabels
) {
  return {
    servings: item.servings
      ? `${item.servings} ${item.servings === 1 ? labels.serving : labels.servings}`
      : null,
    calories: item.calories ? `${item.calories} kcal` : null,
  };
}

export function buildPlannedItemSubtitle(
  item: PlannedItemFromQuery | undefined,
  labels: PlannedItemSubtitleLabels
) {
  if (!item) return null;
  if (item.itemType === "note") return labels.note;

  const { servings, calories } = plannedItemDetails(item, labels);
  const details = [servings, calories].filter(Boolean);

  return details.length > 0 ? details.join(" / ") : null;
}

/** Each slot's entries in the order a plan holds them, the Reader's own before a shared plan's. */
export function groupTodayItemsBySlot<T extends CalendarEntry>(items: T[]) {
  const grouped: Record<Slot, T[]> = {
    Breakfast: [],
    Lunch: [],
    Dinner: [],
    Snack: [],
  };

  for (const item of items) {
    grouped[item.slot].push(item);
  }

  for (const slot of TODAY_MEAL_SLOTS) {
    grouped[slot].sort(byPlanOrder);
  }

  return grouped;
}

/**
 * The meal someone opening the dashboard most likely means: breakfast until
 * ten, lunch until two, dinner after. A snack is never the next meal.
 */
// ponytail: fixed meal hours; make them a household setting if anyone asks.
export function nextMealSlot(hour: number): Slot {
  if (hour < 10) return "Breakfast";
  if (hour < 14) return "Lunch";

  return "Dinner";
}

/** The first of `slots` at or after `slot` in the day's order, if any. */
export function firstSlotFrom(slots: Slot[], slot: Slot): Slot | undefined {
  const from = TODAY_MEAL_SLOTS.indexOf(slot);

  return slots.find((candidate) => TODAY_MEAL_SLOTS.indexOf(candidate) >= from);
}
