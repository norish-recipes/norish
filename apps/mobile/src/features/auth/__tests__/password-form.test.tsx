// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { attempt } from "../../../../__tests__/mocks/password-form-setup";

const { PasswordForm } = await import("@/features/auth/components/password-form");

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
