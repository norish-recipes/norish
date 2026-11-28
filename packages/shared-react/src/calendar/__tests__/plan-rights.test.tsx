import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CalendarEntry } from "../plan-entries";
import { selectEntryRights } from "../../reader/permission-selectors";
import { usePlanRights } from "../plan-rights";
import { usePlanSwitch } from "../plan-switch";

const SMITHS = { id: "11111111-1111-4111-8111-111111111111", name: "The Smiths", expiresAt: null };
const reader = vi.hoisted(() => ({
  householdId: "ours" as string | null,
  planSharers: [] as Array<{ id: string; name: string; expiresAt: Date | null }>,
  recipeSharers: [],
  recipePolicy: { view: "household", edit: "household", delete: "household" } as const,
}));

vi.mock("../../reader/use-household", () => ({
  useHousehold: () => ({ household: { name: "Snug Bowl" } }),
}));
vi.mock("../../reader/use-permissions", () => ({
  usePermissions: <T,>(select: (permissions: typeof reader) => T) => select(reader),
  useRights: () => ({
    isLoading: false,
    ofEntry: (entry: { householdId: string }) => selectEntryRights(reader, entry.householdId),
  }),
}));

const entry = (fields: Partial<CalendarEntry>): CalendarEntry => ({
  id: "entry-1",
  householdId: "ours",
  joinedHouseholdId: null,
  userId: null,
  date: "2026-11-28",
  slot: "Dinner",
  sortOrder: 0,
  itemType: "recipe",
  recipeId: "recipe-1",
  title: null,
  recipeName: "Stew",
  recipeImage: null,
  servings: null,
  calories: null,
  version: 1,
  ...fields,
});

const render = () =>
  renderHook(() => ({ rights: usePlanRights(), plans: usePlanSwitch() })).result;

describe("the calendar's rights answer", () => {
  beforeEach(() => {
    reader.householdId = "ours";
    reader.planSharers = [SMITHS];
  });

  it("allows nothing while the server has not said whose household the Reader is in", () => {
    reader.householdId = null;
    const result = render();

    expect(result.current.rights.canAdd).toBe(false);
    expect(result.current.rights.ofEntry(entry({}))).toMatchObject({
      canChange: false,
      opens: null,
    });
  });

  it("adds, opens and changes the Reader's own entries on their own plan", () => {
    const result = render();

    expect(result.current.rights.canAdd).toBe(true);
    expect(result.current.rights.ofEntry(entry({}))).toMatchObject({
      canChange: true,
      opens: "entry",
      mark: null,
      ringed: false,
    });
  });

  it("adds nothing on the other household's plan, whose recipe opens and whose note does not", () => {
    const result = render();

    act(() => result.current.plans.select({ householdId: SMITHS.id }));

    expect(result.current.rights.canAdd).toBe(false);
    expect(result.current.rights.ofEntry(entry({ householdId: SMITHS.id }))).toMatchObject({
      canChange: false,
      opens: "recipe",
      mark: null,
    });
    expect(
      result.current.rights.ofEntry(
        entry({ householdId: SMITHS.id, itemType: "note", recipeId: null })
      ).opens
    ).toBeNull();
  });

  it("layered, adds to the own plan and marks and rings the shared entries", () => {
    const result = render();

    act(() => result.current.plans.select("all"));

    expect(result.current.rights.canAdd).toBe(true);
    expect(result.current.rights.ofEntry(entry({ householdId: SMITHS.id }))).toMatchObject({
      mark: { kind: "shared", household: SMITHS },
      ringed: true,
    });
    expect(result.current.rights.ofEntry(entry({ joinedWith: SMITHS.id }))).toMatchObject({
      canChange: true,
      mark: { kind: "joined", household: SMITHS },
      ringed: false,
    });
  });

  it("labels both plans for one sharing household and all plans for several", () => {
    const result = render();

    expect(result.current.plans.choices.at(-1)).toMatchObject({ kind: "all", message: "both" });
    reader.planSharers = [SMITHS, { ...SMITHS, id: "22222222-2222-4222-8222-222222222222" }];
    const several = render();

    expect(several.current.plans.choices.at(-1)).toMatchObject({ kind: "all", message: "all" });
  });
});
