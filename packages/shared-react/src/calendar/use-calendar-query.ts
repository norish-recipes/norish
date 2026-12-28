import { useQuery } from "@tanstack/react-query";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";
import type { CalendarRange } from "@norish/shared/lib/helpers";
import type { SharedPlan } from "@norish/shared/lib/shared-plan";

import type { CalendarData, CalendarQueryResult } from "./types";
import { usePermissions } from "../reader/use-permissions";
import { useTRPC } from "../trpc";
import { knownItemsInRange } from "./calendar-cache-merge";
import { planEntries } from "./plan-entries";
import { samePlan } from "./plan-switch";
import { useCalendarCacheHelpers } from "./use-calendar-cache";

function groupItemsByDate(
  items: PlannedItemFromQuery[],
  readerHouseholdId: string | null,
  layered: boolean
) {
  const grouped: CalendarData = {};

  for (const item of planEntries(items, readerHouseholdId, layered)) {
    (grouped[item.date] ??= []).push(item);
  }

  return grouped;
}

/** A `calendar.listItems` read's input: the Reader's own plan alone keeps the plain range. */
export function calendarInput(range: CalendarRange, plan?: SharedPlan) {
  const { startISO, endISO } = range;

  return plan === undefined ? { startISO, endISO } : { startISO, endISO, plan };
}

/** The read of what is planned in `range` on `plan`, the Reader's own plan when not given. */
export function useCalendarItems(range: CalendarRange, plan?: SharedPlan) {
  const trpc = useTRPC();
  const { cachedRanges } = useCalendarCacheHelpers();

  return useQuery({
    ...trpc.calendar.listItems.queryOptions(calendarInput(range, plan), {
      staleTime: 1000 * 60 * 5,
      refetchOnWindowFocus: false,
    }),
    // A range not read yet starts from what the cached ranges of its plan know of its days, so
    // widening never blanks the plans; stale from the start, so it is read all the same.
    initialData: () =>
      knownItemsInRange(
        cachedRanges().filter((cached) => samePlan(cached.plan, plan)),
        range
      ),
    initialDataUpdatedAt: 0,
  });
}

/** What is planned in `range` on `plan` (the Reader's own plan when not given), by day. */
export function useCalendarQuery(range: CalendarRange, plan?: SharedPlan): CalendarQueryResult {
  const { data, isLoading } = useCalendarItems(range, plan);
  const readerHouseholdId = usePermissions((permissions) => permissions.householdId);

  return {
    calendarData: groupItemsByDate(data ?? [], readerHouseholdId, plan === "all"),
    isLoading,
    isRead: data !== undefined,
  };
}
