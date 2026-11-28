// @vitest-environment node
/**
 * The cookbook router's permission contract.
 *
 * Cookbooks reuse the recipe permission policy (ADR-0027), so what is worth
 * pinning here is that update and delete ask it for `edit` and `delete` of
 * the cookbook's household, and that a refusal is a refusal rather than a
 * silent no-op.
 */

import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCookbook,
  deleteCookbookById,
  getCookbookRow,
  listCookbooks,
  updateCookbook,
  withMemberSummaries,
} from "../mocks/cookbooks-repository";
import { resetHouseholdSharesMocks, sharedTo } from "../mocks/household-shares";
import { canAccessResource, policy, resetPermissionsMocks } from "../mocks/permissions";
import { cookbooks } from "../mocks/realtime/cookbooks";
import { createMockHousehold, createMockUser } from "../recipes/test-utils";

vi.mock("@norish/db/repositories/household-shares", () => import("../mocks/household-shares"));
vi.mock("@norish/db/repositories/cookbooks", () => import("../mocks/cookbooks-repository"));
vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/shared-server/realtime/cookbooks", () => import("../mocks/realtime/cookbooks"));
vi.mock("@norish/shared-server/config/server-config-loader", () => import("../mocks/config"));
vi.mock("@norish/shared-server/media/storage", () => ({
  saveCookbookImageBytes: vi.fn(),
  sweepCookbookImages: vi.fn(),
}));
// The auth middleware resolves the household itself; the test hands it one on
// the base context so nothing reaches the cache or Valkey.
vi.mock("@norish/shared-server/cache/household", () => ({
  getCachedHouseholdForUser: vi.fn().mockResolvedValue(null),
}));

const { sweepCookbookImages } = await import("@norish/shared-server/media/storage");
const { cookbooksRouter } = await import("../../src/routers/cookbooks");
const { router, createCallerFactory } = await import("../../src/trpc");

const appRouter = router({ cookbooks: cookbooksRouter });

function callerFor(user = createMockUser()) {
  const household = createMockHousehold();
  // The real base context shape: the authed middleware derives householdId,
  // and its members from it, so the procedures under test
  // see exactly what they see in production.
  const ctx = {
    user,
    household: { id: household.id, name: household.name, users: household.users },
    connectionId: null,
    operationId: null,
  };

  return { caller: createCallerFactory(appRouter)(ctx as never), ctx };
}

function cookbookRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    userId: "test-user-id",
    householdId: "test-household-id",
    title: "Weeknights",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    version: 1,
    ...overrides,
  };
}

function cookbookSummary(overrides: Record<string, unknown> = {}) {
  return { ...cookbookRow(), memberCount: 0, coverImages: [], ...overrides };
}

