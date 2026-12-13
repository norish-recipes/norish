import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import {
  RecipeSection,
  usePageRecipeTabs,
} from "@/features/recipes/components/page/recipe-sections";

import type { RecipeEnrichmentKind } from "@norish/shared/lib/recipe-enrichment";

import { onRecipePage } from "./recipe-page";

const mocks = vi.hoisted(() => ({
  hidden: [] as string[],
  cookbooks: [] as { id: string; title: string }[],
}));

vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useWorkedOutNutrition: () => ({ nutrition: null, isLoading: false }),
}));
vi.mock("@norish/shared-react/trpc", async () =>
  (await import("@/__tests__/helpers/trpc-fake")).mockTRPC()
);
vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences(
    () => ({ hiddenItems: mocks.hidden }),
    { reader: () => ({ user: { id: "owner-1" } }) }
  )
);
vi.mock("@/components/Panel/consumers/mini-cookbooks", () => ({ default: () => null }));
vi.mock("@norish/ui/star-rating", () => ({
  default: () => <button type="button">stars</button>,
}));
vi.mock("@/components/shared/smart-markdown-renderer", () => ({
  default: ({ text }: { text: string }) => <p>{text}</p>,
}));
vi.mock("next-intl", () => ({
  useLocale: () => "nl",
  useFormatter: () => ({
    list: (items: string[]) => items.join(", "),
    number: String,
    dateTime: () => "12 Dec 2026",
  }),
  useTranslations: (namespace: string) => (key: string, values?: { count?: number }) =>
    values?.count === undefined ? `${namespace}.${key}` : `${namespace}.${key}:${values.count}`,
}));

const full = {
  id: "recipe-1",
  userId: "owner-1",
  notes: "Serve immediately.",
  categories: ["Dinner"],
  tags: [{ name: "Quick" }, { name: "dinner" }],
  cuisines: [{ id: "c1", name: "Italian", version: 1 }],
  originCountry: "TR",
  originCountryName: "Turkije",
  originRegion: "Lazio",
  provenanceNote: "Una classica ricetta.",
  author: { id: "u1", name: "Nora", image: null, version: 1 },
  createdAt: new Date("2026-12-12"),
  url: "https://www.example.test/recipes/soup",
  calories: 520,
  fat: "18",
  carbs: "60",
  protein: "20",
  recipeIngredients: [],
  steps: [],
};

const bare = {
  ...full,
  notes: null,
  categories: [],
  tags: [],
  cuisines: [],
  originCountry: null,
  originCountryName: null,
  originRegion: null,
  provenanceNote: null,
  author: undefined,
  url: null,
  calories: null,
  fat: null,
  carbs: null,
  protein: null,
};

/** Every Info section the page draws for `recipe`. */
function Info() {
  return usePageRecipeTabs()
    .filter((tab) => tab.key === "info")
    .flatMap((tab) => tab.sections)
    .map((section) => <RecipeSection key={section.name} kind="phone" section={section} />);
}

function renderInfo(
  recipe: { id: string; [field: string]: unknown },
  enrichment: Partial<Record<RecipeEnrichmentKind, string>> = {}
) {
  const { wrapper, queryClient } = onRecipePage(recipe, { enrichment });

  queryClient.setQueryData(
    fakeProcedure("cookbooks.forRecipe").queryKey({ recipeId: recipe.id }),
    mocks.cookbooks
  );

  return {
    ...render(<Info />, { wrapper }),
    change: (fields: object) =>
      act(() => {
        queryClient.setQueryData(fakeProcedure("recipes.get").queryKey({ id: recipe.id }), {
          ...recipe,
          ...fields,
        });
      }),
  };
}

const card = (testId: string) => screen.queryByTestId(testId);
const terms = (testId: string) =>
  within(screen.getByTestId(testId))
    .queryAllByRole("term")
    .map((term) => term.textContent);

beforeEach(() => {
  mocks.hidden = [];
  mocks.cookbooks = [{ id: "cb-1", title: "Weeknights" }];
});

