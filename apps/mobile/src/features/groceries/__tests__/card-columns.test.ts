import { describe, expect, it } from "vitest";

import type { ListRow } from "../utils/list-rows";
import { cardPages, inColumns, placeCards, placementOf, placesAll } from "../utils/card-columns";

const heading = (key: string, lines: number) =>
  ({
    kind: "heading",
    key,
    value: { type: "store", ids: Array.from({ length: lines }, (_, at) => `${key}-${at}`) },
  }) as unknown as ListRow;
const item = (key: string) => ({ kind: "item", key, value: {} }) as unknown as ListRow;
const subhead = (key: string, type: "aisle" | "done") =>
  ({ kind: "heading", key, value: { type } }) as unknown as ListRow;
const rows = [heading("a", 6), item("a1"), heading("b", 1), item("b1"), heading("c", 1)];

describe("placeCards", () => {
  it("puts each next card under the shorter column, the left on a tie", () => {
    expect(placeCards([300, 100, 100, 100, 100])).toEqual([
      "left",
      "right",
      "right",
      "right",
      "left",
    ]);
    expect(placeCards([100, 100, 100])).toEqual(["left", "right", "left"]);
  });
});

describe("card columns", () => {
  const placement = placementOf(rows);

  it("places cards by the rows they draw", () => {
    expect([...placement]).toEqual([
      ["a", "left"],
      ["b", "right"],
      ["c", "left"],
    ]);
  });

  it("counts aisle subheads and a folded done tail, and a collapsed card as its heading", () => {
    const drawn = [
      heading("a", 3),
      subhead("a-aisle", "aisle"),
      item("a1"),
      subhead("a-done", "done"),
      heading("b", 2),
      item("b1"),
      item("b2"),
      heading("c", 4),
    ];

    expect([...placementOf(drawn)]).toEqual([
      ["a", "left"],
      ["b", "right"],
      ["c", "right"],
    ]);
  });

  it("orders the left column's cards first and splits at the right one", () => {
    const ordered = inColumns(rows, new Map([...placement, ["b", "left"], ["a", "right"]]));

    expect(ordered.map((row) => row.key)).toEqual(["b", "b1", "c", "a", "a1"]);
    expect(cardPages(rows, placement)).toEqual([{ key: "cards", start: 0, split: 2, end: 5 }]);
    expect(cardPages([], placement)).toEqual([]);
  });

  it("keeps a placement while the cards stay the same", () => {
    expect(placesAll(placement, [heading("a", 0), heading("b", 9), heading("c", 1)])).toBe(true);
    expect(placesAll(placement, [heading("a", 6), heading("b", 1)])).toBe(false);
    expect(placesAll(placement, [...rows, heading("d", 1)])).toBe(false);
  });
});
