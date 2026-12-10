import { describe, expect, it } from "vitest";

import { toggled } from "./toggled";

describe("toggled", () => {
  it("adds a missing key and removes one that is there, leaving the set as it was", () => {
    const set = new Set([1]);

    expect([...toggled(set, 2)]).toEqual([1, 2]);
    expect([...toggled(set, 1)]).toEqual([]);
    expect([...set]).toEqual([1]);
  });
});
