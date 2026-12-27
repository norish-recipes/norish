/** A Share Link's page starts at the servings of the meal it shares, its amounts too. */
import {
  SharedRecipeLoaded,
  SharePageProvider,
  useShareIngredients,
  useSharePageStore,
  useShareServings,
} from "@/features/recipes/lib/share-page-store";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const RECIPE = {
  servings: 4,
  recipeIngredients: [{ ingredientName: "Rice", amount: 200, unit: "g", systemUsed: "metric" }],
};
const held = vi.hoisted(() => ({ view: null as unknown }));

vi.mock("@norish/shared-react/recipes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSharedViewQuery: () => ({ view: held.view }),
}));

let pick: (servings: number) => void;

function Shown() {
  const servings = useShareServings();
  const [rice] = useShareIngredients();

  pick = useSharePageStore((state) => state.setServings);

  return <p>{`${rice?.amount} g for ${servings}`}</p>;
}

const open = (view: object) => {
  held.view = view;

  return render(
    <SharePageProvider recipeId={null} token="t">
      <SharedRecipeLoaded view={view as never}>
        <Shown />
      </SharedRecipeLoaded>
    </SharePageProvider>
  );
};

describe("the servings a Share Link's page shows", () => {
  it("are the planned meal's, until the reader picks others", () => {
    open({ kind: "plannedRecipe", recipe: RECIPE, servings: 6 });
    expect(screen.getByText("300 g for 6")).toBeTruthy();

    act(() => pick(2));
    expect(screen.getByText("100 g for 2")).toBeTruthy();
  });

  it("are the recipe's own for a recipe's link", () => {
    open({ kind: "recipe", recipe: RECIPE });

    expect(screen.getByText("200 g for 4")).toBeTruthy();
  });
});
