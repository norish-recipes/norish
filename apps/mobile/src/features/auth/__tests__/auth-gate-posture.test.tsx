// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const held = vi.hoisted(() => ({ width: 466, height: 678 }));

vi.mock("react-native", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;

  return {
    KeyboardAvoidingView: Box,
    ScrollView: Box,
    View: Box,
    Text: Box,
    StyleSheet: { create: <T,>(styles: T) => styles },
  };
});
vi.mock("react-native-reanimated", () => ({
  default: { View: ({ children }: { children?: ReactNode }) => <div>{children}</div> },
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/components/brand", () => ({ Brand: () => null }));
vi.mock("@/components/loader", () => ({ Loader: () => null }));
vi.mock("@/features/auth/components/auth-status", () => ({ AuthStatus: () => null }));
vi.mock("@/features/auth/components/sign-in-wall", () => ({
  SignInWall: () => <div data-testid="sign-in-wall" />,
}));
vi.mock("@/features/auth/utils/motion", () => ({ FADE_IN: undefined }));
vi.mock("@/features/auth/utils/sign-in-methods", () => ({ resolveMethodsStatus: () => "ready" }));
vi.mock("@/lib/auth/use-auth-client", () => ({ useAuthClient: () => ({}) }));
vi.mock("@norish/shared-react/config", () => ({ useAuthProvidersQuery: () => ({}) }));
vi.mock("@/lib/window-layout", async (actual) => {
  const real = await actual<typeof import("@/lib/window-layout")>();

  return { ...real, useWindowLayout: () => real.windowLayout(held.width, held.height, 84) };
});

const { AuthGate } = await import("@/features/auth/components/auth-gate");

function Typed() {
  const [email, setEmail] = useState("");

  return (
    <input data-testid="email" value={email} onChange={(event) => setEmail(event.target.value)} />
  );
}

const gate = () => (
  <AuthGate footer={null} mode="sign-in">
    {() => <Typed />}
  </AuthGate>
);

describe("AuthGate across a fold", () => {
  it("keeps what was typed when the Duo unfolds and folds again", () => {
    const { rerender } = render(gate());

    fireEvent.change(screen.getByTestId("email"), { target: { value: "cook@norish.test" } });
    held.width = 951;
    held.height = 669;
    rerender(gate());
    expect(screen.getByTestId("sign-in-wall")).toBeTruthy();
    held.width = 466;
    held.height = 678;
    rerender(gate());

    expect(screen.getByTestId<HTMLInputElement>("email").value).toBe("cook@norish.test");
  });
});
