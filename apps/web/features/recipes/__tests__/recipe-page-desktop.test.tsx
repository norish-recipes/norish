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
vi.mock("@/features/recipes/components/page/recipe-sections", () => ({
  RecipeSection: ({ name }: { name: string }) => <div data-testid="section">{name}</div>,
}));
vi.mock("@/features/recipes/components/page/page-recipe-header", () => ({
  default: () => <div data-testid="summary" />,
}));
vi.mock("@/features/recipes/components/page/actions-menu", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/cooking-mode/cooking-mode", () => ({
  default: () => null,
}));
vi.mock("@/features/recipes/components/read-only", () => ({
  ReadonlyRecipeMedia: ({ topLeftContent }: { topLeftContent?: React.ReactNode }) => (
    <div data-testid="media">{topLeftContent}</div>
  ),
}));
vi.mock("@/components/shared/double-tap-container", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/heart-button", () => ({ default: () => null }));
vi.mock("@/components/shared/action-button", () => ({ ActionButton: () => null }));

const recipe = { id: "r1", name: "Soup", servings: 2, recipeIngredients: [], steps: [] };

beforeEach(() => {
  mocks.hidden = [];
});

/** The grid's two columns: what each column draws, in order. */
function columnsOf(container: HTMLElement, read: (column: Element) => string[]): string[][] {
  const grid = container.querySelector(".grid");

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
      ["ingredients", "nutrition"],
      ["provenance", "notes", "steps", "rating", "cookbooks", "source"],
    ]);
  });

  it("leaves the author to the Source section, not the photo", () => {
    render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage({ ...recipe, author: { id: "u1", name: "Maria", image: null } })
        .wrapper,
    });

    expect(screen.getByTestId("media")).toBeEmptyDOMElement();
  });

  it("keeps the summary and the image at the head of their columns", () => {
    const { container } = render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });
    const [left, right] = Array.from(container.querySelector(".grid")?.children ?? []);

    expect(left?.firstElementChild).toContainElement(screen.getByTestId("summary"));
    expect(right?.firstElementChild).toContainElement(screen.getByTestId("media"));
  });
});

describe("RecipeSkeleton", () => {
  const titles = (column: Element) =>
    Array.from(column.querySelectorAll("h2")).map((node) => node.textContent ?? "");

  it("leaves hidden sections out on desktop", () => {
    mocks.hidden = ["nutrition", "rating"];

    const { container } = render(<RecipeSkeleton />);
    const desktop = container.querySelector<HTMLElement>(".hidden.md\\:block");

    expect(desktop && columnsOf(desktop, titles)).toEqual([
      ["recipes.detail.ingredients"],
      ["recipes.detail.steps"],
    ]);
  });

  it("draws a shared link's skeleton without a rating", () => {
    const { container } = render(<RecipeSkeleton shared />);
    const phone = container.querySelector<HTMLElement>(".md\\:hidden");

    expect(phone && titles(phone)).toEqual([
      "recipes.detail.ingredients",
      "recipes.detail.steps",
      "recipes.nutrition.title",
    ]);
  });
});
