// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { usePlannedToast } from "../hooks/use-planned-toast";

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
vi.mock("@/components/meal-servings", () => ({ MealServingsStepper: () => null }));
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
  it("stays while its popover is open, and counts down again once it shuts", () => {
    vi.useFakeTimers();
    const hide = vi.fn();
    const { result } = renderHook(() => usePlannedToast());

    result.current({ itemId: "i1", name: "Soup", servings: 4, setServings: vi.fn() });
    const Component = show.mock.calls[0]![0].component;

    render(<Component hide={hide} id="t1" />);
    fireEvent.click(screen.getByRole("button"));
    act(() => void vi.advanceTimersByTime(20_000));
    expect(hide).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button"));
    act(() => void vi.advanceTimersByTime(8_000));
    expect(hide).toHaveBeenCalledWith("t1");
    vi.useRealTimers();
  });
});
