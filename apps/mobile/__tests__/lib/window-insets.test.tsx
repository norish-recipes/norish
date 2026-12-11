// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { createContext, use } from "react";
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Insets = { top: number; right: number; bottom: number; left: number };

// The nearest provider, as the library resolves it: a native tab nests its own under the window's.
const Nearest = createContext<Insets>({ top: 0, right: 0, bottom: 0, left: 0 });

vi.mock("react-native", () => ({ useWindowDimensions: () => ({ width: 951, height: 669 }) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => use(Nearest) }));

const { useSideBar, useWindowInsets, WindowInsetsProvider } = await import("@/lib/window-layout");

// The Duo after turning sideways, measured: the window's provider has the side bar, while a tab
// off screen through the turn still holds its upright insets, its bar included.
const WINDOW = { top: 0, right: 84, bottom: 34, left: 0 };
const STALE_TAB = { top: 82, right: 0, bottom: 139, left: 0 };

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
});
