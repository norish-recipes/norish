import type { TimelineRow } from "./timeline-rows";
import { rowDay, rowHeight, rowLayout, TIMELINE } from "./timeline-rows";

/** A day's card among the rows: where it starts and its height, without the gap above it. */
type DayCard = { dayKey: string; start: number; end: number; height: number };

/** A screenful of days: down the left column from `start` to `split`, then down the right to `end`. */
export type DayPage = {
  key: string;
  start: number;
  split: number;
  end: number;
  offset: number;
  length: number;
};

function dayCards(rows: readonly TimelineRow[], scale: number) {
  const cards: DayCard[] = [];

  rows.forEach((row, index) => {
    if (cards.at(-1)?.dayKey !== rowDay(row)) {
      cards.push({ dayKey: rowDay(row), start: index, end: index, height: 0 });
    }
    const card = cards.at(-1)!;

    card.end = index + 1;
    card.height += rowHeight(row, scale);
  });

  return cards;
}

const columnHeight = (cards: readonly DayCard[]) =>
  cards.reduce((sum, card, at) => sum + card.height + (at > 0 ? TIMELINE.gap : 0), 0);

/** How many of `cards` fill a column of `height`, in the order given; at least one. */
function fits(cards: readonly DayCard[], height: number) {
  let count = 1;

  while (count < cards.length && columnHeight(cards.slice(0, count + 1)) <= height) count++;

  return Math.min(count, cards.length);
}

/** The days as pages of two columns at most `fit` tall, each page `length` tall; pages before
 * `anchor` (today) fill backwards from it, so a grown past never moves the days from it on. */
export function dayPages(
  rows: readonly TimelineRow[],
  anchor: string,
  { fit: height, length }: { fit: number; length: number },
  scale = 1
): DayPage[] {
  const cards = dayCards(rows, scale);
  const from = Math.max(
    0,
    cards.findIndex((card) => card.dayKey === anchor)
  );
  const pages: [DayCard[], DayCard[]][] = [];

  for (let at = from; at < cards.length;) {
    const left = cards.slice(at, at + fits(cards.slice(at), height));
    const right = cards.slice(at + left.length);

    pages.push([left, right.slice(0, fits(right, height))]);
    at += left.length + pages.at(-1)![1].length;
  }
  const past: [DayCard[], DayCard[]][] = [];

  for (let before = cards.slice(0, from); before.length > 0;) {
    const backwards = before.toReversed();
    const right = fits(backwards, height);
    const page = before.slice(-right - fits(backwards.slice(right), height));
    // Filled left first, as every page.
    const left = page.slice(0, fits(page, height));

    past.unshift([left, page.slice(left.length)]);
    before = before.slice(0, -page.length);
  }
  let offset = 0;

  return [...past, ...pages].map(([left, right], index) => {
    const first = left[0] ?? right[0]!;
    const last = right.at(-1) ?? left.at(-1)!;
    const page = {
      // Named by the end nearest the anchor, which stays as the range grows past the other.
      key: index < past.length ? `until:${last.dayKey}` : `from:${first.dayKey}`,
      start: first.start,
      split: left.length > 0 ? left.at(-1)!.end : first.start,
      end: last.end,
      offset,
      length: Math.max(
        length,
        columnHeight(left) + TIMELINE.gap,
        columnHeight(right) + TIMELINE.gap
      ),
    };

    offset += page.length;

    return page;
  });
}

/** Where `dayKey`'s card starts down the list, its page's offset included; null with no such day. */
export function dayTop(
  pages: readonly DayPage[],
  rows: readonly TimelineRow[],
  dayKey: string,
  scale = 1
) {
  const index = rows.findIndex((row) => rowDay(row) === dayKey);
  const page = pages.find((one) => index >= one.start && index < one.end);

  if (!page) return null;
  const column = rows.slice(index < page.split ? page.start : page.split, index);
  const above = dayCards(column, scale);

  return page.offset + columnHeight(above) + (above.length > 0 ? TIMELINE.gap : 0);
}

/** The page holding the row at `index`, which a list of pages counts in; -1 with no such row. */
export const pageOf = (pages: readonly DayPage[], index: number) =>
  index < 0 ? -1 : pages.findIndex((page) => index < page.end);

/** How far down the list each of `shown` reaches its middle among `rows`, laid out in `pages`
 * when unfolded; above all for one gone. */
export function rowMiddles(
  rows: readonly TimelineRow[],
  shown: readonly TimelineRow[],
  scale = 1,
  pages?: readonly DayPage[]
) {
  return shown.map((row) => {
    const index = rows.findIndex((laid) => laid.key === row.key);

    if (index < 0) return -Infinity;
    if (!pages) {
      const { offset, length } = rowLayout(rows, index, scale);

      return offset + length / 2;
    }
    const day = rowDay(row);
    const top = dayTop(pages, rows, day, scale);
    const above = rows
      .slice(0, index)
      .filter((laid) => rowDay(laid) === day)
      .reduce((sum, laid) => sum + rowHeight(laid, scale), 0);

    return top === null ? -Infinity : top + above + rowHeight(row, scale) / 2;
  });
}
