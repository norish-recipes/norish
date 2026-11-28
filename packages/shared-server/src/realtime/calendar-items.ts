import type {
  CalendarItemEvent,
  CalendarRealtime,
} from "@norish/shared/contracts/realtime/calendar";
import type { PayloadOf } from "@norish/shared/contracts/realtime/catalogue";
import { getHouseholdsSharedTo } from "@norish/db/repositories/household-shares";
import { listPlansNaming } from "@norish/db/repositories/planned-items";
import { createLogger } from "@norish/shared-server/logger";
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

const log = createLogger("realtime:calendar-items");

/** A planned-item change, to its household, to the CalDAV sync on the `internal` companion (it
 * cannot know every household channel), and as a bare change to the plan's receivers (ADR-0045). */
export async function publishCalendarItemEvent<E extends CalendarItemEvent>(
  event: E,
  payload: CalendarItemPayload<E>,
  householdId: string
): Promise<void> {
  await publishToHousehold(event, payload, { householdId });
  await publishInternal(calendarInternalCompanion[event], payload, undefined);
  announceSharedPlansChanged([householdId]);
}

/** Tells the households each of these plans is shared with, with no content, that it changed:
 * unawaited and caught, so it never delays or fails the write it follows. */
export function announceSharedPlansChanged(householdIds: Iterable<string>): void {
  void tellReceivers(householdIds).catch((error: unknown) =>
    log.error({ error }, "Shared plan change not announced")
  );
}

async function tellReceivers(householdIds: Iterable<string>): Promise<void> {
  for (const householdId of new Set(householdIds)) {
    for (const receiver of await getHouseholdsSharedTo(householdId, "mealPlan")) {
      await calendar.publish("sharedPlanChanged", { householdId }, { householdId: receiver });
    }
  }
}

/** A change to what these recipes show (title, image) changes the shared plans planning them. */
export function announcePlannedRecipesChanged(recipeIds: string[]): void {
  void listPlansNaming(recipeIds)
    .then(announceSharedPlansChanged)
    .catch((error: unknown) => log.error({ error }, "Planned recipe change not announced"));
}
