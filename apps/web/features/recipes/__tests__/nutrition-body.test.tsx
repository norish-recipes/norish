import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import {
  NutritionBody,
  ReadonlyNutritionCard,
} from "@/features/recipes/components/read-only/readonly-nutrition";
import { labelMargins } from "@/features/recipes/components/read-only/split-bar";

import { nutritionValues } from "@norish/shared-react/recipes";

vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) =>
    values?.shares
      ? `${namespace}.${key}: ${values.shares}`
      : values?.percent !== undefined
        ? `${values.percent}% of ${values.amount}`
        : `${namespace}.${key}`,
  useFormatter: () => ({
    list: (items: string[]) => items.join(", "),
    number: (value: number) => String(value),
  }),
}));

/** Each bar segment's flex grow, which is its share of the calories in whole percent. */
function segments(container: HTMLElement): Record<string, number> {
  return Object.fromEntries(
    Array.from(container.querySelectorAll<HTMLElement>("[data-testid^='nutrition-bar-']")).map(
      (segment) => [
        segment.dataset.testid!.replace("nutrition-bar-", ""),
        Number.parseFloat(segment.style.flex),
      ]
    )
  );
}

const openDetails = () => fireEvent.click(screen.getByTestId("nutrition-details-toggle"));

/**
 * The bar is calorie contribution and the large figure is the recipe's own
 * stored calories: the two are allowed to disagree, and a figure computed
 * from macros is never printed as the recipe's.
 */
