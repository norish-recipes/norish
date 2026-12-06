import { describe, expect, it } from "vitest";

import type { PlannedItemFromQuery } from "@norish/shared/contracts";

import { byPlanOrder, planEntries } from "../plan-entries";

const OURS = "ours";
const SMITHS = "smiths";

const entry = (overrides: Partial<PlannedItemFromQuery>): PlannedItemFromQuery => ({
  id: "entry",
  householdId: OURS,
  joinedHouseholdId: null,
  userId: null,
  date: "2026-12-01",
  slot: "Dinner",
  sortOrder: 0,
  itemType: "recipe",
  recipeId: "stew",
  title: null,
  recipeName: "Stew",
  recipeImage: null,
  servings: null,
  calories: null,
  version: 1,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...overrides,
});

describe("a plan's entries as the calendar draws them", () => {
  const source = entry({ id: "theirs", householdId: SMITHS });
  // The read joins an own entry added from a shared one on its day and slot, leaving that out.
  const added = entry({ id: "ours", joinedHouseholdId: SMITHS });
  const unjoined = entry({ id: "ours" });

  it("draws an own entry the read joins with a shared one as one, naming both", () => {
    expect(planEntries([added], OURS, true)).toEqual([{ ...added, joinedWith: SMITHS }]);
  });

  it("draws them as two once the read no longer joins them, the source moved", () => {
    const moved = { ...source, slot: "Lunch" as const };

    expect(planEntries([unjoined, moved], OURS, true)).toEqual([unjoined, { ...moved, rank: 1 }]);
    expect(planEntries([unjoined, { ...source, date: "2026-12-02" }], OURS, true)).toHaveLength(2);
  });

  it("draws each plan's entry alone when only one plan is read", () => {
    expect(planEntries([added], OURS, false)).toEqual([added]);
    expect(planEntries([source], OURS, false)).toEqual([{ ...source, rank: 1 }]);
  });

  it("orders a slot with the reader's own entries first, each plan in its order", () => {
    const shared = planEntries(
      [
        entry({ id: "theirs-0", householdId: SMITHS, sortOrder: 0 }),
        entry({ id: "ours-1", sortOrder: 1 }),
        entry({ id: "ours-0", sortOrder: 0 }),
      ],
      OURS,
      true
    );

    expect(shared.sort(byPlanOrder).map(({ id }) => id)).toEqual(["ours-0", "ours-1", "theirs-0"]);
  });
});
