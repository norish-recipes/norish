import { isRecipeItem } from "./todays-meals";
import { useCalendarRangeQuery } from "./use-calendar-range-query";

/** A plan entry as the calendar's range holds it now; `gone` once the plan is read and it is not there. */
export function usePlannedItem(id: string | null) {
  const { calendarData, isRead } = useCalendarRangeQuery();
  const item =
    Object.values(calendarData)
      .flat()
      .find((candidate) => candidate.id === id) ?? null;

  return { item, gone: isRead && !item };
}

/** A planned recipe in the calendar's range; `gone` once it is deleted, or a note now, so whatever
 * shows it closes. */
export function usePlannedRecipe(id: string | null) {
  const { item, gone } = usePlannedItem(id);
  const planned = item && isRecipeItem(item) ? item : null;

  return { planned, gone: gone || (item !== null && !planned) };
}
