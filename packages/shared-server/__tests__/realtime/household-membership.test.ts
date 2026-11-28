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
vi.mock("@norish/db/repositories/recipes", () => ({
  listDashboardRecipesByIds: async (ids: string[]) =>
    ids.map((id) => ({ id, householdId: "new", averageRating: 5, ratingCount: 1 })),
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({
  getCookbookRow: async (id: string) => ({ id, householdId: "new", title: "Weeknights" }),
}));

vi.mock("@norish/shared-server/realtime/household-shares", () => ({ announceHouseholdShare }));
vi.mock("@norish/shared-server/cache/household", () => ({
  invalidateHouseholdCacheForUsers: async () => {},
}));
vi.mock("@norish/shared-server/realtime/connection", () => ({
  emitConnectionInvalidation: async () => {},
}));
vi.mock("@norish/shared-server/realtime/households", () => ({
  households: { publish: async () => {} },
}));
vi.mock("@norish/shared-server/realtime/resume", () => ({ bumpViewEpoch: async () => {} }));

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
      moved: { from: "h0", to: "h1", recipeIds: [], cookbookIds: [] },
    })
  ).resolves.toBeUndefined();
  await vi.waitFor(() => expect(announceHouseholdShare).toHaveBeenCalledTimes(2));
  expect(announceHouseholdShare).toHaveBeenLastCalledWith(shares[1], "ended", { except: "h0" });
});

it("tells the old household's shares what went with its Owner, and the new one's what came", async () => {
  receivers.set("old", ["joneses"]);
  receivers.set("new", ["browns"]);
  published.length = 0;

  await announceMembershipChange(
    {
      userId: "u1",
      reason: "household-left",
      affectedUserIds: ["u2"],
      moved: { from: "old", to: "new", recipeIds: ["stew"], cookbookIds: ["book"] },
    },
    {}
  );

  const joneses = { viewPolicy: "household", householdId: "joneses" };
  const browns = { viewPolicy: "household", householdId: "browns" };

  expect(published).toEqual([
    ["recipe", "deleted", { ids: ["stew"] }, joneses],
    ["cookbook", "deleted", { id: "book" }, joneses],
    [
      "recipe",
      "recipeBatchCreated",
      { recipes: [{ id: "stew", householdId: "new", averageRating: null, ratingCount: 0 }] },
      browns,
    ],
    [
      "cookbook",
      "created",
      { cookbook: { id: "book", householdId: "new", title: "Weeknights" } },
      browns,
    ],
  ]);
});
