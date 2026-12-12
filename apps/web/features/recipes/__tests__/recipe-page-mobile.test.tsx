import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import RecipePageMobile from "@/features/recipes/components/page/recipe-page-mobile";

import type { RecipeEnrichmentKind } from "@norish/shared/lib/recipe-enrichment";

import { onRecipePage } from "./recipe-page";

type MockRecipe = {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  url: string | null;
  categories: string[];
  tags: { name: string }[];
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  notes: string | null;
  servings: number | null;
  systemUsed: "metric" | "us";
  recipeIngredients: { ingredientName: string; ingredientId: null; systemUsed: "metric" | "us" }[];
  steps: { step: string }[];
  calories: number | null;
  fat: string | null;
  carbs: string | null;
  protein: string | null;
  originCountry: string | null;
  originRegion: string | null;
  provenanceNote: string | null;
  cuisines: { id: string; name: string; version: number }[];
  author?: undefined;
};

const baseRecipe = (): MockRecipe => ({
  id: "recipe-1",
  userId: "owner-1",
  name: "Cacio e Pepe",
  description: null,
  url: "https://example.test/cacio-e-pepe",
  categories: [],
  tags: [],
  prepMinutes: 10,
  cookMinutes: 20,
  totalMinutes: 30,
  notes: "Serve immediately.",
  servings: 2,
  systemUsed: "metric",
  recipeIngredients: [
    { ingredientName: "pecorino", ingredientId: null, systemUsed: "metric" },
    { ingredientName: "pecorino", ingredientId: null, systemUsed: "us" },
  ],
  steps: [{ step: "Boil." }],
  calories: 520,
  fat: "18",
  carbs: "60",
  protein: "20",
  originCountry: "IT",
  originRegion: "Lazio",
  provenanceNote: "Una classica ricetta romana.",
  cuisines: [],
});

/** A recipe with nothing optional stored: no times, calories, notes or source. */
const bareRecipe = (): MockRecipe => ({
  ...baseRecipe(),
  url: null,
  prepMinutes: null,
  cookMinutes: null,
  totalMinutes: null,
  notes: null,
  calories: null,
  fat: null,
  carbs: null,
  protein: null,
  originCountry: null,
  originRegion: null,
  provenanceNote: null,
});

const mocks = vi.hoisted(() => ({
  recipe: {} as Record<string, unknown>,
  /** The enrichment kinds with a run in flight. */
  busyKinds: new Set<RecipeEnrichmentKind>(),
  hidden: [] as string[],
  currentServings: 2,
}));

// The worked-out total reads the server; these pages are about their layout.
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWorkedOutNutrition: () => ({ nutrition: null, isLoading: false }),
}));

vi.mock("@norish/shared-react/trpc", async () =>
  (await import("@/__tests__/helpers/trpc-fake")).mockTRPC()
);

/** The page showing the test's recipe, filed into its cookbooks, at its servings. */
function renderPage() {
  const recipe = mocks.recipe as MockRecipe;
  const { wrapper, queryClient, page } = onRecipePage(recipe, {
    enrichment: Object.fromEntries([...mocks.busyKinds].map((kind) => [kind, "processing"])),
  });

  queryClient.setQueryData(
    fakeProcedure("cookbooks.forRecipe").queryKey({ recipeId: recipe.id }),
    recipeCookbooks.current
  );
  const rendered = render(<RecipePageMobile libraryType="all" onPrint={() => {}} />, { wrapper });

  act(() => page().setServings(mocks.currentServings));

  return rendered;
}

vi.mock("@/features/recipes/components/page/actions-menu", () => ({
  default: () => <div data-testid="actions-menu" />,
}));
vi.mock("@/features/recipes/components/page/add-to-groceries-button", () => ({
  default: () => <div data-testid="add-to-groceries" />,
}));
vi.mock("@/features/recipes/components/page/cooking-mode/cooking-mode", () => ({
  default: ({ floating }: { floating?: boolean }) => (
    <div data-floating={String(Boolean(floating))} data-testid="cooking-mode" />
  ),
}));
vi.mock("@/features/recipes/components/page/ingredient-list", () => ({
  default: () => <div data-testid="ingredients-list" />,
}));
vi.mock("@/features/recipes/components/page/ingredients-options-menu", () => ({
  default: () => <div data-testid="ingredients-options" />,
}));
vi.mock("@/features/recipes/components/page/servings-control", () => ({
  default: () => <div data-testid="servings-control" />,
}));
vi.mock("@/features/recipes/components/page/steps-list", () => ({
  default: () => <div data-testid="steps-list" />,
}));
vi.mock("@/components/Panel/consumers/mini-cookbooks", () => ({
  default: () => null,
}));

const recipeCookbooks = vi.hoisted(() => ({
  current: [{ id: "cookbook-1", title: "Weeknights" }] as { id: string; title: string }[],
}));

