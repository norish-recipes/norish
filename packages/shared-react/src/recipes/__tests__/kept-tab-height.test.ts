import { describe, expect, it } from "vitest";

import { keptTabHeight } from "../kept-tab-height";

const ROOM = 500;
const SWITCH_AT = 400;
const SHORT = 100;
const LONG = 900;
const page = { room: ROOM, switchAt: SWITCH_AT };

describe("keptTabHeight", () => {
  it.each([
    { where: "at the top", scrolled: 0, height: SHORT, kept: 0 },
    { where: "pulled past the top", scrolled: -30, height: SHORT, kept: 0 },
    { where: "partly scrolled", scrolled: 340, height: SHORT, kept: 440 },
    { where: "partly scrolled, to a tab just too short", scrolled: 340, height: 439, kept: 440 },
    { where: "partly scrolled, to a tab that just reaches", scrolled: 340, height: 440, kept: 0 },
    { where: "partly scrolled, to a longer tab", scrolled: 340, height: LONG, kept: 0 },
    { where: "partly scrolled, to an unmeasured tab", scrolled: 340, height: undefined, kept: 440 },
    { where: "scrolled less than the tab is short", scrolled: 20, height: SHORT, kept: 120 },
    { where: "scrolled no further than the tab reaches", scrolled: 100, height: 200, kept: 0 },
    { where: "at the switch", scrolled: SWITCH_AT, height: SHORT, kept: ROOM },
    { where: "at the switch, to a longer tab", scrolled: SWITCH_AT, height: LONG, kept: 0 },
    { where: "far past the switch", scrolled: 2000, height: SHORT, kept: ROOM },
    { where: "scrolled by a fraction", scrolled: 340.3, height: SHORT, kept: 441 },
  ])("keeps $kept on a switch $where", ({ scrolled, height, kept }) => {
    expect(keptTabHeight({ ...page, scrolled, height })).toBe(kept);
  });

  it("keeps nothing before the switch is laid out", () => {
    const unlaid = { room: ROOM, switchAt: Infinity, height: undefined };

    expect(keptTabHeight({ ...unlaid, scrolled: 50 })).toBe(0);
  });

  /** What is kept after each step that follows a switch `from` there to a short tab. */
  const after = (
    from: number,
    steps: { scrolled?: number; height?: number; room?: number; switchAt?: number }[]
  ) => {
    let now = { ...page, scrolled: from, height: SHORT as number };
    let kept = keptTabHeight(now);

    return steps.map((step) => {
      now = { ...now, ...step };
      kept = keptTabHeight({ ...now, kept });

      return kept;
    });
  };

  it("follows the page back up, leaving nothing below it to scroll into", () => {
    const scrolls = [400, 399, 300, 100, 1, 0].map((scrolled) => ({ scrolled }));

    expect(after(SWITCH_AT, scrolls)).toEqual([500, 499, 400, 200, 101, 0]);
  });

  it("never grows as the page scrolls down again", () => {
    const scrolls = [340, 200, 340, 800].map((scrolled) => ({ scrolled }));

    expect(after(340, scrolls)).toEqual([440, 300, 300, 300]);
  });

  it("goes as soon as the tab's own height covers it, and stays gone when the tab shrinks", () => {
    const heights = [300, 439, 440, SHORT].map((height) => ({ height }));

    expect(after(340, heights)).toEqual([440, 440, 0, 0]);
  });

  it("goes down to what the page needs after a fold, and never up after an unfold", () => {
    const closed = { room: 480, switchAt: 500 };
    const unfolded = { room: 510, switchAt: 150 };

    expect(after(340, [closed, unfolded])).toEqual([320, 320]);
    expect(after(340, [unfolded])).toEqual([440]);
  });
});
