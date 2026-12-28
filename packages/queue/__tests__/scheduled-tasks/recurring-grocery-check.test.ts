// @vitest-environment node
/** A recurring grocery due again is unticked, and the household hears what its meals made of it. */
import { expect, it, vi } from "vitest";

import { checkRecurringGroceries } from "@norish/queue/scheduler/recurring-grocery-check";

const recurring = vi.hoisted(() => ({
  getDueRecurringGroceries: vi.fn(),
  uncheckGrocery: vi.fn(),
  updateRecurringGrocery: vi.fn(),
}));
const publish = vi.hoisted(() => vi.fn());

vi.mock("@norish/db/repositories/recurring-groceries", () => recurring);
vi.mock("@norish/shared-server/realtime/groceries", () => ({ groceries: { publish } }));

it("publishes the lines a due grocery's meals changed or took off, after its untick", async () => {
  const changed = [{ id: "mince", amount: 75 }];
  const to = { householdId: "home" };

  recurring.getDueRecurringGroceries.mockResolvedValue([
    {
      grocery: { id: "mince", amount: 300, isDone: true },
      recurringGrocery: {
        id: "weekly",
        householdId: "home",
        nextPlannedFor: "2027-03-01",
        recurrenceRule: "week",
        recurrenceInterval: 1,
        recurrenceWeekday: null,
      },
    },
  ]);
  recurring.uncheckGrocery.mockResolvedValue([
    { changed, deletedIds: [], created: [], shifted: [] },
    { changed: [], deletedIds: ["extra"], created: [], shifted: [] },
  ]);

  expect(await checkRecurringGroceries()).toEqual({ unchecked: 1 });
  expect(publish.mock.calls).toEqual([
    ["recurringUpdated", expect.anything(), to],
    ["updated", { changedGroceries: changed }, to],
    ["deleted", { groceryIds: ["extra"] }, to],
  ]);
});
