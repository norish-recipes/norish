import { swipedTo } from "@/features/recipes/components/read-only/use-tab-swipe";
import { describe, expect, it } from "vitest";

const drag = {
  keys: ["ingredients", "steps", "info"] as const,
  selected: "steps" as const,
  rtl: false,
  velocity: 0,
  width: 300,
};
const to = (change: Partial<Parameters<typeof swipedTo>[0]> & { offset: number }) =>
  swipedTo({ ...drag, keys: [...drag.keys], ...change });

describe("where a swipe ends", () => {
  it("switches after a long enough drag, and springs back before", () => {
    expect(to({ offset: -106 })).toBe("info");
    expect(to({ offset: 106 })).toBe("ingredients");
    expect(to({ offset: -105 })).toBeUndefined();
    expect(to({ offset: 105 })).toBeUndefined();
  });

  it("switches after a short flick, but not a slow one or one that turned back", () => {
    expect(to({ offset: -30, velocity: -401 })).toBe("info");
    expect(to({ offset: -30, velocity: -400 })).toBeUndefined();
    expect(to({ offset: -30, velocity: 900 })).toBeUndefined();
  });

  it("stays for a finger that came back to where it started, however fast", () => {
    expect(to({ offset: -10, velocity: -2000 })).toBeUndefined();
  });

  it("stops at the first and last tab", () => {
    expect(to({ selected: "ingredients", offset: 250, velocity: 2000 })).toBeUndefined();
    expect(to({ selected: "info", offset: -250, velocity: -2000 })).toBeUndefined();
  });

  it("mirrors right to left", () => {
    expect(to({ rtl: true, offset: 200 })).toBe("info");
    expect(to({ rtl: true, offset: -200 })).toBe("ingredients");
    expect(to({ rtl: true, selected: "ingredients", offset: -200 })).toBeUndefined();
  });

  it("goes between the desktop's two tabs", () => {
    const keys: ["steps", "info"] = ["steps", "info"];

    expect(to({ keys, offset: -200 })).toBe("info");
    expect(to({ keys, offset: 200 })).toBeUndefined();
    expect(to({ keys, selected: "info", offset: 200 })).toBe("steps");
  });
});
