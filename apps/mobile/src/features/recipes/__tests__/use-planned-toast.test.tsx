// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { usePlannedToast } from "../hooks/use-planned-toast";

type StepperProps = { servings: number; onChange: (servings: number) => void };

const show = vi.fn();

vi.mock("react-native", () => ({
  AccessibilityInfo: { announceForAccessibility: vi.fn() },
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("heroui-native", () => {
  const Button = ({ children, onPress }: { children: ReactNode; onPress: () => void }) => (
    <button type="button" onClick={onPress}>
      {children}
    </button>
  );

  Button.Label = ({ children }: { children: ReactNode }) => <span>{children}</span>;

  return { Button, useToast: () => ({ toast: { show } }) };
});
vi.mock("react-intl", () => ({
  RawIntlProvider: ({ children }: { children: ReactNode }) => children,
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/meal-servings", () => ({
  MealServingsStepper: ({ servings, onChange }: StepperProps) => (
    <button data-testid="more" type="button" onClick={() => onChange(servings + 1)} />
  ),
}));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "black" }));
vi.mock("@/lib/platform/app-toast", () => ({
  AppToast: ({ above, accessory }: { above: ReactNode; accessory: ReactNode }) => (
    <div>
      {above}
      {accessory}
    </div>
  ),
}));

describe("the planned toast", () => {
  it.each(["shuts", "goes with its toast"])(
    "saves the servings once as its popover %s",
    (closing) => {
      show.mockClear();
      const setServings = vi.fn();
      const { result } = renderHook(() => usePlannedToast());

      result.current({ itemId: "i1", name: "Soup", servings: 4, setServings });
      const Component = show.mock.calls[0]![0].component;
      const { unmount } = render(<Component hide={vi.fn()} id="t1" />);

      fireEvent.click(screen.getByText("4"));
      fireEvent.click(screen.getByTestId("more"));
      fireEvent.click(screen.getByTestId("more"));
      expect(setServings).not.toHaveBeenCalled();

      if (closing === "shuts") fireEvent.click(screen.getByText("6"));
      unmount();
      expect(setServings).toHaveBeenCalledExactlyOnceWith(6);
    }
  );

  it("stays while its popover is open, and counts down again once it shuts", () => {
    vi.useFakeTimers();
    show.mockClear();
    const hide = vi.fn();
    const { result } = renderHook(() => usePlannedToast());

    result.current({ itemId: "i1", name: "Soup", servings: 4, setServings: vi.fn() });
    const Component = show.mock.calls[0]![0].component;

    render(<Component hide={hide} id="t1" />);
    fireEvent.click(screen.getByText("4"));
    act(() => void vi.advanceTimersByTime(20_000));
    expect(hide).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("4"));
    act(() => void vi.advanceTimersByTime(8_000));
    expect(hide).toHaveBeenCalledWith("t1");
    vi.useRealTimers();
  });
});
