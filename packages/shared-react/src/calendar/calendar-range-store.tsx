"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { createStore } from "zustand";

import type { CalendarRange } from "@norish/shared/lib/helpers";
import {
  addDays,
  dateKey,
  getInitialCalendarRange,
  parseDateKey,
} from "@norish/shared/lib/helpers";

import { createPageStoreContext } from "../page-store";

// Divisible by both 2 and 3 columns, so growing never shifts the grid.
const GROW_DAYS = 12;

/** Which edge of the calendar's range grows. */
export type GrowDirection = "past" | "future";

type CalendarRangeState = {
  range: CalendarRange;
  /** Briefly true after a grow either way, so a scroll resting near an edge grows once. */
  isGrowing: boolean;
  grow: (direction: GrowDirection) => void;
};

function shiftDays(iso: string, days: number) {
  return dateKey(addDays(parseDateKey(iso), days));
}

/** The calendar's range, opening two weeks either side of `landOn`, else of `today` (`YYYY-MM-DD`). */
export function createCalendarRangeStore(today: string, landOn?: string) {
  // Per direction, so a tall screen at both edges grows both ways in one tick.
  const settling = new Set<GrowDirection>();

  return createStore<CalendarRangeState>()((set, get) => ({
    range: getInitialCalendarRange("mobile", today, landOn),
    isGrowing: false,
    grow: (direction) => {
      if (settling.has(direction)) return;
      settling.add(direction);

      const { range } = get();

      set({
        isGrowing: true,
        range:
          direction === "past"
            ? { ...range, startISO: shiftDays(range.startISO, -GROW_DAYS) }
            : { ...range, endISO: shiftDays(range.endISO, GROW_DAYS) },
      });
      // Long enough for the wider read to start before that edge can grow it again.
      setTimeout(() => {
        settling.delete(direction);
        set({ isGrowing: settling.size > 0 });
      }, 100);
    },
  }));
}

type Opening = { today: string; landOn?: string };

const calendarRange = createPageStoreContext("CalendarRangeProvider", (opening: Opening) =>
  createCalendarRangeStore(opening.today, opening.landOn)
);

/** Makes the calendar's range once from `today` and the day it opens on; a later today keeps it. */
export function CalendarRangeProvider({
  today,
  landOn,
  children,
}: Opening & { children: ReactNode }) {
  const [first] = useState<Opening>({ today, landOn });

  return <calendarRange.Provider pageKey={first}>{children}</calendarRange.Provider>;
}

/** One slice of the calendar's range store; renders when that slice changes. */
export const useCalendarRange = calendarRange.usePageStore;
