// @vitest-environment jsdom
import type { ReactNode, Ref } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Props = {
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  children?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  ref?: Ref<HTMLDivElement>;
};
const host = ({
  testID,
  accessibilityLabel,
  accessibilityRole,
  children,
  onPress,
  onLongPress,
  ref,
}: Props) => (
  <div
    ref={ref}
    aria-label={accessibilityLabel}
    data-testid={testID}
    role={accessibilityRole}
    onClick={onPress}
    onContextMenu={onLongPress}
  >
    {children}
  </div>
);

const sheet = vi.hoisted(() => ({ show: vi.fn() }));

vi.mock("react-native", () => ({
  View: host,
  Text: host,
  Pressable: host,
  useWindowDimensions: () => ({ fontScale: 1 }),
  ActionSheetIOS: { showActionSheetWithOptions: sheet.show },
}));
vi.mock("expo-haptics", () => ({
  impactAsync: async () => {},
  ImpactFeedbackStyle: { Light: "light", Medium: "medium" },
}));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values ? `${id} ${Object.values(values).join(" ")}` : id,
  }),
}));
vi.mock("@norish/shared-react/recipes", () => ({
  useLoadedPageRecipe: () => ({ id: "r", name: "Stew" }),
}));
vi.mock("@/lib/notification-permission", () => ({ askNotificationPermission: async () => {} }));
vi.mock("@/components/timer-ring", () => ({ TimerRing: () => null }));
vi.mock("../components/tint", () => ({ useTint: () => null }));

const { TimerChip, TimerChipButton } = await import("../components/timer-chip");
const { useTimerStore } = await import("@norish/shared-react/recipes/timers");
const { TabShownContext } = await import("../components/tab-shown");

const match = {
  originalText: "10 min",
  durationSeconds: 600,
  startIndex: 0,
  endIndex: 6,
  label: "",
};
const chip = (
  <TimerChipButton
    frame={{ x: 0, y: 0, width: 80, height: 28 }}
    index={0}
    match={match}
    size="page"
    stepIndex={1}
  />
);

describe("TimerChipButton", () => {
  beforeEach(() => useTimerStore.setState({ timers: [] }));

  it("is a button named by its duration and state, and a tap by that name starts the timer", () => {
    const { rerender } = render(chip);

    fireEvent.click(screen.getByRole("button", { name: "recipes.cookMode.startTimer 10 min" }));
    rerender(chip);

    expect(useTimerStore.getState().timers[0]).toMatchObject({ id: "r-s1-0", status: "running" });
    expect(screen.getByRole("button").getAttribute("aria-label")).toBe(
      "10 min, recipes.cookMode.pauseTimer 10:00"
    );
  });

  it("offers Reset and Remove on a long press, and either one acts on the timer", () => {
    const { rerender } = render(chip);

    fireEvent.click(screen.getByRole("button"));
    rerender(chip);
    fireEvent.contextMenu(screen.getByRole("button"));

    const [options, choose] = sheet.show.mock.calls[0] as [
      { options: string[]; destructiveButtonIndex: number },
      (index: number) => void,
    ];

    expect(options.options).toEqual([
      "common.actions.reset",
      "common.actions.remove",
      "common.actions.cancel",
    ]);
    expect(options.destructiveButtonIndex).toBe(1);

    choose(0);
    expect(useTimerStore.getState().timers[0]).toMatchObject({
      status: "paused",
      remainingMs: 600_000,
    });

    choose(1);
    expect(useTimerStore.getState().timers).toEqual([]);
  });

  it("offers nothing on a long press before the timer exists", () => {
    sheet.show.mockClear();
    render(chip);
    fireEvent.contextMenu(screen.getByRole("button"));

    expect(sheet.show).not.toHaveBeenCalled();
  });
});

describe("TimerChip", () => {
  beforeEach(() => useTimerStore.setState({ timers: [] }));

  it("redraws its face when the time's text changes length, so the step text sizes it again", () => {
    const face = (
      <TimerChip
        index={0}
        layouts={0}
        match={match}
        size="page"
        stepIndex={1}
        withinRef={{ current: null }}
        onPlace={() => {}}
      />
    );
    const left = (remainingMs: number) =>
      useTimerStore.setState((state) => ({
        timers: state.timers.map((timer) => ({ ...timer, remainingMs })),
      }));
    const { container, rerender } = render(face);
    const idle = container.firstChild;

    render(chip);
    fireEvent.click(screen.getByRole("button"));
    rerender(face);
    const tenMinutes = container.firstChild;

    expect(tenMinutes?.textContent).toBe("10:00");
    expect(tenMinutes).not.toBe(idle);

    left(599_000);
    rerender(face);
    const nineMinutes = container.firstChild;

    expect(nineMinutes?.textContent).toBe("9:59");
    expect(nineMinutes).not.toBe(tenMinutes);

    left(598_000);
    rerender(face);
    expect(container.firstChild).toBe(nineMinutes);
  });

  it("places its button by layout, untouched by a pose that scales the step", () => {
    const placed = vi.fn();
    const within = document.createElement("div");
    // A peek is drawn at 0.86: the window shows the chip scaled, its layout does not.
    const inWindow = (x: number, y: number, width: number, height: number) =>
      vi.fn((done: (...values: number[]) => void) =>
        done(x * 0.86, y * 0.86, width * 0.86, height * 0.86)
      );

    Object.assign(within, { measureInWindow: inWindow(0, 0, 0, 0) });
    Object.assign(HTMLElement.prototype, {
      measureInWindow: inWindow(10, 40, 80, 24),
      measureLayout: (_: unknown, done: (...values: number[]) => void) => done(10, 37, 80, 24),
    });
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => (run(), 0));
    render(
      <TimerChip
        index={0}
        layouts={0}
        match={match}
        size="page"
        stepIndex={1}
        withinRef={{ current: within } as never}
        onPlace={placed}
      />
    );

    // The face's own 3 pt shift, which a layout leaves out, is added back.
    expect(placed).toHaveBeenLastCalledWith({ x: 10, y: 40, width: 80, height: 24 });
    vi.unstubAllGlobals();
  });

  it("measures nothing while its tab is hidden, and measures again once shown", () => {
    const frames = vi.fn(() => 0);

    vi.stubGlobal("requestAnimationFrame", frames);
    const face = (shown: boolean) => (
      <TabShownContext value={shown}>
        <TimerChip
          index={0}
          layouts={0}
          match={match}
          size="page"
          stepIndex={1}
          withinRef={{ current: null }}
          onPlace={() => {}}
        />
      </TabShownContext>
    );
    const { rerender } = render(face(false));

    expect(frames).not.toHaveBeenCalled();

    rerender(face(true));
    expect(frames).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
