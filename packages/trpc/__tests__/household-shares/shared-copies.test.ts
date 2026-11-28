// @vitest-environment node
/** Save and Open copy on a recipe or cookbook the household views only through a Household
 * Share (ADR-0045): a copy as from a Share Link, reused once saved, never offered on its own. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { householdSharesRouter } from "@norish/trpc/routers/household-shares/household-shares";

import {
  createMockAuthedContext,
  createMockHousehold,
  createMockUser,
} from "../calendar/test-utils";
import { policy, resetPermissionsMocks, sharers } from "../mocks/permissions";

const RECIPE = "11111111-1111-4111-8111-111111111111";
const COOKBOOK = "22222222-2222-4222-8222-222222222222";
const COPY = "33333333-3333-4333-8333-333333333333";
const SHARER = "sharing-household";

const repos = vi.hoisted(() => ({
  getRecipeHouseholdIds: vi.fn(),
  recipeCopyState: vi.fn(),
  getCookbookRow: vi.fn(),
  listCookbookMemberIds: vi.fn(),
  cookbookCopyState: vi.fn(),
  saveRecipeCopies: vi.fn(),
  saveCookbookCopy: vi.fn(),
  getHouseholdsSharingWith: vi.fn(),
  getPlannedItemHouseholdId: vi.fn(),
  plannedItemCopyState: vi.fn(),
  getSharedPlanEntryRecipe: vi.fn(),
  planFromEntry: vi.fn(),
  sharedPlanRecipeIds: vi.fn(),
}));

vi.mock("@norish/auth/permissions", () => import("../mocks/permissions"));
vi.mock("@norish/db/repositories/household-shares", () => ({
  getHouseholdsSharingWith: repos.getHouseholdsSharingWith,
}));
vi.mock("@norish/db/repositories/planned-items", () => ({
  getPlannedItemHouseholdId: repos.getPlannedItemHouseholdId,
  plannedItemCopyState: repos.plannedItemCopyState,
}));
vi.mock("@norish/db/repositories/share-links", () => ({
  getSharedPlanEntryRecipe: repos.getSharedPlanEntryRecipe,
}));
vi.mock("../../src/routers/calendar/plan-from-entry", () => ({
  planFromEntry: repos.planFromEntry,
}));
vi.mock("@norish/db/repositories/recipes", () => ({
  getRecipeHouseholdIds: repos.getRecipeHouseholdIds,
  recipeCopyState: repos.recipeCopyState,
  sharedPlanRecipeIds: repos.sharedPlanRecipeIds,
}));
vi.mock("@norish/db/repositories/cookbooks", () => ({
  getCookbookRow: repos.getCookbookRow,
  listCookbookMemberIds: repos.listCookbookMemberIds,
}));
vi.mock("@norish/db/repositories/share-link-copies", () => ({
  cookbookCopyState: repos.cookbookCopyState,
  HOUSEHOLD_SHARE: { via: "householdShare" },
}));
vi.mock("../../src/routers/share-links/save-copy", () => ({
  saveRecipeCopies: repos.saveRecipeCopies,
  saveCookbookCopy: repos.saveCookbookCopy,
}));
vi.mock("@norish/shared-server/config/server-config-loader", () => import("../mocks/config"));
vi.mock("@norish/shared-server/realtime/households", () => import("../mocks/realtime/households"));
vi.mock("@norish/shared-server/logger", () => ({
  trpcLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  createLogger: () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

describe("saving what a Household Share shows", () => {
  const user = createMockUser({ id: crypto.randomUUID() });
  const household = createMockHousehold();
  const caller = () =>
    householdSharesRouter.createCaller(createMockAuthedContext(user, household) as never);

  beforeEach(() => {
    vi.clearAllMocks();
    resetPermissionsMocks();
    policy.view = "household";
    sharers.push(SHARER);
    repos.getRecipeHouseholdIds.mockResolvedValue(new Map([[RECIPE, SHARER]]));
    repos.recipeCopyState.mockResolvedValue({ own: false, id: null });
    repos.getCookbookRow.mockResolvedValue({ id: COOKBOOK, householdId: SHARER, title: "W" });
    repos.cookbookCopyState.mockResolvedValue({ own: false, id: null });
    repos.sharedPlanRecipeIds.mockResolvedValue(new Set());
  });

  it("offers Save on a shared recipe, read by the share and no link", async () => {
    await expect(caller().copy({ kind: "recipe", id: RECIPE })).resolves.toEqual({ saved: null });
    expect(repos.recipeCopyState).toHaveBeenCalledWith(household.id, RECIPE, {
      via: "householdShare",
    });
  });

  it("saves the copy as from a Share Link, remembered by the recipe it came from", async () => {
    repos.saveRecipeCopies.mockResolvedValue([{ sourceId: RECIPE, recipeId: COPY }]);

    await expect(caller().save({ kind: "recipe", id: RECIPE })).resolves.toEqual({
      kind: "recipe",
      id: COPY,
      original: false,
    });
    expect(repos.saveRecipeCopies).toHaveBeenCalledWith(expect.anything(), [
      { recipeId: RECIPE, savedFrom: { source: { via: "householdShare" }, recipeId: RECIPE } },
    ]);
  });

  it("opens the copy the household holds instead of saving another", async () => {
    repos.recipeCopyState.mockResolvedValue({ own: false, id: COPY });

    await expect(caller().copy({ kind: "recipe", id: RECIPE })).resolves.toEqual({
      saved: { kind: "recipe", id: COPY, original: false },
    });
    await expect(caller().save({ kind: "recipe", id: RECIPE })).resolves.toEqual({
      kind: "recipe",
      id: COPY,
      original: false,
    });
    expect(repos.saveRecipeCopies).not.toHaveBeenCalled();
  });

  it("saves a shared cookbook with the recipes the reader sees in it", async () => {
    repos.listCookbookMemberIds.mockResolvedValue([RECIPE]);
    repos.saveCookbookCopy.mockResolvedValue(COPY);

    await expect(caller().save({ kind: "cookbook", id: COOKBOOK })).resolves.toEqual({
      kind: "cookbook",
      id: COPY,
      original: false,
    });
    expect(repos.saveCookbookCopy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: COOKBOOK }),
      { via: "householdShare" },
      [RECIPE]
    );
  });

  it("offers nothing on the household's own recipe, and refuses saving it", async () => {
    repos.getRecipeHouseholdIds.mockResolvedValue(new Map([[RECIPE, household.id]]));

    await expect(caller().copy({ kind: "recipe", id: RECIPE })).resolves.toBeNull();
    await expect(caller().save({ kind: "recipe", id: RECIPE })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });

  it("answers a recipe out of view, its share ended, as gone", async () => {
    sharers.length = 0;

    await expect(caller().copy({ kind: "recipe", id: RECIPE })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("offers nothing under the Everyone policy, where the reader may use the recipe", async () => {
    policy.view = "everyone";

    await expect(caller().copy({ kind: "recipe", id: RECIPE })).resolves.toBeNull();
  });

  describe("a planned recipe on a plan shared with the household", () => {
    const ENTRY = "44444444-4444-4444-8444-444444444444";
    const place = { date: "2026-12-01", slot: "Dinner" as const };

    beforeEach(() => {
      sharers.length = 0;
      repos.getHouseholdsSharingWith.mockResolvedValue([
        { id: SHARER, name: "The Smiths", expiresAt: null },
      ]);
      repos.getPlannedItemHouseholdId.mockResolvedValue(SHARER);
      repos.getSharedPlanEntryRecipe.mockResolvedValue({ recipeId: RECIPE, place });
      repos.sharedPlanRecipeIds.mockResolvedValue(new Set([RECIPE]));
      repos.plannedItemCopyState.mockResolvedValue({ own: false, id: null });
    });

    it("offers Save on its recipe, seen only on the plan", async () => {
      await expect(caller().copy({ kind: "recipe", id: RECIPE })).resolves.toEqual({ saved: null });
    });

    it("offers Add to plan, then Open plan on the day the household's entry holds", async () => {
      await expect(caller().copy({ kind: "plannedRecipe", id: ENTRY })).resolves.toEqual({
        saved: null,
      });
      expect(repos.getSharedPlanEntryRecipe).toHaveBeenCalledWith(household.id, [SHARER], ENTRY);

      repos.plannedItemCopyState.mockResolvedValue({ own: false, id: COPY, date: place.date });
      await expect(caller().copy({ kind: "plannedRecipe", id: ENTRY })).resolves.toEqual({
        saved: { kind: "plannedRecipe", id: COPY, date: place.date },
      });
    });

    it("adds it by Share Link's rule, saving the household's copy of the recipe", async () => {
      repos.planFromEntry.mockResolvedValue({ id: COPY, date: place.date });

      await expect(caller().save({ kind: "plannedRecipe", id: ENTRY })).resolves.toEqual({
        kind: "plannedRecipe",
        id: COPY,
        date: place.date,
      });
      expect(repos.planFromEntry).toHaveBeenCalledWith(
        expect.anything(),
        { id: ENTRY, recipeId: RECIPE, place },
        expect.any(Function)
      );

      repos.saveRecipeCopies.mockResolvedValue([{ sourceId: RECIPE, recipeId: COPY }]);
      const saveCopy = repos.planFromEntry.mock.calls[0]![2] as () => Promise<string>;

      await expect(saveCopy()).resolves.toBe(COPY);
      expect(repos.saveRecipeCopies).toHaveBeenCalledWith(expect.anything(), [
        { recipeId: RECIPE, savedFrom: { source: { via: "householdShare" }, recipeId: RECIPE } },
      ]);
    });

    it("answers an entry of a plan not shared now, or a note, as gone", async () => {
      repos.getHouseholdsSharingWith.mockResolvedValue([]);
      repos.getSharedPlanEntryRecipe.mockResolvedValue(null);
      await expect(caller().copy({ kind: "plannedRecipe", id: ENTRY })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });

      repos.getHouseholdsSharingWith.mockResolvedValue([
        { id: SHARER, name: "The Smiths", expiresAt: null },
      ]);
      await expect(caller().save({ kind: "plannedRecipe", id: ENTRY })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(repos.planFromEntry).not.toHaveBeenCalled();
    });

    it("offers nothing on the household's own entry", async () => {
      repos.getPlannedItemHouseholdId.mockResolvedValue(household.id);

      await expect(caller().copy({ kind: "plannedRecipe", id: ENTRY })).resolves.toBeNull();
    });
  });
});
