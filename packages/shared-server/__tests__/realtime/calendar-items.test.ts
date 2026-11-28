// @vitest-environment node
import { expect, it, vi } from "vitest";

import {
  announcePlannedRecipesChanged,
  announceSharedPlansChanged,
  publishCalendarItemEvent,
} from "../../src/realtime/calendar-items";

const getHouseholdsSharedTo = vi.hoisted(() => vi.fn());
const listPlansNaming = vi.hoisted(() => vi.fn());
const publish = vi.hoisted(() => vi.fn(async () => {}));

vi.mock("@norish/db/repositories/household-shares", () => ({ getHouseholdsSharedTo }));
vi.mock("@norish/db/repositories/planned-items", () => ({ listPlansNaming }));
vi.mock("@norish/shared-server/realtime/calendar", () => ({ calendar: { publish } }));

it("never fails or holds the write an announcement to share receivers follows", async () => {
  getHouseholdsSharedTo.mockRejectedValue(new Error("lookup failed"));
  listPlansNaming.mockReturnValue(new Promise(() => {}));

  expect(() => announceSharedPlansChanged(["ours"])).not.toThrow();
  expect(() => announcePlannedRecipesChanged(["stew"])).not.toThrow();
  await expect(
    publishCalendarItemEvent("itemDeleted", { itemId: "i1", date: "d", slot: "Dinner" }, "ours")
  ).resolves.toBeUndefined();
  await vi.waitFor(() => expect(getHouseholdsSharedTo).toHaveBeenCalledTimes(2));
});

it("tells each receiving household once, however many plans of a bulk write share with it", async () => {
  getHouseholdsSharedTo.mockReset();
  publish.mockClear();
  getHouseholdsSharedTo.mockResolvedValue(["smiths"]);

  announceSharedPlansChanged(["ours", "ours", "ours"]);

  await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
  expect(publish).toHaveBeenCalledWith(
    "sharedPlanChanged",
    { householdId: "ours" },
    { householdId: "smiths" }
  );
});
