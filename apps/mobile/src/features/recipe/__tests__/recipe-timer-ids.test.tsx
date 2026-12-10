// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { recipeTimerId } from "@norish/shared-react/recipes/timers";

const host = ({
  testID,
  children,
  accessibilityElementsHidden,
  accessibilityLabel,
  style,
}: {
  testID?: string;
  children?: ReactNode;
  accessibilityElementsHidden?: boolean;
  accessibilityLabel?: string;
  style?: { writingDirection?: string };
}) => (
  <div
    aria-hidden={accessibilityElementsHidden}
    aria-label={accessibilityLabel}
    data-testid={testID}
    data-writing-direction={style?.writingDirection}
  >
    {children}
  </div>
);
const STEPS = [
  "# Sauce",
  "Simmer for 10 minutes.",
  "Season.",
  "## Pasta",
  "Boil for 8 minutes.",
].map((step, order) => ({ step, systemUsed: "metric", order, images: [] }));
const RECIPE = { id: "recipe-1", name: "Stew", systemUsed: "metric", steps: STEPS };

const layout = vi.hoisted(() => ({ isRTL: false }));

vi.mock("@/lib/window-layout", () => ({
  useSideBar: () => 0,
  useWindowLayout: () => ({ width: 400, sideBar: 0, shortWithSideBar: false }),
}));
vi.mock("react-native", () => ({
  I18nManager: layout,
  View: host,
  Text: host,
  Pressable: host,
  ScrollView: host,
  Image: host,
  Modal: host,
  useWindowDimensions: () => ({ width: 400, fontScale: 1 }),
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  Pressable: host,
  useNativeGesture: () => ({}),
  usePanGesture: () => ({}),
}));
vi.mock("react-native-worklets", () => ({ scheduleOnRN: () => {}, scheduleOnUI: () => {} }));
vi.mock("@expo/vector-icons/Ionicons", () => ({ default: () => null }));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@/components/server-image", () => ({ ServerImage: () => null }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useLoadedPageRecipe: () => RECIPE,
  usePageIngredients: () => [],
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
  useUnitFormatter: () => ({ formatUnitOnly: () => "" }),
}));
vi.mock("../components/section-card", () => ({ SectionCard: host }));
vi.mock("../components/tint", () => ({ useTint: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: { children: React.ReactNode }) => children,
}));
// Every step has one duration, drawn as a chip that shows the timer id it would start.
vi.mock("../hooks/use-step-timers", () => ({
  useStepTimers: (text: string) => ({ matches: [{ originalText: text }], marked: text }),
}));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ renderTimer }: { renderTimer: (index: number) => ReactNode }) =>
    renderTimer(0),
}));
vi.mock("../components/timer-chip", () => ({
  TimerChip: ({ stepIndex, index }: { stepIndex: number; index: number }) => (
    <span data-testid="timer">{recipeTimerId("recipe-1", stepIndex, index)}</span>
  ),
  TimerChipButton: () => null,
}));

const { StepsSection } = await import("../components/steps-section");
const { CookSteps } = await import("../components/cook-steps");
const { resolveCookingModeSteps } = await import("@norish/shared-react/recipes");

const shownIds = (root: Pick<typeof screen, "getAllByTestId"> = screen) =>
  root.getAllByTestId("timer").map((chip) => chip.textContent);

describe("Recipe Timer ids on mobile", () => {
  it("are the same on the Recipe page and in cook mode for a recipe with headings", () => {
    render(<StepsSection />);
    const page = shownIds();

    cleanup();
    const steps = resolveCookingModeSteps(STEPS, "metric");
    const cook = steps.flatMap((_, current) => {
      render(<CookSteps current={current} steps={steps} onStepChange={() => {}} />);
      // The steps either side are mounted too, posed as peeks; only the current one is read.
      const ids = shownIds(within(screen.getByTestId("cook-step")));

      cleanup();

      return ids;
    });

    expect(page).toEqual(["recipe-1-s0-0", "recipe-1-s1-0", "recipe-1-s2-0"]);
    expect(cook).toEqual(page);
  });

  it("exposes each step number once to accessibility", () => {
    render(<StepsSection />);
    const shown = screen.getAllByText("1").filter((node) => !node.closest("[aria-hidden=true]"));

    expect(shown).toHaveLength(1);
  });

  it("names a step once and starts its text with the numeral, in no column of its own", () => {
    render(<StepsSection />);
    const step = within(screen.getByTestId("recipe-step-1"));

    expect(step.getAllByLabelText("recipes.cookMode.stepLabel")).toHaveLength(1);
    // The numeral's room opens the same text run the step's timer chip sits in.
    const run = step.getByTestId("recipe-step-1-lead").parentElement;

    expect(run?.contains(step.getByTestId("timer"))).toBe(true);
  });

  it("writes a step in the layout's direction, so its numeral's room opens the line it starts", () => {
    for (const isRTL of [false, true]) {
      layout.isRTL = isRTL;
      render(<StepsSection />);
      const run = screen.getByTestId("recipe-step-1-lead").parentElement;

      expect(run?.dataset.writingDirection).toBe(isRTL ? "rtl" : "ltr");
      cleanup();
    }
    layout.isRTL = false;
  });
});
