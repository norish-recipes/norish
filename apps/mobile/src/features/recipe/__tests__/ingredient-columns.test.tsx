// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { spellingRules } from "@norish/shared/lib/spelling-keys";

import {
  MeasuringHost as Host,
  layoutAll,
  measure,
} from "../../../../__tests__/mocks/measuring-host";

type Props = { children?: ReactNode };

const held = vi.hoisted(() => ({ lines: [] as Record<string, unknown>[], fontScale: 1 }));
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

vi.mock("react-native", async () => {
  const { MeasuringHost: Host } = await import("../../../../__tests__/mocks/measuring-host");

  return {
    View: Host,
    Text: Host,
    Pressable: Host,
    useWindowDimensions: () => ({ fontScale: held.fontScale }),
  };
});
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

const { IngredientLines } = await import("../components/ingredient-lines");
const { ingredientRows } = await import("../utils/recipe-rows");

function widths(testID: string) {
  return screen.queryAllByTestId(testID).map((cell) => cell.getAttribute("data-width"));
}

const rows = () => ingredientRows(held.lines as ReturnType<typeof line>[], "metric");
const lines = () => <IngredientLines checked={new Set()} rows={rows()} onToggle={() => {}} />;
const draw = () => render(lines());
const hidden = () => screen.getByTestId("ingredient-rows").className.includes("opacity-0");

describe("ingredient columns", () => {
  beforeEach(() => {
    measure.held = false;
    held.fontScale = 1;
  });

  it("holds the rows back until their columns are measured", () => {
    measure.held = true;
    held.lines = [line(0, 3, null), line(1, 1, "tablespoons", 2), line(2, null, null)];
    draw();

    expect(hidden()).toBe(true);
    layoutAll();

    expect(hidden()).toBe(false);
    expect(widths("ingredient-amount-column")).toEqual(["31", "31", "31"]);
    expect(widths("ingredient-unit-column")).toEqual(["111", "111", "111"]);
  });

  it("keeps the previous widths while it measures new amounts and units", () => {
    held.lines = [line(0, 3, "tablespoons")];
    const view = draw();

    measure.held = true;
    held.lines = [line(0, 1500, "g")];
    view.rerender(lines());

    expect(hidden()).toBe(false);
    expect(widths("ingredient-amount-column")).toEqual(["11"]);
    expect(widths("ingredient-unit-column")).toEqual(["111"]);
    layoutAll();

    expect(widths("ingredient-amount-column")).toEqual(["41"]);
    expect(widths("ingredient-unit-column")).toEqual(["11"]);
  });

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

  it("never narrows the capped unit column below its longest word", () => {
    held.lines = [line(0, 1, "fluid tablespoons")];
    draw();

    const [column] = screen.getAllByTestId("ingredient-unit-column");

    expect(column!.className).toContain("max-w-[35%]");
    // "tablespoons" is 110 points, with a spare one.
    expect(column!.getAttribute("data-min-width")).toBe("111");
  });

  it("stacks at accessibility sizes with no cap, each unit word whole", () => {
    held.fontScale = 2;
    held.lines = [line(0, 2, "fluid tablespoons")];
    draw();

    expect(screen.queryByTestId("ingredient-unit-column")).toBeNull();
    for (const word of ["fluid", "tablespoons"]) {
      const text = screen.getByText(word, { selector: "[data-fit]" });

      // One line each, shrunk to fit rather than broken.
      expect(text.getAttribute("data-fit")).toBe("1");
      expect(text.className).not.toContain("max-w-[35%]");
    }
  });
});
