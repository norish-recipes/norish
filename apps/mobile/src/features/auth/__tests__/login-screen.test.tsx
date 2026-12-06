// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { attempt } from "../../../../__tests__/mocks/password-form-setup";

const config = vi.hoisted(() => ({ current: {} as unknown }));

vi.mock("@/features/auth/components/auth-gate", () => ({
  AuthGate: ({ children }: { children: (authClient: never, config: unknown) => ReactNode }) =>
    children({} as never, config.current),
}));
vi.mock("@/features/auth/components/auth-status", () => ({ AuthStatus: () => null }));
vi.mock("@/features/auth/components/provider-buttons", () => ({ ProviderButtons: () => null }));
vi.mock("@/features/auth/components/server-chip", () => ({ ServerChip: () => null }));
vi.mock("@/features/auth/hooks/use-auth-attempt", () => ({ useAuthAttempt: () => attempt }));
vi.mock("@/lib/network/server-address", async () => {
  const { createContext } = await import("react");

  return { ServerAddressContext: createContext(null) };
});
vi.mock("@/lib/redirect-link", () => ({ useHeldLinkForSignIn: () => undefined }));
vi.mock("expo-router", () => ({ useLocalSearchParams: () => ({}) }));
vi.mock("heroui-native", () => ({ Separator: () => null }));

const { LoginScreen } = await import("@/features/auth/screens/login-screen");

const NOTICE = "auth.emailPassword.demoNotice";

function screenWith(demoMode: boolean) {
  config.current = { passwordAuthEnabled: true, providers: [], demoMode };
  render(<LoginScreen />);
}

describe("LoginScreen on a Demo Instance", () => {
  it("hands the demo flag to the form", () => {
    screenWith(true);

    expect((screen.getByTestId("login-email") as HTMLInputElement).value).toBe("demo@norish.dev");
    expect(screen.queryByText(NOTICE)).not.toBeNull();
  });

  it("leaves the form empty without the flag", () => {
    screenWith(false);

    expect((screen.getByTestId("login-email") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
