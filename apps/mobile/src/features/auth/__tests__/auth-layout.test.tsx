// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ width: 951, height: 669 }));

vi.mock("react-native", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return { KeyboardAvoidingView: Box, ScrollView: Box, View: Box };
});
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock("@/features/auth/components/sign-in-wall", () => ({
  SignInWall: () => <div data-testid="sign-in-wall" />,
}));
vi.mock("@/lib/window-layout", async (actual) => {
  const real = await actual<typeof import("@/lib/window-layout")>();

  return { ...real, useWindowLayout: () => real.windowLayout(held.width, held.height, 84) };
});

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

  it("stays off sign-in when closed", () => {
    held.width = 466;
    held.height = 678;
    render(<AuthLayout wall>form</AuthLayout>);

    expect(screen.queryByTestId("sign-in-wall")).toBeNull();
  });
});
