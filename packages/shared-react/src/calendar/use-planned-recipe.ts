import { isRecipeItem } from "./todays-meals";
import { useCalendarRangeQuery } from "./use-calendar-range-query";

/** A planned recipe in the calendar's range; `gone` once the plan is read and it is not there
 * (deleted, or a note now), so whatever shows it closes. */
export function usePlannedRecipe(id: string | null) {
  const { calendarData, isRead } = useCalendarRangeQuery();
  const item = Object.values(calendarData)
    .flat()
    .find((candidate) => candidate.id === id);
  const planned = item && isRecipeItem(item) ? item : null;

  return { planned, gone: isRead && !planned };
}
