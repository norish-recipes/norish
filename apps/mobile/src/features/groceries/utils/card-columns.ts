import type { ListRow } from "./list-rows";

/** A card's drawn heights: its heading, and each line it holds. */
const HEADING = 56;
const LINE = 63;

export type CardSide = "left" | "right";

/** Which column each card goes in: in order, under the shorter one, the left on a tie. */
export function placeCards(heights: readonly number[]): CardSide[] {
  let left = 0;
  let right = 0;

  return heights.map((height) => {
    if (left <= right) {
      left += height;

      return "left";
    }
    right += height;

    return "right";
  });
}

/** The rows' cards: each opens at a Store's or a recipe's heading. */
function cardsOf(rows: readonly ListRow[]) {
  const cards: { key: string; lines: number; rows: ListRow[] }[] = [];

  for (const row of rows) {
    const heading = row.kind === "heading" ? row.value : null;

    if (heading?.type === "store" || heading?.type === "recipe") {
      cards.push({ key: row.key, lines: heading.ids.length, rows: [] });
    }
    cards.at(-1)?.rows.push(row);
  }

  return cards;
}

/** Each card's column by its key, from every line it holds, done or folded, so ticking moves none. */
export type Placement = ReadonlyMap<string, CardSide>;

export function placementOf(rows: readonly ListRow[]): Placement {
  const cards = cardsOf(rows);
  const sides = placeCards(cards.map(({ lines }) => HEADING + LINE * lines));

  return new Map(cards.map(({ key }, index) => [key, sides[index]!]));
}

/** Whether `placement` holds exactly the rows' cards, so it still stands. */
export function placesAll(placement: Placement, rows: readonly ListRow[]) {
  const cards = cardsOf(rows);

  return cards.length === placement.size && cards.every(({ key }) => placement.has(key));
}

/** The rows with the left column's cards first, as the two columns draw them. */
export function inColumns(rows: readonly ListRow[], placement: Placement): ListRow[] {
  const cards = cardsOf(rows);
  const side = (wanted: CardSide) =>
    cards.filter(({ key }) => (placement.get(key) ?? "left") === wanted).flatMap((c) => c.rows);

  return [...side("left"), ...side("right")];
}

/** The one page the two columns make: the right one starts at its first card. */
export function cardPages(rows: readonly ListRow[], placement: Placement) {
  const right = rows.findIndex((row) => placement.get(row.key) === "right");

  return rows.length === 0
    ? []
    : [{ key: "cards", start: 0, split: right === -1 ? rows.length : right, end: rows.length }];
}
