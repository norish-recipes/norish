// @vitest-environment jsdom
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecipeTabKey } from "@norish/shared-react/recipes";

const held = vi.hoisted(() => ({
  rtl: false,
  reduceMotion: false,
  /** Where a settling slide is stopped, or null to let it end. */
  caught: null as number | null,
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

  return {
    ...mock,
    scrollTo: held.scrollTo,
    useReducedMotion: () => held.reduceMotion,
    useSharedValue: <T>(value: T) => useState(() => mock.useSharedValue(value))[0],
  };
});
vi.mock("react-native-gesture-handler", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("react-native-worklets", () => import("../../../../__tests__/mocks/tab-pan"));
vi.mock("@/lib/motion/settle-to", () => ({
  settleTo: (to: number, _config: object, done: (finished: boolean) => void) => {
    if (held.caught !== null) return held.caught;
    done(true);

    return to;
  },
}));

const { panelOffset, useTabSwipe } = await import("../hooks/use-tab-swipe");

const KEYS: RecipeTabKey[] = ["ingredients", "steps", "info"];
const TRAVEL = 402;
const STUCK_AT = 300;

function mount(first: RecipeTabKey, scrolled = 0) {
  const value = (at: number) => ({ get: () => at }) as never;
  const { result } = renderHook(() => {
    const [selected, setSelected] = useState<RecipeTabKey>(first);
    const swipe = useTabSwipe({
      keys: KEYS,
      selected,
      width: 362,
      travel: TRAVEL,
      least: 500,
      scrollRef: "page" as never,
      scrolled: value(scrolled),
      stuckAt: value(STUCK_AT),
      onSelect: setSelected,
    });

    return { swipe, selected, setSelected };
  });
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
    release: (translationX: number, velocityX = 0, canceled = false) =>
      call("onDeactivate", { translationX, velocityX, canceled }),
    selected: () => result.current.selected,
    neighbour: () => result.current.swipe.neighbour,
    place(key: RecipeTabKey) {
      const { keys, step, at, anchor, slide, lift, beside } = result.current.swipe.places;

      return panelOffset(key, {
        keys,
        step,
        at: at.get(),
        anchor: anchor.get(),
        slide: slide.get(),
        lift: lift.get(),
        beside: beside.get(),
      });
    },
  };
}

describe("useTabSwipe", () => {
  beforeEach(() => {
    Object.assign(held, { rtl: false, reduceMotion: false, caught: null });
    held.scrollTo.mockClear();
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

  it("starts the new tab at its top under the stuck switch, the old one staying where it was", () => {
    const tabs = mount("steps", STUCK_AT + 500);

    held.caught = -200;
    tabs.drag(-10, -200);
    // While dragged the page is still 500 past the switch, and so is the neighbour's start.
    expect([tabs.place("steps").y, tabs.place("info").y]).toEqual([0, 500]);

    tabs.release(-200);
    expect(held.scrollTo).toHaveBeenCalledExactlyOnceWith("page", 0, STUCK_AT, false);
    expect([tabs.place("steps").y, tabs.place("info").y]).toEqual([-500, 0]);
  });

  it("leaves the page where it is while the switch isn't stuck", () => {
    const tabs = mount("steps", STUCK_AT - 100);

    act(() => tabs.result.current.swipe.select("info"));

    expect(tabs.selected()).toBe("info");
    expect(held.scrollTo).not.toHaveBeenCalled();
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

  it("drops a drag when the tab changes some other way, as by a fold", () => {
    const tabs = mount("ingredients");

    tabs.drag(-10, -200);
    act(() => tabs.result.current.setSelected("info"));
    expect(tabs.place("info")).toEqual({ x: 0, y: 0 });

    tabs.release(-200, -900);
    expect([tabs.selected(), tabs.neighbour()]).toEqual(["info", null]);
  });

  it("leaves a swipe back on the first tab to iOS, mirrored right to left", () => {
    const first = mount("ingredients").range();

    expect([first.activeOffsetX, first.failOffsetX]).toEqual([
      [-10, 10_000],
      [-10_000, 10],
    ]);
    expect(mount("steps").range().activeOffsetX).toEqual([-10, 10]);

    held.rtl = true;
    const mirrored = mount("ingredients");

    expect(mirrored.range().activeOffsetX).toEqual([-10_000, 10]);
    expect(mirrored.range().failOffsetX).toEqual([-10, 10_000]);
    mirrored.drag(10, 150);
    expect(mirrored.place("steps").x).toBe(140 - TRAVEL);
    mirrored.release(150);
    expect(mirrored.selected()).toBe("steps");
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