describe("Info's groups", () => {
  const sourceRow = () => screen.getByRole("link", { name: "recipes.detail.source example.test" });
  const siteIcon = "/site-icons/soup.webp";

  // jsdom never decodes, so each test says how wide the icon it loads is.
  const iconWidth = (width: number) =>
    vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(width);

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("replaces the globe only once the site's icon has loaded", async () => {
    renderInfo({ ...full, siteIcon });
    const row = within(sourceRow());
    const image = row.getByAltText("");

    expect(image).toHaveProperty("src", new URL(siteIcon, location.href).href);
    expect(image).not.toBeVisible();
    expect(row.getByTestId("source-globe")).toBeVisible();
    iconWidth(64);
    fireEvent.load(image);
    await waitFor(() => expect(image).toBeVisible());
    expect(row.queryByTestId("source-globe")).toBeNull();
    expect(sourceRow()).toHaveAttribute("href", full.url);
  });

  it.each([
    ["shows an icon that finished loading", 64],
    ["keeps the globe for an icon that failed", 0],
  ])("%s before React attached the load handler", async (_, width) => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    iconWidth(width);
    renderInfo({ ...full, siteIcon });
    const row = within(sourceRow());

    if (width) {
      await waitFor(() => expect(row.getByAltText("")).toBeVisible());
      expect(row.queryByTestId("source-globe")).toBeNull();
    } else {
      await waitFor(() => expect(sourceRow().querySelector("img")).toBeNull());
      expect(row.getByTestId("source-globe")).toBeVisible();
    }
  });

  it("keeps the globe when the site's icon fails", () => {
    renderInfo({ ...full, siteIcon });
    const row = within(sourceRow());

    fireEvent.error(row.getByAltText(""));
    expect(row.getByTestId("source-globe")).toBeVisible();
    expect(sourceRow().querySelector("img")).toBeNull();
  });

  it("brings the globe back if a loaded icon errors", async () => {
    renderInfo({ ...full, siteIcon });
    const row = within(sourceRow());
    const image = row.getByAltText("");

    iconWidth(64);
    fireEvent.load(image);
    await waitFor(() => expect(image).toBeVisible());
    fireEvent.error(image);
    expect(row.getByTestId("source-globe")).toBeVisible();
    expect(sourceRow().querySelector("img")).toBeNull();
  });

  it.each([
    ["another icon", "/site-icons/bread.webp"],
    ["no icon", null],
  ])("shows the globe again when a loaded icon gives way to %s", async (_, next) => {
    const view = renderInfo({ ...full, siteIcon });
    const row = within(sourceRow());

    iconWidth(64);
    fireEvent.load(row.getByAltText(""));
    await waitFor(() => expect(row.getByAltText("")).toBeVisible());
    view.change({ siteIcon: next });
    await waitFor(() => expect(row.getByTestId("source-globe")).toBeVisible());
    if (!next) {
      expect(sourceRow().querySelector("img")).toBeNull();

      return;
    }
    const image = row.getByAltText("");

    expect(image).not.toBeVisible();
    fireEvent.load(image);
    await waitFor(() => expect(image).toBeVisible());
    expect(image).toHaveProperty("src", new URL(next, location.href).href);
    expect(row.queryByTestId("source-globe")).toBeNull();
  });

  it("shows the globe without requesting an image for a site with no icon", () => {
    renderInfo({ ...full, siteIcon: null });
    expect(within(sourceRow()).getByTestId("source-globe")).toBeVisible();
    expect(sourceRow().querySelector("img")).toBeNull();
  });

  it("puts the rating under the notes, in one card", () => {
    renderInfo(full);

    const notes = screen.getByRole("heading", { name: "recipes.detail.notes" });

    expect(screen.getByText("Serve immediately.")).toBeInTheDocument();
    expect(card("rating-card")).not.toBeInTheDocument();
    expect(notes.compareDocumentPosition(screen.getByTestId("recipe-rating"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    expect(screen.queryByRole("heading", { name: "recipes.detail.rating" })).toBeNull();
    expect(screen.getByRole("group", { name: "recipes.detail.rating" })).toBeInTheDocument();
  });

  it("gives the rating its own card without notes", () => {
    renderInfo({ ...full, notes: null });

    expect(card("rating-card")).toContainElement(screen.getByTestId("recipe-rating"));
  });

  it("pairs Categories and Cuisines above the tags, without repeating a category", () => {
    renderInfo(full);

    expect(terms("classification-card")).toEqual([
      "recipes.editor.categories",
      "recipes.provenance.cuisines",
      "recipes.form.tags",
    ]);
    expect(screen.getByTestId("classification-card")).toHaveTextContent("Italian");
    expect(screen.getByText("Quick")).toBeInTheDocument();
    expect(screen.queryByText("Quick, dinner")).not.toBeInTheDocument();
  });

  it("names the country in the recipe's language, with its flag, region and note", () => {
    renderInfo(full);

    expect(terms("origin-card")).toEqual([
      "recipes.form.originCountry",
      "recipes.provenance.region",
    ]);
    expect(screen.getByTestId("origin-card")).toHaveTextContent("🇹🇷Turkije");
    expect(screen.getByText("Una classica ricetta.")).toBeInTheDocument();
  });

  it("falls back to the endonym for a code with no written name", () => {
    renderInfo({ ...full, originCountry: "IT", originCountryName: null });

    expect(screen.getByTestId("origin-card")).toHaveTextContent("Italia");
  });

  it.each(["", "  "])("names a country whose written name is blank (%j)", (originCountryName) => {
    renderInfo({ ...full, originCountry: "IT", originCountryName });

    expect(screen.getByTestId("origin-card")).toHaveTextContent("Italia");
  });

  it("draws the author with the date, the cookbooks and the source as three rows", () => {
    renderInfo(full);

    const credits = screen.getByTestId("credits-card");

    expect(credits).toHaveTextContent("recipes.detail.addedBy");
    expect(credits).toHaveTextContent("12 Dec 2026");
    expect(within(credits).getByRole("link", { name: "Weeknights" })).toHaveAttribute(
      "href",
      expect.stringContaining("/cookbooks/cb-1")
    );
    const source = within(credits).getByRole("link", { name: /example\.test/ });

    expect(source).toHaveAttribute("href", full.url);
    expect(source).toHaveAttribute("target", "_blank");
    expect(source).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(credits).getByTestId("file-into-cookbook")).toBeInTheDocument();
  });

  it.each([
    [2, null],
    [3, null],
    [5, "recipes.cookbooks.more:2"],
  ])("names at most three of %i cookbooks, the rest behind +N more", (count, more) => {
    mocks.cookbooks = Array.from({ length: count }, (_, index) => ({
      id: `cb-${index + 1}`,
      title: `Book ${index + 1}`,
    }));
    renderInfo(full);

    const row = within(screen.getByTestId("cookbooks-row"));

    expect(row.getAllByRole("link", { name: /^Book / })).toHaveLength(Math.min(count, 3));
    expect(row.queryByRole("button", { name: /more/ })?.textContent ?? null).toBe(more);
    if (!more) return;

    fireEvent.click(row.getByRole("button", { name: more }));

    expect(row.getAllByRole("link", { name: /^Book / })).toHaveLength(count);
    expect(row.queryByRole("button", { name: more })).not.toBeInTheDocument();
    expect(row.getByRole("link", { name: "Book 5" })).toHaveAttribute(
      "href",
      expect.stringContaining("/cookbooks/cb-5")
    );
    expect(row.getByTestId("file-into-cookbook")).toBeInTheDocument();
  });

  it("shows the stored string for a source that is no URL", () => {
    renderInfo({ ...full, url: "grandma's notebook" });

    expect(screen.getByRole("link", { name: /grandma's notebook/ })).toBeInTheDocument();
  });

  it("drops every empty field and card, a lone field taking the row", () => {
    mocks.cookbooks = [];
    renderInfo({ ...bare, originRegion: "Lazio" });

    expect(card("classification-card")).not.toBeInTheDocument();
    expect(terms("origin-card")).toEqual(["recipes.provenance.region"]);
    expect(card("credits-card")).not.toBeInTheDocument();
    expect(card("nutrition-card")).not.toBeInTheDocument();
  });

  it.each([
    ["notes", "recipes.detail.notes", "recipe-rating"],
    ["rating", "recipe-rating", "recipes.detail.notes"],
    ["nutrition", "nutrition-card", "classification-card"],
    ["provenance", "origin-card", "credits-card"],
    ["cookbooks", "cookbooks-row", "credits-card"],
  ])("hides only its own part for the Hidden Item %s", (item, gone, kept) => {
    mocks.hidden = [item];
    renderInfo(full);

    const find = (name: string) =>
      name.startsWith("recipes.")
        ? screen.queryByRole("heading", { name })
        : screen.queryByTestId(name);

    expect(find(gone)).not.toBeInTheDocument();
    expect(find(kept)).toBeInTheDocument();
  });

  it("keeps cuisines with provenance: hiding it takes them too", () => {
    mocks.hidden = ["provenance"];
    renderInfo(full);

    expect(terms("classification-card")).toEqual([
      "recipes.editor.categories",
      "recipes.form.tags",
    ]);
  });

  it.each(["queued", "processing"])(
    "stands a %s provenance run in for the whole group",
    (state) => {
      renderInfo(full, { "recipe-provenance": state });

      expect(screen.getByRole("heading", { name: "recipes.provenance.title" })).toBeInTheDocument();
      expect(screen.queryByText("Turkije")).not.toBeInTheDocument();
      expect(screen.queryByText("Italian")).not.toBeInTheDocument();
    }
  );

  it("keeps stored provenance after a run failed", () => {
    renderInfo(full, { "recipe-provenance": "failed" });

    expect(screen.getByTestId("origin-card")).toHaveTextContent("Turkije");
  });

  it("leaves a bare recipe without an origin card after a failed run", () => {
    renderInfo(bare, { "recipe-provenance": "failed" });

    expect(card("origin-card")).not.toBeInTheDocument();
  });

  it("shows a provenance note on its own", () => {
    renderInfo({ ...bare, provenanceNote: "Belongs to no one country." });

    expect(screen.getByTestId("origin-card")).toHaveTextContent("Belongs to no one country.");
    expect(terms("origin-card")).toEqual([]);
  });

  it("shows cuisines alone in the classification card, with no origin card", () => {
    renderInfo({ ...bare, cuisines: full.cuisines });

    expect(terms("classification-card")).toEqual(["recipes.provenance.cuisines"]);
    expect(card("origin-card")).not.toBeInTheDocument();
  });
});
