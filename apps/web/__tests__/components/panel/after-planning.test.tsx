/** What follows planning a recipe is for that meal: its servings, and no toast over its own. */
import { useAfterPlanning } from "@/components/Panel/consumers/after-planning";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { MealGroceries } from "@norish/shared-react/calendar";

const miniGroceries = vi.hoisted(() => vi.fn((_props: Record<string, unknown>) => null));

vi.mock("@/components/Panel/consumers/mini-groceries", () => ({ default: miniGroceries }));
vi.mock("@norish/shared-react/reader", () => ({ useReader: () => ({ user: null }) }));
vi.mock("@norish/shared-react/recipes", () => ({
  useRecipeQuery: () => ({ recipe: { servings: 4 } }),
}));

function Host({ meal }: { meal: MealGroceries }) {
  const { afterPlanning, afterPlanningPanel } = useAfterPlanning();

  return (
    <>
      <button type="button" onClick={() => afterPlanning(meal)}>
        plan
      </button>
      {afterPlanningPanel}
    </>
  );
}

it("hands the meal's servings and its own toast to its groceries", () => {
  render(<Host meal={{ recipeId: "r1", servings: 6, plannedItemId: "p1", hasToast: true }} />);
  fireEvent.click(screen.getByText("plan"));

  expect(miniGroceries.mock.lastCall?.[0]).toMatchObject({
    initialServings: 6,
    originalServings: 4,
    plannedItemId: "p1",
    quiet: true,
  });
});
