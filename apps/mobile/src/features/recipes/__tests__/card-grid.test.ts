import { describe, expect, it } from "vitest";

import { cellSpacing } from "../utils/card-grid";

const WIDTH = 847;

describe("cellSpacing", () => {
  it.each([1, 2, 4])("lays %i columns out evenly, with no padding Yoga would clamp", (columns) => {
    const cards = Array.from({ length: columns }, (_, column) => {
      const style: Partial<Record<string, number>> = cellSpacing(column, columns);
      const { paddingLeft = 0, paddingRight = 0, marginLeft = 0, marginRight = 0 } = style;

      expect(Math.min(paddingLeft, paddingRight)).toBeGreaterThanOrEqual(0);

      const left = (column * WIDTH) / columns + paddingLeft + marginLeft;
      const width = WIDTH / columns - paddingLeft - paddingRight - marginLeft - marginRight;

      return { left, width, right: left + width };
    });

    expect(cards[0]!.left).toBeCloseTo(20);
    expect(cards.at(-1)!.right).toBeCloseTo(WIDTH - 20);
    for (const [index, card] of cards.entries()) {
      expect(card.width).toBeCloseTo(cards[0]!.width);
      if (index) expect(card.left - cards[index - 1]!.right).toBeCloseTo(12);
    }
  });
});
