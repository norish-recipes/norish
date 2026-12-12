import { describe, expect, it } from "vitest";

import { hasRowHairline } from "../row-hairline";

describe("hasRowHairline", () => {
  const rows = ["# Sauce", "soy", "lime", "# Rice", "rice"];
  const isHeading = (row: string) => row.startsWith("#");

  it("parts rows, but never at the list's start or directly under a heading", () => {
    expect(rows.map((_, index) => hasRowHairline(rows, index, isHeading))).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
  });
});
