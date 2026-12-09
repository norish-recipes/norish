// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };
const host = ({ children, testID }: Props) => <span data-testid={testID}>{children}</span>;
const press = ({ children, testID, onPress }: Props) => (
  <button data-testid={testID} type="button" onClick={onPress}>
    {children}
  </button>
);

const held = vi.hoisted(() => ({
  recipe: {} as Record<string, unknown>,
}));

vi.mock("react-native", () => ({ View: host, Text: host, Pressable: press }));
vi.mock("@/components/animated-number", () => ({
  AnimatedNumber: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/pill", () => ({ Pill: host }));
vi.mock("@/components/stepper", () => ({ Stepper: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => <i data-testid="icon" />,
  IngredientIconSlots: host,
  IngredientIconStack: ({ items }: { items: unknown[] }) =>
    items.map((_, i) => <i key={i} data-testid="icon" />),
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
  useWorkedOutNutrition: () => ({ nutrition: null, isLoading: false }),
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
    ingredientId: null,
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

describe("StepIngredientsLine", () => {
  it("names three, skips a blank name, and counts every further row", () => {
    drawLine([3, 0, 1, 2, 4]);

    expect(screen.getByText("garlic, salt, pepper")).toBeTruthy();
    expect(screen.getByText("+2")).toBeTruthy();
    expect(screen.getAllByTestId("icon")).toHaveLength(3);
  });

  it("leaves a name's parenthetical out of the line and opens to every row with its amount", () => {
    drawLine([4]);

    expect(screen.getByText("oil")).toBeTruthy();
    fireEvent.click(screen.getByTestId("step-ingredients-toggle"));

    expect(screen.getByText("recipes.detail.stepIngredients:1")).toBeTruthy();
    expect(screen.getByText("oil (or butter)")).toBeTruthy();
    expect(screen.getByText("tsp")).toBeTruthy();
  });
});

describe("NutritionSection", () => {
  beforeEach(() => {
    held.recipe = { id: "r", calories: null, fat: 0, carbs: 0, protein: 0 };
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
});
