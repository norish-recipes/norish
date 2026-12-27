import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSlotPlanning } from "../use-slot-planning";

const planRecipe = vi.hoisted(() => vi.fn());
const planNote = vi.hoisted(() => vi.fn());
const saveItem = vi.hoisted(() => vi.fn());

vi.mock("../use-calendar-mutations", () => ({
  useCalendarMutations: () => ({ planRecipe, planNote, saveItem }),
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

    planRecipe.mockImplementation(() => calls.push("plan"));
    close.mockImplementation(() => calls.push("close"));
    onPlanned.mockImplementation(() => calls.push("planned"));

    planning().result.current.planRecipe({ id: "r1" }, "Dinner");

    expect(planRecipe).toHaveBeenCalledWith("2026-11-13", "Dinner", "r1", undefined);
    expect(onPlanned).toHaveBeenCalledWith("r1", undefined);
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
    planning().result.current.planRecipe({ id: "r1" }, "Dinner", 6);

    expect(planRecipe).toHaveBeenCalledWith("2026-11-13", "Dinner", "r1", 6);
    expect(onPlanned).toHaveBeenCalledWith("r1", 6);
  });

  it("offers a random pick's servings on the meal just planned", async () => {
    const onRandomPlanned = vi.fn();

    planRecipe.mockReturnValue("item-1");
    getRandomRecipe.mockResolvedValue({ id: "r2", name: "Soup", servings: 4 });
    const { result } = renderHook(() =>
      useSlotPlanning({ date: DATE, slot: "Lunch", getRandomRecipe, close, onRandomPlanned })
    );

    await act(() => result.current.planRandom());

    const [planned] = onRandomPlanned.mock.calls[0]!;

    expect(planned).toMatchObject({ itemId: "item-1", name: "Soup", servings: 4 });
    planned.setServings(5);
    expect(saveItem).toHaveBeenCalledWith("item-1", { servings: 5 });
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