vi.mock("@/features/recipes/components/read-only/nutrition-portion-control", () => ({
  default: () => <div data-testid="nutrition-portion-control" />,
}));
vi.mock("@/features/recipes/components/media/media-carousel", () => ({
  default: () => <div data-testid="media-carousel" />,
  buildMediaItems: () => [],
}));
vi.mock("@/components/shared/smart-markdown-renderer", () => ({
  default: ({ text }: { text: string }) => <div>{text}</div>,
}));
vi.mock("@/features/recipes/components/read-only/readonly-recipe-sections", () => ({
  // The page decides what floats on the media, so the mock renders the
  // overlay slots it was handed.
  ReadonlyRecipeMedia: ({
    topLeftContent,
    topRightContent,
  }: {
    topLeftContent?: React.ReactNode;
    topRightContent?: React.ReactNode;
  }) => (
    <div data-testid="recipe-media">
      {topLeftContent}
      {topRightContent}
    </div>
  ),
  ReadonlyRecipeNotes: () => <div data-testid="recipe-notes" />,
}));
vi.mock("@/components/shared/double-tap-container", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/heart-button", () => ({
  default: () => <div data-testid="heart-button" />,
}));
vi.mock("@norish/ui/star-rating", () => ({
  default: () => <div data-testid="star-rating" />,
}));

vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences(
    () => ({ hiddenItems: mocks.hidden }),
    {
      reader: () => ({ user: { id: "owner-1" } }),
    }
  )
);
// The way back reads the reader's lens and the page they came from, neither
// of which these tests set up — the cards under test are what they are about.
vi.mock("@/hooks/use-back-destination", () => ({
  useBackDestination: () => ({ href: "/", label: "Back to library" }),
}));

vi.mock("@heroui/react", async (importOriginal) => ({
  // The tabs are real: what they draw, and in which order, is under test.
  ...(await importOriginal<typeof import("@heroui/react")>()),
  Card: Object.assign(
    ({ children }: { children: React.ReactNode }) => (
      <div data-testid="section-card">{children}</div>
    ),
    {
      Header: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
      Content: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    }
  ),
  Skeleton: () => <span data-testid="skeleton" />,
  Spinner: () => <span data-testid="spinner" />,
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useFormatter: () => ({ list: (items: string[]) => items.join(", "), number: String }),
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

beforeEach(() => {
  mocks.recipe = baseRecipe();
  mocks.busyKinds = new Set();
  mocks.hidden = [];
  mocks.currentServings = 2;
});

const CARD_TITLES = {
  ingredients: "recipes.detail.ingredients",
  steps: "recipes.detail.steps",
  notes: "recipes.detail.notes",
  nutrition: "recipes.nutrition.title",
} as const;

/** Every card's heading, in the order the page draws it, tabs after one another. */
function cardTitlesInOrder(): string[] {
  return screen
    .queryAllByRole("heading", { level: 2, hidden: true })
    .map((element) => element.textContent ?? "");
}

const card = (title: string) => screen.queryByRole("heading", { name: title, hidden: true });

function cardCount(): number {
  return screen.queryAllByTestId("section-card").length;
}

/**
 * The phone page is a header followed by one card per section, in cooking
 * order. A section with nothing stored and nothing running draws no card, so
 * absence renders as a slimmer page rather than as an empty box.
 */
describe("RecipePageMobile card body", () => {
  it("draws the cards tab by tab, Info's groups in order", () => {
    renderPage();

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "recipes.detail.ingredients",
      "recipes.detail.steps",
      "recipes.detail.info",
    ]);
    expect(cardTitlesInOrder()).toEqual([
      CARD_TITLES.ingredients,
      CARD_TITLES.steps,
      CARD_TITLES.notes,
      CARD_TITLES.nutrition,
    ]);
    // Notes, nutrition, origin and credits; this recipe has nothing to classify.
    expect(screen.getByTestId("recipe-rating")).toBeInTheDocument();
    expect(screen.queryByTestId("classification-card")).not.toBeInTheDocument();
    expect(cardCount()).toBe(6);
  });

  it("says nothing about cookbooks for a recipe that is in none", () => {
    // The row states a fact. A recipe in no cookbook has no fact to state,
    // and filing is in the quick actions whether or not it is in one already.
    recipeCookbooks.current = [];

    renderPage();

    expect(screen.queryByTestId("cookbooks-card")).not.toBeInTheDocument();

    recipeCookbooks.current = [{ id: "cookbook-1", title: "Weeknights" }];
  });

  it("draws no rules between the sections", () => {
    renderPage();

    expect(screen.queryAllByRole("separator")).toHaveLength(0);
  });

  it("draws the rating with the notes, and nothing of it in the header", () => {
    renderPage();

    const rating = screen.getByTestId("recipe-rating");

    expect(rating.closest("header")).toBeNull();
    expect(rating.closest("[data-testid='section-card']")).toContainElement(
      card(CARD_TITLES.notes)
    );
  });

  it("shows only ingredients, steps, cookbooks and rating for a recipe that stores nothing else", () => {
    mocks.recipe = bareRecipe();

    renderPage();

    expect(cardTitlesInOrder()).toEqual([CARD_TITLES.ingredients, CARD_TITLES.steps]);
    expect(screen.getByTestId("recipe-rating")).toBeInTheDocument();
    expect(screen.getByTestId("cookbooks-card")).toBeInTheDocument();
    // Ingredients, steps, the rating's own card and the credits.
    expect(cardCount()).toBe(4);
  });

  it("renders a section with a run in flight as working", () => {
    mocks.recipe = bareRecipe();
    mocks.busyKinds = new Set(["recipe-provenance"]);

    renderPage();

    expect(screen.getByText("recipes.provenance.title")).toBeInTheDocument();
    expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);
  });

  it("floats the cook control outside every card", () => {
    renderPage();

    const cook = screen.getByTestId("cooking-mode");

    expect(cook.dataset.floating).toBe("true");
    expect(cook.closest("[data-testid='section-card']")).toBeNull();
  });

  it("gives the ingredients card a servings row", () => {
    renderPage();

    const ingredientsCard = card(CARD_TITLES.ingredients)?.closest("[data-testid='section-card']");

    expect(ingredientsCard).toContainElement(screen.getByTestId("servings-control"));
  });
});

