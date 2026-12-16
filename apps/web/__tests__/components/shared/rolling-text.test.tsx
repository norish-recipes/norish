/** One slot per character must not read "25" as "52" on an RTL page, nor a Hebrew word
 * backwards, and Arabic is never split, since its joined letters would each show in isolated
 * form. */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import "@testing-library/jest-dom";

import { RollingText } from "@/components/shared/rolling-text";

describe("RollingText", () => {
  it("keeps a number's slots left to right on a right-to-left page", () => {
    const { container } = render(
      <div dir="rtl">
        <RollingText isRising srValue="25" value="25" />
      </div>
    );
    const row = container.querySelector("[dir='ltr']");

    expect(row).not.toBeNull();
    expect([...row!.querySelectorAll("[aria-hidden]")].map((slot) => slot.textContent)).toEqual([
      "2",
      "5",
    ]);
  });

  it("runs a Hebrew word's slots right to left, on any page", () => {
    for (const page of ["rtl", "ltr"] as const) {
      const { container, unmount } = render(
        <div dir={page}>
          <RollingText isRising keyFrom="left" slots={9} value="הספרייה" />
        </div>
      );
      const row = container.querySelector("[dir='rtl'] > span")?.parentElement;

      // In DOM order, which a right-to-left row lays out from the right: the first letter first.
      expect(row?.getAttribute("dir")).toBe("rtl");
      expect(row?.textContent?.trim()).toBe("הספרייה");
      unmount();
    }
  });

  it("keeps a number inside a Hebrew label reading left to right", () => {
    const { container } = render(<RollingText isRising srValue="12 מנות" value="12 מנות" />);
    const slots = [...container.querySelectorAll<HTMLElement>("[dir='rtl'] > [aria-hidden]")];
    // Laid out right to left by `order`: the lowest order is the rightmost slot.
    const shown = [...slots]
      .sort((a, b) => Number(a.style.order) - Number(b.style.order))
      .map((slot) => slot.textContent)
      .join("");

    // Read from the right: "2", "1" sit right to left, so the eye reads "12". A space slot is
    // held open by a non-breaking space.
    expect(shown).toBe("21\u00a0מנות");
  });

  it("rolls an Arabic word as one whole slot", () => {
    render(<RollingText isRising keyFrom="left" slots={12} value="وصفاتي" />);

    expect(screen.getByText("وصفاتي")).toBeInTheDocument();
  });
});
