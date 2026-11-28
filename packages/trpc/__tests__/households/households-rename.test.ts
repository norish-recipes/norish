// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { householdsRouter } from "@norish/trpc/routers/households/households";

import {
  createMockAuthedContext,
  createMockHousehold,
  createMockUser,
} from "../calendar/test-utils";
import { households } from "../mocks/realtime/households";

const householdDb = vi.hoisted(() => ({
  getHouseholdAllergyNames: vi.fn(),
  getHouseholdForUser: vi.fn(),
  isUserHouseholdAdmin: vi.fn(),
  joinHousehold: vi.fn(),
  kickUserFromHousehold: vi.fn(),
  moveToHouseholdOfOne: vi.fn(),
  regenerateJoinCode: vi.fn(),
  renameHousehold: vi.fn(),
  transferHouseholdAdmin: vi.fn(),
}));
const announceHouseholdRenamed = vi.hoisted(() => vi.fn());
const naming = vi.hoisted(() => ({
  claimsNameHouseholds: vi.fn(() => false),
  newHouseholdName: vi.fn(() => "Cosy Kettle"),
}));

vi.mock("@norish/db", () => householdDb);
vi.mock("@norish/auth/household-name", () => naming);
vi.mock("../../src/routers/caldav/sync-service", () => ({ chaseLeftBehindEvents: vi.fn() }));
vi.mock("@norish/shared-server/cache/household", () => ({
  invalidateHouseholdCacheForUsers: vi.fn(),
}));
vi.mock("@norish/shared-server/realtime/household-shares", () => ({ announceHouseholdRenamed }));
vi.mock("@norish/shared-server/realtime/households", () => import("../mocks/realtime/households"));
vi.mock("@norish/shared-server/realtime/connection", () => import("../mocks/realtime/connection"));
vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getRecipePermissionPolicy: vi.fn().mockResolvedValue({ view: "household" }),
}));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

describe("household rename", () => {
  const user = createMockUser({ id: crypto.randomUUID() });
  const householdId = crypto.randomUUID();
  const ctx = createMockAuthedContext(user, { ...createMockHousehold(), id: householdId } as never);
  const caller = () => householdsRouter.createCaller(ctx as never);

  beforeEach(() => {
    vi.clearAllMocks();
    naming.claimsNameHouseholds.mockReturnValue(false);
    householdDb.isUserHouseholdAdmin.mockResolvedValue(true);
    householdDb.renameHousehold.mockResolvedValue({
      applied: true,
      stale: false,
      value: { name: "The Burrow", version: 2 },
    });
  });

  it("renames to the trimmed name and tells every member", async () => {
    await caller().rename({ householdId, name: "  The Burrow ", version: 1 });

    expect(householdDb.renameHousehold).toHaveBeenCalledWith(householdId, user.id, "The Burrow", 1);
    expect(households.publish).toHaveBeenCalledWith(
      "renamed",
      { householdId, name: "The Burrow", version: 2 },
      { householdId }
    );
  });

  it("tells the households it shares with, either way, that their shares changed", async () => {
    await caller().rename({ householdId, name: "The Burrow", version: 1 });

    expect(announceHouseholdRenamed).toHaveBeenCalledWith(householdId);
  });

  it("refuses a member", async () => {
    householdDb.isUserHouseholdAdmin.mockResolvedValue(false);

    await expect(caller().rename({ householdId, name: "Ours", version: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(householdDb.renameHousehold).not.toHaveBeenCalled();
  });

  it("refuses everyone on a claim instance", async () => {
    naming.claimsNameHouseholds.mockReturnValue(true);

    await expect(caller().rename({ householdId, name: "Ours", version: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(householdDb.renameHousehold).not.toHaveBeenCalled();
  });

  it.each([
    ["empty", "   "],
    ["too long", "a".repeat(51)],
  ])("refuses an %s name", async (_case, name) => {
    await expect(caller().rename({ householdId, name, version: 1 })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(householdDb.renameHousehold).not.toHaveBeenCalled();
  });

  it("refuses a rename over one the admin has not seen", async () => {
    householdDb.renameHousehold.mockResolvedValue({ applied: false, stale: true });

    await expect(caller().rename({ householdId, name: "Ours", version: 1 })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(households.publish).not.toHaveBeenCalled();
    expect(announceHouseholdRenamed).not.toHaveBeenCalled();
  });

  it("tells the reader whether claims name the households", async () => {
    naming.claimsNameHouseholds.mockReturnValue(true);
    householdDb.getHouseholdForUser.mockResolvedValue({
      id: householdId,
      name: "My household",
      adminUserId: user.id,
      version: 1,
      users: [{ id: user.id, name: "Ada", version: 1 }],
    });
    householdDb.getHouseholdAllergyNames.mockResolvedValue([]);

    expect(await caller().get()).toMatchObject({ claimsNameHouseholds: true });
  });
});
