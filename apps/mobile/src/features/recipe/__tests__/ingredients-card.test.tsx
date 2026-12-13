// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { spellingRules } from "@norish/shared/lib/spelling-keys";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };
const host = ({ children, testID }: Props) => <span data-testid={testID}>{children}</span>;
const press = ({ children, testID, onPress }: Props) => (
  <button data-testid={testID} type="button" onClick={onPress}>
    {children}
  </button>
);

const held = vi.hoisted(() => ({ readOnly: false, add: vi.fn(), push: vi.fn() }));
const lines = ["# Marinade", "lime juice"].map((ingredientName, order) => ({
  order,
  systemUsed: "metric",
  ingredientName,
  ingredientId: null,
  amount: order,
  amountMax: null,
  unit: null,
}));

vi.mock("react-native", () => ({
  View: ({
    accessibilityLabel,
    accessibilityRole,
    ...props
  }: Props & { accessibilityLabel?: string; accessibilityRole?: "header" }) =>
    accessibilityRole === "header" ? (
      <div aria-label={accessibilityLabel} aria-level={2} role="heading">
        {props.children}
      </div>
    ) : (
      host(props)
    ),
  Text: host,
  Pressable: press,
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("@/components/animated-number", () => ({
  AnimatedNumber: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/icon-menu", () => ({
  IconMenu: ({ label }: { label: string }) => <button type="button">{label}</button>,
}));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: Props) => children,
}));
vi.mock("@/components/servings-stepper", () => ({ useServingsStepper: () => ({}) }));
vi.mock("@/components/stepper", () => ({ Stepper: host }));
vi.mock("@/components/tick", () => ({ Tick: () => null }));
vi.mock("@/hooks/use-card-actions", () => ({
  useCardActions: () => ({ addToGroceries: held.add }),
}));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("@/lib/motion/fade-to", () => ({ useFadeTo: () => ({}) }));
vi.mock("@/lib/text-scale", () => ({ DISPLAY_TEXT_SCALE: 1, PILL_TEXT_SCALE: 1 }));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: held.push }) }));
vi.mock("heroui-native", () => ({
  Button: Object.assign(press, { Label: host }),
  useThemeColor: (names: string[]) => names,
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({ locale: "en", formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@norish/shared-react/config", () => ({
  useLoadedSpellingRules: () => spellingRules(null),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useRights: () => ({ of: () => ({ readOnly: held.readOnly }) }),
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useAmountDisplayPreference: () => ({ mode: "decimal", toggleMode: () => {} }),
  useLoadedPageRecipe: () => ({ servings: 4, systemUsed: "metric" }),
  usePageIconOf: () => () => null,
  usePageIngredients: () => lines,
  usePageServings: () => 4,
  useRecipePageStore: () => () => {},
  useSystemConversion: () => ({ isAvailable: false }),
  useUnitFormatter: () => ({ formatUnitOnly: String }),
}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({ servings: "/servings" }) }));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ text }: { text: string }) => <span>{text}</span>,
}));

const { IngredientsSection } = await import("../components/ingredients-section");

describe("the Ingredients card", () => {
  beforeEach(() => {
    held.readOnly = false;
    held.add.mockClear();
  });

  it("shows no title, and keeps its name for VoiceOver", () => {
    render(<IngredientsSection />);

    expect(screen.getByRole("heading", { name: "recipes.detail.ingredients" })).toBeTruthy();
    expect(screen.queryByText("recipes.detail.ingredients")).toBeNull();
  });

  it("opens with the servings stepper, then the options button", () => {
    render(<IngredientsSection />);
    const stepper = screen.getByTestId("recipe-servings");
    const options = screen.getByRole("button", { name: "recipes.detail.ingredientOptions" });

    expect(stepper.compareDocumentPosition(options)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByTestId("recipe-servings-value").textContent).toBe("4");
  });

  it("opens the Servings sheet from the number", () => {
    render(<IngredientsSection />);

    fireEvent.click(screen.getByTestId("recipe-servings-value"));

    expect(held.push).toHaveBeenCalledWith("/servings");
  });

  it("adds to groceries from the end of the card, unless the reader may only read", () => {
    const card = render(<IngredientsSection />);

    fireEvent.click(screen.getByRole("button", { name: "recipes.detail.addToGroceries" }));
    expect(held.add).toHaveBeenCalledTimes(1);

    held.readOnly = true;
    card.rerender(<IngredientsSection />);
    expect(screen.queryByRole("button", { name: "recipes.detail.addToGroceries" })).toBeNull();
  });
});
