import { describe, expect, it } from "vitest";

import { ratingSummary } from "@norish/shared-react/recipes";

const format = (value: number, options: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat("en", options).format(value);

describe("ratingSummary", () => {
  it("shows the average to one decimal with the count", () => {
    expect(ratingSummary({ averageRating: 4.26, ratingCount: 3 }, format)).toEqual({
      average: "4.3",
      count: 3,
    });
  });

  it.each([
    { averageRating: null, ratingCount: 0 },
    { averageRating: 4, ratingCount: 0 },
    { averageRating: null, ratingCount: 2 },
  ])("shows nothing for $averageRating over $ratingCount", (rating) => {
    expect(ratingSummary(rating, format)).toBeNull();
  });
});
