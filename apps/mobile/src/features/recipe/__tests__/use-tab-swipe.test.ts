// @vitest-environment jsdom
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecipeTabKey } from "@norish/shared-react/recipes";
import { SWIPE_SLOP } from "@norish/shared-react/recipes";

type Arrangement = { keys: RecipeTabKey[]; travel: number; room?: number; switchAt?: number };

const held = vi.hoisted(() => ({
  rtl: false,
  reduceMotion: false,
  /** Where a settling slide is stopped, or null to let it end. */
  caught: null as number | null,
  /** Ends the settling slide, once it is where it goes. */
  land: null as (() => void) | null,
  /** The last render's reaction, which a scroll runs at once. */
  react: () => {},
  scrollTo: vi.fn(),
}));

vi.mock("react-native", () => ({
  I18nManager: {
    get isRTL() {
      return held.rtl;
    },
  },
}));
vi.mock("react-native-reanimated", async () => {
  const mock = await import("../../../../__tests__/mocks/reanimated");
  const { useEffect } = await import("react");

  return {
    ...mock,
    // Shared values tell nobody of a change here, so a reaction runs after every render.
    useAnimatedReaction: <T>(prepare: () => T, react: (next: T, last: T | null) => void) => {
      held.react = () => react(prepare(), null);
      useEffect(() => held.react());
    },
    scrollTo: held.scrollTo,
    useReducedMotion: () => held.reduceMotion,
  };
});
vi.mock("react-native-gesture-handler", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("react-native-worklets", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("@/lib/motion/settle-to", () => ({
  settleTo: (to: number, _config: object, done: (finished: boolean) => void) => {
    if (held.caught !== null) return held.caught;
    held.land = () => done(true);

    return to;
  },
}));

const { keptLimit } = await import("../hooks/use-kept-tab-height");
const { OUT_OF_REACH, panelOffset, useTabSwipe } = await import("../hooks/use-tab-swipe");

const TRAVEL = 402;
const CLOSED: Arrangement = { keys: ["ingredients", "steps", "info"], travel: TRAVEL };
const UNFOLDED: Arrangement = { keys: ["steps", "info"], travel: 435 };
const SWITCH_AT = 300;

function mount(first: RecipeTabKey, { scrolled = 0, arrangement = CLOSED } = {}) {
  const value = (read: () => number) => ({ get: read }) as never;
  let top = scrolled;
  /** How tall each tab's content is, drawn or not. */
  const contents: Partial<Record<RecipeTabKey, number>> = {};
  let renders = 0;
  /** Where the panels lay as a tab was asked for, before the render that shows it. */
  let asTheTabChanged: Partial<Record<RecipeTabKey, { x: number; y: number }>> = {};
  /** The height the tab still drawn was kept at then. */
  let leavingHeight: number | undefined;
  const { result, rerender } = renderHook(() => {
    renders += 1;
    const [picked, setPicked] = useState<RecipeTabKey>(first);
    const [{ keys, travel, room = 500, switchAt = SWITCH_AT }, fold] = useState(arrangement);
    const selected = keys.includes(picked) ? picked : keys[0]!;
    const swipe = useTabSwipe({
      keys,
      selected,
      width: 362,
      travel,
      room,
      scrollRef: "page" as never,
      scrolled: value(() => top),
      past: value(() => top - switchAt),
      switchAt: value(() => switchAt),
      onSelect: (key) => {
        asTheTabChanged = Object.fromEntries(keys.map((each) => [each, place(each)]));
        leavingHeight = keptHeight();
        setPicked(key);
      },
    });

    return { swipe, selected, fold };
  });
  for (const key of CLOSED.keys) {
    result.current.swipe.setContent(key, {
      getBoundingClientRect: () => ({ height: contents[key] ?? 0 }),
    });
  }
  function place(key: RecipeTabKey) {
    const { x, y } = panelOffset(key, result.current.swipe.places);

    // A place at 0 can be worked out as -0.
    return { x: x + 0, y: y + 0 };
  }
  /** The height the selected tab is drawn at, at least. */
  function keptHeight() {
    const { selected, swipe } = result.current;

    return Math.min(swipe.keptHeight, keptLimit(selected, swipe.limits));
  }
  const pan = () =>
    result.current.swipe.panWhen(true) as unknown as Record<string, (event: object) => void>;
  const call = (name: string, event: object) => act(() => pan()[name]?.(event));
  const move = (translationX: number) => call("onUpdate", { translationX });

  return {
    result,
    range: () => result.current.swipe.panWhen(true) as unknown as Record<string, number[]>,
    drag(...moves: number[]) {
      call("onActivate", { translationX: moves[0] });
      moves.forEach(move);
    },
    move,
    release(translationX: number, velocityX = 0, canceled = false) {
      call("onDeactivate", { translationX, velocityX, canceled });
      act(() => held.land?.());
      held.land = null;
    },
    tap: (key: RecipeTabKey) => act(() => result.current.swipe.select(key)),
    fold: (to: Arrangement) => act(() => result.current.fold(to)),
    scroll(to: number) {
      top = to;
      rerender();
    },
    /** Only a drawn tab whose height changed gets a layout event. */
    layOut(key: RecipeTabKey, height: number) {
      const { selected, swipe } = result.current;
      const changed = contents[key] !== height;

      contents[key] = height;
      if (changed && [selected, swipe.neighbour].includes(key)) swipe.setHeight(key, height);
      rerender();
    },
    selected: () => result.current.selected,
    neighbour: () => result.current.swipe.neighbour,
    place,
    asTheTabChanged: () => asTheTabChanged,
    leavingHeight: () => leavingHeight,
    keptHeight,
    /** The least height a switch's render gives, before the UI thread lowers it. */
    drawnHeight: () => result.current.swipe.keptHeight,
    renders: () => renders,
  };
}

describe("useTabSwipe", () => {
  beforeEach(() => {
    Object.assign(held, { rtl: false, reduceMotion: false, caught: null, land: null });
    held.scrollTo.mockReset();
  });

  it("moves the tab with the finger, the neighbour beside it, and springs back from a short drag", () => {
    const tabs = mount("steps");

    tabs.drag(-10, -60);
    expect(tabs.neighbour()).toBe("info");
    expect([tabs.place("steps").x, tabs.place("info").x]).toEqual([-50, TRAVEL - 50]);

    tabs.move(60);
    expect(tabs.neighbour()).toBe("ingredients");
    expect([tabs.place("ingredients").x, tabs.place("steps").x]).toEqual([50 - TRAVEL, 50]);

    tabs.release(60);
    expect([tabs.selected(), tabs.neighbour()]).toEqual(["steps", null]);
    expect(tabs.place("steps")).toEqual({ x: 0, y: 0 });
  });

  it("switches after a long drag or a short flick, the new tab then in its own place", () => {
    const tabs = mount("ingredients");

    tabs.drag(-10, -150);
    tabs.release(-150);
    expect([tabs.selected(), tabs.neighbour()]).toEqual(["steps", null]);

    tabs.drag(-10, -30);
    tabs.release(-30, -900);
    expect(tabs.selected()).toBe("info");
    expect(tabs.place("info")).toEqual({ x: 0, y: 0 });
  });

  it("stays when the system takes the drag away, however far it was", () => {
    const tabs = mount("ingredients");

    tabs.drag(-10, -300);
    tabs.release(-300, -2000, true);

    expect(tabs.selected()).toBe("ingredients");
    expect(tabs.place("ingredients")).toEqual({ x: 0, y: 0 });
  });

  it("starts the new tab at its top under the switch, the old one staying where it was", () => {
    const tabs = mount("steps", { scrolled: SWITCH_AT + 500 });

    held.caught = -200;
    tabs.drag(-10, -200);
    // While dragged the page is still 500 past the switch, and so is the neighbour's start.
    expect([tabs.place("steps").y, tabs.place("info").y]).toEqual([0, 500]);

    tabs.release(-200);
    expect(held.scrollTo).toHaveBeenCalledExactlyOnceWith("page", 0, SWITCH_AT, false);
    expect([tabs.place("steps").y, tabs.place("info").y]).toEqual([-500, 0]);
  });

  it("leaves the page where it is while it isn't scrolled past the switch", () => {
    const tabs = mount("steps", { scrolled: SWITCH_AT - 100 });

    tabs.tap("info");

    expect(tabs.selected()).toBe("info");
    expect(held.scrollTo).not.toHaveBeenCalled();
  });

  it.each([
    { where: "at the page's top", scrolled: 0, height: 100, kept: 0 },
    { where: "partly scrolled", scrolled: SWITCH_AT - 60, height: 100, kept: 440 },
    { where: "partly scrolled, long enough", scrolled: SWITCH_AT - 60, height: 440, kept: 0 },
    { where: "right at the switch", scrolled: SWITCH_AT, height: 100, kept: 500 },
    { where: "further than that", scrolled: SWITCH_AT + 200, height: 100, kept: 500 },
    { where: "further, long enough", scrolled: SWITCH_AT + 200, height: 700, kept: 0 },
  ])("keeps $kept of height for a tab switched to $where", ({ scrolled, height, kept }) => {
    const tapped = mount("steps", { scrolled });
    const swiped = mount("steps", { scrolled });

    tapped.tap("info");
    swiped.drag(-10, -200);
    expect(swiped.keptHeight()).toBe(0);
    // Already drawn beside the other tab, it is laid out before the release and not again after.
    swiped.layOut("info", height);
    swiped.release(-200);
    tapped.layOut("info", height);

    expect([tapped.keptHeight(), swiped.keptHeight()]).toEqual([kept, kept]);
  });

  it("goes by the height a tab comes back at, whatever it was before it was hidden", () => {
    const tabs = mount("steps", { scrolled: SWITCH_AT - 60 });

    tabs.layOut("steps", 900);
    tabs.layOut("info", 600);
    tabs.tap("info");
    expect(tabs.keptHeight()).toBe(0);

    tabs.tap("steps");
    tabs.layOut("info", 100);
    tabs.tap("info");
    expect(tabs.keptHeight()).toBe(440);

    // Steps comes back unchanged, which no layout event tells.
    tabs.tap("steps");
    expect(tabs.keptHeight()).toBe(0);
  });

  it("lowers the height kept for a short tab as the page scrolls back up, never raising it", () => {
    const tabs = mount("steps", { scrolled: SWITCH_AT });

    tabs.layOut("steps", 900);
    tabs.tap("info");
    tabs.layOut("info", 100);
    const kept = [SWITCH_AT, SWITCH_AT - 100, SWITCH_AT - 250, SWITCH_AT - 50, 0].map(
      (scrolled) => {
        tabs.scroll(scrolled);

        return tabs.keptHeight();
      }
    );

    expect(kept).toEqual([500, 400, 250, 250, 0]);
  });

  it("lowers it without a render, and has one draw none once nothing is kept", () => {
    const tabs = mount("steps", { scrolled: SWITCH_AT });

    tabs.tap("info");
    const before = tabs.renders();

    // Each scroll is the one render this test makes itself.
    for (const scrolled of [SWITCH_AT - 50, SWITCH_AT - 100, SWITCH_AT - 150])
      tabs.scroll(scrolled);
    expect([tabs.renders() - before, tabs.drawnHeight(), tabs.keptHeight()]).toEqual([3, 500, 350]);

    tabs.scroll(0);
    expect(tabs.drawnHeight()).toBe(0);
  });

  it("draws all of a switch's height at once, however far the last one was lowered", () => {
    const tabs = mount("steps", { scrolled: SWITCH_AT });

    tabs.tap("info");
    tabs.scroll(SWITCH_AT - 200);
    tabs.tap("steps");

    const { limits } = tabs.result.current.swipe;

    expect(tabs.keptHeight()).toBe(300);
    expect(keptLimit("info", limits)).toBeGreaterThanOrEqual(500);
  });

  it.each(["tapped", "swiped"])(
    "keeps the height of a short tab %s to from further down a tall one",
    (how) => {
      const tabs = mount("steps", { scrolled: SWITCH_AT + 200 });

      // The page reports its scroll back before the switch is done.
      held.scrollTo.mockImplementation(() => held.react());
      tabs.layOut("steps", 900);
      if (how === "tapped") tabs.tap("info");
      else {
        tabs.drag(-10, -200);
        tabs.layOut("info", 100);
        tabs.release(-200);
      }
      tabs.layOut("info", 100);

      expect([tabs.selected(), tabs.keptHeight()]).toEqual(["info", 500]);
    }
  );

  it.each(["tapped", "swiped"])(
    "keeps the tab it leaves as low as it was until the one %s to is drawn",
    (how) => {
      const tabs = mount("steps", { scrolled: SWITCH_AT });

      tabs.tap("info");
      tabs.layOut("info", 100);
      tabs.scroll(SWITCH_AT - 250);
      expect(tabs.keptHeight()).toBe(250);

      if (how === "tapped") tabs.tap("steps");
      else {
        tabs.drag(10, 200);
        tabs.release(200);
      }

      expect([tabs.selected(), tabs.leavingHeight()]).toEqual(["steps", 250]);
    }
  );

  it("lowers it to what a fold's window and page need", () => {
    const tabs = mount("steps", { scrolled: SWITCH_AT - 60, arrangement: UNFOLDED });

    tabs.tap("info");
    tabs.layOut("info", 100);
    expect(tabs.keptHeight()).toBe(440);

    tabs.fold({ ...CLOSED, room: 480, switchAt: SWITCH_AT + 100 });
    expect(tabs.keptHeight()).toBe(320);
  });

  it("keeps a tab caught while it settles under the finger", () => {
    const tabs = mount("ingredients");

    held.caught = -300;
    tabs.drag(-10, -290);
    tabs.release(-290);
    const caught = tabs.place("steps").x;

    expect(caught).toBe(TRAVEL - 300);
    tabs.drag(12);
    expect(tabs.place("steps").x).toBe(caught);
    tabs.move(40);
    expect(tabs.place("steps").x).toBe(caught + 28);
  });

  it.each([
    { does: "unfolds", first: "ingredients", from: CLOSED, to: UNFOLDED, x: -200, ends: "steps" },
    { does: "unfolds", first: "steps", from: CLOSED, to: UNFOLDED, x: -200, ends: "info" },
    { does: "unfolds", first: "info", from: CLOSED, to: UNFOLDED, x: 200, ends: "steps" },
    { does: "unfolds", first: "steps", from: CLOSED, to: UNFOLDED, x: 200, ends: "steps" },
    { does: "folds", first: "steps", from: UNFOLDED, to: CLOSED, x: -200, ends: "info" },
    { does: "folds", first: "info", from: UNFOLDED, to: CLOSED, x: 200, ends: "steps" },
  ] as const)(
    "puts the tab in its place when the Duo $does as $first settles from a drag of $x",
    ({ first, from, to, x, ends }) => {
      const tabs = mount(first, { arrangement: from });

      held.caught = x;
      tabs.drag(Math.sign(x) * 10, x);
      tabs.release(x);
      tabs.fold(to);

      expect([tabs.selected(), tabs.neighbour()]).toEqual([ends, null]);
      for (const key of to.keys) expect(tabs.place(key)).toEqual({ x: 0, y: 0 });
    }
  );

  it.each([
    { first: "ingredients", x: -200, ends: "steps" },
    { first: "steps", x: -200, ends: "steps" },
    { first: "info", x: 200, ends: "info" },
  ] as const)("drops a drag of $first when the Duo unfolds under it", ({ first, x, ends }) => {
    const tabs = mount(first);

    tabs.drag(Math.sign(x) * 10, x);
    tabs.fold(UNFOLDED);
    tabs.release(x, x * 5);

    expect([tabs.selected(), tabs.neighbour()]).toEqual([ends, null]);
    expect(tabs.place(ends)).toEqual({ x: 0, y: 0 });
  });

  it.each(["held", "settling"])(
    "goes to a tapped tab with the last one %s past the end, and folds from there",
    (state) => {
      const tabs = mount("info");

      held.caught = -30;
      tabs.drag(-10, -160);
      if (state === "settling") tabs.release(-160);
      tabs.tap("steps");
      expect(tabs.place("steps")).toEqual({ x: 0, y: 0 });

      tabs.fold(UNFOLDED);
      tabs.fold(CLOSED);
      expect([tabs.selected(), tabs.neighbour()]).toEqual(["steps", null]);
      for (const key of CLOSED.keys) expect(tabs.place(key)).toEqual({ x: 0, y: 0 });
    }
  );

  it("goes to a tapped tab while another settles", () => {
    const tabs = mount("ingredients");

    held.caught = -200;
    tabs.drag(-10, -200);
    tabs.release(-200);
    tabs.tap("info");

    expect([tabs.selected(), tabs.neighbour()]).toEqual(["info", null]);
    for (const key of CLOSED.keys) expect(tabs.place(key)).toEqual({ x: 0, y: 0 });
  });

  it.each([
    { tapped: "info", inPlace: "ingredients", away: "steps" },
    { tapped: "steps", inPlace: "steps", away: "ingredients" },
  ] as const)(
    "shows one tab at rest until a tap on $tapped mid-swipe is drawn",
    ({ tapped, inPlace, away }) => {
      const tabs = mount("ingredients", { scrolled: SWITCH_AT + 100 });

      tabs.drag(-10, -200);
      tabs.tap(tapped);

      const before = tabs.asTheTabChanged();

      expect(before[tapped]).toEqual({ x: 0, y: 0 });
      // The page went back 100 to the switch, and a tab left behind with it.
      expect(before[inPlace]).toEqual({ x: 0, y: inPlace === tapped ? 0 : -100 });
      expect(Math.abs(before[away]!.x)).toBe(TRAVEL);
    }
  );

  it("slides only the right column's tabs unfolded, never Ingredients beside them", () => {
    const tabs = mount("steps", { arrangement: UNFOLDED });

    tabs.drag(-10, -60);

    expect(tabs.place("steps").x).toBe(-50);
    expect(tabs.place("ingredients")).toEqual({ x: 0, y: 0 });
  });

  it.each([
    { read: "left to right", rtl: false, first: "right", next: "left" },
    { read: "right to left", rtl: true, first: "left", next: "right" },
  ])("leaves a swipe back on the first tab to iOS, read $read", ({ rtl, first, next }) => {
    const side = {
      left: [-SWIPE_SLOP, OUT_OF_REACH],
      right: [-OUT_OF_REACH, SWIPE_SLOP],
    } as Record<string, number[]>;

    held.rtl = rtl;
    expect(mount("ingredients").range()).toMatchObject({
      activeOffsetX: side[next],
      failOffsetX: side[first],
    });
    expect(mount("steps").range()).toMatchObject({
      activeOffsetX: [-SWIPE_SLOP, SWIPE_SLOP],
      failOffsetX: [-OUT_OF_REACH, OUT_OF_REACH],
    });
  });

  it.each(["ingredients", "steps"] as const)(
    "leaves a drag on %s that goes up or down first to the page",
    (key) => {
      expect(mount(key).range().failOffsetY).toEqual([-SWIPE_SLOP, SWIPE_SLOP]);
    }
  );

  it("slides the other way right to left", () => {
    held.rtl = true;
    const tabs = mount("ingredients");

    tabs.drag(10, 150);
    expect(tabs.place("steps").x).toBe(140 - TRAVEL);
    tabs.release(150);
    expect(tabs.selected()).toBe("steps");
  });

  it("switches without sliding under Reduce Motion", () => {
    held.reduceMotion = true;
    const tabs = mount("ingredients");

    tabs.drag(-10, -150);
    expect(tabs.place("ingredients")).toEqual({ x: 0, y: 0 });
    expect(tabs.neighbour()).toBeNull();

    tabs.release(-150);
    expect([tabs.selected(), tabs.neighbour()]).toEqual(["steps", null]);
    expect(tabs.place("steps")).toEqual({ x: 0, y: 0 });
  });
});
