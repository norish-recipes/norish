// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string };
const host = ({ children, testID }: Props) => <span data-testid={testID}>{children}</span>;

vi.mock("react-native", () => ({ View: host, Text: host, Pressable: host }));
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
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@norish/shared-react/config", () => ({ useLoadedSpellingRules: () => ({}) }));
vi.mock("@norish/shared-react/reader", () => ({ useRights: () => ({ of: () => ({}) }) }));
vi.mock("@norish/shared-react/recipes", () => ({
  formatServings: String,
  servingsDown: (n: number) => n,
  servingsUp: (n: number) => n,
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
  useLoadedPageRecipe: () => ({ servings: 2, systemUsed: "metric" }),
  usePageIconOf: () => () => null,
  usePageIngredients: () => [],
  usePageServings: () => 2,
  useRecipePageStore: () => () => {},
  useSystemConversion: () => ({ isAvailable: false }),
  useUnitFormatter: () => ({ formatUnitOnly: String }),
}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("../components/inline-markdown", () => ({ InlineMarkdown: () => null }));
vi.mock("../components/section-card", () => ({
  SectionCard: ({ children, testID }: Props) => <section data-testid={testID}>{children}</section>,
}));

const { IngredientsSection } = await import("../components/ingredients-section");

describe("IngredientsSection", () => {
  it("is not drawn when the recipe has no ingredient lines", () => {
    render(<IngredientsSection />);
    expect(screen.queryByTestId("recipe-ingredients")).toBeNull();
  });
});
