// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { householdSharesRouter } from "@norish/trpc/routers/household-shares/household-shares";

import {
  createMockAuthedContext,
  createMockHousehold,
  createMockUser,
} from "../calendar/test-utils";
import { households } from "../mocks/realtime/households";

const shareDb = vi.hoisted(() => ({
  acceptHouseholdShare: vi.fn(),
  changeHouseholdShare: vi.fn(),
  createHouseholdShare: vi.fn(),
  endHouseholdShare: vi.fn(),
  extendHouseholdShare: vi.fn(),
  householdShareDto: vi.fn((row: object, householdName: string | null) => ({
    ...row,
    householdName,
  })),
  listHouseholdShares: vi.fn(),
  renewHouseholdShareInvite: vi.fn(),
  viewHouseholdShareInvite: vi.fn(),
}));
const policy = vi.hoisted(() => ({
  getRecipePermissionPolicy: vi.fn(),
}));

vi.mock("@norish/db/repositories/household-shares", () => shareDb);
vi.mock("@norish/shared-server/config/server-config-loader", () => policy);
vi.mock("@norish/shared-server/realtime/households", () => import("../mocks/realtime/households"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

const sharingHouseholdId = crypto.randomUUID();
const receivingHouseholdId = crypto.randomUUID();

const row = (overrides: object = {}) => ({
  id: crypto.randomUUID(),
  version: 2,
  sharingHouseholdId,
  receivingHouseholdId,
  recipes: true,
  mealPlan: true,
  expiryPolicy: "1week",
  expiresAt: null,
  inviteTokenHash: "hash",
  inviteExpiresAt: new Date(),
  acceptedAt: new Date(),
  endedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe("household shares router", () => {
  const user = createMockUser({ id: crypto.randomUUID() });
  const ctx = createMockAuthedContext(user, {
    ...createMockHousehold(),
    id: sharingHouseholdId,
  } as never);
  const caller = () => householdSharesRouter.createCaller(ctx as never);

  beforeEach(() => {
    vi.clearAllMocks();
    policy.getRecipePermissionPolicy.mockResolvedValue({ view: "household" });
  });

  it("answers a new invite's link once and tells only the sharing household", async () => {
    const share = row({ receivingHouseholdId: null, acceptedAt: null });

    shareDb.createHouseholdShare.mockResolvedValue({ share, token: "secret-token" });

    const answer = await caller().create({ recipes: true, mealPlan: false, expiresIn: "1day" });

    expect(answer.url).toBe("/invite/secret-token");
    expect(households.publish).toHaveBeenCalledTimes(1);
    expect(households.publish).toHaveBeenCalledWith(
      "shareChanged",
      { householdId: sharingHouseholdId, shareId: share.id, kind: "created" },
      { householdId: sharingHouseholdId }
    );
    expect(JSON.stringify(vi.mocked(households.publish).mock.calls)).not.toContain("secret-token");
  });

  it("fixes recipes for every write under the Everyone policy, and only then", async () => {
    policy.getRecipePermissionPolicy.mockResolvedValue({ view: "everyone" });
    shareDb.createHouseholdShare.mockResolvedValue({ share: row(), token: "t" });
    shareDb.changeHouseholdShare.mockResolvedValue({ share: row() });
    shareDb.extendHouseholdShare.mockResolvedValue({ share: row() });
    shareDb.acceptHouseholdShare.mockResolvedValue({ share: row(), ended: null });
    const ref = { id: crypto.randomUUID(), version: 1 };
    const what = { recipes: true, mealPlan: true };

    await caller().create({ ...what, expiresIn: "1day" });
    await caller().change({ ...ref, ...what });
    await caller().extend({ ...ref, ...what, expiresIn: "1day" });
    await caller().accept({ token: "t" });

    expect(shareDb.createHouseholdShare).toHaveBeenCalledWith(user.id, expect.anything(), {
      recipesFixed: true,
    });
    expect(shareDb.changeHouseholdShare).toHaveBeenCalledWith(
      user.id,
      expect.anything(),
      expect.anything(),
      { recipesFixed: true }
    );
    expect(shareDb.extendHouseholdShare).toHaveBeenCalledWith(
      user.id,
      expect.anything(),
      expect.anything(),
      { recipesFixed: true }
    );
    expect(shareDb.acceptHouseholdShare).toHaveBeenCalledWith(user.id, "t");

    policy.getRecipePermissionPolicy.mockResolvedValue({ view: "household" });
    await caller().change({ ...ref, ...what });
    expect(shareDb.changeHouseholdShare).toHaveBeenLastCalledWith(
      user.id,
      expect.anything(),
      expect.anything(),
      { recipesFixed: false }
    );
  });

  it("refuses a write that would open nothing once recipes are fixed", async () => {
    shareDb.createHouseholdShare.mockResolvedValue({ refused: "empty" });

    await expect(
      caller().create({ recipes: true, mealPlan: false, expiresIn: "1day" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("refuses a share of nothing", async () => {
    await expect(
      caller().create({ recipes: false, mealPlan: false, expiresIn: "1day" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("refuses a member's write and a stale one", async () => {
    shareDb.endHouseholdShare.mockResolvedValueOnce({ refused: "forbidden" });
    shareDb.endHouseholdShare.mockResolvedValueOnce({ refused: "stale" });
    const ref = { id: crypto.randomUUID(), version: 1 };

    await expect(caller().end(ref)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller().end(ref)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(households.publish).not.toHaveBeenCalled();
  });

  it("announces an accepted share to both households, and the expired one it ended", async () => {
    const share = row();
    const ended = row();

    shareDb.acceptHouseholdShare.mockResolvedValue({ share, ended });

    await caller().accept({ token: "t" });

    expect(vi.mocked(households.publish).mock.calls).toEqual([
      [
        "shareChanged",
        { householdId: sharingHouseholdId, shareId: ended.id, kind: "ended" },
        { householdId: sharingHouseholdId },
      ],
      [
        "shareChanged",
        { householdId: receivingHouseholdId, shareId: ended.id, kind: "ended" },
        { householdId: receivingHouseholdId },
      ],
      [
        "shareChanged",
        { householdId: sharingHouseholdId, shareId: share.id, kind: "accepted" },
        { householdId: sharingHouseholdId },
      ],
      [
        "shareChanged",
        { householdId: receivingHouseholdId, shareId: share.id, kind: "accepted" },
        { householdId: receivingHouseholdId },
      ],
    ]);
  });

  it.each([
    ["not-admin", "FORBIDDEN", "Only the household admin can accept"],
    ["used", "BAD_REQUEST", "This invite has already been used"],
  ])("refuses an accept that is %s with its outcome only", async (refused, code, message) => {
    shareDb.acceptHouseholdShare.mockResolvedValue({ refused });

    await expect(caller().accept({ token: "t" })).rejects.toMatchObject({ code, message });
    expect(households.publish).not.toHaveBeenCalled();
  });
});
