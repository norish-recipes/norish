import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

vi.mock("@/components/shared/auth-language-selector", () => ({ AuthLanguageSelector: () => null }));
vi.mock("@/components/shared/open-in-app", () => ({ OpenInApp: () => null }));

describe("a cookbook read through its Share Link", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("prefixes the cover and recipe images once under a base path", async () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/norish");
    vi.resetModules();
    const { SharedCookbookPage } =
      await import("@/features/recipes/components/share/shared-cookbook-page");

    const { container } = render(
      <NextIntlClientProvider locale="en" messages={{}} onError={() => {}}>
        <SharedCookbookPage
          cookbook={{
            title: "Pasta",
            image: "/share/t/cover/c.jpg",
            recipes: [
              {
                id: "r1",
                name: "Carbonara",
                image: "/share/t/recipes/r1/media/a.jpg",
                totalMinutes: 20,
                servings: 2,
              },
            ],
          }}
          token="t"
        />
      </NextIntlClientProvider>
    );

    const sources = [...container.querySelectorAll("img")].map((img) => img.getAttribute("src"));

    expect(sources).toContain("/norish/share/t/cover/c.jpg");
    expect(screen.getByAltText("Carbonara")).toHaveAttribute(
      "src",
      "/norish/share/t/recipes/r1/media/a.jpg"
    );
    expect(sources.every((src) => !src?.startsWith("/norish/norish"))).toBe(true);
  });
});