describe("RecipePageMobile sections", () => {
  it("draws no card for steps a recipe does not have", () => {
    mocks.recipe = { ...baseRecipe(), steps: [] };

    renderPage();

    expect(card(CARD_TITLES.steps)).not.toBeInTheDocument();
    expect(screen.queryByTestId("steps-list")).not.toBeInTheDocument();
  });

  it("draws no card for ingredients a recipe does not have", () => {
    mocks.recipe = { ...baseRecipe(), recipeIngredients: [] };

    renderPage();

    expect(card(CARD_TITLES.ingredients)).not.toBeInTheDocument();
  });

  it("drops what the reader hid, and never ingredients, steps or source", () => {
    mocks.hidden = ["notes", "ingredients", "steps", "source"];

    renderPage();

    expect(card(CARD_TITLES.notes)).not.toBeInTheDocument();
    for (const title of [CARD_TITLES.ingredients, CARD_TITLES.steps]) {
      expect(card(title)).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: /example\.test/ })).toBeInTheDocument();
  });
});

describe("RecipePageMobile hidden items", () => {
  it("shows the rating to a reader who has hidden nothing", () => {
    renderPage();

    expect(screen.getByTestId("star-rating")).toBeInTheDocument();
  });

  it("drops the rating for a reader who has hidden ratings", () => {
    mocks.hidden = ["rating"];

    renderPage();

    expect(screen.queryByTestId("recipe-rating")).not.toBeInTheDocument();
  });

  it("ignores a stored name it does not recognise", () => {
    mocks.hidden = ["something-newer"];

    renderPage();

    expect(cardCount()).toBe(6);
  });

  it("drops the provenance card but keeps the origin flag beside the title", () => {
    mocks.hidden = ["provenance"];

    renderPage();

    expect(screen.queryByTestId("origin-card")).not.toBeInTheDocument();
    // The flag beside the recipe title is chrome, not Recipe Provenance.
    expect(screen.getByText("🇮🇹")).toBeInTheDocument();
  });

  it("keeps a hidden provenance card absent even while a run is in flight", () => {
    mocks.hidden = ["provenance"];
    mocks.busyKinds = new Set(["recipe-provenance"]);

    renderPage();

    expect(screen.queryByText("recipes.provenance.title")).not.toBeInTheDocument();
  });

  it("takes the calories out of the Glance Bar with the nutrition card", () => {
    mocks.hidden = ["nutrition"];

    renderPage();

    // The card and its Glance Bar entry leave together — a bar restating a
    // hidden fact is exactly the bug a restating bar invites.
    expect(card(CARD_TITLES.nutrition)).not.toBeInTheDocument();
    expect(screen.queryByText("recipes.nutrition.calories")).not.toBeInTheDocument();
    expect(screen.queryByText("520")).not.toBeInTheDocument();
    // The rest of the bar is untouched.
    expect(screen.getByText("recipes.glanceBar.totalTime")).toBeInTheDocument();
  });

  it("reads the Glance Bar's servings off the scaled figure, not the stored one", () => {
    mocks.currentServings = 5;

    renderPage();

    // The bar restates what the sections below render, so it cannot disagree
    // with the stepper an inch under it. Read off the bar's own entry, since
    // the stepper is showing the same figure elsewhere on the page.
    const entry = screen.getByText("recipes.glanceBar.servings").parentElement;

    expect(entry?.textContent).toContain("5");
  });

  it("drops the notes card for a reader who has hidden notes", () => {
    mocks.hidden = ["notes"];

    renderPage();

    expect(card(CARD_TITLES.notes)).not.toBeInTheDocument();
    expect(screen.queryByTestId("recipe-notes")).not.toBeInTheDocument();
  });

  it("shows the heart to a reader who has hidden nothing", () => {
    renderPage();

    expect(screen.getByTestId("heart-button")).toBeInTheDocument();
  });

  it("drops the heart for a reader who has hidden favourites", () => {
    mocks.hidden = ["favorites"];

    renderPage();

    expect(screen.queryByTestId("heart-button")).not.toBeInTheDocument();
  });
});
