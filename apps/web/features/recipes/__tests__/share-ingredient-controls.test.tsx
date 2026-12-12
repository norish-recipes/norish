import { SharedRecipeSection } from "@/features/recipes/components/share/shared-recipe-section";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/features/recipes/lib/share-page-store", () => ({
  useSharedRecipe: () => ({ recipeIngredients: [{}], steps: [{}] }),
  useShareServings: () => 4,
  useShareSystem: () => "metric",
  useShareSystems: () => ["metric", "us"],
  useSharePageStore: () => () => {},
}));
vi.mock("@/features/recipes/components/page/ingredients-options-menu", () => ({
  IngredientOptionsButton: () => <button type="button">options</button>,
  useAmountDisplayOption: () => ({ key: "amounts" }),
}));
vi.mock("@/features/recipes/components/read-only/amount-display-toggle", () => ({
  default: () => <button type="button">amounts</button>,
}));
vi.mock("@/features/recipes/components/share/share-servings-control", () => ({
  ShareServingsControl: () => <button type="button">servings</button>,
}));
vi.mock("@/features/recipes/components/share/share-system-switcher", () => ({
  ShareSystemSwitcher: () => <button type="button">system</button>,
}));
vi.mock("@/features/recipes/components/share/share-recipe-ingredients", () => ({
  ShareRecipeIngredients: () => null,
}));
vi.mock("@/features/recipes/components/share/share-recipe-steps", () => ({
  ShareRecipeSteps: () => null,
}));

const controls = (kind: "phone" | "desktop") => {
  render(
    <SharedRecipeSection kind={kind} section={{ name: "ingredients", fields: ["ingredients"] }} />
  );

  return screen.getAllByRole("button").map((button) => button.textContent);
};

describe("a shared page's ingredient controls", () => {
  it("are the app's phone controls on a phone, however wide", () => {
    expect(controls("phone")).toEqual(["servings", "options"]);
  });

  it("lead a desktop with the toggles, then the stepper, then a narrow card's options", () => {
    expect(controls("desktop")).toEqual(["amounts", "system", "servings", "options"]);
  });

  it("name both cards, whose titles are not drawn", () => {
    render(
      <>
        <SharedRecipeSection
          kind="phone"
          section={{ name: "ingredients", fields: ["ingredients"] }}
        />
        <SharedRecipeSection kind="phone" section={{ name: "steps", fields: ["steps"] }} />
      </>
    );

    expect(screen.getByRole("heading", { name: "ingredients" })).toHaveClass("sr-only");
    expect(screen.getByRole("heading", { name: "steps" })).toHaveClass("sr-only");
  });
});
