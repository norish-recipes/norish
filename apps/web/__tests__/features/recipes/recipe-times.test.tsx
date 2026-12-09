import RecipeTimes from "@/features/recipes/components/read-only/recipe-times";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";

const messages = {
  recipes: {
    detail: { prep: "Prep", cook: "Cook", total: "Total" },
    cookingTime: { other: "Other time" },
  },
};

function shown(prep: number | null, cook: number | null, total: number | null) {
  const { container } = render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <RecipeTimes recipe={{ prepMinutes: prep, cookMinutes: cook, totalMinutes: total }} />
    </NextIntlClientProvider>
  );

  return Array.from(container.querySelectorAll("span"), (span) => span.textContent);
}

describe("RecipeTimes on the desktop summary", () => {
  it("shows a lone prep time once", () => {
    expect(shown(20, null, null)).toHaveLength(1);
  });

  it("shows a lone cook time once", () => {
    expect(shown(null, 45, null)).toHaveLength(1);
  });

  it("shows prep, cook and the total", () => {
    expect(shown(20, 40, null)).toHaveLength(3);
  });

  it("shows Other Time and the total beside a split with a larger total", () => {
    const texts = shown(20, 40, 90);

    expect(texts).toHaveLength(4);
    expect(texts.some((text) => text?.includes("Other time"))).toBe(true);
  });
});
