// @vitest-environment jsdom
import type { ReactNode } from "react";
import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Props = { children?: ReactNode; testID?: string; onPress?: () => void };
const host = ({ children, testID }: Props) => <span data-testid={testID}>{children}</span>;
const press = ({ children, testID, onPress }: Props) => (
  <button data-testid={testID} type="button" onClick={onPress}>
    {children}
  </button>
);

const held = vi.hoisted(() => ({
  recipe: {} as Record<string, unknown>,
  cookbooks: [] as { id: string; title: string }[],
  busy: false,
  opened: vi.fn(),
  pushed: vi.fn(),
  rated: vi.fn(),
}));

vi.mock("react-native", () => ({
  View: host,
  Text: host,
  Pressable: press,
  Linking: { openURL: held.opened },
  useWindowDimensions: () => ({ fontScale: 1 }),
}));
vi.mock("react-intl", () => ({
  useIntl: () => ({
    locale: "en",
    formatMessage: ({ id }: { id: string }, values?: { name?: string; count?: number }) => {
      const value = values?.name ?? values?.count;

      return value === undefined ? id : `${id}:${value}`;
    },
    formatDate: () => "12 Dec 2026",
    formatNumber: String,
  }),
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: held.pushed }) }));
vi.mock("heroui-native", () => ({ useThemeColor: (names: string[]) => names }));
vi.mock("@expo/vector-icons/Ionicons", () => ({
  default: ({ name }: { name: string }) => <i aria-hidden data-testid={name} />,
}));
vi.mock("uniwind", () => ({ withUniwind: (component: unknown) => component }));
vi.mock("expo-image", () => ({
  Image: ({
    source,
    style,
    onLoad,
    onError,
  }: {
    source: { uri: string };
    style: React.CSSProperties;
    onLoad: () => void;
    onError: () => void;
  }) => <img alt="" src={source.uri} style={style} onLoad={onLoad} onError={onError} />,
}));
vi.mock("@/components/pill-button", () => ({
  PillButton: ({ label, testID, onPress }: Props & { label: string }) => (
    <button data-testid={testID} type="button" onClick={onPress}>
      {label}
    </button>
  ),
}));
vi.mock("@/components/user-avatar", () => ({
  UserAvatar: ({ name, source }: { name: string; source: { uri: string } | null }) => (
    <i data-testid="avatar">{source ? source.uri : name.slice(0, 1)}</i>
  ),
}));
vi.mock("@/components/star-rating", () => ({
  StarRating: ({ onChange }: { onChange: (next: number) => void }) => (
    <button data-testid="stars" type="button" onClick={() => onChange(4)} />
  ),
}));
vi.mock("@/lib/auth/auth-headers", () => ({ authHeaders: () => ({}) }));
vi.mock("@/lib/network/server-address", () => ({
  ServerAddressContext: React.createContext("https://norish.test"),
}));
vi.mock("@/lib/tab-routes", () => ({ cookbookRoute: (id: string) => `/cookbooks/${id}` }));
vi.mock("@/hooks/use-category-label", () => ({ useCategoryLabel: () => String }));
vi.mock("../components/section-card", () => ({
  SectionCard: ({ children, testID, title }: Props & { title?: string }) => (
    <section data-testid={testID}>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));
vi.mock("../components/ingredients-section", () => ({ IngredientsSection: () => null }));
vi.mock("../components/steps-section", () => ({ StepsSection: () => null }));
vi.mock("../components/nutrition-section", () => ({ NutritionSection: () => null }));
vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-react/recipes")>()),
  useLoadedPageRecipe: () => held.recipe,
  usePageEnrichment: () => ({ isBusy: () => held.busy }),
  useRatingQuery: () => ({ userRating: null, averageRating: 4.5, ratingCount: 4 }),
  useRatingsMutation: () => ({ rateRecipe: held.rated }),
  useRecipeCookbooksQuery: () => ({ cookbooks: held.cookbooks }),
}));

const { recipeSectionContent, recipeTabs } = await import("@norish/shared-react/recipes");
const { RecipeSection } = await import("../components/recipe-sections");

const FULL = {
  id: "r1",
  recipeIngredients: [],
  steps: [],
  notes: "Freezes well.",
  categories: ["Dinner"],
  tags: [{ name: "quick" }, { name: "dinner" }],
  cuisines: [{ id: "c", name: "Italian" }],
  originCountry: "IT",
  originCountryName: null,
  originRegion: "Liguria",
  provenanceNote: "From the coast.",
  url: "https://www.example.com/soup",
  author: { name: "Sam", image: null },
  createdAt: new Date("2026-12-12"),
};

