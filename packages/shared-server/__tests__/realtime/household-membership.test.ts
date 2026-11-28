// @vitest-environment node
import { expect, it, vi } from "vitest";

import type { HouseholdShareRow } from "@norish/db/repositories/household-shares";

import { announceHouseholdJoin } from "../../src/realtime/household-membership";

const announceHouseholdShare = vi.hoisted(() => vi.fn());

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
    })
  ).resolves.toBeUndefined();
  await vi.waitFor(() => expect(announceHouseholdShare).toHaveBeenCalledTimes(2));
  expect(announceHouseholdShare).toHaveBeenLastCalledWith(shares[1], "ended", { except: "h0" });
});
