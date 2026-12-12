// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { FullRecipeDTO } from "@norish/shared/contracts";

type Props = { children?: ReactNode; testID?: string };
const host = ({ children, testID }: Props) => <span data-testid={testID}>{children}</span>;

vi.mock("react-native", () => ({ View: host, Text: host }));
vi.mock("@/components/animated-number", () => ({
  AnimatedNumber: ({ value }: { value: string }) => <span>{value}</span>,
}));
vi.mock("@/components/household-mark", () => ({ SharedFromMark: () => null }));
vi.mock("@/components/icon", () => ({ Ionicons: () => null }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => String }));
vi.mock("@/hooks/use-token-color", () => ({ useTokenColor: () => "red" }));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    formatMessage: ({ id }: { id: string }) => id,
    formatList: (items: string[]) => items.join(", "),
  }),
}));
vi.mock("@norish/shared-react/reader", () => ({
  useActiveAllergies: () => ({ allergies: held.allergies }),
  useHiddenItemVisibility: () => ({ showNutrition: true }),
  useRights: () => ({ of: () => ({ sharedFrom: null }) }),
}));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  usePageServings: () => 2,
  useWorkedOutNutrition: () => ({ nutrition: null }),
}));
vi.mock("../components/clamped-text", () => ({ ClampedText: () => null }));

const held = vi.hoisted(() => ({ allergies: [] as string[] }));
const { RecipeHeader } = await import("../components/recipe-header");

const recipe = (times: Partial<FullRecipeDTO>) =>
  ({
    name: "Soup",
    description: null,
    categories: [],
    tags: [],
    servings: null,
    calories: null,
    prepMinutes: null,
    cookMinutes: null,
    totalMinutes: null,
    ...times,
  }) as unknown as FullRecipeDTO;

describe("RecipeHeader", () => {
  it("warns of the reader's allergies and leaves categories and tags to Info", () => {
    held.allergies = ["peanuts"];
    render(
      <RecipeHeader
        recipe={recipe({
          categories: ["Dinner"],
          tags: [{ name: "Peanuts" }, { name: "quick" }],
        } as Partial<FullRecipeDTO>)}
      />
    );
    held.allergies = [];

    expect(screen.getByTestId("recipe-allergies").textContent).toBe("Peanuts");
    expect(document.body.textContent).not.toMatch(/Dinner|quick/);
  });

  it("splits prep and cook into the time bar under the total", () => {
    render(<RecipeHeader recipe={recipe({ prepMinutes: 10, cookMinutes: 20 })} />);

    expect(screen.getByTestId("recipe-glance")).toBeTruthy();
    expect(screen.getByTestId("recipe-times-prep")).toBeTruthy();
    expect(screen.getByTestId("recipe-times-cook")).toBeTruthy();
  });

  it("draws no bar for a lone total", () => {
    render(<RecipeHeader recipe={recipe({ totalMinutes: 30 })} />);

    expect(screen.getByTestId("recipe-glance")).toBeTruthy();
    expect(screen.queryByTestId("recipe-times")).toBeNull();
  });

  it("draws no Glance Bar when there is no time, servings or calories", () => {
    render(<RecipeHeader recipe={recipe({})} />);

    expect(screen.queryByTestId("recipe-glance")).toBeNull();
    expect(screen.queryByTestId("recipe-times")).toBeNull();
  });

  it("puts the origin's flag before the name", () => {
    render(<RecipeHeader recipe={recipe({ originCountry: "IT" })} />);

    expect(screen.getByTestId("recipe-name").textContent).toBe("\u{1F1EE}\u{1F1F9} Soup");
  });
});
