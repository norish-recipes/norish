import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import { REACHABILITY_DEADLINE_MS } from "../reachability";
import { useOverdue } from "./use-overdue";

describe("useOverdue", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("gives the next day's read as long again, also right after an overdue one failed", async () => {
    const seen: boolean[] = [];
    const { rerender } = renderHook(
      ({ isWaiting, hasFailed, day }) => {
        seen.push(useOverdue(isWaiting, hasFailed, day).isOverdue);
      },
      {
        initialProps: { isWaiting: true, hasFailed: false, day: "2026-12-29" },
        wrapper: createTestWrapper(createTestQueryClient()),
      }
    );

    await wait(REACHABILITY_DEADLINE_MS);
    rerender({ isWaiting: false, hasFailed: true, day: "2026-12-29" });
    expect(seen.at(-1)).toBe(true);
    const before = seen.length;

    rerender({ isWaiting: true, hasFailed: false, day: "2026-12-30" });
    await wait(REACHABILITY_DEADLINE_MS - 100);
    expect(seen.slice(before)).not.toContain(true);
    await wait(100);
    expect(seen.at(-1)).toBe(true);
  });
});
