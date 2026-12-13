import type { FoodName } from "./ingredient-names";
import type { PantryEntryFields } from "./pantry";
import { addDays, dateKey, parseDateKey } from "./helpers";
import { ingredientDisplayName } from "./ingredient-names";
import { isPantryEntryExpired } from "./pantry";

type Entry = FoodName & Pick<PantryEntryFields, "expiryDate" | "runOut">;

// Not only null: a Pantry cached by 0.28 has no such field.
const isDatedStock = (entry: Entry, today: string): entry is Entry & { expiryDate: string } =>
  !!entry.expiryDate && !entry.runOut && !isPantryEntryExpired(entry, today);

/** The permission prompt still applies when today's notification time has passed. */
export function hasDatedStock(entries: readonly Entry[], today: string) {
  return entries.some((entry) => isDatedStock(entry, today));
}

/** The next 30 mornings with a notification, leaving the other slots for timers. */
export function planPantryNotifications(entries: readonly Entry[], now: number, locale: string) {
  const days = new Map<number, Set<string>>();
  const today = dateKey(new Date(now));

  for (const entry of entries) {
    if (!isDatedStock(entry, today)) continue;
    const at = addDays(parseDateKey(entry.expiryDate), -1, 9).getTime();

    if (at <= now) continue;
    const foods = days.get(at) ?? new Set<string>();

    foods.add(ingredientDisplayName(entry, locale));
    days.set(at, foods);
  }

  return [...days]
    .sort(([a], [b]) => a - b)
    .slice(0, 30)
    .map(([at, foods]) => ({ at, names: [...foods].sort((a, b) => a.localeCompare(b, locale)) }));
}
