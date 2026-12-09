import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RecipeSection } from "@/features/recipes/components/page/recipe-sections";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/features/recipes/components/read-only", () => ({
  AmountDisplayToggle: () => null,
  SourceCard: () => null,
}));
vi.mock("@/features/recipes/components/read-only/readonly-nutrition", () => ({
  ReadonlyNutritionCard: () => null,
}));
vi.mock("@/features/recipes/components/read-only/section-cards", () => ({
  IngredientsCard: () => null,
  NotesTextCard: () => null,
  StepsCard: () => null,
}));
vi.mock("@/features/recipes/lib/share-page-store", () => ({ useSharedRecipe: () => ({}) }));
vi.mock("@norish/shared-react/reader", () => ({ useRights: () => ({ of: () => ({}) }) }));
vi.mock("@norish/shared-react/recipes", () => ({
  useLoadedPageRecipe: () => ({}),
  useRatingQuery: () => ({}),
  useRatingsMutation: () => ({}),
}));
vi.mock("@norish/ui/star-rating", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/share/share-recipe-controls", () => ({
  ShareRecipeControls: () => null,
}));
vi.mock("@/features/recipes/components/share/share-recipe-ingredients", () => ({
  ShareRecipeIngredients: () => null,
}));
vi.mock("@/features/recipes/components/share/share-recipe-steps", () => ({
  ShareRecipeSteps: () => null,
}));
vi.mock("@/features/recipes/components/page/add-to-groceries-button", () => ({
  default: () => null,
}));
vi.mock("@/features/recipes/components/page/cookbooks-card", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/ingredient-list", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/ingredients-options-menu", () => ({
  default: () => null,
}));
vi.mock("@/features/recipes/components/page/notes-card", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/nutrition-card", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/provenance-card", () => ({
  default: () => <div data-testid="provenance" />,
}));
vi.mock("@/features/recipes/components/page/servings-control", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/steps-list", () => ({ default: () => null }));
vi.mock("@/features/recipes/components/page/system-convert-menu", () => ({ default: () => null }));

describe("a shared page's Recipe Section", () => {
  it("draws no provenance: the shared recipe carries none", () => {
    const { container } = render(<RecipeSection shared layout="phone" name="provenance" />);

    expect(container).toBeEmptyDOMElement();
  });
});
