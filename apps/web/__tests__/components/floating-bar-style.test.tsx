import { FloatingBarStyleScope } from "@/components/floating-bar-style";
import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FloatingBarStyle } from "@norish/shared/contracts/zod/device-preferences";

const preference = vi.hoisted(() => ({ style: "contrast" as FloatingBarStyle }));

vi.mock("@norish/shared-react/reader", async () => ({
  ...(await (
    await import("@/__tests__/helpers/reader-mock")
  ).mockDevicePreferences(() => ({ floatingBarStyle: preference.style }))),
}));

afterEach(() => {
  preference.style = "contrast";
});

describe("floating bar style scope", () => {
  it("renders the attribute for match in the server's markup, so the first frame has it", () => {
    preference.style = "match";

    expect(renderToStaticMarkup(<FloatingBarStyleScope />)).toBe(
      '<div data-floating-bar="match"></div>'
    );
  });

  it("renders no attribute for contrast, the default", () => {
    expect(renderToStaticMarkup(<FloatingBarStyleScope />)).toBe("<div></div>");
  });

  it("follows a change of the preference", () => {
    preference.style = "match";
    const { rerender } = render(<FloatingBarStyleScope data-testid="scope" />);

    expect(screen.getByTestId("scope")).toHaveAttribute("data-floating-bar", "match");

    preference.style = "contrast";
    rerender(<FloatingBarStyleScope data-testid="scope" />);

    expect(screen.getByTestId("scope")).not.toHaveAttribute("data-floating-bar");
  });

  it("keeps the div's own props and children", () => {
    render(
      <FloatingBarStyleScope data-app-container className="relative">
        <span>nav</span>
      </FloatingBarStyleScope>
    );

    const scope = screen.getByText("nav").parentElement;

    expect(scope).toHaveClass("relative");
    expect(scope).toHaveAttribute("data-app-container");
  });
});
