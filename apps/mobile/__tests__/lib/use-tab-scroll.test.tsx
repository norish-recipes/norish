// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const insets = { top: 62, bottom: 34, right: 0 };

vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  useWindowDimensions: () => ({ width: 402, height: 874 }),
}));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => insets }));
// The scroll handler runs as plain JS; shared values live across renders.
vi.mock("react-native-reanimated", async () => {
  const reanimated = await import("../mocks/reanimated");
  const { useState } = await import("react");

  return {
    ...reanimated,
    useAnimatedScrollHandler: (handler: unknown) => handler,
    useSharedValue: <T,>(value: T) => useState(() => reanimated.useSharedValue(value))[0],
    // Read on demand, as the UI thread recomputes it when an input changes.
    useDerivedValue: <T,>(compute: () => T) => ({
      get: compute,
      get value() {
        return compute();
      },
    }),
  };
});

const { useTabScroll } = await import("@/lib/use-tab-scroll");

const scroll = (y: number) => ({ contentOffset: { y } });

function render() {
  const bar = renderHook(() => useTabScroll());
  const onScroll = bar.result.current.onScroll as unknown as (
    event: ReturnType<typeof scroll>
  ) => void;

  return { bar, onScroll };
}

describe("useTabScroll", () => {
  it("follows the window's inset as the device folds", () => {
    const { bar } = render();

    insets.top = 0;
    bar.rerender();
    expect(bar.result.current.barBottom).toBe(54);
    insets.top = 62;
  });

  it("measures the offset from the list's rest under the bar, from the first frame", () => {
    const { bar, onScroll } = render();

    expect(bar.result.current.barBottom).toBe(116);
    act(() => onScroll(scroll(-116 + 20)));
    expect(bar.result.current.offset.value).toBe(20);
  });

  it("keeps the offset true to the bar when the inset settles after the list's first scroll", () => {
    insets.top = 0;
    const { bar, onScroll } = render();

    // The list rests under the real bar before this tab's inset catches up.
    act(() => onScroll(scroll(-116)));
    insets.top = 62;
    bar.rerender();
    expect(bar.result.current.offset.get()).toBe(0);
  });

  it("rests a Duo list under its bar, which has no top inset", () => {
    Object.assign(insets, { top: 0, right: 84 });

    expect(render().bar.result.current.barBottom).toBe(82);

    Object.assign(insets, { top: 62, right: 0 });
  });
});
