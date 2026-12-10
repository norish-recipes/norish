import { describe, expect, it } from "vitest";

import { addDays, dateKey, parseDateKey } from "@norish/shared/lib/helpers";

import { dayPages, dayTop, pageOf } from "../utils/day-pages";
import { TIMELINE, timelineRows } from "../utils/timeline-rows";

const days = Array.from({ length: 10 }, (_, at) => addDays(parseDateKey("2026-12-07"), at));
const rows = timelineRows(days, {}, "2026-12-10");
// An empty day's card, and the room for exactly three of them.
const CARD = TIMELINE.dayTop + TIMELINE.dayHeader + TIMELINE.emptyBottom;
const THREE = 3 * CARD + 2 * TIMELINE.gap;
const keys = (start: number, end: number) =>
  days.slice(start, end).map((day) => dateKey(day).slice(-2));

describe("dayPages", () => {
  const pages = dayPages(rows, "2026-12-10", THREE);

  it("opens today at the top left, filling left then right in date order", () => {
    // One row per empty day, so row indexes are day indexes.
    expect(pages.map((p) => [keys(p.start, p.split), keys(p.split, p.end)])).toEqual([
      [[], ["07", "08", "09"]],
      [
        ["10", "11", "12"],
        ["13", "14", "15"],
      ],
      [["16"], []],
    ]);
    expect(pages.map((p) => p.key)).toEqual([
      "until:2026-12-09",
      "from:2026-12-10",
      "from:2026-12-16",
    ]);
  });

  it("stacks the pages, a gap under each", () => {
    expect(pages.map((p) => p.offset)).toEqual([0, THREE + 14, 2 * (THREE + 14)]);
    expect(pages[2]!.length).toBe(CARD + 14);
  });

  it("puts a day under the ones above it in its own column", () => {
    expect(dayTop(pages, rows, "2026-12-10")).toBe(THREE + 14);
    expect(dayTop(pages, rows, "2026-12-14")).toBe(THREE + 14 + CARD + 14);
    expect(dayTop(pages, rows, "2027-01-01")).toBeNull();
  });

  it("names the page a row is on, for the list to open at", () => {
    // Row 3 is today, on the page after the past one.
    expect(pageOf(pages, 3)).toBe(1);
    expect(pageOf(pages, 9)).toBe(2);
    expect(pageOf(pages, -1)).toBe(-1);
  });

  it("keeps a day taller than the screen in a column of its own", () => {
    expect(
      dayPages(rows.slice(0, 2), "2026-12-07", 1).map((p) => [p.start, p.split, p.end])
    ).toEqual([[0, 1, 2]]);
  });
});
