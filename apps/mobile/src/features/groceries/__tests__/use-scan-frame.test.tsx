// @vitest-environment jsdom
import type { BarcodeScanningResult } from "expo-camera";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const layout = vi.hoisted(() => ({ isRTL: false, doLeftAndRightSwapInRTL: true }));

vi.mock("react-native", () => ({ I18nManager: layout }));

const { useScanFrame } = await import("../hooks/use-scan-frame");

/** A style as the mock below works it out at render, so a test reads it after a rerender. */
const valuesOf = (style: unknown) => style as Record<string, number>;

// Each style is worked out at render.
vi.mock("react-native-reanimated", async () => ({
  ...(await import("../../../../__tests__/mocks/reanimated")),
  useAnimatedStyle: (style: () => object) => style(),
}));

/** The viewfinder, which the camera fills, and the start frame inside it. */
const AREA = { x: 0, y: 0, width: 400, height: 400 };
const SLOT = { x: 50, y: 125, width: 300, height: 150 };
const START = { left: 50, top: 125, width: 300, height: 150 };

/** A code as expo-camera hands it on iOS: bounds in the preview's points, all zeros without. */
const code = (data: string, x: number, y: number, width = 184, height = 120) =>
  ({
    type: "ean13",
    data,
    cornerPoints: [],
    bounds: { origin: { x, y }, size: { width, height } },
  }) as BarcodeScanningResult;

function scanner(active = true) {
  const view = renderHook(({ on }) => useScanFrame(on), { initialProps: { on: active } });

  act(() => {
    view.result.current.areaLaidOut(AREA);
    view.result.current.slotLaidOut(SLOT);
  });

  const read = (result: BarcodeScanningResult) => {
    act(() => view.result.current.seen(result));
    view.rerender({ on: active });
  };
  const frame = () => {
    view.rerender({ on: active });
    const { left, right, top, width, height } = valuesOf(view.result.current.frameStyle);

    return { left, right, top, width, height };
  };
  const onCode = () => valuesOf(view.result.current.codeStyle).opacity;

  return {
    read,
    frame,
    onCode,
    setActive: (on: boolean) => {
      active = on;
      view.rerender({ on });
    },
  };
}

describe("useScanFrame", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts in its place, closes around a code read and goes back once it has gone", () => {
    const { read, frame, onCode } = scanner();

    expect(frame()).toEqual(START);
    read(code("4000", 100, 200, 184, 120));
    expect(frame()).toEqual({ left: 92, top: 192, width: 200, height: 136 });
    expect(onCode()).toBe(1);
    act(() => vi.advanceTimersByTime(1000));
    expect(frame()).toEqual(START);
    expect(onCode()).toBe(0);
  });

  it("keeps a still code, which comes twice a second, and follows it as it moves", () => {
    const { read, frame } = scanner();

    for (let at = 0; at < 6; at++) {
      read(code("4000", 100, 200));
      act(() => vi.advanceTimersByTime(500));
    }
    expect(frame().left).toBe(92);
    read(code("4000", 140, 220));
    expect(frame()).toMatchObject({ left: 132, top: 212 });
  });

  it("is never flatter than a bar code, where iOS reports a thin line", () => {
    const { read, frame } = scanner();

    read(code("4000", 100, 250, 184, 2));
    expect(frame()).toEqual({ left: 92, top: 191, width: 200, height: 120 });
  });

  it("stays at the start for a code without bounds, or one under the panel", () => {
    const { read, frame, onCode } = scanner();

    read(code("4000", 0, 0, 0, 0));
    expect(frame()).toEqual(START);
    read(code("5000", 100, 500));
    expect(frame()).toEqual(START);
    expect(onCode()).toBe(0);
  });

  it("follows the newest of two codes, without taking turns between them", () => {
    const { read, frame } = scanner();

    read(code("4000", 100, 100));
    read(code("5000", 100, 250));
    read(code("4000", 100, 100));
    expect(frame().top).toBe(242);
  });

  it("places the frame from the left in right-to-left too, as the preview's codes are", () => {
    layout.isRTL = true;
    try {
      const { read, frame } = scanner();

      read(code("4000", 20, 200));
      // Right-to-left swaps `right` for `left`, so the frame sits 12 points from the left edge.
      expect(frame()).toEqual({ right: 12, top: 192, width: 200, height: 136 });
    } finally {
      layout.isRTL = false;
    }
  });

  it("holds on the code while a step comes up, and goes back once active again", () => {
    const { read, frame, setActive } = scanner();

    read(code("4000", 100, 200));
    setActive(false);
    act(() => vi.advanceTimersByTime(3000));
    expect(frame().left).toBe(92);
    setActive(true);
    act(() => vi.advanceTimersByTime(1000));
    expect(frame()).toEqual(START);
  });
});
