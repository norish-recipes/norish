// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ push: vi.fn() }));
const state = vi.hoisted(() => ({
  recipe: null as { servings: number } | null,
  hook: undefined as undefined | ((args: Record<string, unknown>) => void),
  mounted: [] as string[],
  foodsArgs: {} as Record<string, unknown>,
}));

vi.mock("expo-router", () => ({ useRouter: () => router }));
vi.mock("@norish/shared-react/recipes", () => ({
  useRecipeQuery: () => ({ recipe: state.recipe }),
  useRecipeFoodsToBuy: (recipeId: string, original: number, initial: number) => {
    state.foodsArgs = { recipeId, original, initial };

    return { scaledIngredients: [], servings: initial, isLoading: false };
  },
}));
vi.mock("@norish/shared-react/groceries", async () => {
  const { useEffect } = await import("react");

  return {
    useAddAtOnce: (args: Record<string, unknown>) => {
      useEffect(() => {
        state.mounted.push(String(state.foodsArgs.recipeId));
        state.hook?.(args);
      }, []);
    },
  };
});

const { AddAtOnceHost, useAddAtOnceStarter } =
  await import("@/features/recipes/components/add-at-once-host");

let start: ReturnType<typeof useAddAtOnceStarter>;

function Starter() {
  start = useAddAtOnceStarter();

  return null;
}

const mount = (
  addToGroceries: "/add-to-groceries" | "/calendar/add-to-groceries" = "/add-to-groceries"
) =>
  render(
    <AddAtOnceHost addToGroceries={addToGroceries}>
      <Starter />
    </AddAtOnceHost>
  );

describe("AddAtOnceHost", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.recipe = { servings: 4 };
    state.hook = undefined;
    state.mounted = [];
  });

  it("adds a planned recipe's lines at the recipe's own servings", () => {
    mount();
    act(() => start({ recipeId: "r1" }));

    expect(state.foodsArgs).toEqual({ recipeId: "r1", original: 4, initial: 4 });
    expect(state.mounted).toEqual(["r1"]);
  });

  it("adds them for the Planned Meal, also from the sheet an unreadable Pantry opens", () => {
    let added: Record<string, unknown> = {};

    state.hook = (args) => {
      added = args;
      (args.onOpenChange as (open: boolean) => void)(true);
    };
    mount();
    act(() => start({ recipeId: "r1", servings: 6, plannedItemId: "p1", hasToast: true }));

    expect(added.plannedMeal).toEqual({ id: "p1", servings: 6, mealServings: 6 });
    // The meal's own toast stays up.
    expect(added.quiet).toBe(true);
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/add-to-groceries",
      params: { recipeId: "r1", servings: 6, plannedItemId: "p1" },
    });
  });

  it("waits for the recipe before reading the lines", () => {
    state.recipe = null;
    mount();
    act(() => start({ recipeId: "r1" }));

    expect(state.mounted).toEqual([]);
  });

  it("opens Add to groceries when the Pantry cannot be read, and not otherwise", () => {
    state.hook = (args) => {
      (args.onOpenChange as (open: boolean) => void)(false);
      expect(router.push).not.toHaveBeenCalled();
      (args.onOpenChange as (open: boolean) => void)(true);
    };
    mount();
    act(() => start({ recipeId: "r1" }));

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/add-to-groceries",
      params: { recipeId: "r1" },
    });
  });

  it("opens its own stack's Add to groceries", () => {
    state.hook = (args) => (args.onOpenChange as (open: boolean) => void)(true);
    mount("/calendar/add-to-groceries");
    act(() => start({ recipeId: "r1" }));

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/calendar/add-to-groceries",
      params: { recipeId: "r1" },
    });
  });

  it("lets go of the recipe once decided, and starts again for the next", () => {
    state.hook = (args) => (args.onDone as () => void)();
    mount();
    act(() => start({ recipeId: "r1" }));
    act(() => start({ recipeId: "r2" }));

    expect(state.mounted).toEqual(["r1", "r2"]);
  });

  it("refuses to start outside the host", () => {
    expect(() => render(<Starter />)).toThrow("AddAtOnceHost");
  });
});
