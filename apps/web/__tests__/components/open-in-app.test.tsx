import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { OpenInApp } from "@/components/shared/open-in-app";

const mocks = vi.hoisted(() => ({ isMobile: true }));

vi.mock("@/hooks/use-is-mobile", () => ({ useIsMobile: () => mocks.isMobile }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const DESKTOP =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const onPage = (userAgent: string) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  window.history.replaceState(null, "", "/share/abc");

  return render(<OpenInApp />);
};

describe("OpenInApp", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mocks.isMobile = true;
  });

  it("opens the page in the app on an iPhone, naming the server", () => {
    onPage(IPHONE);

    expect(screen.getByTestId("open-in-app")).toHaveAttribute(
      "href",
      `norish://share/abc?server=${encodeURIComponent(window.location.origin)}`
    );
    expect(screen.getByText("openInApp")).toBeInTheDocument();
  });

  it("opens it through an intent on Android, falling back to the page", () => {
    onPage(ANDROID);

    const href = screen.getByTestId("open-in-app").getAttribute("href") ?? "";

    expect(href).toMatch(
      /^intent:\/\/share\/abc\?server=.*#Intent;scheme=norish;package=dev\.norish\.app;/
    );
    expect(href).toContain(`S.browser_fallback_url=${encodeURIComponent(window.location.href)}`);
  });

  it("is absent on a desktop, and on a phone browser wider than a phone", () => {
    onPage(DESKTOP).unmount();
    expect(screen.queryByTestId("open-in-app")).not.toBeInTheDocument();

    mocks.isMobile = false;
    onPage(IPHONE);
    expect(screen.queryByTestId("open-in-app")).not.toBeInTheDocument();
  });

  it("opens another server page in the app under its hint, as an invite's sign-in does", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
    window.history.replaceState(null, "", "/login?callbackUrl=%2Finvite%2Fabc");
    render(<OpenInApp hint="hint" path="/invite/abc" />);

    expect(screen.getByTestId("open-in-app")).toHaveAttribute(
      "href",
      `norish://invite/abc?server=${encodeURIComponent(window.location.origin)}`
    );
    expect(screen.getByText("hint")).toBeInTheDocument();
  });
});
