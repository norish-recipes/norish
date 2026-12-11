// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { spellingRules } from "@norish/shared/lib/spelling-keys";

type Props = {
  children?: ReactNode;
  className?: string;
  value?: string;
  testID?: string;
  style?: object;
};
const host = ({ children, className, testID, style }: Props) => (
  <span className={className} data-style={JSON.stringify(style)} data-testid={testID}>
    {children}
  </span>
);

vi.mock("react-native", () => ({
  View: host,
  Text: host,
  Pressable: host,
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("expo-haptics", () => ({}));
vi.mock("@/components/animated-number", () => ({
  AnimatedNumber: ({ value }: { value: string }) => <span>{value}</span>,
}));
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
  useIntl: () => ({ formatMessage: ({ id }: { id: string }) => id, locale: "en" }),
}));
vi.mock("@norish/shared-react/config", () => ({
  useLoadedSpellingRules: () => spellingRules(null),
}));
vi.mock("@norish/shared-react/reader", () => ({}));
vi.mock("@norish/shared-react/recipes", () => ({
  useAmountDisplayPreference: () => ({ mode: "decimal" }),
  useUnitFormatter: () => ({ formatUnitOnly: String }),
}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ text }: { text: string }) => <span data-testid="name">{text}</span>,
}));
vi.mock("../components/section-card", () => ({ SectionCard: host }));

const { IngredientLines } = await import("../components/ingredient-lines");
const { ingredientRows } = await import("../utils/recipe-rows");

function draw(name: string, unit = "", amount = "2") {
  const line = {
    id: "line",
    version: 1,
    order: 0,
    systemUsed: "metric" as const,
    ingredientName: name,
    ingredientId: null,
    amount: amount ? Number(amount) : null,
    amountMax: null,
    unit: unit || null,
  };

  return render(
    <IngredientLines
      checked={new Set()}
      rows={ingredientRows([line], "metric")}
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

  it("reads a size after a unit as the line's text, both in the unit style", () => {
    draw("large shrimp", "cup", "1");

    expect(screen.getByText("cup").className).toContain("text-accent-text");
    expect(screen.getByText("large").className).toContain("text-accent-text font-bold");
    expect(screen.getByText("large").parentElement?.textContent).toBe("cup large shrimp");
  });

  it("draws a size on a line with no amount", () => {
    draw("large eggs", "", "");

    expect(screen.getByText("large").className).toContain("text-accent-text font-bold");
    expect(screen.getByText("large").parentElement?.textContent).toBe("large eggs");
  });

  it("adds no space between a size and the punctuation after it", () => {
    draw("large, eggs");

    expect(screen.getByText("large").className).toContain("text-accent-text font-bold");
    expect(screen.getByText("large").parentElement?.textContent).toBe("large, eggs");
  });

  it("leaves a word that goes on plain", () => {
    draw("large-ish eggs");

    expect(screen.getByTestId("name").textContent).toBe("large-ish eggs");
    expect(document.querySelector(".text-accent-text")).toBeNull();
  });

  it("draws a size like a unit and the rest of the name plain", () => {
    draw("large eggs");

    expect(screen.getByText("large").className).toContain("text-accent-text font-bold");
    expect(screen.getByTestId("name").textContent).toBe("eggs");
  });

  it("leaves a real unit as it was", () => {
    draw("olive oil", "tbsp", "1");

    expect(screen.getByText("tbsp").className).toContain("text-accent-text");
    expect(screen.getByTestId("name").textContent).toBe("olive oil");
  });
});

describe("Line layout", () => {
  it("reads amount, unit and the whole name on one line", () => {
    draw("chicken thighs (or breast)", "lb", "1");

    expect(screen.getByTestId("recipe-ingredient-0").textContent).toBe(
      "1lb chicken thighs (or breast)"
    );
    expect(screen.getByTestId("name").textContent).toBe("chicken thighs (or breast)");
  });
});

describe("Line columns", () => {
  it("keeps a lone last line at a column's width, not past the gutter", () => {
    const lines = ["onion", "garlic", "salt"].map((name, order) => ({
      id: name,
      version: 1,
      order,
      systemUsed: "metric" as const,
      ingredientName: name,
      ingredientId: null,
      amount: 1,
      amountMax: null,
      unit: null,
    }));

    render(
      <IngredientLines
        columns
        checked={new Set()}
        rows={ingredientRows(lines, "metric")}
        onToggle={() => {}}
      />
    );
    const cells = [0, 1, 2].map(
      (index) => screen.getByTestId(`recipe-ingredient-${index}`).parentElement?.dataset.style
    );

    expect(new Set(cells).size).toBe(1);
    expect(JSON.parse(cells[0] ?? "{}")).toMatchObject({ width: "50%" });
  });
});
