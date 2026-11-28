import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { showOwnPlan, usePlanSwitch } from "../plan-switch";

const SMITHS = { id: "11111111-1111-4111-8111-111111111111", name: "The Smiths", expiresAt: null };
const reader = vi.hoisted(() => ({
  householdId: "ours" as string | null,
  planSharers: [] as Array<{ id: string; name: string; expiresAt: Date | null }>,
}));

vi.mock("../../reader/use-household", () => ({
  useHousehold: () => ({ household: { name: "Snug Bowl" } }),
}));
vi.mock("../../reader/use-permissions", () => ({
  usePermissions: <T,>(select: (permissions: typeof reader) => T) => select(reader),
}));

describe("the calendar's plan switch", () => {
  beforeEach(() => {
    reader.householdId = "ours";
    reader.planSharers = [SMITHS];
  });

  it("offers nothing while no meal plan is shared with the household", () => {
    reader.planSharers = [];

    const { result } = renderHook(() => usePlanSwitch());

    expect(result.current.choices).toEqual([]);
    expect(result.current.plan).toBeUndefined();
  });

  it("offers the own plan, each sharing household's and all, and shows the chosen one", () => {
    const { result } = renderHook(() => usePlanSwitch());

    expect(result.current.choices.map((choice) => choice.kind)).toEqual([
      "own",
      "household",
      "all",
    ]);
    act(() => result.current.select({ householdId: SMITHS.id }));
    expect(result.current.plan).toEqual({ householdId: SMITHS.id });
    expect(result.current.showsOwn).toBe(false);
    act(() => result.current.select("all"));
    expect(result.current.showsOwn).toBe(true);
    expect(result.current.isSelected(result.current.choices[2]!)).toBe(true);
  });

  it("falls back to the own plan once the share ends, and when the household changes", () => {
    const { result, rerender } = renderHook(() => usePlanSwitch());

    act(() => result.current.select({ householdId: SMITHS.id }));
    reader.planSharers = [];
    rerender();
    expect(result.current.plan).toBeUndefined();

    reader.planSharers = [SMITHS];
    act(() => result.current.select("all"));
    reader.householdId = "another";
    rerender();
    expect(result.current.plan).toBeUndefined();
  });

  it("opens on a plan showing the Reader's own entry for a day link", () => {
    const { result } = renderHook(() => usePlanSwitch());

    act(() => result.current.select({ householdId: SMITHS.id }));
    act(() => showOwnPlan());
    expect(result.current.plan).toBeUndefined();

    act(() => result.current.select("all"));
    act(() => showOwnPlan());
    expect(result.current.plan).toBe("all");
  });
});
