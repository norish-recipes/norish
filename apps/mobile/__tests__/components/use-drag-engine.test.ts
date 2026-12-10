// @vitest-environment jsdom
import type { Columns, Order } from "@/components/drag-list/use-drag-engine";
import { useState } from "react";
import { useDragEngine } from "@/components/drag-list/use-drag-engine";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native-reanimated", async () => ({
  ...(await import("../mocks/reanimated")),
  // Kept across renders, as the real ones are.
  useSharedValue: <T>(value: T) => {
    const [box] = useState(() => ({
      value,
      get: () => box.value,
      set: (next: T) => void (box.value = next),
    }));

    return box;
  },
  measure: () => ({ x: 0, y: 0, width: 400, height: 600, pageX: 0, pageY: 0 }),
  scrollTo: () => {},
  useFrameCallback: () => ({ setActive: () => {} }),
  cubicBezier: () => "",
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
// A settle ends at once.
vi.mock("@/lib/motion/timed", () => ({
  timedTo: (to: number, _ms: number, _options: unknown, done?: () => void) => {
    done?.();

    return to;
  },
}));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));

const order: Order = [
  { key: "A", heading: true, section: "A" },
  { key: "a1", heading: false, section: "A" },
];
const twoColumns: Columns = {
  sides: [
    { x: 0, width: 475 },
    { x: 475, width: 412 },
  ],
  pages: ["cards"],
};

describe("useDragEngine", () => {
  it("puts a carried row back when the list changes between one column and two", () => {
    const lifted = vi.fn();
    const finished = vi.fn();
    const { result, rerender } = renderHook(
      ({ columns }: { columns: Columns | null }) =>
        useDragEngine({
          order,
          columns,
          page: null,
          insets: { top: 0, bottom: 0 },
          events: { lifted, placed: () => {}, finished },
        }),
      { initialProps: { columns: twoColumns as Columns | null } }
    );

    result.current.cells.set({ a1: { top: 50, height: 50, x: 0, width: 400 } });
    act(() => result.current.start("a1"));
    expect(lifted).toHaveBeenCalledWith("a1");

    rerender({ columns: null });
    expect(finished).toHaveBeenCalledWith("a1", null);
  });
});