/** The Info tab as the page draws it: the shared model's sections, then each one. */
function drawInfo({ hidden = [] as string[], shared = false } = {}) {
  const content = {
    ...recipeSectionContent(held.recipe as unknown as Parameters<typeof recipeSectionContent>[0]),
    cookbooks: held.cookbooks.length > 0,
    rating: true,
  };
  const info = recipeTabs(hidden, { shared, content }).find(({ key }) => key === "info");

  // A new element each time, so a redraw reads what the recipe holds by then.
  const page = () => (
    <>
      {info?.sections.map((section) => (
        <RecipeSection key={section.name} section={section} />
      ))}
    </>
  );
  const view = render(page());

  return { ...view, redraw: () => view.rerender(page()) };
}

const seen = () => document.body.textContent;

describe("the recipe's Info tab", () => {
  beforeEach(() => {
    held.recipe = { ...FULL };
    held.cookbooks = [
      { id: "b1", title: "Soups" },
      { id: "b2", title: "Winter" },
    ];
    held.busy = false;
    vi.clearAllMocks();
  });

  it("groups notes and rating, classification, origin and credits", () => {
    drawInfo();

    expect(screen.getByTestId("recipe-notes").textContent).toContain("Freezes well.");
    expect(screen.getByTestId("recipe-notes").textContent).toContain(
      "recipes.detail.ratingSummary"
    );
    expect(screen.getByTestId("recipe-classification").textContent).toBe(
      "recipes.editor.categoriesDinnerrecipes.provenance.cuisinesItalianrecipes.form.tagsquick"
    );
    expect(screen.getByTestId("recipe-origin").textContent).toBe(
      "recipes.form.originCountry\u{1F1EE}\u{1F1F9} Italiarecipes.provenance.regionLiguriaFrom the coast."
    );
    expect(screen.getByTestId("recipe-credits").textContent).toContain(
      "recipes.detail.addedBy:Sam12 Dec 2026"
    );
    expect(screen.getByTestId("recipe-source").textContent).toContain("example.com");
  });

  const sourceRow = () => within(screen.getByTestId("recipe-source"));
  const siteIcon = "/site-icons/soup.webp";

  it("keeps the globe until the site's icon loads", () => {
    held.recipe.siteIcon = siteIcon;
    drawInfo();
    const row = sourceRow();
    const image = row.getByAltText("");

    expect(image.getAttribute("src")).toBe(`https://norish.test${siteIcon}`);
    expect(image.style.opacity).toBe("0");
    expect(row.getByTestId("globe-outline")).toBeTruthy();
    fireEvent.load(image);
    expect(image.style.opacity).toBe("1");
    expect(row.queryByTestId("globe-outline")).toBeNull();
    expect(row.getByText("example.com")).toBeTruthy();
  });

  it("keeps the globe if the site's icon fails", () => {
    held.recipe.siteIcon = siteIcon;
    drawInfo();
    const row = sourceRow();

    fireEvent.error(row.getByAltText(""));
    expect(row.getByTestId("globe-outline")).toBeTruthy();
    expect(row.queryByAltText("")).toBeNull();
  });

  it("brings the globe back if a loaded icon errors", () => {
    held.recipe.siteIcon = siteIcon;
    drawInfo();
    const row = sourceRow();
    const image = row.getByAltText("");

    fireEvent.load(image);
    fireEvent.error(image);
    expect(row.getByTestId("globe-outline")).toBeTruthy();
    expect(row.queryByAltText("")).toBeNull();
  });

  it.each([
    ["another icon", "/site-icons/bread.webp"],
    ["no icon", null],
  ])("shows the globe again when a loaded icon gives way to %s", (_, next) => {
    held.recipe.siteIcon = siteIcon;
    const view = drawInfo();
    const row = sourceRow();

    fireEvent.load(row.getByAltText(""));
    held.recipe = { ...FULL, siteIcon: next };
    view.redraw();
    expect(row.getByTestId("globe-outline")).toBeTruthy();
    if (!next) {
      expect(row.queryByAltText("")).toBeNull();

      return;
    }
    const image = row.getByAltText("");

    expect(image.style.opacity).toBe("0");
    fireEvent.load(image);
    expect(image.style.opacity).toBe("1");
    expect(image.getAttribute("src")).toBe(`https://norish.test${next}`);
    expect(row.queryByTestId("globe-outline")).toBeNull();
  });

  it("shows the globe alone for a site without an icon", () => {
    held.recipe.siteIcon = null;
    drawInfo();

    expect(sourceRow().getByTestId("globe-outline")).toBeTruthy();
    expect(sourceRow().queryByAltText("")).toBeNull();
  });

  it("rates from the notes card", () => {
    drawInfo();
    fireEvent.click(screen.getByTestId("stars"));

    expect(held.rated).toHaveBeenCalledWith("r1", 4);
  });

  it("shows the author's photo, or the initial without one", () => {
    drawInfo().unmount();
    held.recipe = { ...FULL, author: { name: "Sam", image: "/avatars/sam" } };
    const view = drawInfo();

    expect(screen.getByTestId("avatar").textContent).toBe("https://norish.test/avatars/sam");
    view.unmount();
    held.recipe = { ...FULL };
    drawInfo();
    expect(screen.getByTestId("avatar").textContent).toBe("S");
  });

  it("opens each cookbook, the cookbook sheet and the original page", () => {
    drawInfo();

    fireEvent.click(screen.getByText("Winter"));
    expect(held.pushed).toHaveBeenLastCalledWith("/cookbooks/b2");
    fireEvent.click(screen.getByTestId("recipe-manage-cookbooks"));
    expect(held.pushed).toHaveBeenLastCalledWith({
      pathname: "/add-to-cookbook",
      params: { recipeId: "r1" },
    });
    fireEvent.click(screen.getByTestId("recipe-source"));
    expect(held.opened).toHaveBeenCalledWith(FULL.url);
  });

  it.each([
    [2, null],
    [3, null],
    [5, "recipes.cookbooks.more:2"],
  ])("names at most three of %i cookbooks, the rest behind +N more", (count, more) => {
    held.cookbooks = Array.from({ length: count }, (_, index) => ({
      id: `b${index + 1}`,
      title: `Book ${index + 1}`,
    }));
    drawInfo();

    expect(screen.getAllByText(/^Book /)).toHaveLength(Math.min(count, 3));
    expect(screen.queryByText(/^recipes\.cookbooks\.more/)?.textContent ?? null).toBe(more);
    if (!more) return;

    fireEvent.click(screen.getByText(more));

    expect(screen.getAllByText(/^Book /)).toHaveLength(count);
    expect(screen.queryByText(more)).toBeNull();
    fireEvent.click(screen.getByText("Book 5"));
    expect(held.pushed).toHaveBeenLastCalledWith("/cookbooks/b5");
  });

  it("draws only what a sparse recipe has", () => {
    held.recipe = {
      ...FULL,
      notes: null,
      categories: [],
      cuisines: [],
      originCountry: null,
      originRegion: null,
      provenanceNote: null,
      url: null,
      author: undefined,
    };
    held.cookbooks = [];
    drawInfo();

    expect(screen.getByTestId("recipe-classification").textContent).toBe(
      "recipes.form.tagsquick, dinner"
    );
    expect(screen.getByTestId("recipe-rating-card")).toBeTruthy();
    expect(screen.queryByTestId("recipe-notes")).toBeNull();
    expect(screen.queryByTestId("recipe-origin")).toBeNull();
    expect(screen.queryByTestId("recipe-credits")).toBeNull();
  });

  it("hides each Hidden Item's content and nothing beside it", () => {
    const view = drawInfo({ hidden: ["rating", "provenance", "cookbooks"] });

    expect(screen.getByTestId("recipe-notes")).toBeTruthy();
    expect(screen.queryByTestId("stars")).toBeNull();
    expect(screen.queryByTestId("recipe-origin")).toBeNull();
    expect(seen()).not.toContain("Italian");
    expect(screen.queryByTestId("recipe-cookbooks")).toBeNull();
    expect(screen.getByTestId("recipe-source")).toBeTruthy();

    view.unmount();
    drawInfo({ hidden: ["notes"] });
    expect(seen()).not.toContain("Freezes well.");
    expect(screen.getByTestId("recipe-rating-card")).toBeTruthy();
  });

  it("gives a shared link no rating, cookbooks, provenance, author or date", () => {
    held.recipe.siteIcon = siteIcon;
    drawInfo({ shared: true });
    const image = sourceRow().getByAltText("");

    fireEvent.load(image);
    expect(image.getAttribute("src")).toBe(`https://norish.test${siteIcon}`);
    expect(image.style.opacity).toBe("1");
    expect(sourceRow().queryByTestId("globe-outline")).toBeNull();
    expect(screen.getByTestId("recipe-notes")).toBeTruthy();
    expect(screen.getByTestId("recipe-classification").textContent).toContain("quick");
    expect(screen.getByTestId("recipe-source")).toBeTruthy();
    expect(screen.queryByTestId("stars")).toBeNull();
    expect(screen.queryByTestId("recipe-cookbooks")).toBeNull();
    expect(screen.queryByTestId("recipe-origin")).toBeNull();
    expect(screen.queryByTestId("avatar")).toBeNull();
    expect(seen()).not.toMatch(/Italian|addedBy|12 Dec/);
  });

  it("says the origin is being worked out while it is", () => {
    held.busy = true;
    drawInfo();

    expect(screen.getByTestId("recipe-origin").textContent).toContain(
      "recipes.actions.inferringProvenance"
    );
  });
});
