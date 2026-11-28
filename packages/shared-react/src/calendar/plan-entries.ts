import type { PlannedItemFromQuery } from "@norish/shared/contracts";

/** A plan entry as the calendar draws it. `joinedWith`: the household of the shared entry an own
 * one was added from, drawn as one entry; `rank` 1 orders another household's after the own. */
export type CalendarEntry = PlannedItemFromQuery & { joinedWith?: string; rank?: number };

/** The entries a plan read holds as the calendar draws them: an own entry added from a shared one
 * on the same day and slot stands for both; once the source moves away they are two again. */
export function planEntries(
  items: PlannedItemFromQuery[],
  readerHouseholdId: string | null
): CalendarEntry[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const sourceOf = (item: PlannedItemFromQuery) => {
    const source = item.sourcePlannedItemId ? byId.get(item.sourcePlannedItemId) : undefined;

    return source &&
      source.householdId !== item.householdId &&
      source.date === item.date &&
      source.slot === item.slot
      ? source
      : undefined;
  };
  const joined = new Set(items.flatMap((item) => sourceOf(item)?.id ?? []));

  return items.flatMap((item) => {
    if (joined.has(item.id)) return [];
    const source = sourceOf(item);

    const theirs = readerHouseholdId !== null && item.householdId !== readerHouseholdId;

    return [
      { ...item, ...(theirs && { rank: 1 }), ...(source && { joinedWith: source.householdId }) },
    ];
  });
}

/** A slot's order: the Reader's own entries, then a shared plan's, each in its plan's order. */
export function byPlanOrder(a: CalendarEntry, b: CalendarEntry): number {
  return (a.rank ?? 0) - (b.rank ?? 0) || a.sortOrder - b.sortOrder;
}
