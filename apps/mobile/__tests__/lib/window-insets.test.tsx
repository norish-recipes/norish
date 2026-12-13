// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { createContext, memo, use } from "react";
import { render, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Insets = { top: number; right: number; bottom: number; left: number };

// The nearest provider, as the library resolves it: a native tab nests its own under the window's.
const Nearest = createContext<Insets>({ top: 0, right: 0, bottom: 0, left: 0 });
const NearestFrame = createContext({ x: 0, y: 0, width: 951, height: 669 });
// iOS's window size, which reaches JS a render before the safe area that turns with it.
const dimensions = { width: 951, height: 669, fontScale: 1 };

vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  useWindowDimensions: () => dimensions,
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaInsetsContext: Nearest,
  useSafeAreaInsets: () => use(Nearest),
  useSafeAreaFrame: () => use(NearestFrame),
}));

const { useSideBar, useWindowInsets, useWindowLayout, WindowInsetsProvider } =
  await import("@/lib/window-layout");

// The Duo after turning sideways, measured: the window's provider has the side bar, while a tab
// off screen through the turn still holds its upright insets, its bar included.
const WINDOW = { top: 0, right: 84, bottom: 34, left: 0 };
const STALE_TAB = { top: 82, right: 0, bottom: 139, left: 0 };
const UPRIGHT = { top: 82, right: 0, bottom: 34, left: 0 };

function InTab({ children }: { children: ReactNode }) {
  return (
    <Nearest value={WINDOW}>
      <WindowInsetsProvider>
        <Nearest value={STALE_TAB}>{children}</Nearest>
      </WindowInsetsProvider>
    </Nearest>
  );
}

describe("useWindowInsets", () => {
  it("reads the window's safe area inside a tab that nests its own", () => {
    expect(renderHook(() => useWindowInsets(), { wrapper: InTab }).result.current).toEqual(WINDOW);
    expect(renderHook(() => useSideBar(), { wrapper: InTab }).result.current).toBe(84);
  });

  it("reads the nearest provider where nothing hands the window's down", () => {
    const outside = ({ children }: { children: ReactNode }) => (
      <Nearest value={WINDOW}>{children}</Nearest>
    );

    expect(renderHook(() => useWindowInsets(), { wrapper: outside }).result.current).toEqual(
      WINDOW
    );
  });

  it("lays the window out from the size its safe area came with, not iOS's newer one", () => {
    const upright = ({ children }: { children: ReactNode }) => (
      <NearestFrame value={{ x: 0, y: 0, width: 669, height: 951 }}>
        <Nearest value={UPRIGHT}>
          <WindowInsetsProvider>{children}</WindowInsetsProvider>
        </Nearest>
      </NearestFrame>
    );

    expect(renderHook(() => useWindowLayout(), { wrapper: upright }).result.current).toMatchObject({
      width: 669,
      unfolded: false,
      barHeight: 0,
    });
  });

  it("does not re-render when the tab's own safe-area provider changes on scroll", () => {
    let draws = 0;
    const Reader = memo(function Reader() {
      draws += 1;
      useWindowInsets();
      useWindowLayout();

      return null;
    });
    const tree = (tabInsets: Insets) => (
      <Nearest value={WINDOW}>
        <WindowInsetsProvider>
          <Nearest value={tabInsets}>
            <Reader />
          </Nearest>
        </WindowInsetsProvider>
      </Nearest>
    );

    const { rerender } = render(tree({ top: 59, right: 0, bottom: 139, left: 0 }));

    rerender(tree({ top: 59, right: 0, bottom: 76, left: 0 }));
    rerender(tree({ top: 59, right: 0, bottom: 139, left: 0 }));

    expect(draws).toBe(1);
  });
});
