// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ back: vi.fn(), replace: vi.fn() }));
const user = vi.hoisted(() => ({ current: {} as unknown }));
const addAtOnce = vi.hoisted(() => vi.fn());

const route = vi.hoisted(() => ({ current: "/add-to-groceries" }));

vi.mock("expo-router", () => ({ useRouter: () => router }));
vi.mock("@/features/recipes/components/add-at-once-host", () => ({
  useAddAtOnceStarter: () => addAtOnce,
  useAddToGroceriesRoute: () => route.current,
}));
vi.mock("@norish/shared-react/reader", () => ({ useReader: () => ({ user: user.current }) }));

const { usePlanExit } = await import("@/features/recipes/hooks/use-plan-exit");

function exit(afterPlanning?: string) {
  user.current = { preferences: afterPlanning ? { afterPlanning } : {} };

  return renderHook(() => usePlanExit()).result.current;
}

const MEAL = { recipeId: "r1", servings: 6, plannedItemId: "p1" };

describe("usePlanExit", () => {
  beforeEach(() => vi.clearAllMocks());

  it("closes for a note or a move, whatever the choice", () => {
    exit("openGroceries")();

    expect(router.back).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("closes after a recipe when the choice is nothing", () => {
    exit("nothing")({ recipeId: "r1" });

    expect(router.back).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("is replaced by Add to groceries for the recipe by default", () => {
    exit()({ recipeId: "r1" });

    expect(router.replace).toHaveBeenCalledWith({
      pathname: "/add-to-groceries",
      params: { recipeId: "r1" },
    });
    expect(router.back).not.toHaveBeenCalled();
  });

  it("opens the Add to groceries of the stack it was planned in", () => {
    route.current = "/calendar/add-to-groceries";
    exit()({ recipeId: "r1" });
    route.current = "/add-to-groceries";

    expect(router.replace).toHaveBeenCalledWith({
      pathname: "/calendar/add-to-groceries",
      params: { recipeId: "r1" },
    });
  });

  it("closes and puts the lines on the list at once when the choice says so", () => {
    exit("addGroceries")({ recipeId: "r1" });

    expect(router.back).toHaveBeenCalled();
    expect(addAtOnce).toHaveBeenCalledWith({ recipeId: "r1" });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("passes the Planned Meal on, whichever way its groceries are added", () => {
    exit()(MEAL);
    expect(router.replace).toHaveBeenCalledWith({
      pathname: "/add-to-groceries",
      params: { recipeId: "r1", servings: 6, plannedItemId: "p1" },
    });

    exit("addGroceries")(MEAL);
    expect(addAtOnce).toHaveBeenCalledWith(MEAL);
  });

  it("adds nothing at once for the other choices", () => {
    exit("openGroceries")({ recipeId: "r1" });
    exit("nothing")({ recipeId: "r1" });

    expect(addAtOnce).not.toHaveBeenCalled();
  });
});
