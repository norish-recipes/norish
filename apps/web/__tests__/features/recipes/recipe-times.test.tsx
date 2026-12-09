import RecipeTimes from "@/features/recipes/components/read-only/recipe-times";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";

import { recipeTimes } from "@norish/shared-react/recipes";

const messages = { recipes: { cookingTime: { prep: "Prep", cook: "Cook", other: "Other time" } } };

function bar(prep: number | null, cook: number | null, total: number | null) {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <RecipeTimes
        parts={recipeTimes({ prepMinutes: prep, cookMinutes: cook, totalMinutes: total }).parts}
      />
    </NextIntlClientProvider>
  );

  return container.querySelector("[role=img]");
}

describe("RecipeTimes split bar", () => {
  it("names a lone prep or cook time, and draws nothing for a lone total", () => {
    expect(bar(20, null, null)).toHaveAttribute("aria-label", "Prep 20m");
    expect(bar(null, 45, null)).toHaveAttribute("aria-label", "Cook 45m");
    expect(bar(null, null, 45)).toBeNull();
  });

  it("never appends the total to a lone time", () => {
    expect(bar(20, null, 20)?.querySelectorAll("[data-testid^=recipe-times-]")).toHaveLength(1);
  });

  it("splits prep and cook by their minutes", () => {
    const shown = bar(15, 45, null);

    expect(shown).toHaveAttribute("aria-label", "Prep 15m and Cook 45m");
    expect(shown?.querySelector("[data-testid=recipe-times-cook]")).toHaveStyle({
      flex: "45 1 0%",
    });
  });

  it("names the Other Time a larger total leaves", () => {
    expect(bar(20, 40, 90)).toHaveAttribute("aria-label", "Prep 20m, Cook 40m, and Other time 30m");
  });
});
