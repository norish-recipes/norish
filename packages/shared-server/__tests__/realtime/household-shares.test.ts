// @vitest-environment node
import { expect, it, vi } from "vitest";

import { announceHouseholdRenamed } from "@norish/shared-server/realtime/household-shares";

const published = vi.hoisted(() => [] as unknown[][]);

vi.mock("@norish/db/repositories/household-shares", () => ({
  listAcceptedShares: async () => [
    { id: "given", sharingHouseholdId: "smiths", receivingHouseholdId: "joneses" },
    { id: "received", sharingHouseholdId: "browns", receivingHouseholdId: "smiths" },
  ],
}));
vi.mock("@norish/shared-server/realtime/households", () => ({
  households: { publish: async (...args: unknown[]) => void published.push(args) },
}));

it("tells each share partner, either way and not the renamed household, that its share changed", async () => {
  await announceHouseholdRenamed("smiths");

  expect(published).toEqual([
    [
      "shareChanged",
      { householdId: "joneses", shareId: "given", kind: "changed" },
      { householdId: "joneses" },
    ],
    [
      "shareChanged",
      { householdId: "browns", shareId: "received", kind: "changed" },
      { householdId: "browns" },
    ],
  ]);
});
