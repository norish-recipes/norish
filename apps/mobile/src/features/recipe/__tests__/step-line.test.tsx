// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MeasuringHost as Host, measure } from "../../../../__tests__/mocks/measuring-host";

type Props = { children?: ReactNode };

const names = ["hoisin", "water", "vinegar", "sesame"];
const LINES = names.map((ingredientName, order) => ({
  ingredientName,
  ingredientId: null,
  amount: 1,
  unit: "tbsp",
  systemUsed: "metric",
  order,
}));
const RECIPE = {
  systemUsed: "metric",
  steps: ["Whisk.", "Pour."].map((step, order) => ({
    step,
    systemUsed: "metric",
    order,
    images: [],
    stepIngredients: order === 0 ? LINES.map((_, i) => ({ ingredientOrder: i, share: 1 })) : [],
  })),
};

vi.mock("react-native", async () => {
  const { MeasuringHost: Host } = await import("../../../../__tests__/mocks/measuring-host");

  return { I18nManager: { isRTL: false }, View: Host, Text: Host, Pressable: Host };
});
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/server-image", () => ({ ServerImage: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: Props) => children,
  IngredientIconStack: () => null,
}));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("expo-router", () => ({ useRouter: () => ({}) }));
vi.mock("heroui-native", () => ({ useThemeColor: (colors: string[]) => colors }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: { total?: number }) =>
      values?.total ? `of ${values.total}` : id,
  }),
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useLoadedPageRecipe: () => RECIPE,
  usePageIngredients: () => LINES,
  usePageIconOf: () => () => undefined,
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
  useUnitFormatter: () => ({ formatUnitOnly: String }),
}));
vi.mock("../components/section-card", () => ({ SectionCard: Host }));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("../hooks/use-step-timers", () => ({
  useStepTimers: (text: string) => ({ matches: [], marked: text }),
}));
vi.mock("../components/timer-chip", () => ({ TimerChip: () => null }));

const { StepsSection } = await import("../components/steps-section");

describe("a step on the page", () => {
  beforeEach(() => {
    measure.outerTestID = "step-ingredients";
    measure.width = 0;
  });

  it("greys and strikes a done step, keeping its numeral", () => {
    render(<StepsSection />);
    const toggle = screen.getByTestId("recipe-step-1-toggle");

    expect(toggle.textContent).toBe("1of 2");
    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-selected")).toBe("true");
    expect(toggle.textContent).toBe("1of 2");
    expect(toggle.firstElementChild?.className).toContain("text-muted");
    expect(screen.getByText("Whisk.").parentElement?.className).toContain("line-through");
  });

  it.each([
    // The chevron and its gap take 24 points, "+4" and its gap 28, each name 10 a character.
    [220, "hoisin, water", "+2"],
    [400, "hoisin, water, vinegar, sesame", null],
    // Never none: the first name truncates.
    [40, "hoisin", "+3"],
  ])("fits whole names in %i points, then counts the rest", (width, shown, more) => {
    measure.width = width;
    render(<StepsSection />);

    expect(screen.getByTestId("step-ingredients-names").textContent).toBe(shown);
    const toggle = screen.getByTestId("step-ingredients-toggle");

    if (more) expect(toggle.textContent).toContain(more);
    else expect(toggle.textContent).not.toContain("+");
  });
});
