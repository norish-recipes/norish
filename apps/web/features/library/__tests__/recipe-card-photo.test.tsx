import RecipeCard from "@/features/library/components/grid/recipe-card";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RecipeDashboardDTO } from "@norish/shared/contracts";

const opened = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: opened }),
  usePathname: () => "/",
}));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => key,
  useFormatter: () => ({ number: String }),
}));
vi.mock("@norish/shared-react/reader", async () => ({
  ...(await (await import("@/__tests__/helpers/reader-mock")).mockReader(() => ({}))),
  useHiddenItemVisibility: () => ({ showRatings: true, showFavorites: true }),
}));
vi.mock("@/hooks/use-recipe-prefetch", () => ({
  useRecipePrefetch: () => ({ current: null }),
}));
vi.mock("@/components/Panel/consumers/mini-calendar", () => ({ default: () => null }));
vi.mock("@/components/Panel/consumers/mini-groceries", () => ({ default: () => null }));

const recipe = {
  id: "recipe-1",
  userId: "user-1",
  householdId: "household-1",
  name: "Pasta carbonara",
  image: "/recipes/recipe-1/photo.jpg",
  servings: 2,
  categories: [],
  tags: [],
  version: 1,
} as unknown as RecipeDashboardDTO;

describe.each(["grid", "list"] as const)("the photo of a %s card", (variant) => {
  const favourited = vi.fn();
  const photo = () => screen.getByRole("button", { name: "Pasta carbonara" });

  beforeEach(() => {
    opened.mockClear();
    favourited.mockClear();
    render(
      <RecipeCard
        isFavorite
        allergies={[]}
        recipe={recipe}
        variant={variant}
        onDelete={() => {}}
        onSelectRange={() => {}}
        onToggleFavorite={favourited}
      />
    );
  });

  it("stands beside the card's own controls, named by the recipe alone", () => {
    expect(photo()).not.toContainElement(
      screen.getByRole("button", { name: "Remove from favorites" })
    );
    expect(photo()).not.toContainElement(screen.getByRole("button", { name: "recipeOptions" }));
  });

  it("favourites on a double tap and opens the recipe on one", async () => {
    fireEvent.click(photo());
    fireEvent.click(photo());
    expect(favourited).toHaveBeenCalledOnce();

    fireEvent.click(photo());
    await waitFor(() =>
      expect(opened).toHaveBeenCalledWith(expect.stringContaining("/recipes/recipe-1"))
    );
    expect(favourited).toHaveBeenCalledOnce();
  });
});
