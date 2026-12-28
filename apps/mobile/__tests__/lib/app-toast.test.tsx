// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };

const place = vi.hoisted(() => ({
  style: undefined as unknown,
  toastStyle: undefined as unknown,
  barHidden: false,
  window: [393, 852, 0] as [number, number, number, number?, boolean?],
}));

const reader = vi.hoisted(() => ({ on: false }));
/** The toasts shown, as heroui's shared value, and what reacts to it. */
const shown = vi.hoisted(() => ({ total: 1, react: [] as Array<() => void> }));

vi.mock("react-native-reanimated", async () => {
  const { useEffect } = await import("react");

  return {
    useAnimatedReaction: (prepare: () => unknown, react: (now: unknown, was: unknown) => void) =>
      useEffect(() => {
        const run = () => react(prepare(), null);

        run();
        shown.react.push(run);

        return () => void shown.react.splice(shown.react.indexOf(run), 1);
      }),
  };
});
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (run: (value: unknown) => void, value: unknown) => run(value),
}));
vi.mock("react-native", () => ({
  AccessibilityInfo: {
    isScreenReaderEnabled: async () => reader.on,
    addEventListener: () => ({ remove: () => {} }),
  },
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
vi.mock("@/lib/tab-accessory-placement", () => ({ useTabBarMinimised: () => false }));
vi.mock("@/lib/tab-bar-visibility", () => ({ useTabBarHidden: () => place.barHidden }));
vi.mock("@/lib/window-layout", async () => ({
  ...(await (await import("../mocks/window-layout")).windowAt(() => place.window)),
  useWindowInsets: () => ({ bottom: 34 }),
}));
vi.mock("heroui-native", () => ({
  Toast: ({
    children,
    style,
    onAccessibilityEscape,
  }: Props & { style?: unknown; onAccessibilityEscape?: () => void }) => {
    place.toastStyle = style;

    return (
      <div data-testid="toast" onKeyDown={onAccessibilityEscape}>
        {children}
      </div>
    );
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

const toast = (hide: () => void, onAction?: () => void, onlyHere = !!onAction) =>
  render(
    <AppToast
      actionLabel={onAction ? "Undo" : undefined}
      heights={{} as never}
      hide={hide}
      id="toast-7"
      index={0}
      onlyHere={onlyHere}
      show={() => ""}
      title="Saved"
      total={{ get: () => shown.total } as never}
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

  describe("with an action", () => {
    afterEach(() => {
      vi.useRealTimers();
      reader.on = false;
      shown.total = 1;
    });
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    const showing = (total: number) =>
      act(() => {
        shown.total = total;
        [...shown.react].forEach((run) => run());
      });
    async function shownFor(ms: number) {
      vi.useFakeTimers();
      const hide = vi.fn();

      toast(hide, vi.fn());
      // Whether a screen reader is on is answered a moment later.
      await pass(0);
      await pass(ms);

      return hide;
    }

    it("stays at a tap on its text, a near miss of the button", () => {
      const hide = vi.fn();

      toast(hide, vi.fn());
      fireEvent.click(screen.getByTestId("toast-dismiss"));
      expect(hide).not.toHaveBeenCalled();
    });

    it("goes after eight seconds", async () => {
      const hide = await shownFor(7900);

      expect(hide).not.toHaveBeenCalled();
      await pass(200);
      expect(hide).toHaveBeenCalledExactlyOnceWith("toast-7");
    });

    it("keeps the time it has left while another toast covers it", async () => {
      const hide = await shownFor(5000);

      showing(2);
      await pass(20_000);
      expect(hide).not.toHaveBeenCalled();
      showing(1);
      await pass(2900);
      expect(hide).not.toHaveBeenCalled();
      await pass(200);
      expect(hide).toHaveBeenCalledOnce();
    });

    it("leaves its time to heroui where its action is elsewhere too, also for a screen reader", async () => {
      reader.on = true;
      vi.useFakeTimers();
      const hide = vi.fn();

      toast(hide, vi.fn(), false);
      await pass(60_000);
      expect(hide).not.toHaveBeenCalled();
      // Its text is still no way to dismiss it.
      fireEvent.click(screen.getByTestId("toast-dismiss"));
      expect(hide).not.toHaveBeenCalled();
    });

    it("stays for a screen reader until its escape gesture", async () => {
      reader.on = true;
      const hide = await shownFor(60_000);

      expect(hide).not.toHaveBeenCalled();
      fireEvent.keyDown(screen.getByTestId("toast"));
      expect(hide).toHaveBeenCalledExactlyOnceWith("toast-7");
    });
  });
});
