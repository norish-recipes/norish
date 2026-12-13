import type { FoodName } from "./ingredient-names";
import type { PantryEntryFields } from "./pantry";
import { dateKey, parseDateKey } from "./helpers";
import { ingredientDisplayName } from "./ingredient-names";
import { isPantryEntryExpired } from "./pantry";

type Entry = FoodName & Pick<PantryEntryFields, "expiryDate" | "runOut">;

/** The permission prompt still applies when today's reminder time has passed. */
export function hasDatedStock(entries: readonly Entry[], today: string) {
  return entries.some(
    (entry) => entry.expiryDate && !entry.runOut && !isPantryEntryExpired(entry, today)
  );
}

/** The next 30 mornings with a reminder, leaving the other notification slots for timers. */
export function planPantryNotifications(entries: readonly Entry[], now: number, locale: string) {
  const days = new Map<number, Set<string>>();
  const today = dateKey(new Date(now));

  for (const entry of entries) {
    if (!entry.expiryDate || entry.runOut || isPantryEntryExpired(entry, today)) continue;
    const morning = parseDateKey(entry.expiryDate);

    morning.setDate(morning.getDate() - 1);
    const at = morning.setHours(9, 0, 0, 0);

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
