import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import RecipePageDesktop from "@/features/recipes/components/page/recipe-page-desktop";
import RecipeSkeleton from "@/features/recipes/components/skeleton/recipe-skeleton";

import { onRecipePage } from "./recipe-page";

const mocks = vi.hoisted(() => ({
  hidden: [] as string[],
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences(
    () => ({ hiddenItems: mocks.hidden }),
    { reader: () => ({ user: { id: "owner-1" } }) }
  )
);

vi.mock("@norish/shared-react/trpc", async () =>
  (await import("@/__tests__/helpers/trpc-fake")).mockTRPC()
);

vi.mock("@/hooks/use-back-destination", () => ({
  useBackDestination: () => ({ href: "/", label: "Back" }),
}));
vi.mock("@/hooks/use-floating-dock", () => ({
  useFloatingDock: () => ({ animate: {}, className: "", style: {}, transition: {} }),
}));
vi.mock("@/features/recipes/components/page/recipe-sections", async () => {
  const { recipeTabs } = await import("@norish/shared-react/recipes");

  return {
    usePageRecipeTabs: () => recipeTabs(mocks.hidden),
    RecipeSection: ({ section }: { section: { name: string } }) => (
      <div data-testid="section">{section.name}</div>
    ),
  };
});
vi.mock("@/features/recipes/components/page/page-recipe-header", () => ({
  default: () => <div data-testid="summary" />,
}));
vi.mock("@/features/recipes/components/page/actions-menu", () => ({
  default: () => <button type="button">menu</button>,
}));
vi.mock("@/features/recipes/components/page/cooking-mode/cooking-mode", () => ({
  default: () => null,
}));
vi.mock("@/features/recipes/components/read-only", () => ({
  ReadonlyRecipeMedia: ({
    topLeftContent,
    topRightContent,
  }: {
    topLeftContent?: React.ReactNode;
    topRightContent?: React.ReactNode;
  }) => (
    <div data-testid="media">
      {topLeftContent}
      {topRightContent}
    </div>
  ),
}));
vi.mock("@/components/shared/double-tap-container", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/heart-button", () => ({
  default: () => <button type="button">favorite</button>,
}));
vi.mock("@/components/shared/action-button", () => ({ ActionButton: () => null }));

const recipe = { id: "r1", name: "Soup", servings: 2, recipeIngredients: [], steps: [] };

beforeEach(() => {
  mocks.hidden = [];
});

/** The two columns: what each draws, in order. */
function columnsOf(container: HTMLElement, read: (column: Element) => string[]): string[][] {
  const grid = container.querySelector("[data-testid=recipe-columns]");

  return Array.from(grid?.children ?? []).map(read);
}

const drawn = (column: Element) =>
  Array.from(column.querySelectorAll("[data-testid=section]")).map(
    (node) => node.textContent ?? ""
  );

describe("RecipePageDesktop", () => {
  it("draws the default columns", () => {
    const { container } = render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });

    expect(columnsOf(container, drawn)).toEqual([
      ["ingredients"],
      ["steps", "notes", "nutrition", "classification", "origin", "credits"],
    ]);
  });

  it("puts back, favourite and the menu on the photo, with no back link above it", () => {
    render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });
    const media = screen.getByTestId("media");

    expect(media).toContainElement(screen.getByRole("link", { name: "Back" }));
    expect(media).toContainElement(screen.getByRole("button", { name: "favorite" }));
    expect(media).toContainElement(screen.getByRole("button", { name: "menu" }));
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("leaves the author to Info, not the photo", () => {
    render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage({ ...recipe, author: { id: "u1", name: "Maria", image: null } })
        .wrapper,
    });

    expect(screen.getByTestId("media")).not.toHaveTextContent("Maria");
  });

  it("keeps the summary and the image at the head of their columns", () => {
    const { container } = render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });
    const [left, right] = Array.from(
      container.querySelector("[data-testid=recipe-columns]")?.children ?? []
    );

    expect(left?.firstElementChild).toContainElement(screen.getByTestId("summary"));
    expect(right?.firstElementChild).toContainElement(screen.getByTestId("media"));
  });
});

describe("RecipeSkeleton", () => {
  const titles = (column: Element) =>
    Array.from(column.querySelectorAll("h2")).map((node) => node.textContent ?? "");
  const tabs = (page: HTMLElement) =>
    Array.from(page.querySelectorAll("[role=tab]")).map((node) => node.textContent ?? "");

  const view = (container: HTMLElement, selector: string) =>
    container.querySelector<HTMLElement>(selector)!;

  it("draws the two columns, the right one on Steps", () => {
    const { container } = render(<RecipeSkeleton />);
    const desktop = view(container, ".hidden.md\\:block");

    expect(columnsOf(desktop, titles)).toEqual([
      ["recipes.detail.ingredients"],
      ["recipes.detail.steps"],
    ]);
    expect(tabs(desktop)).toEqual(["recipes.detail.steps", "recipes.detail.info"]);
  });

  it("draws the phone on Ingredients, under all three tabs", () => {
    const { container } = render(<RecipeSkeleton />);
    const phone = view(container, ".md\\:hidden");

    expect(tabs(phone)).toEqual([
      "recipes.detail.ingredients",
      "recipes.detail.steps",
      "recipes.detail.info",
    ]);
    expect(phone.querySelector("[role=tab][aria-selected=true]")?.textContent).toBe(
      "recipes.detail.ingredients"
    );
  });
});
