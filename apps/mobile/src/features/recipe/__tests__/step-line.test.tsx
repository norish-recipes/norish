// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { Profiler } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  MeasuringHost as Host,
  layoutAll,
  measure,
} from "../../../../__tests__/mocks/measuring-host";

type Props = { children?: ReactNode };

const names = ["hoisin", "water", "vinegar", "sesame"];
const LINES = names.map((ingredientName, order) => ({
  ingredientName,
  ingredientId: null,
  amount: 1,
  unit: "tbsp",
  systemUsed: "metric" as const,
  id: `line-${order}`,
  version: 1,
  order,
}));
const refsTo = (...orders: number[]) =>
  orders.map((order) => ({ ingredientOrder: order, share: 1 }));
const RECIPE = {
  systemUsed: "metric",
  steps: ["Whisk.", "Pour."].map((step, order) => ({
    step,
    systemUsed: "metric",
    order,
    images: [],
    stepIngredients: order === 0 ? refsTo(0, 1, 2, 3) : [],
  })),
};

vi.mock("react-native", async () => {
  const { MeasuringHost: Host } = await import("../../../../__tests__/mocks/measuring-host");

  return { I18nManager: { isRTL: false }, View: Host, Text: Host, Pressable: Host };
});
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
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
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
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
const { StepIngredientsLine } = await import("../components/step-ingredients-line");

describe("a step on the page", () => {
  beforeEach(() => {
    measure.outerTestID = "step-ingredients";
    measure.held = false;
    measure.width = 0;
    RECIPE.steps[0]!.stepIngredients = refsTo(0, 1, 2, 3);
  });

  it("leads each sentence with its number, and reports a done step as selected", () => {
    render(<StepsSection />);
    const sentence = screen.getByTestId("recipe-step-1-toggle");
    const selected = () => sentence.getAttribute("aria-selected");

    expect(sentence.textContent).toBe("1. Whisk.");
    expect(selected()).toBe("false");
    fireEvent.click(sentence);

    expect(selected()).toBe("true");
    expect(sentence.textContent).toBe("1. Whisk.");
    fireEvent.click(sentence);

    expect(selected()).toBe("false");
  });

  it("opens the step's lines with their amounts and nothing to tick, keeping the line", () => {
    measure.width = 400;
    render(<StepsSection />);
    const toggle = screen.getByTestId("step-ingredients-toggle");
    const sesame = screen.getAllByText((_, line) => line?.textContent === "1 tbsp sesame");
    const spoken = () => sesame[0]!.closest("[aria-hidden=true]") === null;
    const closed = toggle.textContent;

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(spoken()).toBe(false);
    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(spoken()).toBe(true);
    expect(toggle.textContent).toBe(closed);
    expect(screen.queryByRole("checkbox")).toBeNull();
    // The step itself is not marked done by opening its lines, which sit inside its press.
    expect(screen.getByTestId("recipe-step-1-toggle").getAttribute("aria-selected")).toBe("false");
    fireEvent.click(toggle);

    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(spoken()).toBe(false);
  });

  it("marks the step done from a press beside its sentence and line", () => {
    render(<StepsSection />);
    fireEvent.click(screen.getByTestId("recipe-step-1"));

    expect(screen.getByTestId("recipe-step-1-toggle").getAttribute("aria-selected")).toBe("true");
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

  const names = () => screen.getByTestId("step-ingredients-names").textContent;
  const heldBack = () =>
    screen.getByTestId("step-ingredients-toggle").className.includes("opacity-0");

  it("holds the line back until it is measured", () => {
    measure.held = true;
    measure.width = 220;
    render(<StepsSection />);

    expect(heldBack()).toBe(true);
    layoutAll();

    expect(heldBack()).toBe(false);
    expect(names()).toBe("hoisin, water");
  });

  it("fits again from fresh widths when the names change", () => {
    measure.width = 220;
    const view = render(<StepsSection />);

    measure.held = true;
    RECIPE.steps[0]!.stepIngredients = refsTo(3, 2, 1, 0);
    view.rerender(<StepsSection />);

    expect(heldBack()).toBe(true);
    layoutAll();

    expect(heldBack()).toBe(false);
    expect(names()).toBe("sesame, vinegar");
  });

  it("renders nothing more when a layout reports the same widths", () => {
    const rendered = vi.fn();

    measure.width = 220;
    render(
      <Profiler id="line" onRender={rendered}>
        <StepIngredientsLine lines={LINES} refs={refsTo(0, 1, 2, 3)} systemUsed="metric" />
      </Profiler>
    );
    rendered.mockClear();
    layoutAll();

    expect(rendered).not.toHaveBeenCalled();
  });
});
