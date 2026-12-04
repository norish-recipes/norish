"use client";

import { useState } from "react";

import { eachDayOfInterval, parseDateKey } from "@norish/shared/lib/helpers";

import { useCalendarRange } from "./calendar-range-store";
import { usePlanSwitch } from "./plan-switch";
import { useCalendarQuery } from "./use-calendar-query";

/** The calendar page's range, its days, its grow and what is planned in it on the plan the switch
 * shows; loading until the first read settles. */
export function useCalendarRangeQuery() {
  const range = useCalendarRange((state) => state.range);
  const isGrowing = useCalendarRange((state) => state.isGrowing);
  const grow = useCalendarRange((state) => state.grow);
  const { plan } = usePlanSwitch();
  const { calendarData, isLoading, isRead } = useCalendarQuery(range, plan);
  // Set once, so a grown range with nothing cached (after a failed read) keeps the timeline.
  const [hasSettled, setHasSettled] = useState(false);

  if (!isLoading && !hasSettled) setHasSettled(true);

  return {
    range,
    days: eachDayOfInterval(parseDateKey(range.startISO), parseDateKey(range.endISO)),
    isGrowing,
    grow,
    calendarData,
    isLoading: isLoading && !hasSettled,
    /** A grown range starts from what the narrower one read, so this stays true as it grows. */
    isRead,
  };
}
