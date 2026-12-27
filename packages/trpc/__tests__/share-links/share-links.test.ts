// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";

import { shareLinks } from "../mocks/realtime/share-links";
import {
  createMockAuthedContext,
  createMockFullRecipe,
  createMockHousehold,
  createMockUser,
} from "../recipes/test-utils";

const assertRecipeAccessMock = vi.hoisted(() => vi.fn());
const assertCookbookAccessMock = vi.hoisted(() => vi.fn());
const getPublicCookbookViewMock = vi.hoisted(() => vi.fn());
const resolveSharedRecipeIdMock = vi.hoisted(() => vi.fn());
const createShareLinkMock = vi.hoisted(() => vi.fn());
const deleteShareLinkMock = vi.hoisted(() => vi.fn());
const getActiveShareLinkByTokenMock = vi.hoisted(() => vi.fn());
const getTimerKeywordsMock = vi.hoisted(() => vi.fn());
const getRecipePermissionPolicyMock = vi.hoisted(() => vi.fn());
const getPublicRecipeViewMock = vi.hoisted(() => vi.fn());
const getRecipeFullMock = vi.hoisted(() => vi.fn());
const getShareLinkByIdMock = vi.hoisted(() => vi.fn());
const getShareLinksByUserIdMock = vi.hoisted(() => vi.fn());
const getShareLinkInventoryForAdminMock = vi.hoisted(() => vi.fn());
const reactivateShareLinkMock = vi.hoisted(() => vi.fn());
const getShareLinkUrlMock = vi.hoisted(() => vi.fn());
const getUnitsMock = vi.hoisted(() => vi.fn());
const getIngredientWordsMock = vi.hoisted(() => vi.fn());
const isTimersEnabledMock = vi.hoisted(() => vi.fn());
const revokeShareLinkMock = vi.hoisted(() => vi.fn());
const updateShareLinkMock = vi.hoisted(() => vi.fn());
const getCachedHouseholdForUserMock = vi.hoisted(() => vi.fn());
const isUserServerAdminMock = vi.hoisted(() => vi.fn());
const ingredientIconAddressesMock = vi.hoisted(() => vi.fn());
const getHouseholdPlannedRecipeMock = vi.hoisted(() => vi.fn());
const getSharedPlannedRecipeMock = vi.hoisted(() => vi.fn());
const recipeCopyStateMock = vi.hoisted(() => vi.fn());
const cookbookCopyStateMock = vi.hoisted(() => vi.fn());
const saveRecipeCopiesMock = vi.hoisted(() => vi.fn());
const saveCookbookCopyMock = vi.hoisted(() => vi.fn());
const getSharedCookbookRecipeIdsMock = vi.hoisted(() => vi.fn());
const plannedItemCopyStateMock = vi.hoisted(() => vi.fn());
const canUseRecipeMock = vi.hoisted(() => vi.fn());
const canUseCookbookMock = vi.hoisted(() => vi.fn());
const createCalendarItemMock = vi.hoisted(() => vi.fn());

vi.mock("@norish/db/repositories/household-shares", () => import("../mocks/household-shares"));
vi.mock("../../src/routers/recipes/helpers", () => ({
  assertRecipeAccess: assertRecipeAccessMock,
  canUseRecipe: canUseRecipeMock,
}));

vi.mock("../../src/routers/calendar/planned-items-helpers", () => ({
  createCalendarItem: createCalendarItemMock,
}));

vi.mock("../../src/routers/cookbooks/helpers", () => ({
  assertCookbookAccess: assertCookbookAccessMock,
  canUseCookbook: canUseCookbookMock,
}));

vi.mock("@norish/db/repositories/saved-copies", () => ({
  cookbookCopyState: cookbookCopyStateMock,
}));

vi.mock("../../src/routers/share-links/save-copy", () => ({
  saveRecipeCopies: saveRecipeCopiesMock,
  saveCookbookCopy: saveCookbookCopyMock,
}));

vi.mock("@norish/db/repositories/cookbooks", () => ({
  getCookbookRow: vi.fn(async (id: string) => ({ id, householdId: "test-household-id" })),
}));

vi.mock("@norish/db/repositories/planned-items", () => ({
  getPlannedItemHouseholdId: vi.fn(async () => "test-household-id"),
  plannedItemCopyState: plannedItemCopyStateMock,
}));

vi.mock(
  "@norish/shared-server/realtime/share-links",
  () => import("../mocks/realtime/share-links")
);

vi.mock("@norish/shared-server/config/server-config-loader", () => ({
  getRecipePermissionPolicy: getRecipePermissionPolicyMock,
  getTimerKeywords: getTimerKeywordsMock,
  getUnits: getUnitsMock,
  getIngredientWords: getIngredientWordsMock,
  isTimersEnabled: isTimersEnabledMock,
}));

vi.mock("@norish/db/repositories/share-links", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@norish/db/repositories/share-links")>()),
  getPublicCookbookView: getPublicCookbookViewMock,
  getHouseholdPlannedRecipe: getHouseholdPlannedRecipeMock,
  getSharedPlannedRecipe: getSharedPlannedRecipeMock,
  getSharedCookbookRecipeIds: getSharedCookbookRecipeIdsMock,
  resolveSharedRecipeId: resolveSharedRecipeIdMock,
  createShareLink: createShareLinkMock,
  deleteShareLink: deleteShareLinkMock,
  getActiveShareLinkByToken: getActiveShareLinkByTokenMock,
  getPublicRecipeView: getPublicRecipeViewMock,
  getShareLinkById: getShareLinkByIdMock,
  getShareLinkUrl: getShareLinkUrlMock,
  getShareLinksByUserId: getShareLinksByUserIdMock,
  getShareLinkInventoryForAdmin: getShareLinkInventoryForAdminMock,
  reactivateShareLink: reactivateShareLinkMock,
  revokeShareLink: revokeShareLinkMock,
  updateShareLink: updateShareLinkMock,
}));

