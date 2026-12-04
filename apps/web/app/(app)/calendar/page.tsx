import { QuerySeed } from "@/components/query-seed";
import { CalendarScreen } from "@/features/calendar/calendar-screen";
import { readReaderToday } from "@/lib/reader-today-server";

import { getInitialCalendarRange } from "@norish/shared/lib/helpers";
import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

/**
 * The calendar, on today or on the day a link names (`?day=YYYY-MM-DD`); a full load carries
 * its opening range, worked out in the reader's time zone.
 */
export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const day = DateStringSchema.safeParse((await searchParams).day).data;
  const range = getInitialCalendarRange("mobile", await readReaderToday(), day);

  return (
    <QuerySeed
      reads={(trpc, client) => [client.query(trpc.calendar.listItems.queryOptions(range))]}
    >
      <CalendarScreen day={day} />
    </QuerySeed>
  );
}
