import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import RecipeHeader from "@/features/recipes/components/read-only/recipe-header";

vi.mock("@/components/recipes/origin-flag", () => ({
  default: () => <span data-testid="origin-flag" />,
}));
vi.mock("@/components/shared/smart-markdown-renderer", () => ({
  default: ({ text }: { text: string }) => <p>{text}</p>,
}));
vi.mock("next-intl", () => ({
  useFormatter: () => ({ list: (items: string[]) => items.join(", ") }),
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

type HeaderRecipe = Parameters<typeof RecipeHeader>[0]["recipe"];

const baseRecipe = (): HeaderRecipe => ({
  name: "Cacio e Pepe",
  description: "A Roman classic.",
  categories: ["Dinner"],
  tags: [],
  totalMinutes: 45,
  servings: 2,
  calories: 520,
  originCountry: "IT",
});

const TOTAL_TIME = "recipes.glanceBar.totalTime";
const SERVINGS = "recipes.glanceBar.servings";
const CALORIES = "recipes.nutrition.calories";

function glanceLabels(): string[] {
  return [TOTAL_TIME, SERVINGS, CALORIES].filter((label) => screen.queryByText(label) !== null);
}

/**
 * The Glance Bar restates facts the sections below own and holds none of its
 * own: an entry the recipe does not store is absent, a Hidden Item takes its
 * entry with it, and a recipe storing none of the three has no bar at all.
 */
describe("Glance Bar", () => {
  it("shows total time, servings and calories", () => {
    render(<RecipeHeader kind="phone" recipe={baseRecipe()} />);

    expect(glanceLabels()).toEqual([TOTAL_TIME, SERVINGS, CALORIES]);
    expect(screen.getByText("45m")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("520")).toBeInTheDocument();
  });

  it("omits the total time a recipe does not store", () => {
    render(<RecipeHeader kind="phone" recipe={{ ...baseRecipe(), totalMinutes: null }} />);

    expect(glanceLabels()).toEqual([SERVINGS, CALORIES]);
  });

  it("omits the calories a recipe does not store", () => {
    render(<RecipeHeader kind="phone" recipe={{ ...baseRecipe(), calories: null }} />);

    expect(glanceLabels()).toEqual([TOTAL_TIME, SERVINGS]);
  });

  it("drops the calories entry for a reader who has hidden Nutrition Information", () => {
    render(<RecipeHeader kind="phone" recipe={baseRecipe()} showCalories={false} />);

    expect(glanceLabels()).toEqual([TOTAL_TIME, SERVINGS]);
  });

  it("keeps a single default serving, because servings is always stored", () => {
    render(
      <RecipeHeader
        kind="phone"
        recipe={{ ...baseRecipe(), servings: 1, totalMinutes: null, calories: null }}
      />
    );

    expect(glanceLabels()).toEqual([SERVINGS]);
  });

  it("renders no bar at all when the recipe stores none of the three", () => {
    render(
      <RecipeHeader
        kind="phone"
        recipe={{ ...baseRecipe(), totalMinutes: null, servings: null, calories: null }}
      />
    );

    expect(glanceLabels()).toEqual([]);
  });
});

describe("RecipeHeader", () => {
  it("clamps the description on the phone and shows it whole on the desktop", () => {
    const { unmount } = render(<RecipeHeader kind="phone" recipe={baseRecipe()} />);

    expect(screen.getByText("A Roman classic.").closest(".line-clamp-4")).not.toBeNull();
    unmount();

    render(<RecipeHeader kind="desktop" recipe={baseRecipe()} />);
    expect(screen.getByText("A Roman classic.").closest(".line-clamp-4")).toBeNull();
  });

  it("reads title, description, glance bar, then the filing line", () => {
    render(
      <RecipeHeader
        kind="phone"
        allergies={["Nuts"]}
        allergySet={new Set(["nuts"])}
        recipe={{ ...baseRecipe(), tags: [{ name: "Quick" }, { name: "Nuts" }] }}
      />
    );

    const order = [
      screen.getByRole("heading", { name: /Cacio e Pepe/ }),
      screen.getByText("A Roman classic."),
      screen.getByText(TOTAL_TIME),
      screen.getByText(/Quick/),
    ];

    for (let i = 0; i < order.length - 1; i++) {
      expect(
        order[i]!.compareDocumentPosition(order[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
    }
  });

  it("files categories and tags on one quiet line rather than a wall of chips", () => {
    render(
      <RecipeHeader
        kind="phone"
        recipe={{ ...baseRecipe(), tags: [{ name: "Quick" }, { name: "Weeknight" }] }}
      />
    );

    expect(screen.getByText("recipes.form.category.dinner, Quick, Weeknight")).toBeInTheDocument();
  });

  it("names a Category once when a tag repeats it, whatever language labels the Category", () => {
    render(
      <RecipeHeader
        kind="phone"
        recipe={{ ...baseRecipe(), tags: [{ name: "dinner" }, { name: "Quick" }] }}
      />
    );

    expect(screen.getByText("recipes.form.category.dinner, Quick")).toBeInTheDocument();
  });

  it("keeps allergen tags at the front of that line, and marked", () => {
    render(
      <RecipeHeader
        kind="phone"
        allergies={["Nuts"]}
        allergySet={new Set(["nuts"])}
        recipe={{ ...baseRecipe(), tags: [{ name: "Quick" }, { name: "Nuts" }] }}
      />
    );

    const line = screen.getByText(/Quick/).textContent ?? "";

    // A warning that reads like the rest of the list is not a warning: it
    // leads the line and it keeps its fill.
    expect(line.indexOf("Nuts")).toBeLessThan(line.indexOf("Quick"));
    expect(screen.getByText("Nuts").className).toContain("bg-warning");
  });

  it("names neither the author nor a source — both belong to the Source card", () => {
    render(<RecipeHeader kind="phone" recipe={baseRecipe()} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText("Nonna")).not.toBeInTheDocument();
  });
});

/** The phone has no separate time card: the header carries prep and cook, as the desktop summary does. */
describe("Times", () => {
  it("labels a lone prep time under the Glance Bar's total", () => {
    render(
      <RecipeHeader
        kind="phone"
        recipe={{ ...baseRecipe(), prepMinutes: 15, cookMinutes: null, totalMinutes: null }}
      />
    );

    expect(screen.getAllByText("15m")).toHaveLength(2);
    expect(screen.getByRole("img")).toHaveAttribute("aria-label", "recipes.cookingTime.prep 15m");
  });

  it("shows the total once, in the Glance Bar", () => {
    render(
      <RecipeHeader
        kind="phone"
        recipe={{ ...baseRecipe(), prepMinutes: 15, cookMinutes: 30, totalMinutes: 45 }}
      />
    );

    expect(screen.getByRole("img")).toHaveAttribute(
      "aria-label",
      "recipes.cookingTime.prep 15m, recipes.cookingTime.cook 30m"
    );
    expect(screen.getAllByText(/45m/)).toHaveLength(1);
    expect(screen.queryByText(/recipes\.detail\.total/)).not.toBeInTheDocument();
  });

  it("draws no time line for a recipe that stores only a total", () => {
    render(<RecipeHeader kind="phone" recipe={baseRecipe()} />);

    expect(screen.getAllByText(/45m/)).toHaveLength(1);
    expect(screen.queryByText(/recipes\.detail\.(prep|cook|total)/)).not.toBeInTheDocument();
  });
});

describe("RecipeHeader times", () => {
  const timed = (times: Record<string, number | null>) =>
    render(
      <RecipeHeader kind="phone" recipe={{ ...baseRecipe(), totalMinutes: null, ...times }} />
    );

  it("sums prep and cook into the Glance Bar total when none is stored", () => {
    timed({ prepMinutes: 10, cookMinutes: 20 });

    expect(screen.getAllByText("30m")).toHaveLength(1);
    expect(screen.getByText(TOTAL_TIME)).toBeInTheDocument();
    expect(screen.queryByText(/recipes\.detail\.total/)).not.toBeInTheDocument();
  });

  it("names the Other Time a larger total leaves", () => {
    timed({ prepMinutes: 10, cookMinutes: 20, totalMinutes: 60 });

    expect(screen.getByText("1:00h")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAccessibleName(/recipes\.cookingTime\.other 30m/);
  });

  it("shows a lone total once and draws no time line", () => {
    timed({ totalMinutes: 45 });

    expect(screen.getAllByText("45m")).toHaveLength(1);
    expect(screen.queryByText(/recipes\.(detail|cookingTime)\.(prep|cook|other)/)).toBeNull();
  });
});
