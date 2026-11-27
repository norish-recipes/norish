/** A timeline lands on today once, grows a side once per resting approach, and scrolls back to today. */
import { hasReachedDay, useTimelineScroll } from "@/features/calendar/hooks/use-timeline-scroll";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const KEYS = Array.from({ length: 21 }, (_, i) => `day-${i}`);
const TODAY = 10;

/** A window of items from `first` to `last`, as TanStack hands them back. */
const window_ = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => ({
    index: first + i,
    start: (first + i) * 100,
    end: (first + i + 1) * 100,
    size: 100,
    key: KEYS[first + i] ?? first + i,
    lane: 0,
  }));

function render(landingIndex?: number, { todayAt = TODAY, today = "day-10" } = {}) {
  let items = window_(0, 4);
  let todayIndex = todayAt;
  const virtualizer = {
    getVirtualItems: () => items,
    isScrolling: false,
    scrollOffset: 0,
    scrollToIndex: vi.fn(),
    scrollToOffset: vi.fn(),
    shouldAdjustScrollPositionOnItemSizeChange: undefined,
  };
  const grow = vi.fn();
  const view = renderHook(() =>
    useTimelineScroll({
      virtualizer,
      keys: KEYS,
      today,
      todayIndex,
      landingIndex,
      isLoading: false,
      isGrowing: false,
      grow,
      growEdge: { past: 1, future: 2 },
      todayBuffer: { past: 1, future: 1 },
    })
  );
  const restAt = (first: number, last: number) => {
    items = window_(first, last);
    view.rerender();
  };
  // The past grew, so today's item sits further down.
  const shiftToday = (by: number) => {
    todayIndex += by;
    view.rerender();
  };
  const landed = () =>
    waitFor(() =>
      expect(virtualizer.scrollToIndex).toHaveBeenCalledWith(TODAY, { align: "start" })
    );

  return { view, virtualizer, grow, restAt, shiftToday, landed };
}

describe("useTimelineScroll", () => {
  it("lands on today once", async () => {
    const { virtualizer, restAt, shiftToday, landed } = render();

    await landed();
    restAt(8, 12);
    shiftToday(3);
    await new Promise((resolve) => requestAnimationFrame(resolve));

    expect(virtualizer.scrollToIndex).toHaveBeenCalledOnce();
  });

  it("grows nothing until the window has reached today", async () => {
    const { grow, restAt, landed } = render();

    await landed();
    restAt(0, 4);

    expect(grow).not.toHaveBeenCalled();
  });

  it("grows a side once while a scroll rests at its edge", async () => {
    const { grow, restAt, landed } = render();

    await landed();
    restAt(8, 12);
    restAt(1, 5);
    restAt(0, 4);
    expect(grow).toHaveBeenCalledExactlyOnceWith("past");

    restAt(15, 19);
    restAt(16, 20);
    expect(grow).toHaveBeenCalledTimes(2);
    expect(grow).toHaveBeenLastCalledWith("future");

    // Leaving an edge and coming back to it grows that side again.
    restAt(8, 12);
    restAt(0, 4);
    expect(grow).toHaveBeenCalledTimes(3);
    expect(grow).toHaveBeenLastCalledWith("past");
  });

  it("scrolls to today's item", async () => {
    const { view, virtualizer, landed } = render();

    await landed();
    act(() => view.result.current.scrollToToday());

    expect(virtualizer.scrollToIndex).toHaveBeenLastCalledWith(TODAY, {
      align: "start",
      behavior: "smooth",
    });
  });
});

describe("useTimelineScroll on a link to a day", () => {
  it("lands on that day, and still scrolls back to today", async () => {
    const { virtualizer, view } = render(4);

    await waitFor(() =>
      expect(virtualizer.scrollToIndex).toHaveBeenCalledWith(4, { align: "start" })
    );
    act(() => view.result.current.scrollToToday());
    expect(virtualizer.scrollToIndex).toHaveBeenLastCalledWith(TODAY, {
      align: "start",
      behavior: "smooth",
    });
  });

  it("grows once the window holds that day, not today", async () => {
    const { grow, restAt, virtualizer } = render(1);

    await waitFor(() => expect(virtualizer.scrollToIndex).toHaveBeenCalled());
    restAt(0, 4);

    expect(grow).toHaveBeenCalledWith("past");
  });
});

describe("useTimelineScroll on a day far from today", () => {
  it("offers the way back to today, which opens the plain calendar", async () => {
    const { view, virtualizer } = render(4, { todayAt: -1, today: "day-99" });

    await waitFor(() =>
      expect(virtualizer.scrollToIndex).toHaveBeenCalledWith(4, { align: "start" })
    );
    expect(view.result.current).toMatchObject({ showScrollButton: true, scrollDirection: "down" });
    act(() => view.result.current.scrollToToday());
    expect(push).toHaveBeenCalledExactlyOnceWith("/calendar");
  });
});

describe("hasReachedDay", () => {
  it("waits until the window holds the day the landing was for", () => {
    // Right after the landing is asked for, the window still shows the top.
    expect(hasReachedDay([{ index: 0 }, { index: 1 }, { index: 2 }], 4)).toBe(false);
    expect(hasReachedDay([{ index: 3 }, { index: 4 }, { index: 5 }], 4)).toBe(true);
  });

  it("does not wait for a day outside the range", () => {
    expect(hasReachedDay([{ index: 0 }], -1)).toBe(true);
  });
});
