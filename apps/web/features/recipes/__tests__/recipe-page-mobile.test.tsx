import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import RecipePageMobile from "@/features/recipes/components/page/recipe-page-mobile";

import type { SectionOrder } from "@norish/shared/contracts/zod/device-preferences";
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
  recipeIngredients: { systemUsed: "metric" | "us" }[];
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
  recipeIngredients: [{ systemUsed: "metric" }, { systemUsed: "us" }],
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
  sectionOrder: undefined as SectionOrder | undefined,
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

vi.mock("@/features/recipes/components/read-only/author-chip", () => ({
  default: () => <div data-testid="author-chip" />,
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
    () => ({
      hiddenItems: mocks.hidden,
      ...(mocks.sectionOrder && { sectionOrder: mocks.sectionOrder }),
    }),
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

vi.mock("@heroui/react", () => ({
  Button: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
  Card: Object.assign(
    ({ children }: { children: React.ReactNode }) => (
      <div data-testid="section-card">{children}</div>
    ),
    {
      Header: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
      Content: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    }
  ),
  Chip: Object.assign(({ children }: { children: React.ReactNode }) => <span>{children}</span>, {
    Label: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  }),
  Label: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
  Separator: () => <hr />,
  Skeleton: () => <span data-testid="skeleton" />,
  Spinner: () => <span data-testid="spinner" />,
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

beforeEach(() => {
  mocks.recipe = baseRecipe();
  mocks.busyKinds = new Set();
  mocks.hidden = [];
  mocks.sectionOrder = undefined;
  mocks.currentServings = 2;
});

const CARD_TITLES = {
  ingredients: "recipes.detail.ingredients",
  steps: "recipes.detail.steps",
  notes: "recipes.detail.notes",
  nutrition: "recipes.nutrition.title",
  source: "recipes.detail.source",
  cookbooks: "recipes.cookbooks.cardTitle",
  rating: "recipes.detail.ratingPrompt",
} as const;

/** Every card that rendered, in the order it appears in the DOM. */
function cardTitlesInOrder(): string[] {
  const found = Object.values(CARD_TITLES)
    .map((title) => screen.queryByText(title))
    .filter((element): element is HTMLElement => element !== null);
  const provenance =
    screen.queryByRole("heading", { name: /Italia/ }) ??
    screen.queryByText("recipes.provenance.title");

  const all = provenance ? [...found, provenance] : found;

  return all
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map((element) => element.textContent ?? "");
}

function cardCount(): number {
  return screen.queryAllByTestId("section-card").length;
}

/**
 * The phone page is a header followed by one card per section, in cooking
 * order. A section with nothing stored and nothing running draws no card, so
 * absence renders as a slimmer page rather than as an empty box.
 */
describe("RecipePageMobile card body", () => {
  it("orders the cards by the default Section Order", () => {
    renderPage();

    expect(cardTitlesInOrder()).toEqual([
      CARD_TITLES.ingredients,
      CARD_TITLES.steps,
      CARD_TITLES.notes,
      CARD_TITLES.rating,
      CARD_TITLES.cookbooks,
      CARD_TITLES.nutrition,
      "🇮🇹Italia",
      CARD_TITLES.source,
    ]);
  });

  it("says nothing about cookbooks for a recipe that is in none", () => {
    // The card states a fact. A recipe in no cookbook has no fact to state,
    // and filing is in the quick actions whether or not it is in one already.
    recipeCookbooks.current = [];

    renderPage();

    expect(cardTitlesInOrder()).not.toContain(CARD_TITLES.cookbooks);

    recipeCookbooks.current = [{ id: "cookbook-1", title: "Weeknights" }];
  });

  it("draws no rules between the sections", () => {
    renderPage();

    expect(screen.queryAllByRole("separator")).toHaveLength(0);
  });

  it("renders the rating outside the steps card", () => {
    renderPage();

    const stepsCard = screen.getByText(CARD_TITLES.steps).closest("[data-testid='section-card']");

    expect(stepsCard).not.toBeNull();
    expect(stepsCard).not.toContainElement(screen.getByTestId("star-rating"));
  });

  it("keeps ingredients and steps for a recipe that stores nothing else", () => {
    mocks.recipe = bareRecipe();

    renderPage();

    expect(cardTitlesInOrder()).toEqual([
      CARD_TITLES.ingredients,
      CARD_TITLES.steps,
      CARD_TITLES.rating,
      CARD_TITLES.cookbooks,
    ]);
    // Four cards: the three with something in them, plus the cookbooks card,
    // which is here because this recipe is in a cookbook.
    expect(cardCount()).toBe(4);
  });

  it("renders a section with a run in flight as working", () => {
    mocks.recipe = bareRecipe();
    mocks.busyKinds = new Set(["recipe-provenance"]);

    renderPage();

    expect(screen.getByText("recipes.provenance.title")).toBeInTheDocument();
    expect(screen.getAllByTestId("skeleton").length).toBeGreaterThan(0);
  });

  it("keeps provenance after the cooking, not before the ingredients", () => {
    renderPage();

    const ingredients = screen.getByText(CARD_TITLES.ingredients);
    const provenance = screen.getByRole("heading", { name: /Italia/ });

    expect(
      ingredients.compareDocumentPosition(provenance) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("floats the cook control outside every card", () => {
    renderPage();

    const cook = screen.getByTestId("cooking-mode");

    expect(cook.dataset.floating).toBe("true");
    expect(cook.closest("[data-testid='section-card']")).toBeNull();
  });

  it("gives the ingredients card a servings row", () => {
    renderPage();

    const ingredientsCard = screen
      .getByText(CARD_TITLES.ingredients)
      .closest("[data-testid='section-card']");

    expect(ingredientsCard).toContainElement(screen.getByTestId("servings-control"));
  });
});

describe("RecipePageMobile Section Order", () => {
  it("follows a saved order", () => {
    mocks.sectionOrder = {
      list: [
        "nutrition",
        "steps",
        "ingredients",
        "notes",
        "rating",
        "cookbooks",
        "provenance",
        "source",
      ],
      left: [],
      right: [],
    };

    renderPage();

    expect(cardTitlesInOrder().slice(0, 3)).toEqual([
      CARD_TITLES.nutrition,
      CARD_TITLES.steps,
      CARD_TITLES.ingredients,
    ]);
  });

  it("draws no card for steps a recipe does not have", () => {
    mocks.recipe = { ...baseRecipe(), steps: [] };

    renderPage();

    expect(screen.queryByText(CARD_TITLES.steps)).not.toBeInTheDocument();
    expect(screen.queryByTestId("steps-list")).not.toBeInTheDocument();
  });

  it("draws no card for ingredients a recipe does not have", () => {
    mocks.recipe = { ...baseRecipe(), recipeIngredients: [] };

    renderPage();

    expect(screen.queryByText(CARD_TITLES.ingredients)).not.toBeInTheDocument();
  });

  it("drops a section the reader hid, wherever it sits in their order", () => {
    mocks.sectionOrder = {
      list: [
        "notes",
        "steps",
        "ingredients",
        "rating",
        "cookbooks",
        "nutrition",
        "provenance",
        "source",
      ],
      left: [],
      right: [],
    };
    mocks.hidden = ["steps"];

    renderPage();

    expect(cardTitlesInOrder().slice(0, 2)).toEqual([CARD_TITLES.notes, CARD_TITLES.ingredients]);
    expect(screen.queryByText(CARD_TITLES.steps)).not.toBeInTheDocument();
  });
});

describe("RecipePageMobile hidden items", () => {
  it("shows the rating card to a reader who has hidden nothing", () => {
    renderPage();

    expect(screen.getByText(CARD_TITLES.rating)).toBeInTheDocument();
  });

  it("drops the rating card for a reader who has hidden ratings", () => {
    mocks.hidden = ["rating"];

    renderPage();

    expect(screen.queryByText(CARD_TITLES.rating)).not.toBeInTheDocument();
  });

  it("ignores a stored name it does not recognise", () => {
    mocks.hidden = ["something-newer"];

    renderPage();

    expect(cardTitlesInOrder()).toHaveLength(8);
  });

  it("drops the provenance card but keeps the origin flag beside the title", () => {
    mocks.hidden = ["provenance"];

    renderPage();

    expect(screen.queryByRole("heading", { name: /Italia/ })).not.toBeInTheDocument();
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
    expect(screen.queryByText(CARD_TITLES.nutrition)).not.toBeInTheDocument();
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

    expect(screen.queryByText(CARD_TITLES.notes)).not.toBeInTheDocument();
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