describe("cookbook procedures", () => {
  beforeEach(() => {
    resetPermissionsMocks();
    resetHouseholdSharesMocks();
  });

  describe("create", () => {
    it("stores a title against the caller and echoes the new cookbook", async () => {
      const summary = cookbookSummary();

      createCookbook.mockResolvedValue(summary);
      getCookbookRow.mockResolvedValue(cookbookRow());

      const { caller } = callerFor();
      const result = await caller.cookbooks.create({ title: "Weeknights" });

      expect(createCookbook).toHaveBeenCalledWith({
        id: undefined,
        userId: "test-user-id",
        title: "Weeknights",
      });
      expect(result.id).toBe(summary.id);
      // The default mocked policy is `household`, so the echo goes there.
      expect(cookbooks.publish).toHaveBeenCalledWith(
        "created",
        { cookbook: summary },
        { viewPolicy: "household", householdId: "test-household-id" }
      );
    });

    it("honours a client-minted id, so filing queued behind it lands", async () => {
      const id = "22222222-2222-4222-8222-222222222222";

      createCookbook.mockResolvedValue(cookbookSummary({ id }));

      const { caller } = callerFor();

      await caller.cookbooks.create({ id, title: "Christmas" });

      expect(createCookbook).toHaveBeenCalledWith(
        expect.objectContaining({ id, title: "Christmas" })
      );
    });

    it.each([
      ["its Owner's move overtook", "NH001"],
      ["that lost a deadlock", "40P01"],
    ])("refuses a create %s as a conflict to retry", async (_, code) => {
      createCookbook.mockRejectedValue(
        new Error("Failed query: insert into cookbooks", {
          cause: Object.assign(new Error("refused"), { code }),
        })
      );

      const { caller } = callerFor();

      // 503, which the Outbox retries; any other conflict stays a 409 it parks.
      await expect(caller.cookbooks.create({ title: "Racing" })).rejects.toMatchObject({
        code: "SERVICE_UNAVAILABLE",
        message: "Changed meanwhile, try again",
      });
    });
  });

  describe("update", () => {
    it("asks the policy for edit rights and renames when granted", async () => {
      const row = cookbookRow({ userId: "someone-else", householdId: "another-household" });

      policy.edit = "everyone";
      getCookbookRow.mockResolvedValue(row);
      updateCookbook.mockResolvedValue({
        applied: true,
        stale: false,
        value: { ...row, title: "Christmas baking", version: 2 },
      });
      withMemberSummaries.mockResolvedValue([
        cookbookSummary({ userId: "someone-else", title: "Christmas baking", version: 2 }),
      ]);

      const { caller } = callerFor();
      const result = await caller.cookbooks.update({
        id: row.id,
        version: 1,
        title: "Christmas baking",
      });

      expect(canAccessResource).toHaveBeenCalledWith(
        "edit",
        "test-household-id",
        "another-household"
      );
      expect(result?.title).toBe("Christmas baking");
    });

    it("announces the row, not the actor's view of its members, across the household's shares", async () => {
      const row = cookbookRow({ householdId: "test-household-id" });
      const renamed = { ...row, title: "Weeknights", version: 2 };

      sharedTo.push("joneses");
      getCookbookRow.mockResolvedValue(row);
      updateCookbook.mockResolvedValue({ applied: true, stale: false, value: renamed });
      withMemberSummaries.mockResolvedValue([
        cookbookSummary({ title: "Weeknights", version: 2, memberTitles: ["A shared stew"] }),
      ]);

      await callerFor().caller.cookbooks.update({ id: row.id, version: 1, title: "Weeknights" });

      expect(cookbooks.publish).toHaveBeenCalledWith(
        "updated",
        { cookbook: renamed },
        { viewPolicy: "household", householdId: "test-household-id", sharedWith: ["joneses"] }
      );
    });

    it("refuses a reader the policy will not let edit", async () => {
      getCookbookRow.mockResolvedValue(
        cookbookRow({ userId: "someone-else", householdId: "another-household" })
      );

      const { caller } = callerFor();

      await expect(
        caller.cookbooks.update({ id: cookbookRow().id, version: 1, title: "Mine now" })
      ).rejects.toThrow(TRPCError);
      expect(updateCookbook).not.toHaveBeenCalled();
    });

    it("drops a stale rename rather than clobbering a concurrent one", async () => {
      const row = cookbookRow();

      getCookbookRow.mockResolvedValue(row);
      updateCookbook.mockResolvedValue({ applied: false, stale: true });

      const { caller } = callerFor();

      await expect(
        caller.cookbooks.update({ id: row.id, version: 1, title: "Too late" })
      ).resolves.toBeNull();
      expect(cookbooks.publish).not.toHaveBeenCalled();
    });

    it("saves an image uploaded for this cookbook and sweeps the rest", async () => {
      const row = cookbookRow();
      const image = `/cookbooks/${row.id}/cover.jpg`;

      getCookbookRow.mockResolvedValue(row);
      updateCookbook.mockResolvedValue({
        applied: true,
        stale: false,
        value: { ...row, image, version: 2 },
      });
      withMemberSummaries.mockResolvedValue([cookbookSummary({ image, version: 2 })]);

      const { caller } = callerFor();

      await caller.cookbooks.update({ id: row.id, version: 1, title: row.title, image });

      expect(updateCookbook).toHaveBeenCalledWith(row.id, { title: row.title, image }, 1);
      expect(sweepCookbookImages).toHaveBeenCalledWith(row.id, image);
    });

    it("refuses an image that was not uploaded for this cookbook", async () => {
      const { caller } = callerFor();
      const id = cookbookRow().id;

      for (const image of [
        "https://tracker.example/pixel.gif",
        "/cookbooks/22222222-2222-4222-8222-222222222222/cover.jpg",
        `/cookbooks/${id}/../../avatars/x.jpg`,
      ]) {
        await expect(
          caller.cookbooks.update({ id, version: 1, title: "Weeknights", image })
        ).rejects.toThrow(TRPCError);
      }
      expect(updateCookbook).not.toHaveBeenCalled();
    });
  });

  describe("remove", () => {
    it("asks the policy for delete rights", async () => {
      const row = cookbookRow({ userId: "someone-else", householdId: "another-household" });

      policy.delete = "everyone";
      getCookbookRow.mockResolvedValue(row);
      // The row went from the household its Owner moved to after the check.
      deleteCookbookById.mockResolvedValue({ applied: true, stale: false, value: "moved-to" });

      const { caller } = callerFor();

      await expect(caller.cookbooks.remove({ id: row.id, version: 1 })).resolves.toEqual({
        id: row.id,
        deleted: true,
      });
      expect(cookbooks.publish).toHaveBeenCalledWith(
        "deleted",
        { id: row.id },
        { viewPolicy: "household", householdId: "moved-to" }
      );
      expect(canAccessResource).toHaveBeenCalledWith(
        "delete",
        "test-household-id",
        "another-household"
      );
    });

    it("refuses a reader the policy will not let delete", async () => {
      getCookbookRow.mockResolvedValue(
        cookbookRow({ userId: "someone-else", householdId: "another-household" })
      );

      const { caller } = callerFor();

      await expect(caller.cookbooks.remove({ id: cookbookRow().id, version: 1 })).rejects.toThrow(
        TRPCError
      );
      expect(deleteCookbookById).not.toHaveBeenCalled();
    });

    it("reports a cookbook that is not there as not found", async () => {
      getCookbookRow.mockResolvedValue(null);

      const { caller } = callerFor();

      await expect(caller.cookbooks.remove({ id: cookbookRow().id, version: 1 })).rejects.toThrow(
        /not found/i
      );
    });
  });

  describe("list", () => {
    it("pages the viewer's own cookbooks and reports the next cursor", async () => {
      listCookbooks.mockResolvedValue({ cookbooks: [cookbookSummary()], total: 3 });

      const { caller } = callerFor();
      const result = await caller.cookbooks.list({ cursor: 0, limit: 1 });

      expect(listCookbooks).toHaveBeenCalledWith(
        { userId: "test-user-id", householdId: "test-household-id" },
        { limit: 1, offset: 0, search: undefined, sortMode: "dateDesc" }
      );
      expect(result.nextCursor).toBe(1);
      expect(result.total).toBe(3);
    });
  });
});
