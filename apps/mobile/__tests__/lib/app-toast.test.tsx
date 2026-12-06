// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };

vi.mock("react-native", () => ({
  View: ({ children }: Props) => <div>{children}</div>,
  Text: ({ children }: Props) => <span>{children}</span>,
  Pressable: ({ children, testID, onPress }: Props) => (
    <button data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => undefined }));
vi.mock("heroui-native", () => ({
  Toast: ({ children }: Props) => <div>{children}</div>,
  Button: Object.assign(
    ({ children, testID, onPress }: Props) => (
      <button data-testid={testID} onClick={onPress}>
        {children}
      </button>
    ),
    { Label: ({ children }: Props) => <span>{children}</span> }
  ),
  useThemeColor: () => ["black"],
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
      severity="success"
      show={() => ""}
      title="Saved"
      total={{} as never}
      onAction={onAction}
    />
  );

describe("the app toast", () => {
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
