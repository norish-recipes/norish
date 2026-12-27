// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };

const place = vi.hoisted(() => ({
  style: {} as Record<string, unknown>,
  barHidden: false,
  unfolded: false,
}));

vi.mock("react-native", () => ({
  Keyboard: { metrics: () => undefined, addListener: () => ({ remove: () => {} }) },
  View: ({ children }: Props) => <div>{children}</div>,
  Text: ({ children }: Props) => <span>{children}</span>,
  Pressable: ({ children, testID, onPress }: Props) => (
    <button data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/lib/tab-accessory-placement", () => ({ useTabBarMinimised: () => false }));
vi.mock("@/lib/tab-bar-visibility", () => ({ useTabBarHidden: () => place.barHidden }));
vi.mock("@/lib/window-layout", () => ({
  useWindowInsets: () => ({ bottom: 34 }),
  useWindowLayout: () => ({
    glassActionRest: null,
    unfolded: place.unfolded,
    sideBar: place.unfolded ? 84 : 0,
  }),
}));
vi.mock("heroui-native", () => ({
  Toast: ({ children, style }: Props & { style: Record<string, unknown> }) => {
    place.style = style;

    return <div>{children}</div>;
  },
  Button: Object.assign(
    ({ children, testID, onPress }: Props) => (
      <button data-testid={testID} onClick={onPress}>
        {children}
      </button>
    ),
    { Label: ({ children }: Props) => <span>{children}</span> }
  ),
}));

const { AppToast } = await import("@/lib/platform/app-toast");

const toast = (hide: () => void, onAction?: () => void) =>
  render(
    <AppToast
      actionLabel={onAction ? "Undo" : undefined}
      heights={{} as never}
      hide={hide}
      id="toast-7"
      index={0}
      show={() => ""}
      title="Saved"
      total={{} as never}
      onAction={onAction}
    />
  );

describe("the app toast", () => {
  it("floats above the tab bar and the page's action, and low while a sheet is open", () => {
    toast(vi.fn());
    // 146 up from the screen's bottom, less the 40 heroui's container already keeps.
    expect(place.style).toEqual({ bottom: 106 });

    place.barHidden = true;
    toast(vi.fn());
    expect(place.style).toEqual({ bottom: 0 });
    place.barHidden = false;
  });

  it("keeps to the side bar's edge on an unfolded Duo", () => {
    place.unfolded = true;
    toast(vi.fn());
    expect(place.style).toEqual({ bottom: 106, left: "auto", width: 360 });
    place.unfolded = false;
  });

  it("hides itself, not the newest toast, when tapped", () => {
    const hide = vi.fn();

    toast(hide);
    fireEvent.click(screen.getByTestId("toast-dismiss"));
    expect(hide).toHaveBeenCalledWith("toast-7");
  });

  it("hides itself once and runs the action from its button", () => {
    const hide = vi.fn();
    const action = vi.fn();

    toast(hide, action);
    fireEvent.click(screen.getByTestId("toast-action"));
    fireEvent.click(screen.getByTestId("toast-action"));
    expect(hide).toHaveBeenCalledExactlyOnceWith("toast-7");
    expect(action).toHaveBeenCalledOnce();
  });
});
