import type {
  CalendarItemEvent,
  CalendarRealtime,
} from "@norish/shared/contracts/realtime/calendar";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import { getHouseholdsSharedTo } from "@norish/db/repositories/household-shares";
import { listPlansNaming } from "@norish/db/repositories/planned-items";
import { calendar } from "@norish/shared-server/realtime/calendar";
import { calendarInternalCompanion } from "@norish/shared/contracts/realtime/calendar";

type CalendarItemPayload<E extends CalendarItemEvent> = PayloadOf<CalendarRealtime, E>;

// Every item event is household-scoped and its companion internal; the
// generic `TargetFor` cannot see that for an open `E`, so the two shapes are
// pinned here once.
const publishToHousehold = calendar.publish as <E extends CalendarItemEvent>(
  event: E,
  payload: CalendarItemPayload<E>,
  target: { householdId: string }
) => Promise<void>;
const publishInternal = calendar.publish as <E extends CalendarItemEvent>(
  event: (typeof calendarInternalCompanion)[E],
  payload: CalendarItemPayload<E>,
  target: undefined
) => Promise<void>;

/**
 * Announce a planned-item change to its household and, beside it, to the
 * server-internal listeners (the CalDAV sync) on the event's `internal`
 * companion. Both carry the same payload; a household channel cannot be
 * listened to without knowing the household, which is why the companion exists.
 * The households its plan is shared with hear only that it changed (ADR-0045).
 */
export async function publishCalendarItemEvent<E extends CalendarItemEvent>(
  event: E,
  payload: CalendarItemPayload<E>,
  householdId: string
): Promise<void> {
  await publishToHousehold(event, payload, { householdId });
  await publishInternal(calendarInternalCompanion[event], payload, undefined);
  await announceSharedPlansChanged([householdId]);
}

/** Tells the households each of these plans is shared with, with no content, that it changed. */
export async function announceSharedPlansChanged(householdIds: Iterable<string>): Promise<void> {
  for (const householdId of new Set(householdIds)) {
    for (const receiver of await getHouseholdsSharedTo(householdId, "mealPlan")) {
      await calendar.publish("sharedPlanChanged", { householdId }, { householdId: receiver });
    }
  }
}

/** A change to what these recipes show (title, image) changes the shared plans planning them. */
export async function announcePlannedRecipesChanged(recipeIds: string[]): Promise<void> {
  await announceSharedPlansChanged(await listPlansNaming(recipeIds));
}
