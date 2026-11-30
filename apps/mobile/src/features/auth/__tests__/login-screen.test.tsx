// @vitest-environment jsdom
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const config = vi.hoisted(() => ({ current: {} as unknown }));

vi.mock("react-native", async () => {
  const { createElement } = await import("react");

  return {
    Pressable: ({ children }: { children?: ReactNode }) => createElement("button", null, children),
    Text: ({ children }: { children?: ReactNode }) => createElement("span", null, children),
    View: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
  };
});
vi.mock("react-native-reanimated", async () => {
  const { createElement } = await import("react");

  return {
    default: {
      View: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
    },
    LayoutAnimationConfig: ({ children }: { children?: ReactNode }) => children,
  };
});
vi.mock("@expo/vector-icons/Feather", () => ({ default: () => null }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/lib/motion/layout", () => ({ SPRING_LAYOUT: undefined }));
vi.mock("@/features/auth/utils/motion", () => ({
  MODE_ROW_IN: undefined,
  MODE_ROW_OUT: undefined,
}));
vi.mock("@/features/auth/components/auth-field", () => ({ AuthField: () => null }));
vi.mock("@/features/auth/components/auth-footer-link", () => ({ AuthFooterLink: () => null }));
vi.mock("@/features/auth/components/auth-submit-button", () => ({ AuthSubmitButton: () => null }));
vi.mock("@/features/auth/components/help-popover", () => ({ HelpPopover: () => null }));
vi.mock("@/features/auth/components/inline-error", () => ({
  ErrorShake: ({ children }: { children?: ReactNode }) => children,
  InlineError: () => null,
}));
vi.mock("@/features/auth/components/email-field", async () => {
  const { createElement } = await import("react");

  return {
    EmailField: ({
      testID,
      value,
      onChangeText,
    }: {
      testID: string;
      value: string;
      onChangeText: (text: string) => void;
    }) =>
      createElement("input", {
        "data-testid": testID,
        value,
        onChange: (event: { target: { value: string } }) => onChangeText(event.target.value),
      }),
  };
});
vi.mock("@/features/auth/components/password-field", async () => {
  const { createElement } = await import("react");

  return {
    PasswordField: ({ testID, value }: { testID: string; value: string }) =>
      createElement("input", { "data-testid": testID, value, readOnly: true }),
  };
});
vi.mock("@/features/auth/components/auth-gate", () => ({
  AuthGate: ({ children }: { children: (authClient: never, config: unknown) => ReactNode }) =>
    children({} as never, config.current),
}));
vi.mock("@/features/auth/components/auth-status", () => ({ AuthStatus: () => null }));
vi.mock("@/features/auth/components/provider-buttons", () => ({ ProviderButtons: () => null }));
vi.mock("@/features/auth/components/server-chip", () => ({ ServerChip: () => null }));
vi.mock("@/features/auth/hooks/use-auth-attempt", () => ({
  useAuthAttempt: () => ({
    failureFor: () => null,
    failure: null,
    running: null,
    edit: <T,>(fn: T) => fn,
    attempt: vi.fn(),
    run: vi.fn(),
  }),
}));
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
