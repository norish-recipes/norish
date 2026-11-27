"use client";

import { CalendarDaysIcon } from "@heroicons/react/20/solid";
import { useLocale, useTranslations } from "next-intl";

import type { PlanPlace } from "@norish/shared/contracts/zod";

/** A planned recipe's day and slot; the day is the plan's own date, read in no time zone. */
export function PlannedForHeading({ place: { date, slot } }: { place: PlanPlace }) {
  const locale = useLocale();
  const tSlots = useTranslations("common.slots");
  const day = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));

  return (
    <p
      className="text-foreground flex items-center gap-2 text-base font-semibold"
      data-testid="shared-planned-for"
    >
      <CalendarDaysIcon aria-hidden className="text-muted size-5 shrink-0" />
      <span>
        {day} · {tSlots(slot.toLowerCase())}
      </span>
    </p>
  );
}
