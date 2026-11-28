// @vitest-environment node
import { expect, it, vi } from "vitest";

import type { HouseholdShareRow } from "@norish/db/repositories/household-shares";

import {
  announceHouseholdJoin,
  announceMembershipChange,
} from "../../src/realtime/household-membership";

const announceHouseholdShare = vi.hoisted(() => vi.fn());
const published = vi.hoisted(() => [] as unknown[][]);
const receivers = vi.hoisted(() => new Map<string, string[]>());

vi.mock("@norish/shared-server/realtime/recipes", () => ({
  recipes: { publish: async (...args: unknown[]) => void published.push(["recipe", ...args]) },
}));
vi.mock("@norish/shared-server/realtime/cookbooks", () => ({
  cookbooks: { publish: async (...args: unknown[]) => void published.push(["cookbook", ...args]) },
}));
vi.mock("@norish/shared-server/realtime/audience", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/realtime/audience")>()),
  shareAudiences: async (householdId: string) =>
    (receivers.get(householdId) ?? []).map((id) => ({ viewPolicy: "household", householdId: id })),
}));

vi.mock("@norish/shared-server/realtime/household-shares", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/shared-server/realtime/household-shares")>()),
  announceHouseholdShare,
}));
vi.mock("@norish/shared-server/cache/household", () => ({
  invalidateHouseholdCacheForUsers: async () => {},
}));
vi.mock("@norish/shared-server/realtime/connection", () => ({
  emitConnectionInvalidation: async () => {},
}));
vi.mock("@norish/shared-server/realtime/households", () => ({
  households: {
    publish: async (...args: unknown[]) => void published.push(["household", ...args]),
  },
}));
vi.mock("@norish/shared-server/realtime/resume", () => ({ bumpViewEpoch: async () => {} }));
vi.mock("@norish/shared-server/realtime/calendar-items", () => ({
  announceSharedPlansChanged: async (households: string[]) =>
    void published.push(["plans", ...households]),
}));

it("tells every later household a share ended when one announcement fails, and still joins", async () => {
  const shares = [{ id: "s1" }, { id: "s2" }] as unknown as HouseholdShareRow[];

  announceHouseholdShare.mockRejectedValueOnce(new Error("publish failed"));
  announceHouseholdShare.mockResolvedValueOnce(undefined);

  await expect(
    announceHouseholdJoin({
      householdId: "h1",
      user: { id: "u1", name: async () => "Ann", version: 1 },
      memberIds: ["u2"],
      reason: "household-joined",
      leftHouseholdId: "h0",
      removedShares: shares,
      moved: { from: "h0", to: "h1", recipeIds: [], cookbookIds: [], planEntries: false },
    })
  ).resolves.toBeUndefined();
  await vi.waitFor(() => expect(announceHouseholdShare).toHaveBeenCalledTimes(2));
  expect(announceHouseholdShare).toHaveBeenLastCalledWith(shares[1], "ended", { except: "h0" });
});

it("tells both households' share receivers, with no content, that their shared view changed", async () => {
  receivers.set("old", ["joneses", "browns"]);
  receivers.set("new", ["browns", "greens"]);
  published.length = 0;

  await announceMembershipChange(
    {
      userId: "u1",
      reason: "household-left",
      affectedUserIds: ["u2"],
      moved: {
        from: "old",
        to: "new",
        recipeIds: ["stew"],
        cookbookIds: ["book"],
        planEntries: false,
      },
    },
    {}
  );

  // One signal a receiving household, naming only it: no recipe, no cookbook, no id of either.
  expect(published).toEqual([
    ...["joneses", "browns", "greens"].map((householdId) => [
      "household",
      "sharedViewChanged",
      { householdId },
      { householdId },
    ]),
    // The plans either side shares hear their moved recipes changed what they name.
    ["plans", "old", "new"],
  ]);
});

it("tells no shared plan of moved cookbooks alone", async () => {
  published.length = 0;

  await announceMembershipChange(
    {
      userId: "u1",
      reason: "household-left",
      affectedUserIds: [],
      moved: { from: "old", to: "new", recipeIds: [], cookbookIds: ["book"], planEntries: false },
    },
    {}
  );

  expect(published.some(([kind]) => kind === "plans")).toBe(false);
});

it("tells the shared plans either side when only plan entries moved", async () => {
  receivers.set("old", ["joneses"]);
  published.length = 0;

  await announceMembershipChange(
    {
      userId: "u1",
      reason: "household-joined",
      affectedUserIds: [],
      moved: { from: "old", to: "new", recipeIds: [], cookbookIds: [], planEntries: true },
    },
    {}
  );

  // Nothing they view through a recipe share changed.
  expect(published).toEqual([["plans", "old", "new"]]);
});

it("announces nothing across shares when nothing moved", async () => {
  receivers.set("old", ["joneses"]);
  published.length = 0;

  await announceMembershipChange(
    {
      userId: "u1",
      reason: "household-left",
      affectedUserIds: [],
      moved: { from: "old", to: "new", recipeIds: [], cookbookIds: [], planEntries: false },
    },
    {}
  );

  expect(published).toEqual([]);
});
