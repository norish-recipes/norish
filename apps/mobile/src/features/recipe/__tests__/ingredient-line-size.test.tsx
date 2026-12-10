// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { spellingRules } from "@norish/shared/lib/spelling-keys";

type Props = { children?: ReactNode; className?: string; value?: string; testID?: string };
const host = ({ children, className, testID }: Props) => (
  <span className={className} data-testid={testID}>
    {children}
  </span>
);

const screenText = vi.hoisted(() => ({ fontScale: 1 }));

vi.mock("react-native", () => ({
  View: host,
  Text: host,
  Pressable: host,
  useWindowDimensions: () => screenText,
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
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  nameAndNote: (await importOriginal<typeof import("@norish/shared-react/recipes")>()).nameAndNote,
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

/** The drawn line, leaving the unseen ruler out. */
const inRow = () => within(screen.getByTestId("recipe-ingredient-0"));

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

    expect(inRow().getByText("cup").className).toContain("text-accent-text");
    expect(screen.getByText("large").className).toContain("text-accent-text font-bold");
    expect(screen.getByText("large").parentElement?.textContent).toBe("large shrimp");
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

    expect(inRow().getByText("tbsp").className).toContain("text-accent-text");
    expect(screen.getByTestId("name").textContent).toBe("olive oil");
  });
});

describe("Line layout", () => {
  it("puts a closing parenthetical on a muted line under the name", () => {
    draw("chicken thighs (or breast)", "lb", "1");

    expect(screen.getAllByTestId("name").map((node) => node.textContent)).toEqual([
      "chicken thighs",
      "or breast",
    ]);
    expect(screen.getByTestId("ingredient-note").className).toContain("text-muted");
  });

  it("keeps egg(s) whole on one line", () => {
    draw("egg(s)");

    expect(screen.getByTestId("name").textContent).toBe("egg(s)");
    expect(screen.queryByTestId("ingredient-note")).toBeNull();
  });

  it("reads amount, unit, name, in columns that give way at accessibility text sizes", () => {
    const row = () => screen.getByTestId("recipe-ingredient-0").textContent;

    const { unmount } = draw("hoisin sauce", "tbsp", "3");
    expect(row()).toBe("3tbsphoisin sauce");
    expect(screen.getByTestId("ingredient-unit-column").textContent).toBe("tbsp");
    unmount();

    screenText.fontScale = 2;
    draw("hoisin sauce", "tbsp", "3");
    screenText.fontScale = 1;
    expect(row()).toBe("3tbsphoisin sauce");
    expect(screen.queryByTestId("ingredient-unit-column")).toBeNull();
  });
});
