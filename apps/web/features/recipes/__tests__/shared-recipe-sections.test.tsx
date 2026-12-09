import { SharedRecipeSection } from "@/features/recipes/components/share/shared-recipe-section";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/features/recipes/components/read-only/source-card", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/read-only/readonly-nutrition", () => ({
  ReadonlyNutritionCard: () => null,
}));
vi.mock("@/features/recipes/components/read-only/section-cards", () => ({
  NotesTextCard: () => null,
}));
vi.mock("@/features/recipes/components/read-only/section-frame", () => ({
  IngredientsCard: () => null,
  StepsCard: () => null,
}));
vi.mock("@/features/recipes/lib/share-page-store", () => ({ useSharedRecipe: () => ({}) }));
vi.mock("@/features/recipes/components/share/share-recipe-controls", () => ({
  ShareRecipeControls: () => null,
}));
vi.mock("@/features/recipes/components/share/share-recipe-ingredients", () => ({
  ShareRecipeIngredients: () => null,
}));
vi.mock("@/features/recipes/components/share/share-recipe-steps", () => ({
  ShareRecipeSteps: () => null,
}));

describe("a shared page's Recipe Section", () => {
  it.each(["provenance", "rating", "cookbooks"] as const)(
    "draws no %s: a link carries none",
    (name) => {
      const { container } = render(<SharedRecipeSection kind="phone" name={name} />);

      expect(container).toBeEmptyDOMElement();
    }
  );
});
