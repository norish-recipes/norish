import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSlotPlanning } from "../use-slot-planning";

const planRecipe = vi.hoisted(() => vi.fn());
const planNote = vi.hoisted(() => vi.fn());
const savePlannedServings = vi.hoisted(() => vi.fn());

vi.mock("../use-calendar-mutations", () => ({
  useCalendarMutations: () => ({ planRecipe, planNote, savePlannedServings }),
}));

const DATE = new Date(2026, 10, 13);
const close = vi.fn();
const onPlanned = vi.fn();
const getRandomRecipe = vi.fn();

function planning(slot?: "Lunch") {
  return renderHook(() => useSlotPlanning({ date: DATE, slot, getRandomRecipe, close, onPlanned }));
}

describe("useSlotPlanning", () => {
  beforeEach(() => vi.clearAllMocks());

  it("plans a picked recipe on the day, closes, then reports it", () => {
    const calls: string[] = [];

    planRecipe.mockImplementation(() => {
      calls.push("plan");

      return { id: "p1" };
    });
    close.mockImplementation(() => calls.push("close"));
    onPlanned.mockImplementation(() => calls.push("planned"));

    planning().result.current.planRecipe({ id: "r1" }, "Dinner");

    expect(planRecipe).toHaveBeenCalledWith("2026-11-13", "Dinner", "r1", undefined);
    expect(close).toHaveBeenCalledWith({ recipeId: "r1", plannedItemId: "p1" });
    expect(onPlanned).toHaveBeenCalledWith({ recipeId: "r1", plannedItemId: "p1" });
    expect(calls).toEqual(["plan", "close", "planned"]);
  });

  it("plans a random recipe from the slot's category, with the flag up meanwhile", async () => {
    let resolve: (value: { id: string; servings: number }) => void = () => {};

    getRandomRecipe.mockReturnValue(new Promise((done) => (resolve = done)));
    const { result } = planning("Lunch");
    let pending: Promise<void> = Promise.resolve();

    act(() => {
      pending = result.current.planRandom();
    });
    expect(result.current.isRandomLoading).toBe(true);
    expect(getRandomRecipe).toHaveBeenCalledWith("Lunch");

    await act(async () => {
      resolve({ id: "r2", servings: 4 });
      await pending;
    });

    expect(planRecipe).toHaveBeenCalledWith("2026-11-13", "Lunch", "r2", 4);
    expect(close).toHaveBeenCalled();
    expect(result.current.isRandomLoading).toBe(false);
  });

  it("plans nothing for a random pick without a slot or without a recipe", async () => {
    await planning().result.current.planRandom();
    expect(getRandomRecipe).not.toHaveBeenCalled();

    getRandomRecipe.mockResolvedValue(null);
    await planning("Lunch").result.current.planRandom();
    expect(planRecipe).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("plans at the row's servings", () => {
    planRecipe.mockReturnValue({ id: "p1" });
    planning().result.current.planRecipe({ id: "r1" }, "Dinner", 6);

    expect(planRecipe).toHaveBeenCalledWith("2026-11-13", "Dinner", "r1", 6);
    expect(onPlanned).toHaveBeenCalledWith({
      recipeId: "r1",
      servings: 6,
      plannedItemId: "p1",
    });
  });

  it("saves a random pick's servings from the meal the last save left", async () => {
    const onRandomPlanned = vi.fn();

    const meal = {
      id: "item-1",
      householdId: "h1",
      date: "2026-11-13",
      servings: 4,
      version: 1,
    };

    planRecipe.mockReturnValue(meal);
    savePlannedServings.mockResolvedValueOnce(meal).mockResolvedValue({ ...meal, version: 2 });
    getRandomRecipe.mockResolvedValue({ id: "r2", name: "Soup", servings: 4 });
    const { result } = renderHook(() =>
      useSlotPlanning({ date: DATE, slot: "Lunch", getRandomRecipe, close, onRandomPlanned })
    );

    await act(() => result.current.planRandom());

    const [planned] = onRandomPlanned.mock.calls[0]!;

    expect(planned).toMatchObject({ itemId: "item-1", name: "Soup", servings: 4 });
    // The planned toast is the one to show, so its groceries are added without one.
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ hasToast: true }));
    // Unchanged, so nothing to save; a failed save hands back the meal it was given.
    planned.setServings(4);
    planned.setServings(5);
    planned.setServings(5);
    planned.setServings(6);
    await vi.waitFor(() => expect(savePlannedServings).toHaveBeenCalledTimes(3));
    expect(savePlannedServings.mock.calls).toEqual([
      [meal, 5],
      [meal, 5],
      [{ ...meal, version: 2 }, 6],
    ]);
  });

  it("plans a trimmed note for the slot or a chosen one, and ignores blank text", () => {
    planning("Lunch").result.current.planNote("  Leftovers ");
    expect(planNote).toHaveBeenCalledWith("2026-11-13", "Lunch", "Leftovers");
    expect(close).toHaveBeenCalledTimes(1);

    planning().result.current.planNote("Eat out", "Dinner");
    expect(planNote).toHaveBeenLastCalledWith("2026-11-13", "Dinner", "Eat out");

    planning("Lunch").result.current.planNote("   ");
    planning().result.current.planNote("No slot");
    expect(planNote).toHaveBeenCalledTimes(2);
  });
});
