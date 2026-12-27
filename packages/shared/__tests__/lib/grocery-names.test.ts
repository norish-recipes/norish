import { describe, expect, it } from "vitest";

import { mergeGroceryNames, usualNames } from "../../src/lib/grocery-names";

const at = (day: number) => new Date(2020, 0, day);

describe("mergeGroceryNames", () => {
  it("orders by count, then by the newest", () => {
    const rows = [
      { name: "Eggs", count: 1, newest: at(5) },
      { name: "Milk", count: 3, newest: at(1) },
      { name: "Bread", count: 1, newest: at(9) },
    ];

    expect(mergeGroceryNames(rows)).toEqual(["Milk", "Bread", "Eggs"]);
  });

  it("merges spellings of one fold, summing counts and keeping the newest spelling", () => {
    const rows = [
      { name: "Café", count: 1, newest: at(1) },
      { name: "cafe", count: 1, newest: at(2) },
      { name: "Tea", count: 1, newest: at(9) },
    ];

    expect(mergeGroceryNames(rows)).toEqual(["cafe", "Tea"]);
  });

  it("leaves out names that fold to nothing", () => {
    expect(mergeGroceryNames([{ name: "!!", count: 4, newest: at(1) }])).toEqual([]);
  });
});

describe("usualNames", () => {
  const now = at(100);

  it("leaves out a name written once, counting its spellings together", () => {
    const rows = [
      { name: "Eggs", count: 1, newest: at(99) },
      { name: "Café", count: 1, newest: at(1) },
      { name: "cafe", count: 1, newest: at(2) },
    ];

    expect(usualNames(rows, now)).toEqual(["cafe"]);
  });

  it("weighs how often against how long ago", () => {
    const rows = [
      // 10 ÷ (1 + 99/30) is about 2.3
      { name: "Pumpkin", count: 10, newest: at(1) },
      // 3 ÷ 1
      { name: "Milk", count: 3, newest: at(100) },
      // 2 ÷ 1
      { name: "Bread", count: 2, newest: at(100) },
    ];

    expect(usualNames(rows, now)).toEqual(["Milk", "Pumpkin", "Bread"]);
  });
});
