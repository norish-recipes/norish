import type { PlannedItemFromQuery } from "@norish/shared/contracts";

/** A plan entry as the calendar draws it. `joinedWith`: the household of the shared entry an own
 * one stands for, drawn naming both; `rank` 1 orders another household's after the own. */
export type CalendarEntry = PlannedItemFromQuery & { joinedWith?: string; rank?: number };

/** The entries a plan read holds as the calendar draws them. `layered`: the reader's own plan with
 * the shared ones, where an own entry the read joins (`joinedHouseholdId`) stands for both. */
export function planEntries(
  items: PlannedItemFromQuery[],
  readerHouseholdId: string | null,
  layered: boolean
): CalendarEntry[] {
  return items.map((item) => {
    const theirs = readerHouseholdId !== null && item.householdId !== readerHouseholdId;
    const joinedWith = layered ? item.joinedHouseholdId : null;

    return { ...item, ...(theirs && { rank: 1 }), ...(joinedWith && { joinedWith }) };
  });
}

/** A slot's order: the Reader's own entries, then a shared plan's, each in its plan's order. */
export function byPlanOrder(a: CalendarEntry, b: CalendarEntry): number {
  return (a.rank ?? 0) - (b.rank ?? 0) || a.sortOrder - b.sortOrder;
}
