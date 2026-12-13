import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createPortal } from "react-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

import { fakeProcedure } from "@/__tests__/helpers/trpc-fake";
import RecipePageDesktop from "@/features/recipes/components/page/recipe-page-desktop";
import RecipePageMobile from "@/features/recipes/components/page/recipe-page-mobile";

import { onRecipePage } from "./recipe-page";

const reader = vi.hoisted(() => ({ hiddenItems: [] as string[] }));

vi.mock("next-intl", () => ({
  useFormatter: () => ({ list: (items: string[]) => items.join(", ") }),
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
}));
vi.mock("next/link", () => ({
  default: ({ children, href, "aria-label": label }: React.ComponentProps<"a">) => (
    <a aria-label={label} href={href}>
      {children}
    </a>
  ),
}));
vi.mock("next/image", () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));
vi.mock("@norish/shared-react/reader", async () =>
  (await import("@/__tests__/helpers/reader-mock")).mockDevicePreferences(
    () => ({ hiddenItems: reader.hiddenItems }),
    { reader: () => ({ user: { id: "owner-1" } }) }
  )
);
vi.mock("@norish/shared-react/trpc", async () =>
  (await import("@/__tests__/helpers/trpc-fake")).mockTRPC()
);
vi.mock("@/hooks/use-back-destination", () => ({
  useBackDestination: () => ({ href: "#library", label: "Back to library" }),
}));
vi.mock("@/features/recipes/components/page/recipe-sections", () => ({
  usePageRecipeTabs: () => [],
  RecipeSection: () => null,
}));
vi.mock("@/features/recipes/components/page/page-recipe-header", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/cooking-mode/cooking-mode", () => ({
  default: () => null,
}));
// A panel as the menu opens it: a child of the menu in React, elsewhere in the document.
vi.mock("@/features/recipes/components/page/actions-menu", () => ({
  default: () => (
    <>
      <button type="button">Actions</button>
      {createPortal(<input aria-label="Cookbook title" />, document.body)}
    </>
  ),
}));

const photo = { image: "/recipes/r1/photo.jpg", order: 0 };
const recipe = { id: "r1", userId: "owner-1", name: "Soup", recipeIngredients: [], steps: [] };

const pages = [
  { name: "desktop", Page: RecipePageDesktop },
  { name: "phone", Page: RecipePageMobile },
];

describe.each(pages)("the recipe photo on $name", ({ Page }) => {
  const draw = (images = [photo]) => {
    const { wrapper, queryClient } = onRecipePage({ ...recipe, images });

    queryClient.setQueryData(fakeProcedure("favorites.list").queryKey(), {
      favoriteIds: [],
      favoriteVersions: {},
    });
    render(<Page libraryType="all" onPrint={() => {}} />, { wrapper });
  };
  // Also behind the opened photo, which hides the page from the accessibility tree.
  const heart = () =>
    screen.getByRole("button", { name: /^(Add to|Remove from) favorites$/, hidden: true });
  const isFavorite = () => heart().getAttribute("aria-pressed") === "true";
  const picture = () => screen.getByRole("button", { name: "recipeImage" });
  /** Longer than a double tap waits for its second press. */
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)));

  beforeEach(() => {
    location.hash = "";
    reader.hiddenItems = [];
  });

  it("goes back on Enter on the back link", async () => {
    draw();
    screen.getByRole("link", { name: "Back to library" }).focus();
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(location.hash).toBe("#library"));
  });

  it("keeps a space typed in a panel the menu opened", async () => {
    draw();
    await userEvent.type(screen.getByRole("textbox", { name: "Cookbook title" }), "a b");

    expect(screen.getByRole("textbox", { name: "Cookbook title" })).toHaveValue("a b");
    expect(isFavorite()).toBe(false);
  });

  it("favourites on a double tap of the photo, without opening it", async () => {
    draw();
    const image = within(picture()).getByRole("img");

    fireEvent.click(image);
    fireEvent.click(image);

    await waitFor(() => expect(isFavorite()).toBe(true));
    await settle();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("favourites on a double tap where the recipe has no photo", async () => {
    draw([]);
    const placeholder = screen.getByText("noMediaAvailable");

    fireEvent.click(placeholder);
    fireEvent.click(placeholder);

    await waitFor(() => expect(isFavorite()).toBe(true));
  });

  it("opens the photo on one tap", async () => {
    draw();
    fireEvent.click(picture());

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(isFavorite()).toBe(false);
  });

  it("opens the photo at the first tap where favourites are hidden", () => {
    reader.hiddenItems = ["favorites"];
    draw();
    fireEvent.click(picture());

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("leaves the favourite alone on a double click of the menu", async () => {
    draw();
    await userEvent.dblClick(screen.getByRole("button", { name: "Actions" }));
    await settle();

    expect(isFavorite()).toBe(false);
  });

  it("takes a double click of the heart as its two presses", async () => {
    draw();
    await userEvent.click(heart());
    await waitFor(() => expect(isFavorite()).toBe(true));
    await userEvent.click(heart());
    await settle();

    expect(isFavorite()).toBe(false);
  });

  it("holds no control inside another", () => {
    draw();

    for (const control of [
      ...screen.getAllByRole("button"),
      screen.getByRole("link", { name: "Back to library" }),
    ]) {
      expect(within(control).queryByRole("button")).not.toBeInTheDocument();
      expect(within(control).queryByRole("link")).not.toBeInTheDocument();
    }
  });
});
