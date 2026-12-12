// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const screens = vi.hoisted(() => new Map<string, { sheetAllowedDetents?: unknown }>());

const layout = vi.hoisted(() => ({ unfolded: false, rtl: false }));
type ScreenOptions = { gestureEnabled?: boolean; contentStyle?: object };
const stack = vi.hoisted(() => ({ screenOptions: {} as ScreenOptions }));

vi.mock("react-native-safe-area-context", () => ({}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() =>
    layout.unfolded ? [951, 669, 84, 1, layout.rtl] : [466, 678, 84, 1, layout.rtl]
  )
);
vi.mock("../screens/settings-screen", () => ({
  SettingsScreen: ({ pane }: { pane?: boolean }) => (pane ? <nav data-testid="list-pane" /> : null),
}));
vi.mock("expo-router", () => {
  const Stack = ({
    children,
    screenOptions,
  }: {
    children: ReactNode;
    screenOptions: ScreenOptions;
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

beforeEach(() => {
  Object.assign(layout, { unfolded: false, rtl: false });
});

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
    render(<SettingsStack />);
    expect(stack.screenOptions.gestureEnabled).toBe(true);
    layout.unfolded = true;
    render(<SettingsStack />);
    expect(stack.screenOptions.gestureEnabled).toBe(false);
  });

  it.each([
    { where: "closed, left to right", unfolded: false, rtl: false, room: { paddingRight: 84 } },
    { where: "closed, right to left", unfolded: false, rtl: true, room: { paddingLeft: 84 } },
    { where: "unfolded, left to right", unfolded: true, rtl: false, room: { paddingRight: 84 } },
    // There the side bar is beside the list, and the pages are on the other side of it.
    { where: "unfolded, right to left", unfolded: true, rtl: true, room: { paddingLeft: 0 } },
  ])("keeps its pages clear of the side bar $where", ({ unfolded, rtl, room }) => {
    Object.assign(layout, { unfolded, rtl });
    render(<SettingsStack />);

    expect(stack.screenOptions.contentStyle).toEqual(room);
  });
});
