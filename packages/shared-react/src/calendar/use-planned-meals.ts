import { useState } from "react";

import { PLANNED_MEALS_DAYS_MAX } from "@norish/shared/contracts/zod/device-preferences";
import { addDays, dateKey, parseDateKey } from "@norish/shared/lib/helpers";

import { useConnectivity } from "../offline/react/connectivity";
import { useToday } from "../reader";
import { groupTodayItemsBySlot, TODAY_MEAL_SLOTS } from "./todays-meals";
import { useCalendarMutations } from "./use-calendar-mutations";
import { useCalendarItems } from "./use-calendar-query";
import { useCalendarSubscription } from "./use-calendar-subscription";

/**
 * The household's own meals of the next `days` days, today first, to add groceries for: no notes,
 * and nothing from a plan shared with it. Servings changed here stay here until `saveServings`.
 */
export function usePlannedMeals(days: number) {
  const today = useToday();
  const { isOffline } = useConnectivity();
  const { savePlannedServings } = useCalendarMutations();
  const [changed, setChanged] = useState<Record<string, number>>({});
  const dayAhead = (ahead: number) => dateKey(addDays(parseDateKey(today), ahead));
  // Always the most days, so another day more or less is never read again.
  const read = useCalendarItems({ startISO: today, endISO: dayAhead(PLANNED_MEALS_DAYS_MAX - 1) });

  useCalendarSubscription();

  // What other ranges know of these days may leave some out, so it only does while offline.
  const isRead = read.dataUpdatedAt > 0 || (isOffline && read.data !== undefined);
  const planned = isRead
    ? (read.data ?? []).filter(({ itemType, date }) => {
        return itemType === "recipe" && date >= today && date <= dayAhead(days - 1);
      })
    : [];
  const dates = [...new Set(planned.map((item) => item.date))].sort((a, b) => a.localeCompare(b));
  const items = dates.flatMap((date) => {
    const slots = groupTodayItemsBySlot(planned.filter((item) => item.date === date));

    return TODAY_MEAL_SLOTS.flatMap((slot) => slots[slot]);
  });
  const plannedAt = (item: (typeof items)[number]) => item.servings ?? item.recipeServings ?? 1;

  return {
    today,
    meals: items.map((item) => ({
      id: item.id,
      date: item.date,
      slot: item.slot,
      name: item.recipeName ?? item.title ?? "",
      recipeId: item.recipeId,
      servings: changed[item.id] ?? plannedAt(item),
    })),
    isLoading: !isRead && !isOffline && (read.isFetching || !read.isError),
    isFailed: !isRead && (isOffline || (read.isError && !read.isFetching)),
    retry: () => void read.refetch(),
    setServings: (id: string, servings: number) =>
      setChanged((prev) => ({ ...prev, [id]: servings })),
    /** Saves the servings changed here on their meals; false where one was not saved. */
    saveServings: async () => {
      const toSave = items.flatMap((item) => {
        const servings = changed[item.id];

        return servings === undefined || servings === plannedAt(item) ? [] : [{ item, servings }];
      });
      const saved = await Promise.all(
        toSave.map(({ item, servings }) => savePlannedServings(item, servings))
      );

      return saved.every((meal, index) => meal !== toSave[index]!.item);
    },
  };
}
