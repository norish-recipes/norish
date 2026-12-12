// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ResolvedCookingModeStep } from "@norish/shared-react/recipes";
import { spellingRules } from "@norish/shared/lib/spelling-keys";

type Props = { children?: ReactNode; className?: string; value?: string; testID?: string };
const host = ({ children, className, testID }: Props) => (
  <span className={className} data-testid={testID}>
    {children}
  </span>
);
const line = {
  order: 0,
  systemUsed: "metric",
  ingredientName: "large shrimp",
  ingredientId: null,
  amount: 1,
  amountMax: null,
  unit: "cup",
};

vi.mock("react-native", () => ({
  View: host,
  Text: host,
  Pressable: host,
  ScrollView: host,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("expo-haptics", () => ({}));
vi.mock("@/components/animated-number", () => ({ AnimatedNumber: host }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/icon-menu", () => ({ IconMenu: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: host,
}));
vi.mock("@/components/servings-stepper", () => ({ useServingsStepper: () => ({}) }));
vi.mock("@/components/stepper", () => ({ Stepper: () => null }));
vi.mock("@/components/tick", () => ({ Tick: () => null }));
vi.mock("@/hooks/use-card-actions", () => ({ useCardActions: () => ({}) }));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("@/lib/motion/fade-to", () => ({ useFadeTo: () => ({}) }));
vi.mock("expo-router", () => ({ useRouter: () => ({}) }));
vi.mock("heroui-native", () => ({
  Button: Object.assign(host, { Label: host }),
  useThemeColor: (names: string[]) => names,
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id, locale: "en" }),
}));
vi.mock("@norish/shared-react/config", () => ({
  useLoadedSpellingRules: () => spellingRules(null),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useRights: () => ({ of: () => ({ readOnly: false }) }),
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  formatServings: String,
  servingsDown: (n: number) => n - 1,
  servingsUp: (n: number) => n + 1,
  useAmountDisplayPreference: () => ({ mode: "decimal", toggleMode: () => {} }),
  useLoadedPageRecipe: () => ({ servings: null, systemUsed: "metric" }),
  usePageIconOf: () => () => null,
  usePageIngredients: () => [line],
  usePageServings: () => 2,
  useRecipePageStore: () => () => {},
  useSystemConversion: () => ({ isAvailable: false }),
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("../components/section-card", () => ({ SectionCard: host }));

const { IngredientsSection } = await import("../components/ingredients-section");
const { CookIngredients } = await import("../components/cook-ingredients");

describe("a line's size through each parent", () => {
  it.each([
    ["the recipe page's Ingredients card", () => <IngredientsSection />],
    ["cook mode's list", () => <CookIngredients checked={new Set()} onCheckedChange={() => {}} />],
  ])("%s draws 'large' in the unit style, as the unit is", (_, parent) => {
    render(parent());
    const row = within(screen.getByTestId("recipe-ingredient-0"));

    expect(row.getByText("cup").className).toContain("text-accent-text");
    expect(row.getByText("large").className).toContain("text-accent-text font-bold");
    expect(row.getByText("shrimp").className).not.toContain("text-accent-text");
  });
});

describe("cook mode's list for one step", () => {
  const step = (orders: number[]) => ({
    steps: [
      {
        stepIngredients: orders.map((ingredientOrder) => ({
          ingredientOrder,
          share: 1,
          order: 0,
        })),
      } as unknown as ResolvedCookingModeStep,
    ],
    current: 0,
  });

  it("lists the lines the step uses, and nothing for a step with none", () => {
    const { unmount } = render(
      <CookIngredients checked={new Set()} step={step([0])} onCheckedChange={() => {}} />
    );

    expect(screen.queryByTestId("recipe-ingredient-0")).not.toBeNull();
    unmount();

    render(<CookIngredients checked={new Set()} step={step([])} onCheckedChange={() => {}} />);
    expect(screen.queryByTestId("cook-ingredients")).toBeNull();
  });
});
