/** An ended session's offline data is forgotten before the auto sign-in leaves for the provider. */
import type { ReactNode } from "react";
import { LoginScreen } from "@/features/auth/login-screen";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProviderInfo } from "@norish/shared/contracts";

const { clearForSignOut, signInSocial } = vi.hoisted(() => ({
  clearForSignOut: vi.fn(),
  signInSocial: vi.fn(),
}));

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/offline/engine", () => ({ offlineEngine: { clearForSignOut } }));
vi.mock("@norish/shared/lib/auth/client", () => ({ signIn: { social: signInSocial } }));
vi.mock("@/components/brand/brand-logo", () => ({ BrandLogo: () => null }));
vi.mock("@/components/auth/provider-icon", () => ({ ProviderIcon: () => null }));
vi.mock("@/features/auth/components/auth-card", () => ({
  AuthCard: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/features/auth/components/provider-button", () => ({ ProviderButton: () => null }));
vi.mock("@/components/shared/open-in-app", () => ({
  OpenInApp: ({ path, hint }: { path: string; hint: string }) => (
    <a data-testid="open-in-app" href={path}>
      {hint}
    </a>
  ),
}));

const GITHUB: ProviderInfo = { id: "github", name: "GitHub", icon: "github", type: "oauth" };

function deferred() {
  let settle = { resolve: () => {}, reject: (_error: unknown) => {} };
  const promise = new Promise<void>((resolve, reject) => {
    settle = { resolve, reject };
  });

  return { promise, ...settle };
}

function renderAutoSignIn(sessionEnded: boolean) {
  render(
    <LoginScreen autoSignInProvider={GITHUB} providers={[GITHUB]} sessionEnded={sessionEnded} />
  );
}

beforeEach(() => {
  clearForSignOut.mockReset();
  signInSocial.mockReset();
});

describe("LoginScreen after a session ended", () => {
  it("signs in only once the clear has finished", async () => {
    const clear = deferred();

    clearForSignOut.mockReturnValue(clear.promise);
    renderAutoSignIn(true);
    await new Promise((settled) => setTimeout(settled, 0));

    expect(clearForSignOut).toHaveBeenCalledWith({ discardQueue: false });
    expect(signInSocial).not.toHaveBeenCalled();

    clear.resolve();
    await waitFor(() => expect(signInSocial).toHaveBeenCalledTimes(1));
  });

  it("still signs in when the clear fails", async () => {
    const clear = deferred();

    clearForSignOut.mockReturnValue(clear.promise);
    renderAutoSignIn(true);
    clear.reject(new Error("storage gone"));

    await waitFor(() => expect(signInSocial).toHaveBeenCalledTimes(1));
  });

  it("signs straight in when no session ended", async () => {
    renderAutoSignIn(false);

    await waitFor(() => expect(signInSocial).toHaveBeenCalledTimes(1));
    expect(clearForSignOut).not.toHaveBeenCalled();
  });
});

describe("LoginScreen for an invite", () => {
  it("offers the invite in the app beside the sign-in, naming nothing of it", () => {
    render(<LoginScreen invite callbackUrl="/invite/abc" providers={[GITHUB]} />);

    expect(screen.getByTestId("open-in-app").getAttribute("href")).toBe("/invite/abc");
    expect(screen.getByText("inviteInApp")).toBeTruthy();
  });

  it("offers no app link for any other destination", () => {
    render(<LoginScreen callbackUrl="/groceries" providers={[GITHUB]} />);

    expect(screen.queryByTestId("open-in-app")).toBeNull();
  });
});
