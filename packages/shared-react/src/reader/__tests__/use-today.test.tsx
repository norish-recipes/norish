import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useToday } from "../use-today";

afterEach(() => vi.useRealTimers());

describe("useToday", () => {
  it("notices the day turning over within a minute", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 13, 23, 59, 30));
    const { result } = renderHook(() => useToday());

    expect(result.current).toBe("2026-11-13");

    act(() => {
      vi.setSystemTime(new Date(2026, 10, 14, 0, 0, 10));
      vi.advanceTimersByTime(60_000);
    });

    expect(result.current).toBe("2026-11-14");
  });
});
