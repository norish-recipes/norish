import { describe, expect, it } from "vitest";

import {
  leftToRightRuns,
  slotDirection,
  toSlots,
  valueMagnitude,
} from "@norish/shared/lib/rolling-slots";

describe("toSlots", () => {
  it("pads a number at the start and a word at the end", () => {
    expect(toSlots("40", 4, "right")).toEqual([" ", " ", "4", "0"]);
    expect(toSlots("ab", 4, "left")).toEqual(["a", "b", " ", " "]);
  });

  it("pads with the blank it is given and keeps the value's own spaces", () => {
    expect(toSlots("4 ½", 5, "right", "\u2007")).toEqual(["\u2007", "\u2007", "4", " ", "½"]);
  });

  it("keeps a value longer than the slots whole", () => {
    expect(toSlots("1000", 2, "right")).toEqual(["1", "0", "0", "0"]);
  });
});

describe("valueMagnitude", () => {
  it("reads the leading number, with a comma or a point for decimals", () => {
    expect(valueMagnitude("400 g")).toBe(400);
    expect(valueMagnitude("1,5")).toBe(1.5);
    expect(valueMagnitude("-2.5")).toBe(-2.5);
  });

  it("is 0 where a value holds no number", () => {
    expect(valueMagnitude("none")).toBe(0);
  });
});

describe("slotDirection", () => {
  it("runs a word in a right-to-left script right to left", () => {
    expect(slotDirection("הספרייה")).toBe("rtl");
    expect(slotDirection("וصفاتي")).toBe("rtl");
  });

  it("runs numbers and left-to-right words left to right, on any page", () => {
    expect(slotDirection("25")).toBe("ltr");
    expect(slotDirection("10:00")).toBe("ltr");
    expect(slotDirection("cookbooks")).toBe("ltr");
  });
});

describe("leftToRightRuns", () => {
  const runs = (value: string) => leftToRightRuns([...value]);

  it("finds the number in a Hebrew label, without the spaces around it", () => {
    expect(runs("12 מנות")).toEqual([[0, 2]]);
    expect(runs("מנות 12 ")).toEqual([[5, 7]]);
  });

  it("keeps a number's own spaces and marks inside its run", () => {
    expect(runs("1 1/2 כוסות")).toEqual([[0, 5]]);
  });

  it("finds nothing in a label with no number", () => {
    expect(runs("שתי מנות")).toEqual([]);
  });
});
