// @vitest-environment jsdom
import path from "node:path";
import * as React from "react";
import * as compilerRuntime from "react/compiler-runtime";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { releaseModule } from "../release-module";

type AfterSheet = typeof import("@/lib/after-sheet");

/** The root stack's router: a sheet with a screen under it goes back to it. */
const router = { canGoBack: vi.fn(() => true), back: vi.fn(), replace: vi.fn() };

/** A fresh copy of the module as a release build has it. */
const releaseAfterSheet = () =>
  releaseModule<AfterSheet>(path.join(import.meta.dirname, "../../src/lib/after-sheet.ts"), {
    react: React,
    "react/compiler-runtime": compilerRuntime,
    "expo-router": { router },
  });

beforeEach(() => {
  router.canGoBack.mockReset().mockReturnValue(true);
  router.back.mockReset();
  router.replace.mockReset();
});

describe("after-sheet in a release build", () => {
  it("opens once its sheet has gone, once for a double tap", () => {
    const { openAfterSheet, useSheetExit, useSheetPresenting } = releaseAfterSheet();
    const stack = renderHook(() => useSheetExit());
    const sheet = renderHook(() => useSheetPresenting());
    const close = router.back;
    const open = vi.fn();

    act(() => stack.result.current());
    expect(openAfterSheet(sheet.result.current, open)).toBe(true);
    expect(openAfterSheet(sheet.result.current, open)).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);

    sheet.unmount();
    act(() => stack.result.current());
    act(() => stack.result.current());
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("closes a sheet tapped mid-presentation once it is up, then opens", () => {
    const { openAfterSheet, useSheetExit, useSheetPresenting } = releaseAfterSheet();
    const stack = renderHook(() => useSheetExit());
    const sheet = renderHook(() => useSheetPresenting());
    const close = router.back;
    const open = vi.fn();

    openAfterSheet(sheet.result.current, open);
    expect(close).not.toHaveBeenCalled();

    act(() => stack.result.current());
    expect(close).toHaveBeenCalledTimes(1);
    sheet.unmount();
    act(() => stack.result.current());
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("drops a mid-presentation tap when the sheet is swiped away before it is up", () => {
    const { openAfterSheet, useSheetExit, useSheetPresenting } = releaseAfterSheet();
    const stack = renderHook(() => useSheetExit());
    const sheet = renderHook(() => useSheetPresenting());
    const close = router.back;
    const open = vi.fn();

    openAfterSheet(sheet.result.current, open);
    sheet.unmount();
    act(() => stack.result.current());
    act(() => stack.result.current());
    expect(close).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it("opens only on a transition after its own sheet has gone", () => {
    const { openAfterSheet, useSheetExit, useSheetPresenting } = releaseAfterSheet();
    const stack = renderHook(() => useSheetExit());
    const sheet = renderHook(() => useSheetPresenting());
    const open = vi.fn();

    act(() => stack.result.current());
    openAfterSheet(sheet.result.current, open);
    // Another root transition finishing while the sheet is still mounted.
    act(() => stack.result.current());
    expect(open).not.toHaveBeenCalled();

    sheet.unmount();
    act(() => stack.result.current());
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("leaves a tap to its own sheet: a second sheet's mount and unmount neither close nor drop it", () => {
    const { openAfterSheet, useSheetExit, useSheetPresenting } = releaseAfterSheet();
    const stack = renderHook(() => useSheetExit());
    const first = renderHook(() => useSheetPresenting());
    const close = router.back;
    const open = vi.fn();

    openAfterSheet(first.result.current, open);
    const second = renderHook(() => useSheetPresenting());

    // The second sheet's presentation ends: not the first's, so its close still waits.
    act(() => stack.result.current());
    expect(close).not.toHaveBeenCalled();
    second.unmount();
    act(() => stack.result.current());
    expect(open).not.toHaveBeenCalled();

    first.unmount();
    act(() => stack.result.current());
    expect(close).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
  it("reports a waiting open from the tap until it runs, and until it is dropped", () => {
    const { openAfterSheet, useSheetExit, useSheetOpenWaiting, useSheetPresenting } =
      releaseAfterSheet();
    const stack = renderHook(() => useSheetExit());
    const renders = vi.fn();
    const waiting = renderHook(() => {
      renders();

      return useSheetOpenWaiting();
    });
    const sheet = renderHook(() => useSheetPresenting());

    expect(waiting.result.current).toBe(false);
    act(() => stack.result.current());
    act(() => void openAfterSheet(sheet.result.current, vi.fn()));
    expect(waiting.result.current).toBe(true);

    // Unmounted after its close: still waiting for the dismissal to finish.
    sheet.unmount();
    expect(waiting.result.current).toBe(true);
    act(() => stack.result.current());
    expect(waiting.result.current).toBe(false);

    // Swiped away before it was up: the drop clears it.
    const swiped = renderHook(() => useSheetPresenting());

    act(() => void openAfterSheet(swiped.result.current, vi.fn()));
    expect(waiting.result.current).toBe(true);
    swiped.unmount();
    expect(waiting.result.current).toBe(false);

    // The stack unmounting, as on sign-out, clears it too.
    const reset = renderHook(() => useSheetPresenting());

    act(() => void openAfterSheet(reset.result.current, vi.fn()));
    expect(waiting.result.current).toBe(true);
    stack.unmount();
    expect(waiting.result.current).toBe(false);
    // One render per change: on at the tap, off at each of the open, the drop and the reset.
    expect(renders).toHaveBeenCalledTimes(7);
  });

  it("leaves a sheet that is the stack's first screen for home, then opens, never left waiting", () => {
    const { openAfterSheet, useSheetExit, useSheetOpenWaiting, useSheetPresenting } =
      releaseAfterSheet();

    renderHook(() => useSheetExit());
    // Opened as the first screen: no presentation finishes, and nothing is under it.
    const sheet = renderHook(() => useSheetPresenting());
    const waiting = renderHook(() => useSheetOpenWaiting());
    const open = vi.fn();

    router.canGoBack.mockReturnValue(false);
    act(() => void openAfterSheet(sheet.result.current, open));

    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith("/");
    expect(open).toHaveBeenCalledTimes(1);
    expect(waiting.result.current).toBe(false);
    // A second tap is not refused by a wait that never clears.
    expect(openAfterSheet(sheet.result.current, open)).toBe(true);
  });

  it("closes a sheet that is the stack's first screen to home", () => {
    const { closeSheet } = releaseAfterSheet();

    closeSheet();
    expect(router.back).toHaveBeenCalledTimes(1);

    router.canGoBack.mockReturnValue(false);
    closeSheet();
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith("/");
  });
});
