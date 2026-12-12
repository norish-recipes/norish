import { describe, expect, it } from "vitest";

import { swipeDrawn, swipedTo } from "../tab-swipe";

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

describe("how far the content follows a swipe", () => {
  const drawn = (offset: number, change: Partial<typeof drag> | { selected: "info" } = {}) =>
    swipeDrawn(offset, { ...drag, ...change });

  it("follows the finger from where the drag started", () => {
    expect([drawn(-11), drawn(-60), drawn(60)]).toEqual([-1, -50, 50]);
  });

  it("gives a fifth past the last tab, in both directions of reading", () => {
    expect(drawn(-60, { selected: "info" })).toBe(-10);
    expect(drawn(60, { selected: "info" })).toBe(50);
    expect(swipeDrawn(60, { ...drag, selected: "info", rtl: true })).toBe(10);
  });
});
