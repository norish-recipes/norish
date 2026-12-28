import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { createTestQueryClient, createTestWrapper } from "@norish/shared-react/platform/testing";

import type { FoodRow, MealLine } from "../meal-choice";
import { groceriesSections, useMealTime } from "../planned-meals-view";

const meal = (id: string) => ({
  id,
  date: "2026-12-28",
  slot: "Dinner" as const,
  name: `Meal ${id}`,
  servings: 2,
});

it("names today, any other day, and what is said instead of the slot", () => {
  const { result } = renderHook(() => useMealTime("2026-12-28", "en"), {
    wrapper: createTestWrapper(createTestQueryClient()),
  });
  const timeOf = result.current;

  expect(timeOf(meal("a"))).toBe("calendar.mobile.today · common.slots.dinner");
  expect(timeOf({ date: "2026-12-29", slot: "Lunch" })).toBe("Tue, Dec 29 · common.slots.lunch");
  expect(timeOf({ date: "2026-12-29", slot: "Lunch" }, "gone")).toBe("Tue, Dec 29 · gone");
});

it("gives each food its meals once, and leaves out a section without foods", () => {
  const line = (id: string, mealId: string) => ({ id, mealId }) as MealLine;
  const lines = [line("1", "a"), line("2", "a"), line("3", "b")];
  const count = { selected: 0, total: 0 };
  const section = { count, isAll: false, toggleAll: vi.fn() };
  const sections = groceriesSections(
    {
      toBuy: { ...section, foods: [{ id: "leek", lines, mealIds: ["a", "b"] } as FoodRow] },
      inPantry: { ...section, foods: [] },
    },
    [meal("a"), meal("b")]
  );

  expect(sections.map(({ key }) => key)).toEqual(["toBuy"]);
  expect(sections[0]!.foods[0]).toMatchObject({
    mealNames: ["Meal a", "Meal b"],
    moreMeals: "+1",
    uses: [{ meal: { id: "a" } }, { meal: { id: "a" } }, { meal: { id: "b" } }],
  });
});
