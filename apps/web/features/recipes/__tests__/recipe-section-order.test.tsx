import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import RecipePageDesktop from "@/features/recipes/components/page/recipe-page-desktop";
import RecipeSkeleton from "@/features/recipes/components/skeleton/recipe-skeleton";
import { sharedPageSections } from "@/features/recipes/lib/shared-page-sections";

import type { SectionOrder } from "@norish/shared/contracts/zod/device-preferences";

import { onRecipePage } from "./recipe-page";

const mocks = vi.hoisted(() => ({
  sectionOrder: undefined as SectionOrder | undefined,
  hidden: [] as string[],
}));

vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}`,
}));

vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences(
    () => ({
      hiddenItems: mocks.hidden,
      ...(mocks.sectionOrder && { sectionOrder: mocks.sectionOrder }),
    }),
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
vi.mock("@/features/recipes/components/page/actions-menu", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/cooking-mode/cooking-mode", () => ({
  default: () => null,
}));
vi.mock("@/features/recipes/components/read-only", () => ({
  AuthorChip: () => null,
  ReadonlyRecipeMedia: () => <div data-testid="media" />,
  ReadonlyRecipeSummary: () => <div data-testid="summary" />,
}));
vi.mock("@/components/shared/double-tap-container", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/heart-button", () => ({ default: () => null }));
vi.mock("@/components/shared/action-button", () => ({ ActionButton: () => null }));

const recipe = { id: "r1", name: "Soup", servings: 2, recipeIngredients: [], steps: [] };

const ORDER: SectionOrder = {
  list: ["nutrition", "steps", "ingredients"],
  left: ["steps", "nutrition"],
  right: ["notes", "ingredients"],
};

beforeEach(() => {
  mocks.sectionOrder = undefined;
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

describe("RecipePageDesktop Section Order", () => {
  it("draws the default columns", () => {
    const { container } = render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });

    expect(columnsOf(container, drawn)).toEqual([
      ["ingredients", "nutrition"],
      ["provenance", "notes", "steps", "rating", "cookbooks", "source"],
    ]);
  });

  it("draws a saved order, a section moved between columns, and a hidden one left out", () => {
    mocks.sectionOrder = {
      list: [],
      left: ["steps", "nutrition", "rating"],
      right: ["ingredients", "notes", "provenance", "cookbooks", "source"],
    };
    mocks.hidden = ["notes"];

    const { container } = render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });

    expect(columnsOf(container, drawn)).toEqual([
      ["steps", "nutrition", "rating"],
      ["ingredients", "provenance", "cookbooks", "source"],
    ]);
  });

  it("draws a column with nothing in it as its pinned head alone", () => {
    mocks.sectionOrder = {
      list: [],
      left: [],
      right: [
        "ingredients",
        "nutrition",
        "provenance",
        "notes",
        "steps",
        "rating",
        "cookbooks",
        "source",
      ],
    };

    const { container } = render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });

    expect(columnsOf(container, drawn)[0]).toEqual([]);
  });

  it("keeps the summary and the image pinned at the head of their columns", () => {
    mocks.sectionOrder = { list: [], left: [], right: [] };

    const { container } = render(<RecipePageDesktop libraryType="all" onPrint={() => {}} />, {
      wrapper: onRecipePage(recipe).wrapper,
    });
    const [left, right] = Array.from(container.querySelector(".grid")?.children ?? []);

    expect(left?.firstElementChild).toContainElement(screen.getByTestId("summary"));
    expect(right?.firstElementChild).toContainElement(screen.getByTestId("media"));
  });
});

describe("RecipeSkeleton Section Order", () => {
  const titles = (column: Element) =>
    Array.from(column.querySelectorAll("h2, [data-skeleton-part=rating]")).map(
      (node) => node.textContent ?? ""
    );

  it("follows a saved order on desktop, leaving hidden sections out", () => {
    mocks.sectionOrder = {
      list: ["nutrition", "ingredients"],
      left: ["nutrition", "ingredients"],
      right: ["steps", "rating"],
    };
    mocks.hidden = ["rating"];

    const { container } = render(<RecipeSkeleton />);
    const desktop = container.querySelector<HTMLElement>(".hidden.md\\:block");

    expect(desktop && columnsOf(desktop, titles)).toEqual([
      ["recipes.nutrition.title", "recipes.detail.ingredients"],
      ["recipes.detail.steps"],
    ]);
  });

  it("follows a saved order on the phone", () => {
    mocks.sectionOrder = ORDER;

    const { container } = render(<RecipeSkeleton />);
    const phone = container.querySelector<HTMLElement>(".md\\:hidden");

    expect(Array.from(phone?.querySelectorAll("h2") ?? []).map((node) => node.textContent)).toEqual(
      ["recipes.nutrition.title", "recipes.detail.steps", "recipes.detail.ingredients"]
    );
  });

  it("draws a shared link's skeleton in the default order whatever was saved", () => {
    mocks.sectionOrder = ORDER;

    const { container } = render(<RecipeSkeleton shared />);
    const phone = container.querySelector<HTMLElement>(".md\\:hidden");

    expect(Array.from(phone?.querySelectorAll("h2") ?? []).map((node) => node.textContent)).toEqual(
      ["recipes.detail.ingredients", "recipes.detail.steps", "recipes.nutrition.title"]
    );
  });
});

describe("sharedPageSections", () => {
  it("is the default order without what a signed-out reader has no use for", () => {
    expect(sharedPageSections("phone")).toEqual([
      ["ingredients", "steps", "notes", "nutrition", "source"],
    ]);
    expect(sharedPageSections("desktop")).toEqual([
      ["ingredients", "nutrition"],
      ["notes", "steps", "source"],
    ]);
  });
});
