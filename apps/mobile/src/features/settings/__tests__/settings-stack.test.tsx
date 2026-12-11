// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const screens = vi.hoisted(() => new Map<string, { sheetAllowedDetents?: unknown }>());

const layout = vi.hoisted(() => ({ unfolded: false }));
const stack = vi.hoisted(() => ({ screenOptions: {} as { gestureEnabled?: boolean } }));

vi.mock("@/lib/window-layout", () => ({
  useSideBarScreens: () => ({}),
  useWindowLayout: () => ({
    unfolded: layout.unfolded,
    columns: { left: { left: 20, width: 435 }, right: { left: 495, width: 372 } },
  }),
}));
vi.mock("../screens/settings-screen", () => ({
  SettingsScreen: ({ pane }: { pane?: boolean }) => (pane ? <nav data-testid="list-pane" /> : null),
}));
vi.mock("expo-router", () => {
  const Stack = ({
    children,
    screenOptions,
  }: {
    children: ReactNode;
    screenOptions: { gestureEnabled?: boolean };
  }) => {
    stack.screenOptions = screenOptions;

    return children;
  };

  Stack.Screen = ({
    name,
    options,
  }: {
    name: string;
    options?: { sheetAllowedDetents?: unknown };
  }) => {
    screens.set(name, options ?? {});

    return null;
  };

  return { Stack };
});
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("../components/settings-write-notice", () => ({ SettingsWriteNotice: () => null }));
vi.mock("@/lib/header-title", () => ({ HEADER_TITLE_STYLE: {} }));

const { SettingsStack } = await import("../components/settings-stack");

describe("SettingsStack", () => {
  it("fits the Content sheets to their content, with no detents", () => {
    render(<SettingsStack />);

    for (const name of ["content-add", "content-entry", "ingredient", "ingredient-add"]) {
      expect(screens.get(name)?.sheetAllowedDetents, name).toBe("fitToContents");
    }
  });

  it("draws the list as a pane beside the stack only unfolded", () => {
    const { unmount } = render(<SettingsStack />);

    expect(screen.queryByTestId("list-pane")).toBeNull();
    unmount();
    layout.unfolded = true;
    render(<SettingsStack />);
    expect(screen.getByTestId("list-pane")).toBeTruthy();
  });

  it("swipes back to the list only closed, as unfolded it sits beside the page", () => {
    layout.unfolded = false;
    render(<SettingsStack />);
    expect(stack.screenOptions.gestureEnabled).toBe(true);
    layout.unfolded = true;
    render(<SettingsStack />);
    expect(stack.screenOptions.gestureEnabled).toBe(false);
  });
});