describe("Nutrition bar", () => {
  it("sizes the segments by calorie contribution, not by grams, protein first", () => {
    const { container } = render(
      <NutritionBody portions={1} recipe={{ calories: 400, fat: 10, carbs: 10, protein: 10 }} />
    );

    // 90, 40 and 40 kcal of 170.
    expect(segments(container)).toEqual({ protein: 24, carbs: 23, fat: 53 });
    expect(
      Array.from(container.querySelectorAll("[data-testid^='nutrition-bar-']")).map((segment) =>
        segment.getAttribute("data-testid")
      )
    ).toEqual(["nutrition-bar-protein", "nutrition-bar-carbs", "nutrition-bar-fat"]);
  });

  it("names each share for a screen reader", () => {
    render(
      <NutritionBody portions={1} recipe={{ calories: 238, fat: 14, carbs: 7, protein: 21 }} />
    );

    expect(screen.getByRole("img")).toHaveAccessibleName(
      "recipes.nutrition.barLabel: recipes.nutrition.protein 35%, recipes.nutrition.carbs 12%, recipes.nutrition.fat 53%"
    );
  });

  it("shows the stored calories, not a computed figure", () => {
    render(
      <NutritionBody portions={1} recipe={{ calories: 400, fat: 10, carbs: 10, protein: 10 }} />
    );

    // The macros account for 170 kcal; the recipe stores 400 and that wins.
    expect(screen.getByText("400")).toBeInTheDocument();
    expect(screen.queryByText("170")).not.toBeInTheDocument();
  });

  it("shows no calorie figure for a recipe with macros and no stored calories", () => {
    const { container } = render(
      <NutritionBody portions={1} recipe={{ calories: null, fat: 10, carbs: 10, protein: 10 }} />
    );

    expect(Object.keys(segments(container))).toHaveLength(3);
    expect(screen.queryByText("kcal")).not.toBeInTheDocument();
  });

  it("marks the calories with an asterisk for a total that left lines out, and only then", () => {
    const recipe = { calories: 400, fat: 10, carbs: 10, protein: 10 };
    const { rerender } = render(<NutritionBody marked portions={1} recipe={recipe} />);

    expect(screen.getByTestId("nutrition-calories-mark")).toHaveTextContent("*");

    rerender(
      <NutritionBody
        marked
        portions={1}
        recipe={{ ...recipe, fat: null, carbs: null, protein: null }}
      />
    );
    expect(screen.getByTestId("nutrition-calories-mark")).toHaveTextContent("*");

    rerender(<NutritionBody portions={1} recipe={recipe} />);
    expect(screen.queryByTestId("nutrition-calories-mark")).not.toBeInTheDocument();
  });

  it("draws no bar for a recipe with calories and no macros", () => {
    const { container } = render(
      <NutritionBody
        portions={1}
        recipe={{ calories: 400, fat: null, carbs: null, protein: null }}
      />
    );

    expect(segments(container)).toEqual({});
    expect(screen.getByText("400")).toBeInTheDocument();
  });

  it("draws only the segments the recipe stores", () => {
    const { container } = render(
      <NutritionBody portions={1} recipe={{ calories: 400, fat: 10, carbs: null, protein: 10 }} />
    );

    expect(Object.keys(segments(container))).toEqual(["protein", "fat"]);
    expect(screen.queryByText("recipes.nutrition.carbs")).not.toBeInTheDocument();
  });

  it("scales the grams with the portion control and leaves the split alone", () => {
    const recipe = { calories: 400, fat: 10, carbs: 10, protein: 10 };
    const single = render(<NutritionBody portions={1} recipe={recipe} />);
    const before = segments(single.container);

    single.unmount();

    const doubled = render(<NutritionBody portions={2} recipe={recipe} />);

    expect(segments(doubled.container)).toEqual(before);
    // Two portions: 20g of each macro, 800 kcal.
    expect(screen.getAllByText("20")).toHaveLength(3);
    expect(screen.getByText("800")).toBeInTheDocument();
  });

  it("renders nothing for a recipe with neither macros nor calories", () => {
    const { container } = render(
      <NutritionBody
        portions={1}
        recipe={{ calories: null, fat: null, carbs: null, protein: null }}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("draws what the page gives it beside the calories and at the end of the details", () => {
    render(
      <NutritionBody
        badge={<span data-testid="badge" />}
        details={<p data-testid="notes" />}
        portions={1}
        recipe={{ calories: 400, fat: 10, carbs: 10, protein: 10 }}
      />
    );

    expect(screen.getByTestId("badge")).toBeInTheDocument();
    expect(screen.queryByTestId("notes")).not.toBeInTheDocument();
    openDetails();
    expect(screen.getByTestId("notes")).toBeInTheDocument();
  });
});

describe("Nutrition details", () => {
  const recipe = {
    calories: 450,
    fat: 10,
    carbs: 20,
    protein: 10,
    nutritionExtras: { saturatedFat: 3, sugars: 10, fiber: 10, sodium: 480 },
  };

  it("keeps the bar to protein, carbs and fat", () => {
    const { container } = render(<NutritionBody portions={1} recipe={recipe} />);

    // 40, 80 and 90 kcal of 210.
    expect(segments(container)).toEqual({ protein: 19, carbs: 38, fat: 43 });
  });

  it("keeps everything but the calories and the bar behind Details until it is opened", () => {
    render(<NutritionBody portions={1} recipe={recipe} />);
    const toggle = screen.getByTestId("nutrition-details-toggle");

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveTextContent("recipes.nutrition.details");
    expect(screen.queryByTestId("nutrition-sodium")).not.toBeInTheDocument();
    expect(screen.queryByTestId("nutrition-intake-note")).not.toBeInTheDocument();

    openDetails();

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("nutrition-fiber")).toHaveTextContent("10g");
    expect(screen.getByTestId("nutrition-sodium")).toHaveTextContent("480mg");
  });

  it("lists saturates under fat and sugars under carbs", () => {
    render(<NutritionBody portions={1} recipe={recipe} />);
    openDetails();

    expect(screen.getByTestId("nutrition-saturatedFat")).toHaveTextContent(
      "recipes.nutrition.saturatedFat3g"
    );
    expect(screen.getByTestId("nutrition-sugars")).toHaveTextContent("10g");
  });

  it("stars a nutrient that not every counted line's food knew, and says why", () => {
    render(
      <NutritionBody
        portions={1}
        recipe={{ ...recipe, extrasCoverage: { sugars: 0.6, saturatedFat: 1 } }}
      />
    );
    openDetails();

    expect(screen.getByTestId("nutrition-sugars")).toHaveTextContent("10*g");
    expect(screen.getByTestId("nutrition-saturatedFat")).not.toHaveTextContent("*");
    expect(screen.getByTestId("nutrition-star-note")).toHaveTextContent(
      "recipes.nutrition.starredMayBeHigher"
    );
  });

  it("leaves the explanation to the card when lines were left out", () => {
    render(
      <NutritionBody marked portions={1} recipe={{ ...recipe, extrasCoverage: { sugars: 0.6 } }} />
    );
    openDetails();

    expect(screen.getByTestId("nutrition-sugars")).toHaveTextContent("*");
    expect(screen.queryByTestId("nutrition-star-note")).not.toBeInTheDocument();
  });

  it("hides a partial value that rounds to nothing, and keeps a real zero", () => {
    render(
      <NutritionBody
        portions={1}
        recipe={{
          ...recipe,
          nutritionExtras: { saturatedFat: 0.01, sugars: 0, sodium: 0.2 },
          extrasCoverage: { saturatedFat: 0.3, sodium: 0.3 },
        }}
      />
    );
    openDetails();

    expect(screen.queryByTestId("nutrition-saturatedFat")).not.toBeInTheDocument();
    expect(screen.queryByTestId("nutrition-sodium")).not.toBeInTheDocument();
    expect(screen.queryByTestId("nutrition-star-note")).not.toBeInTheDocument();
    // A value every line knew is a real zero.
    expect(screen.getByTestId("nutrition-sugars")).toHaveTextContent("0g");
  });

  it("shows each value's share of an adult's reference intake, and says what it is", () => {
    render(<NutritionBody portions={1} recipe={recipe} />);
    openDetails();

    expect(screen.getByTestId("nutrition-calories-percent")).toHaveTextContent("23%");
    expect(screen.getByTestId("nutrition-fat-percent")).toHaveTextContent("14%");
    expect(screen.getByTestId("nutrition-carbs-percent")).toHaveTextContent("8%");
    expect(screen.getByTestId("nutrition-protein-percent")).toHaveTextContent("20%");
    expect(screen.getByTestId("nutrition-saturatedFat-percent")).toHaveTextContent("15%");
    expect(screen.getByTestId("nutrition-sugars-percent")).toHaveTextContent("11%");
    expect(screen.getByTestId("nutrition-fiber-percent")).toHaveTextContent("40%");
    expect(screen.getByTestId("nutrition-sodium-percent")).toHaveTextContent("20%");
    expect(screen.getByTestId("nutrition-intake-note")).toHaveTextContent(
      "recipes.nutrition.referenceIntake"
    );
  });

  it("scales the shares with the portion control", () => {
    render(<NutritionBody portions={2} recipe={recipe} />);
    openDetails();

    expect(screen.getByTestId("nutrition-calories-percent")).toHaveTextContent("45%");
    expect(screen.getByTestId("nutrition-protein-percent")).toHaveTextContent("40%");
  });

  it("gives calories without macros their share too", () => {
    render(
      <NutritionBody
        portions={1}
        recipe={{ calories: 400, fat: null, carbs: null, protein: null }}
      />
    );
    openDetails();

    expect(screen.getByTestId("nutrition-calories-percent")).toHaveTextContent("20%");
    expect(screen.getByTestId("nutrition-intake-note")).toBeInTheDocument();
  });

  it("lists no sub-rows for a recipe that knows none of them", () => {
    render(
      <NutritionBody portions={1} recipe={{ calories: 400, fat: 10, carbs: 10, protein: 10 }} />
    );
    openDetails();

    expect(screen.queryByTestId("nutrition-sugars")).not.toBeInTheDocument();
    expect(screen.queryByTestId("nutrition-fiber")).not.toBeInTheDocument();
  });
});

describe("Nutrition with nothing to show", () => {
  const zeroes = { calories: null, fat: 0, carbs: 0, protein: 0 };

  it("draws no section for zero macros and no calories", () => {
    expect(nutritionValues(zeroes, 1).hasData).toBe(false);

    const { container } = render(<ReadonlyNutritionCard recipe={zeroes} />);

    expect(container).toBeEmptyDOMElement();
  });

  it("draws no segment for a 0 g macro, and still lists it", () => {
    const { container } = render(
      <NutritionBody portions={1} recipe={{ calories: 400, fat: 0, carbs: 10, protein: 10 }} />
    );

    expect(Object.keys(segments(container))).toEqual(["protein", "carbs"]);
    expect(screen.getByText("recipes.nutrition.fat")).toBeInTheDocument();
  });

  it("sizes a segment by its share alone, with no label to widen it", () => {
    const { container } = render(
      <NutritionBody portions={1} recipe={{ calories: 400, fat: 10, carbs: 1, protein: 10 }} />
    );
    const carbs = container.querySelector<HTMLElement>("[data-testid='nutrition-bar-carbs']")!;

    expect(carbs).toBeEmptyDOMElement();
    expect(carbs.style.flex).toBe("3 1 0%");
    expect(screen.getByText("recipes.nutrition.carbs")).toBeVisible();
    expect(screen.getByText("recipes.nutrition.carbs").parentElement).toHaveTextContent(
      "recipes.nutrition.carbs1 g"
    );
  });

  it("keeps a 1% share's label and value readable, with nothing to clip them", () => {
    render(
      <NutritionBody portions={1} recipe={{ calories: 400, fat: 40, carbs: 1, protein: 40 }} />
    );

    const name = screen.getByText("recipes.nutrition.carbs");

    expect(name.parentElement).toHaveTextContent("recipes.nutrition.carbs1 g");
    for (let node: HTMLElement | null = name; node; node = node.parentElement) {
      expect(node).not.toHaveClass("truncate");
      expect(node).not.toHaveClass("overflow-hidden");
    }
  });
});

describe("nutrition label placement", () => {
  it("starts each label under its own segment when there is room", () => {
    expect(labelMargins([0, 100, 200], [60, 60, 60], 10, 300)).toEqual([0, 30, 30]);
  });

  it("pushes a label only as far as its neighbour needs, and back inside the bar", () => {
    expect(labelMargins([0, 100, 104], [60, 60, 60], 10, 300)).toEqual([0, 30, 0]);
    expect(labelMargins([0, 200, 290], [60, 60, 60], 10, 300)).toEqual([0, 100, 0]);
  });

  it("leaves labels that cannot share a line to wrap", () => {
    expect(labelMargins([0, 100, 200], [110, 110, 110], 10, 300)).toBeNull();
  });
});