vi.mock("@norish/db/repositories/recipes", () => ({
  getRecipeFull: getRecipeFullMock,
  recipeCopyState: recipeCopyStateMock,
  sharedPlanRecipeIds: vi.fn(async () => new Set()),
  // The shared recipe is the household's own.
  getRecipeHouseholdIds: vi.fn(
    async (ids: string[]) => new Map(ids.map((id) => [id, "test-household-id"]))
  ),
}));

vi.mock("@norish/shared-server/ingredients/icons", () => ({
  ingredientIconAddresses: ingredientIconAddressesMock,
}));

vi.mock("@norish/db", () => ({
  getCachedHouseholdForUser: getCachedHouseholdForUserMock,
  isUserServerAdmin: isUserServerAdminMock,
}));

const { shareLinksProcedures } = await import("../../src/routers/share-links/share-links");
const { mapRecipeToPublicRecipeView } = await import("@norish/db/repositories/share-link-helpers");

describe("recipe share procedures", () => {
  const user = createMockUser();
  const household = createMockHousehold();
  const recipeId = "123e4567-e89b-12d3-a456-426614174000";
  const recipeTarget = { kind: "recipe" as const, id: recipeId };
  const shareId = "123e4567-e89b-12d3-a456-426614174001";
  const authedCtx = {
    ...createMockAuthedContext(user, household),
    connectionId: null,
    operationId: null,
  };
  const publicCtx = {
    user: null,
    household: null,
    connectionId: null,
    operationId: null,
  };

  beforeEach(() => {
    resolveSharedRecipeIdMock.mockImplementation(
      async (share: { recipeId: string | null }, asked: string | null) =>
        asked === null ? share.recipeId : null
    );
    isUserServerAdminMock.mockResolvedValue(false);
    getCachedHouseholdForUserMock.mockResolvedValue(household);
    getRecipePermissionPolicyMock.mockResolvedValue({ view: "household" });
    getUnitsMock.mockResolvedValue({});
    getIngredientWordsMock.mockResolvedValue({});
    isTimersEnabledMock.mockResolvedValue(true);
    getTimerKeywordsMock.mockResolvedValue({
      enabled: true,
      hours: ["hour"],
      minutes: ["minute"],
      seconds: ["second"],
      isOverridden: false,
    });
  });

  it("creates a share after enforcing recipe edit access", async () => {
    const caller = shareLinksProcedures.createCaller(authedCtx as never);

    assertRecipeAccessMock.mockResolvedValue(undefined);
    createShareLinkMock.mockResolvedValue({
      id: shareId,
      userId: user.id,
      target: recipeTarget,
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
      status: "active",
      hasLink: true,
      url: "/share/token-1",
    });

    const result = await caller.create({ target: recipeTarget, expiresIn: "forever" });

    expect(assertRecipeAccessMock).toHaveBeenCalledWith(authedCtx, recipeId, "edit");
    expect(createShareLinkMock).toHaveBeenCalledWith(user.id, {
      target: recipeTarget,
      expiresIn: "forever",
    });
    expect(shareLinks.publish).toHaveBeenCalledWith(
      "event",
      {
        kind: "created",
        share: {
          type: "created",
          target: recipeTarget,
          shareId,
          version: 1,
        },
      },
      { viewPolicy: "household", householdId: authedCtx.householdId }
    );
    expect(result.url).toBe("/share/token-1");
  });

  it("returns the public recipe for a valid anonymous token", async () => {
    const caller = shareLinksProcedures.createCaller(publicCtx as never);
    const recipe = createMockFullRecipe({ id: recipeId });

    getActiveShareLinkByTokenMock.mockResolvedValue({
      id: shareId,
      userId: user.id,
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 2,
    });
    getRecipeFullMock.mockResolvedValue(recipe);
    getPublicRecipeViewMock.mockResolvedValue({
      name: recipe.name,
      description: recipe.description,
      notes: recipe.notes ?? null,
      url: recipe.url,
      servings: recipe.servings,
      prepMinutes: recipe.prepMinutes,
      cookMinutes: recipe.cookMinutes,
      totalMinutes: recipe.totalMinutes,
      systemUsed: recipe.systemUsed,
      calories: recipe.calories,
      fat: recipe.fat,
      carbs: recipe.carbs,
      protein: recipe.protein,
      categories: recipe.categories,
      tags: [{ name: "dinner" }],
      recipeIngredients: [
        {
          ingredientName: "Flour",
          amount: 200,
          unit: "g",
          systemUsed: "metric",
          order: 0,
        },
      ],
      steps: [{ step: "Mix", systemUsed: "metric", order: 0, images: [] }],
      author: { name: "Test User", image: null },
      images: [{ image: "/share/valid-token/media/cover.jpg", order: 0 }],
      videos: [],
    });

    const result = await caller.getShared({ token: "valid-token" });

    if (result.kind !== "recipe") throw new Error("Expected the recipe view");

    expect(getActiveShareLinkByTokenMock).toHaveBeenCalledWith("valid-token", {
      touchLastAccessedAt: true,
    });
    expect(getPublicRecipeViewMock).toHaveBeenCalledWith(
      recipeId,
      "/share/valid-token",
      expect.any(Function)
    );
    expect(result.recipe.images).toEqual([
      { image: "/share/valid-token/media/cover.jpg", order: 0 },
    ]);

    // The lines' icons are read by address, the way every surface reads them.
    expect(getPublicRecipeViewMock.mock.calls[0]![2]).toBe(ingredientIconAddressesMock);
  });

  describe("a cookbook's link", () => {
    const cookbookId = "123e4567-e89b-12d3-a456-426614174009";
    const cookbookTarget = { kind: "cookbook" as const, id: cookbookId };
    const cookbookShare = {
      id: shareId,
      userId: user.id,
      recipeId: null,
      cookbookId,
      tokenHash: "hashed",
      tokenEnc: "sealed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    };

    it("is made by whoever may edit the cookbook, announced to its audience", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);
      const { tokenHash: _, tokenEnc: __, recipeId: ___, cookbookId: ____, ...row } = cookbookShare;

      assertCookbookAccessMock.mockResolvedValue(undefined);
      createShareLinkMock.mockResolvedValue({
        ...row,
        target: cookbookTarget,
        status: "active",
        hasLink: true,
        url: "/share/token-2",
      });

      await caller.create({ target: cookbookTarget, expiresIn: "1week" });

      expect(assertCookbookAccessMock).toHaveBeenCalledWith(authedCtx, cookbookId, "edit");
      expect(assertRecipeAccessMock).not.toHaveBeenCalled();
      expect(shareLinks.publish).toHaveBeenCalledWith(
        "event",
        {
          kind: "created",
          share: { type: "created", target: cookbookTarget, shareId, version: 1 },
        },
        { viewPolicy: "household", householdId: "test-household-id" }
      );
    });

    it("opens the cookbook, and each recipe in it under the same token", async () => {
      const caller = shareLinksProcedures.createCaller(publicCtx as never);
      const cookbook = { title: "Weeknights", image: null, recipes: [] };

      getActiveShareLinkByTokenMock.mockResolvedValue(cookbookShare);
      getPublicCookbookViewMock.mockResolvedValue(cookbook);
      resolveSharedRecipeIdMock.mockResolvedValueOnce(recipeId);
      getPublicRecipeViewMock.mockResolvedValue(
        (await import("@norish/db/repositories/share-link-helpers")).mapRecipeToPublicRecipeView(
          createMockFullRecipe({ id: recipeId }),
          `/share/book-token/recipes/${recipeId}`,
          new Map()
        )
      );

      await expect(caller.getShared({ token: "book-token" })).resolves.toEqual({
        kind: "cookbook",
        cookbook,
        copy: null,
      });
      await expect(caller.getShared({ token: "book-token", recipeId })).resolves.toMatchObject({
        kind: "recipe",
      });
      expect(resolveSharedRecipeIdMock).toHaveBeenCalledWith(cookbookShare, recipeId);
      expect(getPublicRecipeViewMock).toHaveBeenCalledWith(
        recipeId,
        `/share/book-token/recipes/${recipeId}`,
        ingredientIconAddressesMock
      );
    });

    it("answers NOT_FOUND for a recipe no longer in the cookbook", async () => {
      const caller = shareLinksProcedures.createCaller(publicCtx as never);

      getActiveShareLinkByTokenMock.mockResolvedValue(cookbookShare);
      resolveSharedRecipeIdMock.mockResolvedValueOnce(null);

      await expect(caller.getShared({ token: "book-token", recipeId })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(getPublicRecipeViewMock).not.toHaveBeenCalled();
    });
  });

  describe("saving a copy", () => {
    const copyId = "123e4567-e89b-12d3-a456-426614174020";
    const recipeShare = {
      id: shareId,
      userId: "sharer-id",
      recipeId,
      cookbookId: null,
      plannedItemId: null,
      tokenHash: "hashed",
      tokenEnc: "sealed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    };

    beforeEach(() => {
      getActiveShareLinkByTokenMock.mockResolvedValue(recipeShare);
      getPublicRecipeViewMock.mockResolvedValue(
        mapRecipeToPublicRecipeView(createMockFullRecipe({ id: recipeId }), "/share/t", new Map())
      );
    });

    it("tells a reader from another household to save, then to open their household's copy", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      recipeCopyStateMock.mockResolvedValueOnce({ own: false, id: null });
      await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
        copy: { saved: null },
      });
      // Found by the recipe it came from, however it was saved.
      expect(recipeCopyStateMock).toHaveBeenCalledWith(household.id, recipeId);

      recipeCopyStateMock.mockResolvedValueOnce({ own: false, id: copyId });
      await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
        copy: { saved: { kind: "recipe", id: copyId } },
      });
    });

    it("offers nothing to the sharing household or a signed-out reader", async () => {
      recipeCopyStateMock.mockResolvedValue({ own: true, id: recipeId });

      await expect(
        shareLinksProcedures.createCaller(authedCtx as never).getShared({ token: "t" })
      ).resolves.toMatchObject({ copy: null });
      await expect(
        shareLinksProcedures.createCaller(publicCtx as never).getShared({ token: "t" })
      ).resolves.toMatchObject({ copy: null });
    });

    it("saves the recipe, remembering the link it was saved from", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      recipeCopyStateMock.mockResolvedValue({ own: false, id: null });
      saveRecipeCopiesMock.mockResolvedValue([{ sourceId: recipeId, recipeId: copyId }]);

      await expect(caller.save({ token: "t" })).resolves.toEqual({
        kind: "recipe",
        id: copyId,
        original: false,
      });
      expect(saveRecipeCopiesMock).toHaveBeenCalledWith(expect.anything(), [
        { recipeId, savedFrom: { source: { via: "shareLink", shareLinkId: shareId }, recipeId } },
      ]);
    });

    it("answers the household's copy without saving another", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      recipeCopyStateMock.mockResolvedValue({ own: false, id: copyId });

      await expect(caller.save({ token: "t" })).resolves.toEqual({
        kind: "recipe",
        id: copyId,
        original: false,
      });
      expect(saveRecipeCopiesMock).not.toHaveBeenCalled();
    });

    it("refuses the sharing household, a dead link and a signed-out reader", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      recipeCopyStateMock.mockResolvedValue({ own: true, id: recipeId });
      await expect(caller.save({ token: "t" })).rejects.toMatchObject({ code: "BAD_REQUEST" });

      getActiveShareLinkByTokenMock.mockResolvedValue(null);
      await expect(caller.save({ token: "t" })).rejects.toMatchObject({ code: "NOT_FOUND" });
      await expect(
        shareLinksProcedures.createCaller(publicCtx as never).save({ token: "t" })
      ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      expect(saveRecipeCopiesMock).not.toHaveBeenCalled();
    });

    it("opens the original instead of saving while the reader may use it", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);
      const original = { kind: "recipe", id: recipeId, original: true };

      recipeCopyStateMock.mockResolvedValue({ own: false, id: copyId });
      canUseRecipeMock.mockResolvedValue(true);

      await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
        copy: { saved: original },
      });
      await expect(caller.save({ token: "t" })).resolves.toEqual(original);
      expect(canUseRecipeMock).toHaveBeenCalledWith({ householdId: household.id }, recipeId);
      expect(saveRecipeCopiesMock).not.toHaveBeenCalled();
      canUseRecipeMock.mockReset();
    });

    it("opens a cookbook the reader may use, copying nothing", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);
      const cookbookId = "123e4567-e89b-12d3-a456-426614174021";

      getActiveShareLinkByTokenMock.mockResolvedValue({
        ...recipeShare,
        recipeId: null,
        cookbookId,
      });
      cookbookCopyStateMock.mockResolvedValue({ own: false, id: null });
      canUseCookbookMock.mockResolvedValue(true);

      await expect(caller.save({ token: "t" })).resolves.toEqual({
        kind: "cookbook",
        id: cookbookId,
        original: true,
      });
      expect(saveCookbookCopyMock).not.toHaveBeenCalled();
      canUseCookbookMock.mockReset();
    });

    it("saves a cookbook with the recipes its link shows now", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);
      const cookbookId = "123e4567-e89b-12d3-a456-426614174021";

      getActiveShareLinkByTokenMock.mockResolvedValue({
        ...recipeShare,
        recipeId: null,
        cookbookId,
      });
      cookbookCopyStateMock.mockResolvedValue({ own: false, id: null });
      getSharedCookbookRecipeIdsMock.mockResolvedValue([recipeId]);
      saveCookbookCopyMock.mockResolvedValue(copyId);

      await expect(caller.save({ token: "t" })).resolves.toEqual({
        kind: "cookbook",
        id: copyId,
        original: false,
      });
      expect(saveCookbookCopyMock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: cookbookId }),
        { via: "shareLink", shareLinkId: shareId },
        [recipeId]
      );
    });

    it("answers the household's cookbook copy when the link is saved again", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);
      const cookbookId = "123e4567-e89b-12d3-a456-426614174021";

      getActiveShareLinkByTokenMock.mockResolvedValue({
        ...recipeShare,
        recipeId: null,
        cookbookId,
      });
      cookbookCopyStateMock.mockResolvedValue({ own: false, id: copyId });
      getSharedCookbookRecipeIdsMock.mockResolvedValue([recipeId]);
      saveCookbookCopyMock.mockResolvedValue(copyId);

      await expect(caller.save({ token: "t" })).resolves.toEqual({
        kind: "cookbook",
        id: copyId,
        original: false,
      });
      expect(saveCookbookCopyMock).toHaveBeenCalledOnce();
    });
  });

  describe("a planned recipe's link", () => {
    const itemId = "123e4567-e89b-12d3-a456-426614174010";
    const plannedTarget = { kind: "plannedRecipe" as const, id: itemId };
    const plannedShare = {
      id: shareId,
      userId: user.id,
      recipeId: null,
      cookbookId: null,
      plannedItemId: itemId,
      tokenHash: "hashed",
      tokenEnc: "sealed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    };
    const planned = {
      recipeId,
      place: { date: "2026-11-30", slot: "Dinner" as const },
      servings: null,
    };

    it("is made by a member of the plan's household, announced to that household only", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);
      const { tokenHash: _, tokenEnc: __, plannedItemId: ___, ...row } = plannedShare;

      getRecipePermissionPolicyMock.mockResolvedValue({ view: "everyone" });
      getHouseholdPlannedRecipeMock.mockResolvedValue(planned);
      createShareLinkMock.mockResolvedValue({
        ...row,
        target: plannedTarget,
        status: "active",
        hasLink: true,
        url: "/share/token-3",
      });

      await caller.create({ target: plannedTarget, expiresIn: "1week" });

      expect(getHouseholdPlannedRecipeMock).toHaveBeenCalledWith(authedCtx.householdId, itemId);
      expect(assertRecipeAccessMock).not.toHaveBeenCalled();
      expect(shareLinks.publish).toHaveBeenCalledWith(
        "event",
        {
          kind: "created",
          share: { type: "created", target: plannedTarget, shareId, version: 1 },
        },
        { viewPolicy: "household", householdId: "test-household-id" }
      );
    });

    it("refuses a note, or an item on another household's plan", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      getHouseholdPlannedRecipeMock.mockResolvedValue(null);

      await expect(caller.create({ target: plannedTarget })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(createShareLinkMock).not.toHaveBeenCalled();
    });

    it("opens the recipe headed by the day and slot the item is on now", async () => {
      const caller = shareLinksProcedures.createCaller(publicCtx as never);
      const recipe = (
        await import("@norish/db/repositories/share-link-helpers")
      ).mapRecipeToPublicRecipeView(
        createMockFullRecipe({ id: recipeId }),
        "/share/plan-token",
        new Map()
      );

      getActiveShareLinkByTokenMock.mockResolvedValue(plannedShare);
      getSharedPlannedRecipeMock.mockResolvedValue(planned);
      getPublicRecipeViewMock.mockResolvedValue(recipe);

      await expect(caller.getShared({ token: "plan-token" })).resolves.toEqual({
        kind: "plannedRecipe",
        place: { date: "2026-11-30", slot: "Dinner" },
        recipe,
        // The entry names none of its own, so the meal is the recipe's size.
        servings: recipe.servings,
        copy: null,
        recipeCopy: null,
      });
      // The meal's own servings, where the entry names them.
      getSharedPlannedRecipeMock.mockResolvedValueOnce({ ...planned, servings: 6 });
      await expect(caller.getShared({ token: "plan-token" })).resolves.toMatchObject({
        servings: 6,
      });
      expect(getPublicRecipeViewMock).toHaveBeenCalledWith(
        recipeId,
        "/share/plan-token",
        ingredientIconAddressesMock
      );
      // Nothing else is reachable under its token.
      await expect(caller.getShared({ token: "plan-token", recipeId })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    describe("adding it to the reader's plan", () => {
      const entryId = "123e4567-e89b-12d3-a456-426614174030";
      const copyId = "123e4567-e89b-12d3-a456-426614174031";
      const readerShare = { ...plannedShare, userId: "sharer-id" };

      beforeEach(() => {
        getActiveShareLinkByTokenMock.mockResolvedValue(readerShare);
        getSharedPlannedRecipeMock.mockResolvedValue(planned);
        getPublicRecipeViewMock.mockResolvedValue(
          mapRecipeToPublicRecipeView(createMockFullRecipe({ id: recipeId }), "/share/t", new Map())
        );
        createCalendarItemMock.mockImplementation(async (_ctx, input: { date: string }) => ({
          id: entryId,
          item: { id: entryId, date: input.date },
        }));
      });

      it("tells a reader from another household to add it, then to open their plan on its day", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        plannedItemCopyStateMock.mockResolvedValueOnce({ own: false, id: null });
        await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
          copy: { saved: null },
        });
        expect(plannedItemCopyStateMock).toHaveBeenCalledWith(household.id, itemId);

        plannedItemCopyStateMock.mockResolvedValueOnce({
          own: false,
          id: entryId,
          date: "2026-12-01",
        });
        await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
          copy: { saved: { kind: "plannedRecipe", id: entryId, date: "2026-12-01" } },
        });

        plannedItemCopyStateMock.mockResolvedValueOnce({ own: true, id: itemId });
        await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({ copy: null });
      });

      it("plans the original on the same day and slot while the household may view it", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        plannedItemCopyStateMock.mockResolvedValue({ own: false, id: null });
        canUseRecipeMock.mockResolvedValue(true);

        await expect(caller.save({ token: "t" })).resolves.toEqual({
          kind: "plannedRecipe",
          id: entryId,
          date: "2026-11-30",
        });
        expect(saveRecipeCopiesMock).not.toHaveBeenCalled();
        expect(createCalendarItemMock).toHaveBeenCalledWith(
          expect.anything(),
          { date: "2026-11-30", slot: "Dinner", itemType: "recipe", recipeId },
          itemId
        );
      });

      it("keeps the meal's own servings", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        getSharedPlannedRecipeMock.mockResolvedValue({ ...planned, servings: 6 });
        plannedItemCopyStateMock.mockResolvedValue({ own: false, id: null });
        canUseRecipeMock.mockResolvedValue(true);
        await caller.save({ token: "t" });

        expect(createCalendarItemMock).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ servings: 6 }),
          itemId
        );
      });

      it("plans the household's copy, saved through the link, when it may not view the original", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        plannedItemCopyStateMock.mockResolvedValue({ own: false, id: null });
        canUseRecipeMock.mockResolvedValue(false);
        saveRecipeCopiesMock.mockResolvedValue([{ sourceId: recipeId, recipeId: copyId }]);

        await caller.save({ token: "t" });

        expect(saveRecipeCopiesMock).toHaveBeenCalledWith(expect.anything(), [
          { recipeId, savedFrom: { source: { via: "shareLink", shareLinkId: shareId }, recipeId } },
        ]);
        expect(createCalendarItemMock).toHaveBeenCalledWith(
          expect.anything(),
          { date: "2026-11-30", slot: "Dinner", itemType: "recipe", recipeId: copyId },
          itemId
        );
      });

      it("answers the entry the household already added without planning another", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        plannedItemCopyStateMock.mockResolvedValue({
          own: false,
          id: entryId,
          date: "2026-12-01",
        });

        await expect(caller.save({ token: "t" })).resolves.toEqual({
          kind: "plannedRecipe",
          id: entryId,
          date: "2026-12-01",
        });
        expect(createCalendarItemMock).not.toHaveBeenCalled();
      });

      it("tells the reader to save the recipe alone, then to open their copy", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        plannedItemCopyStateMock.mockResolvedValue({ own: false, id: null });
        canUseRecipeMock.mockResolvedValue(false);
        recipeCopyStateMock.mockResolvedValueOnce({ own: false, id: null });
        await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
          copy: { saved: null },
          recipeCopy: { saved: null },
        });
        expect(recipeCopyStateMock).toHaveBeenCalledWith(household.id, recipeId);

        recipeCopyStateMock.mockResolvedValueOnce({ own: false, id: copyId });
        await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
          recipeCopy: { saved: { kind: "recipe", id: copyId } },
        });
      });

      it("offers the sharing household no Save, even of a recipe it may only view", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        plannedItemCopyStateMock.mockResolvedValue({ own: true, id: itemId });
        // Another household's recipe: not the sharer's own, yet usable as it is.
        recipeCopyStateMock.mockResolvedValue({ own: false, id: null });
        canUseRecipeMock.mockResolvedValue(true);

        await expect(caller.getShared({ token: "t" })).resolves.toMatchObject({
          copy: null,
          recipeCopy: null,
        });
      });

      it("saves the recipe alone through the link, planning nothing", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        recipeCopyStateMock.mockResolvedValue({ own: false, id: null });
        canUseRecipeMock.mockResolvedValue(false);
        saveRecipeCopiesMock.mockResolvedValue([{ sourceId: recipeId, recipeId: copyId }]);

        await expect(caller.save({ token: "t", recipeOnly: true })).resolves.toEqual({
          kind: "recipe",
          id: copyId,
          original: false,
        });
        expect(saveRecipeCopiesMock).toHaveBeenCalledWith(expect.anything(), [
          { recipeId, savedFrom: { source: { via: "shareLink", shareLinkId: shareId }, recipeId } },
        ]);
        expect(createCalendarItemMock).not.toHaveBeenCalled();
      });

      it("answers the original to save alone while the household may view it", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        recipeCopyStateMock.mockResolvedValue({ own: false, id: null });
        canUseRecipeMock.mockResolvedValue(true);

        await expect(caller.save({ token: "t", recipeOnly: true })).resolves.toEqual({
          kind: "recipe",
          id: recipeId,
          original: true,
        });
        expect(saveRecipeCopiesMock).not.toHaveBeenCalled();
      });

      it("refuses the sharing household, and an item that is no longer a recipe", async () => {
        const caller = shareLinksProcedures.createCaller(authedCtx as never);

        plannedItemCopyStateMock.mockResolvedValue({ own: true, id: itemId });
        await expect(caller.save({ token: "t" })).rejects.toMatchObject({ code: "BAD_REQUEST" });

        plannedItemCopyStateMock.mockResolvedValue({ own: false, id: null });
        getSharedPlannedRecipeMock.mockResolvedValue(null);
        await expect(caller.save({ token: "t" })).rejects.toMatchObject({ code: "NOT_FOUND" });
        expect(createCalendarItemMock).not.toHaveBeenCalled();
      });
    });

    it("answers NOT_FOUND once the item is gone or no longer a recipe", async () => {
      const caller = shareLinksProcedures.createCaller(publicCtx as never);

      getActiveShareLinkByTokenMock.mockResolvedValue(plannedShare);
      getSharedPlannedRecipeMock.mockResolvedValue(null);

      await expect(caller.getShared({ token: "plan-token" })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(getPublicRecipeViewMock).not.toHaveBeenCalled();
    });
  });

  it("returns the public share config for a valid share token", async () => {
    const caller = shareLinksProcedures.createCaller(publicCtx as never);

    getActiveShareLinkByTokenMock.mockResolvedValue({
      id: shareId,
      userId: user.id,
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 2,
    });
    getRecipeFullMock.mockResolvedValue(createMockFullRecipe({ id: recipeId }));
    getIngredientWordsMock.mockResolvedValue({
      en: { sizes: ["Large"] },
      de: { sizes: ["groß"] },
    });
    getUnitsMock.mockResolvedValue({
      gram: {
        short: [{ locale: "en", name: "g" }],
        plural: [{ locale: "en", name: "grams" }],
        alternates: ["gram"],
      },
    });
    isTimersEnabledMock.mockResolvedValue(false);
    getTimerKeywordsMock.mockResolvedValue({
      enabled: true,
      hours: ["hr"],
      minutes: ["min"],
      seconds: ["sec"],
      isOverridden: true,
    });

    const result = await caller.publicConfig({ token: "valid-token" });

    expect(getActiveShareLinkByTokenMock).toHaveBeenCalledWith("valid-token", {
      touchLastAccessedAt: true,
    });
    expect(getUnitsMock).toHaveBeenCalledOnce();
    expect(isTimersEnabledMock).toHaveBeenCalledOnce();
    expect(getTimerKeywordsMock).toHaveBeenCalledOnce();
    expect(result).toEqual({
      units: {
        gram: {
          short: [{ locale: "en", name: "g" }],
          plural: [{ locale: "en", name: "grams" }],
          alternates: ["gram"],
        },
      },
      sizes: ["large", "groß"],
      timersEnabled: false,
      timerKeywords: {
        enabled: true,
        hours: ["hr"],
        minutes: ["min"],
        seconds: ["sec"],
        isOverridden: true,
      },
    });
  });

  it("rejects public share config requests for invalid tokens", async () => {
    const caller = shareLinksProcedures.createCaller(publicCtx as never);

    getActiveShareLinkByTokenMock.mockResolvedValue(null);

    await expect(caller.publicConfig({ token: "invalid-token" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    expect(getUnitsMock).not.toHaveBeenCalled();
    expect(isTimersEnabledMock).not.toHaveBeenCalled();
    expect(getTimerKeywordsMock).not.toHaveBeenCalled();
  });

  it("rejects invalid, expired, and revoked public tokens with the same not-found error", async () => {
    const caller = shareLinksProcedures.createCaller(publicCtx as never);

    getActiveShareLinkByTokenMock.mockResolvedValue(null);

    await expect(caller.getShared({ token: "invalid-token" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.getShared({ token: "expired-token" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.getShared({ token: "revoked-token" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("does not allow a user to manage another user's share", async () => {
    const caller = shareLinksProcedures.createCaller(authedCtx as never);

    getShareLinkByIdMock.mockResolvedValue({
      id: shareId,
      userId: "other-user",
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    });

    await expect(caller.get({ id: shareId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(assertRecipeAccessMock).not.toHaveBeenCalled();
  });

  it("gives a server admin no way into another user's share", async () => {
    const admin = shareLinksProcedures.createCaller({
      ...createMockAuthedContext(createMockUser({ isServerAdmin: true }), household),
      connectionId: null,
      operationId: null,
    } as never);

    getShareLinkByIdMock.mockResolvedValue({
      id: shareId,
      userId: "other-user",
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    });

    for (const attempt of [
      () => admin.url({ id: shareId }),
      () => admin.revoke({ id: shareId, version: 1 }),
      () => admin.reactivate({ id: shareId, version: 1 }),
      () => admin.delete({ id: shareId, version: 1 }),
    ]) {
      await expect(attempt()).rejects.toMatchObject({ code: "NOT_FOUND" });
    }
  });

  describe("share-link moderation", () => {
    const othersShare = {
      id: shareId,
      userId: "other-user",
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      tokenEnc: "encrypted",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    };
    const applied = (version: number, revokedAt: Date | null) => ({
      stale: false,
      value: {
        ...othersShare,
        target: recipeTarget,
        version,
        revokedAt,
        status: revokedAt ? "revoked" : "active",
        hasLink: true,
      },
    });

    beforeEach(() => vi.clearAllMocks());

    it("is refused to an account that is not a server admin", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue(othersShare);

      for (const attempt of [
        () => caller.listAdmin(),
        () => caller.revokeAdmin({ id: shareId, version: 1 }),
        () => caller.reactivateAdmin({ id: shareId, version: 1 }),
        () => caller.deleteAdmin({ id: shareId, version: 1 }),
      ]) {
        await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
      expect(getShareLinkInventoryForAdminMock).not.toHaveBeenCalled();
      expect(revokeShareLinkMock).not.toHaveBeenCalled();
      expect(reactivateShareLinkMock).not.toHaveBeenCalled();
      expect(deleteShareLinkMock).not.toHaveBeenCalled();
    });

    it("lets a server admin list and act on another account's share, announced to the recipe's audience", async () => {
      isUserServerAdminMock.mockResolvedValue(true);
      const admin = shareLinksProcedures.createCaller(authedCtx as never);
      const listed = [
        { ...othersShare, target: recipeTarget, name: "Soup", ownerId: "other-user" },
      ];

      getShareLinkInventoryForAdminMock.mockResolvedValue(
        listed.map((row) => ({
          ...row,
          status: "active",
          hasLink: true,
          ownerName: "Other",
          makerMayView: false,
        }))
      );
      getShareLinkByIdMock.mockResolvedValue(othersShare);
      revokeShareLinkMock.mockResolvedValue(applied(2, new Date()));
      reactivateShareLinkMock.mockResolvedValue(applied(3, null));
      deleteShareLinkMock.mockResolvedValue({ stale: false });

      const list = await admin.listAdmin();

      expect(list).toHaveLength(1);
      expect(Object.keys(list[0]!).sort()).toEqual([
        "createdAt",
        "expiresAt",
        "hasLink",
        "id",
        "lastAccessedAt",
        "makerMayView",
        "name",
        "ownerId",
        "ownerName",
        "revokedAt",
        "status",
        "target",
        "updatedAt",
        "userId",
        "version",
      ]);
      expect(list[0]).toMatchObject({ id: shareId, ownerName: "Other", makerMayView: false });
      await expect(admin.revokeAdmin({ id: shareId, version: 1 })).resolves.toMatchObject({
        status: "revoked",
        stale: false,
      });
      await expect(admin.reactivateAdmin({ id: shareId, version: 2 })).resolves.toMatchObject({
        status: "active",
        stale: false,
      });
      await expect(admin.deleteAdmin({ id: shareId, version: 3 })).resolves.toEqual({
        success: true,
        stale: false,
      });

      expect(assertRecipeAccessMock).not.toHaveBeenCalled();
      for (const [kind, version] of [
        ["revoked", 2],
        ["reactivated", 3],
        ["deleted", 1],
      ] as const) {
        expect(shareLinks.publish).toHaveBeenCalledWith(
          "event",
          { kind, share: { type: kind, target: recipeTarget, shareId, version } },
          { viewPolicy: "household", householdId: authedCtx.householdId }
        );
      }
    });

    it("tells the maker's own devices of a moderation, naming the link and kind only", async () => {
      isUserServerAdminMock.mockResolvedValue(true);
      const admin = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue(othersShare);
      revokeShareLinkMock.mockResolvedValue(applied(2, new Date()));
      reactivateShareLinkMock.mockResolvedValue(applied(3, null));
      deleteShareLinkMock.mockResolvedValue({ stale: false });

      await admin.revokeAdmin({ id: shareId, version: 1 });
      await admin.reactivateAdmin({ id: shareId, version: 2 });
      await admin.deleteAdmin({ id: shareId, version: 3 });

      for (const kind of ["revoked", "reactivated", "deleted"] as const) {
        expect(shareLinks.publish).toHaveBeenCalledWith(
          "myEvent",
          { kind, shareId },
          { userId: "other-user" }
        );
      }
    });

    it("answers NOT_FOUND to an admin for a share that is gone", async () => {
      isUserServerAdminMock.mockResolvedValue(true);
      const admin = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue(null);

      await expect(admin.revokeAdmin({ id: shareId, version: 1 })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect(revokeShareLinkMock).not.toHaveBeenCalled();
    });
  });

  describe("a share's link", () => {
    const ownShare = {
      id: shareId,
      userId: user.id,
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      tokenEnc: "encrypted",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    };

    beforeEach(() => {
      assertRecipeAccessMock.mockResolvedValue(undefined);
      getShareLinkUrlMock.mockReturnValue("/share/token-1");
    });

    it("is given to the share's owner after the revoke check", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue(ownShare);

      await expect(caller.url({ id: shareId })).resolves.toEqual({ url: "/share/token-1" });
      expect(assertRecipeAccessMock).toHaveBeenCalledWith(
        expect.objectContaining({ user }),
        recipeId,
        "edit"
      );
    });

    it("is null for a share made before links were kept", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue({ ...ownShare, tokenEnc: null });
      getShareLinkUrlMock.mockReturnValue(null);

      await expect(caller.url({ id: shareId })).resolves.toEqual({ url: null });
    });

    it("is not given to the owner once they lose edit access to the recipe", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue(ownShare);
      assertRecipeAccessMock.mockRejectedValue(
        Object.assign(new Error("no"), { code: "FORBIDDEN" })
      );

      await expect(caller.url({ id: shareId })).rejects.toThrow();
      expect(getShareLinkUrlMock).not.toHaveBeenCalled();
    });

    it("answers another household member and an outsider as for a missing share", async () => {
      const member = createMockUser({ id: "household-member-id" });
      const outsider = createMockUser({ id: "outsider-user" });
      const memberCtx = { ...authedCtx, ...createMockAuthedContext(member, household) };
      const outsiderCtx = {
        ...authedCtx,
        ...createMockAuthedContext(
          outsider,
          createMockHousehold({
            id: "outsider-household",
            adminUserId: outsider.id,
            users: [{ id: outsider.id, name: "Outsider" }],
          })
        ),
      };

      getShareLinkByIdMock.mockResolvedValue(null);
      const missing = await shareLinksProcedures
        .createCaller(authedCtx as never)
        .url({ id: shareId })
        .catch((error: unknown) => error);

      getShareLinkByIdMock.mockResolvedValue(ownShare);
      for (const ctx of [memberCtx, outsiderCtx]) {
        await expect(
          shareLinksProcedures.createCaller(ctx as never).url({ id: shareId })
        ).rejects.toMatchObject({ code: "NOT_FOUND", message: (missing as Error).message });
      }
      expect(getShareLinkUrlMock).not.toHaveBeenCalled();
    });
  });

  it("emits a policy-scoped realtime event when a share is updated", async () => {
    const caller = shareLinksProcedures.createCaller(authedCtx as never);

    getShareLinkByIdMock.mockResolvedValue({
      id: shareId,
      userId: user.id,
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 1,
    });
    updateShareLinkMock.mockResolvedValue({
      stale: false,
      value: {
        id: shareId,
        userId: user.id,
        target: recipeTarget,
        expiresAt: null,
        revokedAt: null,
        lastAccessedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 2,
        status: "active",
        hasLink: true,
      },
    });

    await caller.update({ id: shareId, version: 1, expiresIn: "1month" });

    expect(shareLinks.publish).toHaveBeenCalledWith(
      "event",
      {
        kind: "updated",
        share: {
          type: "updated",
          target: recipeTarget,
          shareId,
          version: 2,
        },
      },
      { viewPolicy: "household", householdId: authedCtx.householdId }
    );
  });

  it("emits a policy-scoped realtime event when a share is revoked", async () => {
    const caller = shareLinksProcedures.createCaller(authedCtx as never);

    getShareLinkByIdMock.mockResolvedValue({
      id: shareId,
      userId: user.id,
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 2,
    });
    revokeShareLinkMock.mockResolvedValue({
      stale: false,
      value: {
        id: shareId,
        userId: user.id,
        target: recipeTarget,
        expiresAt: null,
        revokedAt: new Date(),
        lastAccessedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 3,
        status: "revoked",
        hasLink: true,
      },
    });

    await caller.revoke({ id: shareId, version: 2 });

    expect(shareLinks.publish).toHaveBeenCalledWith(
      "event",
      {
        kind: "revoked",
        share: {
          type: "revoked",
          target: recipeTarget,
          shareId,
          version: 3,
        },
      },
      { viewPolicy: "household", householdId: authedCtx.householdId }
    );
  });

  describe("reactivating a revoked share", () => {
    const revokedShare = {
      id: shareId,
      userId: user.id,
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      tokenEnc: "encrypted",
      expiresAt: null,
      revokedAt: new Date(),
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 2,
    };

    beforeEach(() => {
      assertRecipeAccessMock.mockResolvedValue(undefined);
      reactivateShareLinkMock.mockReset();
    });

    it("works again for a share whose link was kept", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);
      const { tokenHash: _, tokenEnc: __, ...summary } = revokedShare;

      getShareLinkByIdMock.mockResolvedValue(revokedShare);
      reactivateShareLinkMock.mockResolvedValue({
        stale: false,
        value: {
          ...summary,
          target: recipeTarget,
          revokedAt: null,
          version: 3,
          status: "active",
          hasLink: true,
        },
      });

      await expect(caller.reactivate({ id: shareId, version: 2 })).resolves.toMatchObject({
        status: "active",
        stale: false,
      });
    });

    it("is refused for a share whose link was not kept, which can only be deleted", async () => {
      const caller = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue({ ...revokedShare, tokenEnc: null });

      await expect(caller.reactivate({ id: shareId, version: 2 })).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      expect(reactivateShareLinkMock).not.toHaveBeenCalled();
    });

    it("is refused to a server admin too for a share whose link was not kept", async () => {
      isUserServerAdminMock.mockResolvedValue(true);
      const admin = shareLinksProcedures.createCaller(authedCtx as never);

      getShareLinkByIdMock.mockResolvedValue({ ...revokedShare, tokenEnc: null });

      await expect(admin.reactivateAdmin({ id: shareId, version: 2 })).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      expect(reactivateShareLinkMock).not.toHaveBeenCalled();
    });
  });

  it("emits a policy-scoped realtime event when a share is deleted", async () => {
    const caller = shareLinksProcedures.createCaller(authedCtx as never);

    getShareLinkByIdMock.mockResolvedValue({
      id: shareId,
      userId: user.id,
      recipeId,
      cookbookId: null,
      tokenHash: "hashed",
      expiresAt: null,
      revokedAt: null,
      lastAccessedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      version: 4,
    });
    deleteShareLinkMock.mockResolvedValue({ stale: false });

    await caller.delete({ id: shareId, version: 4 });

    expect(shareLinks.publish).toHaveBeenCalledWith(
      "event",
      {
        kind: "deleted",
        share: {
          type: "deleted",
          target: recipeTarget,
          shareId,
          version: 4,
        },
      },
      { viewPolicy: "household", householdId: authedCtx.householdId }
    );
  });
});

describe("the public view of a shared recipe", () => {
  it("carries each line's Ingredient Icon by address, and no ids", async () => {
    const { mapRecipeToPublicRecipeView } =
      await import("@norish/db/repositories/share-link-helpers");
    const recipe = createMockFullRecipe();
    const ingredientId = recipe.recipeIngredients[0]!.ingredientId!;

    const view = mapRecipeToPublicRecipeView(
      recipe,
      "public-token",
      new Map([[ingredientId, "/ingredient-icons/0123456789abcdef0123456789abcdef.webp"]])
    );

    expect(view.recipeIngredients[0]).toMatchObject({
      icon: "/ingredient-icons/0123456789abcdef0123456789abcdef.webp",
    });
    expect(view.recipeIngredients[0]).not.toHaveProperty("ingredientId");
    expect(view.recipeIngredients[0]).not.toHaveProperty("id");
  });

  it("gives a line with no icon, or no food, the placeholder", async () => {
    const { mapRecipeToPublicRecipeView } =
      await import("@norish/db/repositories/share-link-helpers");
    const view = mapRecipeToPublicRecipeView(createMockFullRecipe(), "public-token", new Map());

    expect(view.recipeIngredients.every((line) => line.icon === null)).toBe(true);
  });
});
