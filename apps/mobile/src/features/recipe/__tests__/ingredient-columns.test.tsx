// @vitest-environment jsdom
import type { ReactNode } from "react";
import React, { useEffect, useRef } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { spellingRules } from "@norish/shared/lib/spelling-keys";

type Layout = { nativeEvent: { layout: { width: number } } };
type Props = {
  children?: ReactNode;
  value?: string;
  testID?: string;
  style?: { width?: number };
  onLayout?: (event: Layout) => void;
};

/** Everything laid out is as wide as its longest child's text, 10 points a character. */
function Host({ children, value, testID, style, onLayout }: Readonly<Props>) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const widths = Array.from(ref.current?.children ?? [], (node) => node.textContent.length * 10);

    onLayout?.({ nativeEvent: { layout: { width: Math.max(0, ...widths) } } });
    // Once, as a native view lays out.
  }, []);

  return (
    <div ref={ref} data-testid={testID} data-width={style?.width}>
      {value ?? children}
    </div>
  );
}

const held = vi.hoisted(() => ({ lines: [] as Record<string, unknown>[] }));
const line = (order: number, amount: number | null, unit: string | null, amountMax?: number) => ({
  order,
  id: `line-${order}`,
  version: 1,
  systemUsed: "metric" as const,
  ingredientName: `food ${order}`,
  ingredientId: null,
  amount,
  amountMax: amountMax ?? null,
  unit,
});

vi.mock("react-native", () => ({
  View: Host,
  Text: Host,
  Pressable: Host,
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock("react-native-reanimated", () => import("../../../../__tests__/mocks/reanimated"));
vi.mock("@/components/animated-number", () => ({ AnimatedNumber: Host }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/components/icon-menu", () => ({ IconMenu: () => null }));
vi.mock("@/components/ingredient-icon", () => ({
  IngredientIcon: () => null,
  IngredientIconSlots: ({ children }: Props) => children,
}));
vi.mock("@/components/servings-stepper", () => ({ useServingsStepper: () => ({}) }));
vi.mock("@/components/stepper", () => ({ Stepper: () => null }));
vi.mock("@/components/tick", () => ({ Tick: () => null }));
vi.mock("@/hooks/use-card-actions", () => ({ useCardActions: () => ({}) }));
vi.mock("@/lib/haptics", () => ({ lightImpact: () => {} }));
vi.mock("@/lib/motion/fade-to", () => ({ useFadeTo: () => ({}) }));
vi.mock("expo-router", () => ({ useRouter: () => ({}) }));
vi.mock("heroui-native", () => ({
  Button: Object.assign(Host, { Label: Host }),
  useThemeColor: (names: string[]) => names,
}));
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
  useUnitFormatter: () => ({ formatUnitOnly: (unit: string) => unit }),
}));
vi.mock("../hooks/use-page-routes", () => ({ usePageRoutes: () => ({}) }));
vi.mock("../components/inline-markdown", () => ({
  InlineMarkdown: ({ text }: { text: string }) => <span>{text}</span>,
}));
vi.mock("../components/section-card", () => ({ SectionCard: Host }));

const { IngredientLines } = await import("../components/ingredients-section");
const { ingredientRows } = await import("../utils/recipe-rows");

function widths(testID: string) {
  return screen.queryAllByTestId(testID).map((cell) => cell.getAttribute("data-width"));
}

function draw() {
  render(
    <IngredientLines
      checked={new Set()}
      rows={ingredientRows(held.lines as ReturnType<typeof line>[], "metric")}
      onToggle={() => {}}
    />
  );
}

describe("ingredient columns", () => {
  it("are as wide as the recipe's widest amount and unit, on lines without one too", () => {
    held.lines = [line(0, 3, null), line(1, 1, "tablespoons", 2), line(2, null, null)];
    draw();

    // "1-2" is 30 points and "tablespoons" 110, each with a spare one.
    expect(widths("ingredient-amount-column")).toEqual(["31", "31", "31"]);
    expect(widths("ingredient-unit-column")).toEqual(["111", "111", "111"]);
  });

  it("draws no column a recipe has nothing for", () => {
    held.lines = [line(0, 3, null), line(1, null, null)];
    draw();

    expect(widths("ingredient-amount-column")).toEqual(["11", "11"]);
    expect(widths("ingredient-unit-column")).toEqual([]);
  });
});
