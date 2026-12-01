import type { ReactNode } from "react";
import { vi } from "vitest";

/** The mocks the email-and-password form's tests share, and a sign-in attempt that does nothing.
 * A test imports this first, then mocks only what it asserts on. */
export const attempt = {
  failureFor: () => null,
  failure: null,
  running: null,
  edit: <T,>(fn: T) => fn,
  attempt: vi.fn(),
  run: vi.fn(),
} as never;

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
