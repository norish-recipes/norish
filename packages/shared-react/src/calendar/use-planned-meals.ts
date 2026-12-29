import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import { PLANNED_MEALS_DAYS_MAX } from "@norish/shared/contracts/zod/device-preferences";
import { addDays, dateKey, parseDateKey } from "@norish/shared/lib/helpers";

import { useConnectivity } from "../offline/react/connectivity";
import { useOverdue } from "../offline/react/use-overdue";
import { useToday } from "../reader";
import { useTRPC } from "../trpc";
import { groupTodayItemsBySlot, TODAY_MEAL_SLOTS } from "./todays-meals";
import { useCalendarMutations } from "./use-calendar-mutations";
import { calendarInput, useCalendarItems } from "./use-calendar-query";
import { useCalendarSubscription } from "./use-calendar-subscription";

/**
 * The household's own meals of the next `days` days, today first, to add groceries for: no notes,
 * and nothing from a plan shared with it. Changed servings show at once, and are saved with one write
 * as their popover closes (`saveServings`) or the panel goes.
 */
export function usePlannedMeals(days: number) {
  const trpc = useTRPC();
  const today = useToday();
  const { isOffline } = useConnectivity();
  const { savePlannedServings } = useCalendarMutations();
  // Shown until its save settles; the plan holds it from then on, or its own again.
  const [changed, setChanged] = useState<Record<string, number>>({});
  /** Each change on its way, and whether it is saved; a refused one until the plan is read again. */
  const savingRef = useRef(new Set<Promise<boolean>>());
  const unsavedRef = useRef(new Map<string, { item: PlannedItemFromQuery; servings: number }>());
  const dayAhead = (ahead: number) => dateKey(addDays(parseDateKey(today), ahead));
  // Always the most days, so another day more or less is never read again.
  const range = { startISO: today, endISO: dayAhead(PLANNED_MEALS_DAYS_MAX - 1) };
  const read = useCalendarItems(range);

  useCalendarSubscription();

  const isUnread = read.dataUpdatedAt === 0;
  // Paused, it is still to come.
  const isAsking = read.fetchStatus !== "idle" || !read.isError;
  const { isOverdue, readAgain } = useOverdue(
    isUnread && !isOffline && isAsking,
    isUnread && read.isError,
    today
  );
  const isUnanswered = isOffline || isOverdue;
  // What other ranges know of these days may leave some out, so it only does without an answer.
  // Once the panel was ready on it, it still does as the connection returns.
  const [readyOn, setReadyOn] = useState<string | null>(null);
  const isRead = !isUnread || ((isUnanswered || readyOn === today) && read.data !== undefined);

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
  const plannedAt = (item: PlannedItemFromQuery) => item.servings ?? item.recipeServings ?? 1;
  const save = ({ item, servings }: { item: PlannedItemFromQuery; servings: number }) => {
    const saved =
      servings === plannedAt(item)
        ? Promise.resolve(true)
        : savePlannedServings(item, servings).then((kept) => kept !== item);

    savingRef.current.add(saved);
    void saved
      .then((isSaved) => (isSaved ? undefined : read.refetch()))
      .then(() => {
        savingRef.current.delete(saved);
        // Unless it was changed again meanwhile.
        setChanged((prev) =>
          Object.fromEntries(
            Object.entries(prev).filter(([id, shown]) => id !== item.id || shown !== servings)
          )
        );
      });
  };
  /** Saves what changed. Resolves whether every change on its way was saved or Queued; the reader
   * is told of one refused. */
  const saveServings = (): Promise<boolean> => {
    const toSave = [...unsavedRef.current.values()];

    unsavedRef.current.clear();
    toSave.forEach(save);

    return Promise.all(savingRef.current).then((saved) => saved.every(Boolean));
  };
  const saveOnLeave = useEffectEvent(() => void saveServings());

  useEffect(() => () => saveOnLeave(), []);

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
    isLoading: !isRead && !isUnanswered && isAsking,
    isFailed: !isRead && (isUnanswered || !isAsking),
    /** The day the panel was last ready on: what was enough then stays enough that day. */
    readyOn,
    noteReady: setReadyOn,
    retry: () => readAgain(trpc.calendar.listItems.queryKey(calendarInput(range))),
    setServings: (id: string, servings: number) => {
      const item = items.find((planned) => planned.id === id);

      if (!item) return;
      setChanged((prev) => ({ ...prev, [id]: servings }));
      unsavedRef.current.set(id, { item, servings });
    },
    saveServings,
  };
}

/** One meal the panel lists, at the servings shown. */
export type MealAhead = ReturnType<typeof usePlannedMeals>["meals"][number];
