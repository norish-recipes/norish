import { describe, expect, it } from "vitest";

import { labelMargins, segmentStarts } from "@norish/shared-react/recipes";

describe("split bar label placement", () => {
  it("starts each segment after the weights and gaps before it", () => {
    expect(segmentStarts([1, 0, 3], 104, 4)).toEqual([0, 29, 29]);
  });

  it("starts each label under its own segment when there is room", () => {
    expect(labelMargins([0, 100, 200], [60, 60, 60], 10, 300)).toEqual([0, 30, 30]);
  });

  it("pushes a label only as far as its neighbour needs, and back inside the bar", () => {
    expect(labelMargins([0, 100, 104], [60, 60, 60], 10, 300)).toEqual([0, 30, 0]);
    expect(labelMargins([0, 200, 290], [60, 60, 60], 10, 300)).toEqual([0, 100, 0]);
  });

  it("leaves labels that cannot share a line to wrap", () => {
    expect(labelMargins([0, 100, 200], [110, 110, 110], 10, 300)).toBeNull();
  });
});
