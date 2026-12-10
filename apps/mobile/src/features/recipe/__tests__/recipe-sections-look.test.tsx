// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkedOutNutrition } from "@norish/shared/lib/recipe-nutrition";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };
const host = ({ children, testID }: Props) => <span data-testid={testID}>{children}</span>;
const press = ({ children, testID, onPress }: Props) => (
  <button data-testid={testID} type="button" onClick={onPress}>
    {children}
  </button>
);

const held = vi.hoisted(() => ({
  recipe: {} as Record<string, unknown>,
  showIcons: true,
  icons: {} as Record<string, string>,
  workedOut: null as WorkedOutNutrition | null,
}));

vi.mock("react-native", () => ({ View: host, Text: host, Pressable: press }));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("react-native-worklets", () => ({ scheduleOnRN: () => {} }));
vi.mock("@/components/animated-number", () => ({
  AnimatedNumber: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/pill", () => ({ Pill: host }));
vi.mock("@/components/stepper", () => ({ Stepper: () => null }));
vi.mock("@/components/server-image", () => ({ ServerImage: () => <i data-testid="icon" /> }));
vi.mock("@norish/shared-react/ingredients", () => ({
  useIngredientIconAddress: (id: string) => held.icons[id] ?? null,
  useListHasIcon: (ids: (string | null | undefined)[]) => ids.some((id) => id && held.icons[id]),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useHiddenItemVisibility: () => ({ showIngredientIcons: held.showIcons }),
}));
vi.mock("heroui-native", () => ({ Skeleton: host, useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: Record<string, unknown>) =>
      values?.count !== undefined ? `${id}:${String(values.count)}` : id,
    formatList: (items: string[]) => items.join(", "),
    formatNumber: String,
  }),
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
  useUnitFormatter: () => ({ formatUnitOnly: String }),
  usePageIconOf: () => () => undefined,
  useLoadedPageRecipe: () => held.recipe,
  usePageEnrichment: () => ({ isBusy: () => false }),
  useWorkedOutNutrition: () => ({ nutrition: held.workedOut, isLoading: false }),
}));
vi.mock("../components/section-card", () => ({
  SectionCard: ({ children, testID }: Props) => <section data-testid={testID}>{children}</section>,
}));

const { StepIngredientsLine } = await import("../components/step-ingredients-line");
const { NutritionSection } = await import("../components/nutrition-section");

const lines = ["garlic", "salt", "pepper", "  ", "oil (or butter)"].map(
  (ingredientName, order) => ({
    id: `line-${order}`,
    version: 1,
    ingredientId: `food-${order}`,
    ingredientName,
    amount: 1,
    unit: "tsp",
    systemUsed: "metric" as const,
    order,
  })
);

function drawLine(orders: number[]) {
  render(
    <StepIngredientsLine
      lines={lines}
      refs={orders.map((order) => ({ ingredientOrder: order, share: 1 }))}
      systemUsed="metric"
    />
  );
}

const shownNames = () => screen.getByTestId("step-ingredients-names").textContent;

describe("StepIngredientsLine", () => {
  beforeEach(() => {
    held.showIcons = true;
    held.icons = { "food-0": "/icons/garlic.svg", "food-1": "/icons/salt.svg" };
  });

  it("names every food before it is measured, skipping a blank name but counting it", () => {
    drawLine([3, 0, 1, 2, 4]);

    expect(shownNames()).toBe("garlic, salt, pepper, oil");
    expect(screen.getByTestId("step-ingredients-toggle").textContent).toContain("+1");
    // Only garlic's and salt's foods have an icon, so the stack draws two.
    expect(
      within(screen.getByTestId("step-ingredients-toggle")).getAllByTestId("icon")
    ).toHaveLength(2);
  });

  it("stacks no icons when the reader hides them", () => {
    held.showIcons = false;
    drawLine([0, 1]);

    expect(screen.queryByTestId("icon")).toBeNull();
  });

  it("leaves a name's parenthetical out of the line and keeps the line as it folds open", () => {
    drawLine([4]);
    const toggle = screen.getByTestId("step-ingredients-toggle");
    const closed = toggle.textContent;

    expect(shownNames()).toBe("oil");
    fireEvent.click(toggle);

    expect(toggle.textContent).toBe(closed);
    expect(screen.queryByText("recipes.detail.stepIngredients:1")).toBeNull();
    expect(screen.getByText("oil (or butter)")).toBeTruthy();
    expect(screen.getByText("tsp")).toBeTruthy();
  });
});

describe("NutritionSection", () => {
  beforeEach(() => {
    held.recipe = { id: "r", calories: null, fat: 0, carbs: 0, protein: 0 };
    held.workedOut = null;
  });

  it("is not drawn for zero macros and no calories", () => {
    render(<NutritionSection />);

    expect(screen.queryByTestId("recipe-nutrition")).toBeNull();
  });

  it("draws a segment per macro with weight and opens Details below the bar", () => {
    held.recipe = { id: "r", calories: 400, fat: 0, carbs: 10, protein: 10 };
    render(<NutritionSection />);

    expect(screen.getByTestId("nutrition-bar-protein")).toBeTruthy();
    expect(screen.queryByTestId("nutrition-bar-fat")).toBeNull();
    expect(screen.getByText("recipes.nutrition.fat")).toBeTruthy();
    expect(screen.queryByTestId("nutrition-details")).toBeNull();

    fireEvent.click(screen.getByTestId("nutrition-details-toggle"));

    expect(screen.getByTestId("nutrition-details")).toBeTruthy();
    expect(screen.getByTestId("nutrition-calories-row")).toBeTruthy();
  });

  it("marks a worked-out total that left lines out, and says why and from what in Details", () => {
    held.workedOut = {
      perServing: { calories: 300, fat: 10, carbs: 30, protein: 20, extras: {} },
      extrasCoverage: {},
      leftOut: [
        {
          lineId: "l1",
          name: "salt",
          ingredientId: null,
          key: "salt",
          reason: "seasoning",
          estimatedByAI: false,
        },
      ],
      counted: [],
      estimated: true,
      credits: [],
      household: true,
    };
    render(<NutritionSection />);

    expect(screen.getByText("*")).toBeTruthy();
    expect(screen.getByTestId("nutrition-estimated")).toBeTruthy();

    fireEvent.click(screen.getByTestId("nutrition-details-toggle"));

    expect(screen.getByTestId("nutrition-left-out-count").textContent).toBe(
      "* recipes.nutrition.leftOut:1"
    );
    expect(screen.getByText("recipes.nutrition.reasons.seasoning")).toBeTruthy();
    expect(screen.getByTestId("nutrition-credit")).toBeTruthy();
  });
});
