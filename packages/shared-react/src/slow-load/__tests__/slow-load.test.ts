import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SLOW_LOAD_MS, useSlowLoad } from "..";

describe("useSlowLoad", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("is false for a fast load and true once the load is slow", () => {
    const { result, rerender } = renderHook(({ loading }) => useSlowLoad(loading), {
      initialProps: { loading: true },
    });

    act(() => vi.advanceTimersByTime(SLOW_LOAD_MS - 1));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
    rerender({ loading: false });
    expect(result.current).toBe(false);
  });

  it("starts the wait again for the next load", () => {
    const { result, rerender } = renderHook(({ loading }) => useSlowLoad(loading), {
      initialProps: { loading: true },
    });

    act(() => vi.advanceTimersByTime(SLOW_LOAD_MS));
    rerender({ loading: false });
    rerender({ loading: true });
    expect(result.current).toBe(false);
  });
});
