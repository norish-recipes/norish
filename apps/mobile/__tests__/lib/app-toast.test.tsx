// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };

const place = vi.hoisted(() => ({
  style: undefined as unknown,
  toastStyle: undefined as unknown,
  barHidden: false,
  window: [393, 852, 0] as [number, number, number, number?, boolean?],
}));

vi.mock("react-native", () => ({
  I18nManager: { isRTL: false },
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
  Keyboard: { metrics: () => undefined, addListener: () => ({ remove: () => {} }) },
  View: ({ children, testID, style }: Props & { style?: unknown }) => {
    if (testID === "toast-placement") place.style = style;

    return <div>{children}</div>;
  },
  Text: ({ children }: Props) => <span>{children}</span>,
  Pressable: ({ children, testID, onPress }: Props) => (
    <button data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaInsetsContext: null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "#000" }));
vi.mock("@/lib/tab-accessory-placement", () => ({ useTabBarMinimised: () => false }));
vi.mock("@/lib/tab-bar-visibility", () => ({ useTabBarHidden: () => place.barHidden }));
vi.mock("@/lib/window-layout", async () => ({
  ...(await (await import("../mocks/window-layout")).windowAt(() => place.window)),
  useWindowInsets: () => ({ bottom: 34 }),
}));
vi.mock("heroui-native", () => ({
  Toast: ({ children, style }: Props & { style?: unknown }) => {
    place.toastStyle = style;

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

const { AppToast, ToastPlacement } = await import("@/lib/platform/app-toast");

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
  const placement = () => {
    render(<ToastPlacement>{null}</ToastPlacement>);

    return place.style;
  };

  it("floats above the tab bar and the page's action, and low while a sheet is open", () => {
    // 146 up from the screen's bottom, less the 40 heroui's container already keeps.
    expect(placement()).toMatchObject({ marginBottom: 106 });

    place.barHidden = true;
    expect(placement()).toMatchObject({ marginBottom: 0 });
    place.barHidden = false;
  });

  // A toast offset within heroui's own frame draws outside it, where iOS takes no touches.
  it("lifts the view around heroui's toast, never the toast inside it", () => {
    toast(vi.fn());
    expect(place.toastStyle).toBeUndefined();
  });

  // heroui's container clears the side bar by its right inset, which right to left does not mirror.
  it.each([
    [false, { width: 360, alignSelf: "flex-end", marginLeft: 0 }],
    [true, { width: 360, alignSelf: "flex-start", marginLeft: 84 }],
  ])("sits beside the side bar on an unfolded Duo (right to left: %s)", (rtl, expected) => {
    place.window = [951, 669, 84, 1, rtl];
    expect(placement()).toMatchObject(expected);
    place.window = [393, 852, 0];
  });

  // Mirrored, heroui's container pads the bar's room on the wrong side: it is taken back there.
  it("leaves room on the side bar's side only on a closed Duo, right to left", () => {
    place.window = [466, 669, 84, 1, true];
    expect(placement()).toMatchObject({ marginLeft: 84, marginRight: -84 });
    place.window = [393, 852, 0];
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
