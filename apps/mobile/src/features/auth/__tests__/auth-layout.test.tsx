// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ width: 951, height: 669 }));

vi.mock("react-native", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  const Scroll = ({
    children,
    contentContainerStyle,
  }: {
    children?: ReactNode;
    contentContainerStyle?: { paddingLeft: number; paddingRight: number };
  }) => (
    <div
      data-left={contentContainerStyle?.paddingLeft}
      data-right={contentContainerStyle?.paddingRight}
      data-testid="auth-scroll"
    >
      {children}
    </div>
  );

  return { KeyboardAvoidingView: Box, ScrollView: Scroll, View: Box };
});
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock("@/features/auth/components/sign-in-wall", () => ({
  SignInWall: () => <div data-testid="sign-in-wall" />,
}));
vi.mock("@/lib/window-layout", async () =>
  (await import("../../../../__tests__/mocks/window-layout")).windowAt(() => [
    held.width,
    held.height,
    84,
  ])
);

const { AuthLayout } = await import("@/features/auth/components/auth-layout");

describe("AuthLayout's photo wall", () => {
  it("stands beside sign-in on the unfolded Duo", () => {
    render(<AuthLayout wall>form</AuthLayout>);

    expect(screen.getByTestId("sign-in-wall")).toBeTruthy();
  });

  it("stays off the other signed-out screens, such as Connect, unfolded too", () => {
    render(<AuthLayout status>connect</AuthLayout>);

    expect(screen.queryByTestId("sign-in-wall")).toBeNull();
  });

  it("keeps Connect's block to the form column's width unfolded, and 24 pt sides closed", () => {
    const { unmount } = render(<AuthLayout>connect</AuthLayout>);
    const unfolded = screen.getByTestId("auth-scroll");

    expect(Number(unfolded.dataset.left)).toBeCloseTo(247.75);
    expect(Number(unfolded.dataset.right)).toBeCloseTo(247.75 + 84);
    unmount();
    held.width = 466;
    held.height = 678;
    render(<AuthLayout>connect</AuthLayout>);
    expect(screen.getByTestId("auth-scroll").dataset).toMatchObject({ left: "24", right: "108" });
    held.width = 951;
    held.height = 669;
  });

  it("stays off sign-in when closed", () => {
    held.width = 466;
    held.height = 678;
    render(<AuthLayout wall>form</AuthLayout>);

    expect(screen.queryByTestId("sign-in-wall")).toBeNull();
  });
});
