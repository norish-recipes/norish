// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { sizeOfLine, spellingRules } from "@norish/shared/lib/spelling-keys";

type Props = { children?: ReactNode; className?: string; value?: string; testID?: string };
const host = ({ children, className, testID }: Props) => (
  <span className={className} data-testid={testID}>
    {children}
  </span>
);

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
vi.mock("heroui-native", () => ({ Button: host, useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id }),
}));
vi.mock("@norish/shared-react/config", () => ({}));
vi.mock("@norish/shared-react/reader", () => ({}));
vi.mock("@norish/shared-react/recipes", () => ({}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ text }: { text: string }) => <span data-testid="name">{text}</span>,
}));
vi.mock("../components/tint", () => ({ SectionCard: host }));

const { Line } = await import("../components/ingredients-section");
const rules = spellingRules(null);

function draw(name: string, unit = "", amount = "2") {
  render(
    <Line
      amount={amount}
      checked={false}
      foodId={null}
      index={0}
      name={name}
      size={sizeOfLine({ amount: Number(amount), unit: unit || null, name }, rules)}
      unit={unit}
      onToggle={() => {}}
    />
  );
}

describe("Line size", () => {
  it("reads as the line's own text, with no doubled or missing space", () => {
    draw("large eggs");
    expect(screen.getByText("large").parentElement?.textContent).toBe("large eggs");
  });

  it("adds no space after a size that is the whole name", () => {
    draw("large");
    expect(screen.getByText("large").parentElement?.textContent).toBe("large");
  });

  it("leaves a name whose first token only starts with a size plain", () => {
    draw("large, eggs");
    expect(screen.getByTestId("name").textContent).toBe("large, eggs");
    expect(document.querySelector(".text-accent-text")).toBeNull();
  });

  it("draws a size like a unit and the rest of the name plain", () => {
    draw("large eggs");

    expect(screen.getByText("large").className).toContain("text-accent-text font-bold");
    expect(screen.getByTestId("name").textContent).toBe("eggs");
  });

  it("leaves a real unit as it was", () => {
    draw("olive oil", "tbsp", "1");

    expect(screen.getByText("tbsp").className).toContain("text-accent-text font-bold");
    expect(screen.getByTestId("name").textContent).toBe("olive oil");
  });
});
