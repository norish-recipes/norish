// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ focused: true, navigation: {} as object | undefined }));

vi.mock("expo-router", () => ({
  useIsFocused: () => held.focused,
  useNavigation: () => held.navigation,
}));

const { useFullPageBack } = await import("../hooks/use-full-page-back");

/** The recipe page's own stack, in a tab's stack, in the tabs. */
function navigators() {
  const told: Record<string, unknown[]> = { recipe: [], library: [], tabs: [] };
  const at = (name: string, type: string, parent?: object) => ({
    getState: () => ({ type }),
    getParent: () => parent,
    setOptions: (options: { fullScreenGestureEnabled?: boolean }) =>
      told[name]?.push(options.fullScreenGestureEnabled),
  });

  held.navigation = at("recipe", "stack", at("library", "stack", at("tabs", "tab")));

  return told;
}

describe("useFullPageBack", () => {
  beforeEach(() => {
    held.focused = true;
  });

  it("turns the swipe back off in every stack around the page, and on again when allowed", () => {
    const told = navigators();
    const { rerender } = renderHook(({ allowed }) => useFullPageBack(allowed), {
      initialProps: { allowed: true },
    });

    expect(told).toEqual({ recipe: [], library: [], tabs: [] });

    rerender({ allowed: false });
    expect(told).toEqual({ recipe: [false], library: [false], tabs: [] });

    rerender({ allowed: true });
    expect(told).toEqual({ recipe: [false, undefined], library: [false, undefined], tabs: [] });
  });

  it("gives the swipe back to the screen that covers or replaces the page", () => {
    const told = navigators();
    const { rerender, unmount } = renderHook(() => useFullPageBack(false));

    held.focused = false;
    rerender();
    expect(told.library).toEqual([false, undefined]);

    held.focused = true;
    rerender();
    unmount();
    expect(told.library).toEqual([false, undefined, false, undefined]);
  });
});
