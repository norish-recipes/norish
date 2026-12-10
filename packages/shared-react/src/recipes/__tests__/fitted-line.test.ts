import { describe, expect, it } from "vitest";

import { fittedNameCount, stepLineWidth } from "@norish/shared-react/recipes";

describe("fittedNameCount", () => {
  // Names 50 wide each, "+N" 20 wide while any are left out.
  const widthOf = (count: number) => count * 50 + (count < 4 ? 20 : 0);

  it("shows the most whole names that fit beside the count of the rest", () => {
    expect(fittedNameCount(4, 200, widthOf)).toBe(4);
    expect(fittedNameCount(4, 199, widthOf)).toBe(3);
    expect(fittedNameCount(4, 120, widthOf)).toBe(2);
  });

  it("keeps one name, to truncate, when none fits, and none when there is none", () => {
    expect(fittedNameCount(4, 10, widthOf)).toBe(1);
    expect(fittedNameCount(0, 10, widthOf)).toBe(0);
  });
});

describe("stepLineWidth", () => {
  const parts = { overlap: 6, gap: 8, names: 100, more: null };

  it("is the names alone where no food shows an icon", () => {
    expect(stepLineWidth({ ...parts, icons: [0, 0] })).toBe(100);
  });

  it("adds the stack, its icons overlapping, and the gap after it", () => {
    // 20 + 14 + 14 for the icons, no matter which names have none.
    expect(stepLineWidth({ ...parts, icons: [20, 0, 20, 20] })).toBe(48 + 8 + 100);
  });

  it('adds "+N" and its gap', () => {
    expect(stepLineWidth({ ...parts, icons: [20], more: 20 })).toBe(20 + 8 + 100 + 8 + 20);
  });
});
