// @vitest-environment jsdom
import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

const { PasswordForm } = await import("@/features/auth/components/password-form");

const attempt = {
  failureFor: () => null,
  failure: null,
  running: null,
  edit: <T,>(fn: T) => fn,
  attempt: vi.fn(),
  run: vi.fn(),
} as never;

function form(demo?: boolean) {
  return (
    <PasswordForm
      attempt={attempt}
      authClient={{} as never}
      demo={demo}
      mode="sign-in"
      signUpOpen={false}
      onModeChange={vi.fn()}
    />
  );
}

const NOTICE = "auth.emailPassword.demoNotice";

describe("PasswordForm on a Demo Instance", () => {
  it("starts with the shared account filled in and says the demo resets", () => {
    render(form(true));

    expect((screen.getByTestId("login-email") as HTMLInputElement).value).toBe("demo@norish.dev");
    expect((screen.getByTestId("login-password") as HTMLInputElement).value).toBe("demodemo");
    expect(screen.queryByText(NOTICE)).not.toBeNull();
  });

  it("keeps an edit the visitor makes", () => {
    render(form(true));

    fireEvent.change(screen.getByTestId("login-email"), { target: { value: "me@example.com" } });

    expect((screen.getByTestId("login-email") as HTMLInputElement).value).toBe("me@example.com");
  });

  it("starts empty and says nothing without the flag", () => {
    render(form());

    expect((screen.getByTestId("login-email") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("login-password") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});
