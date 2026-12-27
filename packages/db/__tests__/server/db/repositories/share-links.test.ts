// @vitest-environment node

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ServerConfigKeys } from "@norish/config/zod/server-config";
import {
  addRecipeToCookbook,
  createCookbook,
  deleteCookbookById,
  removeRecipeFromCookbook,
} from "@norish/db/repositories/cookbooks";
import { deleteAccount } from "@norish/db/repositories/households";
import {
  createPlannedItem,
  deletePlannedItem,
  moveItem,
} from "@norish/db/repositories/planned-items";
import { deleteRecipesByIds } from "@norish/db/repositories/recipes";
import { setConfig } from "@norish/db/repositories/server-config";
import { hasKeptLink, keptNoLink } from "@norish/db/repositories/share-link-helpers";
import {
  createShareLink,
  deleteShareLink,
  getActiveShareLinkByToken,
  getHouseholdPlannedRecipe,
  getPublicCookbookView,
  getPublicRecipeView,
  getSharedPlannedRecipe,
  getShareLinkById,
  getShareLinkByToken,
  getShareLinkInventoryByUserId,
  getShareLinkInventoryForAdmin,
  getShareLinksByUserId,
  getShareLinkUrl,
  reactivateShareLink,
  resolveSharedRecipeId,
  revokeShareLink,
  updateShareLink,
} from "@norish/db/repositories/share-links";
import * as schema from "@norish/db/schema";

import {
  createTestIngredient,
  createTestRecipe,
  createTestRecipeIngredients,
  createTestRecipeStep,
  createTestShareLink,
  createTestUser,
  getTestDb,
  joinTestHousehold,
  testHouseholdOf,
} from "../../../helpers/db-test-helpers";
import { RepositoryTestBase } from "../../../helpers/repository-test-base";

describe("recipe share repository", () => {
  let testUserId: string;
  let testRecipeId: string;
  const testBase = new RepositoryTestBase("test_share_links");

  beforeAll(async () => {
    await testBase.setup();
  });

  beforeEach(async () => {
    const [user, recipe] = await testBase.beforeEachTest();

    testUserId = user.id;
    testRecipeId = recipe.id;
  });

  afterAll(async () => {
    await testBase.teardown();
  });

  it("hashes tokens at rest and resolves shares by raw token", async () => {
    const created = await createShareLink(testUserId, {
      target: { kind: "recipe", id: testRecipeId },
      expiresIn: "1week",
    });

    const token = created.url.replace("/share/", "");
    const db = getTestDb();
    const [stored] = await db
      .select()
      .from(schema.shareLinks)
      .where(eq(schema.shareLinks.id, created.id));

    expect(stored).toBeDefined();
    expect(stored.tokenHash).not.toBe(token);

    const byToken = await getShareLinkByToken(token);

    expect(byToken?.id).toBe(created.id);
    expect(created.status).toBe("active");
    expect(created.expiresAt).not.toBeNull();
  });

  it("keeps a new share's token encrypted and reads its link back", async () => {
    const created = await createShareLink(testUserId, {
      target: { kind: "recipe", id: testRecipeId },
      expiresIn: "forever",
    });
    const token = created.url.replace("/share/", "");
    const [stored] = await getTestDb()
      .select()
      .from(schema.shareLinks)
      .where(eq(schema.shareLinks.id, created.id));
    const fetched = await getShareLinkById(created.id);

    expect(stored?.tokenEnc).toBeTruthy();
    expect(stored?.tokenEnc).not.toContain(token);
    expect(created.hasLink).toBe(true);
    expect(created).not.toHaveProperty("tokenEnc");
    expect(fetched && getShareLinkUrl(fetched)).toBe(created.url);
  });

  it("has no link once a share is revoked or expired", async () => {
    const created = await createShareLink(testUserId, {
      target: { kind: "recipe", id: testRecipeId },
      expiresIn: "forever",
    });
    const fetched = await getShareLinkById(created.id);

    expect(fetched).not.toBeNull();
    if (!fetched) return;
    expect(getShareLinkUrl({ ...fetched, revokedAt: new Date() })).toBeNull();
    expect(getShareLinkUrl({ ...fetched, expiresAt: new Date(Date.now() - 1000) })).toBeNull();
  });

  it("has no link when the kept token cannot be decrypted", async () => {
    const created = await createShareLink(testUserId, {
      target: { kind: "recipe", id: testRecipeId },
      expiresIn: "forever",
    });
    const fetched = await getShareLinkById(created.id);

    expect(fetched).not.toBeNull();
    if (!fetched) return;
    expect(getShareLinkUrl({ ...fetched, tokenEnc: "not-a-ciphertext" })).toBeNull();
  });

  it("tells the shares that kept no link alike in a query and on a row", async () => {
    const kept = await createShareLink(testUserId, {
      target: { kind: "recipe", id: testRecipeId },
      expiresIn: "forever",
    });
    const { share: none } = await createTestShareLink(testUserId, testRecipeId, { token: "a" });
    const { share: empty } = await createTestShareLink(testUserId, testRecipeId, { token: "b" });
    const db = getTestDb();

    await db
      .update(schema.shareLinks)
      .set({ tokenEnc: "" })
      .where(eq(schema.shareLinks.id, empty?.id ?? ""));
    const queried = await db
      .select({ id: schema.shareLinks.id })
      .from(schema.shareLinks)
      .where(keptNoLink);
    const rows = await db.select().from(schema.shareLinks);
    const linkless = [none?.id, empty?.id].sort();

    expect(queried.map(({ id }) => id).sort()).toEqual(linkless);
    expect(
      rows
        .filter((row) => !hasKeptLink(row))
        .map(({ id }) => id)
        .sort()
    ).toEqual(linkless);
    expect(kept.hasLink).toBe(true);
  });

  it("has no link for a share made before tokens were kept", async () => {
    const { share } = await createTestShareLink(testUserId, testRecipeId);
    const fetched = await getShareLinkById(share.id);
    const [listed] = await getShareLinksByUserId(testUserId, { kind: "recipe", id: testRecipeId });

    expect(fetched && getShareLinkUrl(fetched)).toBeNull();
    expect(listed?.hasLink).toBe(false);
  });

  it("handles list, get, update, revoke, delete, and global list flows", async () => {
    const created = await createShareLink(testUserId, {
      target: { kind: "recipe", id: testRecipeId },
      expiresIn: "forever",
    });

    const listed = await getShareLinksByUserId(testUserId, { kind: "recipe", id: testRecipeId });
    const fetched = await getShareLinkById(created.id);

    expect(listed).toHaveLength(1);
    expect(fetched?.id).toBe(created.id);

    const updated = await updateShareLink({
      id: created.id,
      version: created.version,
      expiresIn: "1month",
    });

    expect(updated.stale).toBe(false);
    expect(updated.value?.version).toBe(created.version + 1);
    expect(updated.value?.expiresAt).not.toBeNull();

    const revoked = await revokeShareLink(created.id, updated.value!.version);

    expect(revoked.stale).toBe(false);
    expect(revoked.value?.status).toBe("revoked");
    expect(revoked.value?.revokedAt).not.toBeNull();

    const removed = await deleteShareLink(created.id, revoked.value!.version);

    expect(removed.stale).toBe(false);
    expect(await getShareLinkById(created.id)).toBeNull();
  });

  it("rejects expired and revoked tokens uniformly and updates lastAccessedAt for active shares", async () => {
    const { share: activeShare, token: activeToken } = await createTestShareLink(
      testUserId,
      testRecipeId
    );
    const { token: expiredToken } = await createTestShareLink(testUserId, testRecipeId, {
      token: "expired-token",
      expiresAt: new Date(Date.now() - 60_000),
    });
    const { token: revokedToken } = await createTestShareLink(testUserId, testRecipeId, {
      token: "revoked-token",
      revokedAt: new Date(),
    });

    expect(await getActiveShareLinkByToken("missing-token")).toBeNull();
    expect(await getActiveShareLinkByToken(expiredToken)).toBeNull();
    expect(await getActiveShareLinkByToken(revokedToken)).toBeNull();

    const resolved = await getActiveShareLinkByToken(activeToken, { touchLastAccessedAt: true });

    expect(resolved?.id).toBe(activeShare.id);
    expect(resolved?.lastAccessedAt).not.toBeNull();
  });

  it("keeps a link's version when a reader opens it, so its maker can still delete it", async () => {
    const { share, token } = await createTestShareLink(testUserId, testRecipeId);

    await getActiveShareLinkByToken(token, { touchLastAccessedAt: true });

    expect((await getShareLinkById(share.id))?.version).toBe(share.version);
    expect((await deleteShareLink(share.id, share.version)).stale).toBe(false);
  });

  it("builds a sanitized public recipe view with share-scoped media URLs", async () => {
    const db = getTestDb();
    const { token } = await createTestShareLink(testUserId, testRecipeId, {
      token: "public-token",
    });
    const ingredient = await createTestIngredient({ name: "Flour" });
    const step = await createTestRecipeStep(testRecipeId, "metric", {
      step: "Add toppings",
      order: "0",
    });

    await createTestRecipeIngredients(testRecipeId, ingredient.id, "metric", {
      amount: "200",
      unit: "g",
      order: "0",
    });

    await db.insert(schema.recipeImages).values({
      recipeId: testRecipeId,
      image: `/recipes/${testRecipeId}/gallery.jpg`,
      order: "0",
    });
    await db.insert(schema.recipeVideos).values({
      recipeId: testRecipeId,
      video: `/recipes/${testRecipeId}/demo.mp4`,
      thumbnail: `/recipes/${testRecipeId}/demo-thumb.jpg`,
      duration: "42",
      order: "0",
    });
    await db.insert(schema.stepImages).values({
      stepId: step.id,
      image: `/recipes/${testRecipeId}/steps/step.jpg`,
      order: "0",
    });

    const publicRecipe = await getPublicRecipeView(
      testRecipeId,
      `/share/${token}`,
      async () => new Map()
    );

    expect(publicRecipe).not.toBeNull();
    expect(publicRecipe).not.toHaveProperty("id");
    expect(publicRecipe).not.toHaveProperty("userId");
    expect(publicRecipe).not.toHaveProperty("image");
    expect(publicRecipe?.images[0]?.image).toBe(`/share/${token}/media/gallery.jpg`);
    expect(publicRecipe?.videos[0]?.video).toBe(`/share/${token}/media/demo.mp4`);
    expect(publicRecipe?.videos[0]?.thumbnail).toBe(`/share/${token}/media/demo-thumb.jpg`);
    expect(publicRecipe?.steps[0]?.images[0]?.image).toBe(`/share/${token}/steps/step.jpg`);
    expect(publicRecipe?.recipeIngredients[0]).not.toHaveProperty("ingredientId");
    expect(publicRecipe?.steps[0]).not.toHaveProperty("version");
  });

  it("carries Step Ingredients into the public view without exposing any ids", async () => {
    const db = getTestDb();
    const { token } = await createTestShareLink(testUserId, testRecipeId, {
      token: "step-ingredients-token",
    });
    const ingredient = await createTestIngredient({ name: "Water" });
    const step = await createTestRecipeStep(testRecipeId, "metric", {
      step: "Add half the water",
      order: "0",
    });
    const line = await createTestRecipeIngredients(testRecipeId, ingredient.id, "metric", {
      amount: "50",
      unit: "ml",
      order: "0",
    });

    await db.insert(schema.stepIngredients).values({
      stepId: step.id,
      recipeIngredientId: line.id,
      share: "0.5",
      order: "0",
    });

    const publicRecipe = await getPublicRecipeView(
      testRecipeId,
      `/share/${token}`,
      async () => new Map()
    );

    // The reference resolves by line order within the system — the recipient
    // derives 25 ml at display time, and no row id crosses the boundary.
    expect(publicRecipe?.steps[0]?.stepIngredients).toEqual([
      { ingredientOrder: 0, share: 0.5, order: 0 },
    ]);
    expect(publicRecipe?.steps[0]?.stepIngredients[0]).not.toHaveProperty("id");
    expect(publicRecipe?.steps[0]?.stepIngredients[0]).not.toHaveProperty("recipeIngredientId");
  });

  it("pictures each link in the inventory: a recipe's first photo, a cookbook's own cover", async () => {
    const db = getTestDb();

    await db.insert(schema.recipeImages).values([
      { recipeId: testRecipeId, image: `/recipes/${testRecipeId}/second.jpg`, order: "1" },
      { recipeId: testRecipeId, image: `/recipes/${testRecipeId}/first.jpg`, order: "0" },
    ]);
    const cookbook = await createCookbook({ userId: testUserId, title: "Weeknights" });
    const bare = await createCookbook({ userId: testUserId, title: "Bare" });

    await db
      .update(schema.cookbooks)
      .set({ image: `/cookbooks/${cookbook.id}/cover.jpg` })
      .where(eq(schema.cookbooks.id, cookbook.id));
    for (const target of [
      { kind: "recipe", id: testRecipeId },
      { kind: "cookbook", id: cookbook.id },
      { kind: "cookbook", id: bare.id },
    ] as const) {
      await createShareLink(testUserId, { target, expiresIn: "forever" });
    }

    expect(
      Object.fromEntries(
        (await getShareLinkInventoryByUserId(testUserId)).map((s) => [s.target.id, s.image])
      )
    ).toEqual({
      [testRecipeId]: `/recipes/${testRecipeId}/first.jpg`,
      [cookbook.id]: `/cookbooks/${cookbook.id}/cover.jpg`,
      [bare.id]: null,
    });
  });

  it("is inactive while its maker may not view the recipe, and works again after", async () => {
    const setView = (view: "everyone" | "household") =>
      setConfig(
        ServerConfigKeys.RECIPE_PERMISSION_POLICY,
        { view, edit: "household", delete: "household" },
        null,
        false
      );
    const other = await createTestRecipe((await createTestUser()).id, { name: "Their soup" });

    await setView("everyone");
    const created = await createShareLink(testUserId, {
      target: { kind: "recipe", id: other.id },
      expiresIn: "forever",
    });
    const token = created.url.replace("/share/", "");

    expect(await getActiveShareLinkByToken(token)).not.toBeNull();
    expect((await getShareLinkInventoryByUserId(testUserId)).map((s) => s.name)).toEqual([
      "Their soup",
    ]);

    await setView("household");
    expect(await getActiveShareLinkByToken(token)).toBeNull();
    expect(await getShareLinkInventoryByUserId(testUserId)).toEqual([]);
    expect(await getShareLinkById(created.id)).not.toBeNull();

    await setView("everyone");
    expect((await getActiveShareLinkByToken(token))?.id).toBe(created.id);
  });

  it("lists every household's links for an admin, inactive ones marked, and revokes across households", async () => {
    await setConfig(
      ServerConfigKeys.RECIPE_PERMISSION_POLICY,
      { view: "everyone", edit: "household", delete: "household" },
      null,
      false
    );
    // The admin and the test user are household A; Bob is household B.
    const admin = (await createTestUser({ name: "Admin", isServerAdmin: true })).id;
    const bob = (await createTestUser({ name: "Bob" })).id;

    await joinTestHousehold(admin, testUserId);
    const stew = await createTestRecipe(bob, { name: "Stew" });
    const bobs = await createShareLink(bob, {
      target: { kind: "recipe", id: stew.id },
      expiresIn: "forever",
    });
    const crossed = await createShareLink(testUserId, {
      target: { kind: "recipe", id: stew.id },
      expiresIn: "forever",
    });

    await setConfig(
      ServerConfigKeys.RECIPE_PERMISSION_POLICY,
      { view: "household", edit: "household", delete: "household" },
      null,
      false
    );
    const listed = await getShareLinkInventoryForAdmin();

    expect(Object.keys(listed[0]!).sort()).toEqual([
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
    expect(listed.map((s) => [s.id, s.name, s.ownerName, s.status, s.makerMayView])).toEqual([
      [crossed.id, "Stew", "Test User", "active", false],
      [bobs.id, "Stew", "Bob", "active", true],
    ]);
    // The maker's own view and the public page still treat the crossed link as inactive.
    expect(await getShareLinkInventoryByUserId(testUserId)).toEqual([]);
    expect(await getActiveShareLinkByToken(crossed.url.replace("/share/", ""))).toBeNull();

    const revoked = await revokeShareLink(bobs.id, bobs.version);

    expect(revoked.value?.status).toBe("revoked");
    expect((await getShareLinkInventoryForAdmin()).find((s) => s.id === bobs.id)?.status).toBe(
      "revoked"
    );
    expect(await getActiveShareLinkByToken(bobs.url.replace("/share/", ""))).toBeNull();

    // An admin reactivating the crossed link leaves it inactive on the public page.
    const crossedToken = crossed.url.replace("/share/", "");
    const off = await revokeShareLink(crossed.id, crossed.version);
    const on = await reactivateShareLink(crossed.id, off.value!.version);

    expect(on.value?.status).toBe("active");
    expect(await getActiveShareLinkByToken(crossedToken)).toBeNull();
  });

  describe("a cookbook's link", () => {
    it("names exactly one target, so a row naming both or neither is refused", async () => {
      const cookbook = await createCookbook({ userId: testUserId, title: "Weeknights" });
      const row = (target: { recipeId?: string; cookbookId?: string }) =>
        getTestDb()
          .insert(schema.shareLinks)
          .values({ userId: testUserId, tokenHash: `hash-${Math.random()}`, ...target });

      await expect(row({})).rejects.toThrow();
      await expect(row({ recipeId: testRecipeId, cookbookId: cookbook.id })).rejects.toThrow();
    });

    it("lists the recipes in the cookbook now, and opens only those under its token", async () => {
      const cookbook = await createCookbook({ userId: testUserId, title: "Weeknights" });
      const later = await createTestRecipe(testUserId, { name: "Later" });

      await addRecipeToCookbook(cookbook.id, testRecipeId);

      const created = await createShareLink(testUserId, {
        target: { kind: "cookbook", id: cookbook.id },
        expiresIn: "forever",
      });
      const token = created.url.replace("/share/", "");
      const share = (await getActiveShareLinkByToken(token))!;

      expect(created.target).toEqual({ kind: "cookbook", id: cookbook.id });
      expect((await getPublicCookbookView(share, token))?.recipes.map((r) => r.id)).toEqual([
        testRecipeId,
      ]);
      expect(await resolveSharedRecipeId(share, testRecipeId)).toBe(testRecipeId);
      expect(await resolveSharedRecipeId(share, later.id)).toBeNull();
      // A cookbook's link names no recipe of its own.
      expect(await resolveSharedRecipeId(share, null)).toBeNull();

      await addRecipeToCookbook(cookbook.id, later.id);
      await removeRecipeFromCookbook(cookbook.id, testRecipeId);

      expect((await getPublicCookbookView(share, token))?.recipes.map((r) => r.id)).toEqual([
        later.id,
      ]);
      expect(await resolveSharedRecipeId(share, testRecipeId)).toBeNull();
      expect(await resolveSharedRecipeId(share, later.id)).toBe(later.id);
    });

    it("shows in the inventory by the cookbook's title, and goes with the cookbook", async () => {
      const cookbook = await createCookbook({ userId: testUserId, title: "Weeknights" });
      const created = await createShareLink(testUserId, {
        target: { kind: "cookbook", id: cookbook.id },
        expiresIn: "1week",
      });

      expect(
        (await getShareLinkInventoryByUserId(testUserId)).map((s) => [s.name, s.target.kind])
      ).toEqual([["Weeknights", "cookbook"]]);
      expect(
        (await getShareLinksByUserId(testUserId, { kind: "cookbook", id: cookbook.id })).map(
          (s) => s.id
        )
      ).toEqual([created.id]);

      await deleteCookbookById(cookbook.id, cookbook.version);

      expect(await getShareLinkById(created.id)).toBeNull();
    });
  });

  describe("a planned recipe's link", () => {
    const plan = (itemType: "recipe" | "note" = "recipe") =>
      createPlannedItem({
        householdId: testHouseholdOf(testUserId),
        userId: testUserId,
        date: "2026-11-30",
        slot: "Dinner",
        itemType,
        recipeId: testRecipeId,
        title: itemType === "note" ? "Leftovers" : null,
      });
    const share = async (itemId: string, userId = testUserId) => {
      const created = await createShareLink(userId, {
        target: { kind: "plannedRecipe", id: itemId },
        expiresIn: "forever",
      });

      return { created, token: created.url.replace("/share/", "") };
    };

    it("names exactly one target, so a row naming a recipe and a planned item is refused", async () => {
      const item = await plan();

      await expect(
        getTestDb()
          .insert(schema.shareLinks)
          .values({
            userId: testUserId,
            tokenHash: `hash-${Math.random()}`,
            recipeId: testRecipeId,
            plannedItemId: item.id,
          })
      ).rejects.toThrow();
    });

    it("is offered for a planned recipe on the household's own plan, never a note", async () => {
      const item = await plan();
      const note = await plan("note");
      const other = await createTestUser({ name: "Other" });

      expect(await getHouseholdPlannedRecipe(testHouseholdOf(testUserId), item.id)).toEqual({
        recipeId: testRecipeId,
        place: { date: "2026-11-30", slot: "Dinner" },
        servings: null,
      });
      expect(await getHouseholdPlannedRecipe(testHouseholdOf(testUserId), note.id)).toBeNull();
      expect(await getHouseholdPlannedRecipe(testHouseholdOf(other!.id), item.id)).toBeNull();
    });

    it("opens its recipe where the item is now, and only that recipe", async () => {
      const item = await plan();
      const { created, token } = await share(item.id);
      const active = (await getActiveShareLinkByToken(token))!;

      expect(created.target).toEqual({ kind: "plannedRecipe", id: item.id });
      expect(await resolveSharedRecipeId(active, null)).toBe(testRecipeId);
      expect(await resolveSharedRecipeId(active, testRecipeId)).toBeNull();

      await moveItem(testHouseholdOf(testUserId), item.id, "2026-12-02", "Lunch", undefined);

      expect(await getSharedPlannedRecipe(active)).toEqual({
        recipeId: testRecipeId,
        place: { date: "2026-12-02", slot: "Lunch" },
        servings: null,
      });
    });

    it("stops working once the item is a note, and goes with the item", async () => {
      const item = await plan();
      const { created, token } = await share(item.id);

      await getTestDb()
        .update(schema.plannedItems)
        .set({ itemType: "note", recipeId: null, title: "Stew" })
        .where(eq(schema.plannedItems.id, item.id));
      expect(await getActiveShareLinkByToken(token)).toBeNull();
      expect(await getShareLinkInventoryByUserId(testUserId)).toEqual([]);

      const again = await plan();
      const second = await share(again.id);

      await deletePlannedItem(again.id, testHouseholdOf(testUserId));
      expect(await getShareLinkByToken(second.token)).toBeNull();
      expect(await getShareLinkById(created.id)).not.toBeNull();
    });

    it("leaves a link to a note out of the admin list, which still loads", async () => {
      const note = await plan("note");
      const [row] = await getTestDb()
        .insert(schema.shareLinks)
        .values({ userId: testUserId, tokenHash: `hash-${Math.random()}`, plannedItemId: note.id })
        .returning();

      expect((await getShareLinkInventoryForAdmin()).map((s) => s.id)).not.toContain(row!.id);
    });

    it("goes when the item becomes a note, so the admin list still loads", async () => {
      const bob = (await createTestUser({ name: "Bob" }))!.id;

      await joinTestHousehold(bob, testUserId);
      const item = await plan();
      const { created } = await share(item.id, bob);

      // The recipe's maker deletes their account: Bob's plan of it becomes a note.
      const deletion = await deleteAccount(testUserId);

      expect(deletion.notes.map((note) => note.id)).toEqual([item.id]);
      expect(await getShareLinkById(created.id)).toBeNull();
      expect(deletion.removedShareLinks).toEqual([
        expect.objectContaining({ id: created.id, userId: bob, householdId: item.householdId }),
      ]);
      expect((await getShareLinkInventoryForAdmin()).map((s) => s.id)).not.toContain(created.id);
    });

    it("answers the links a deleted item or recipe took along", async () => {
      const item = await plan();
      const { created } = await share(item.id);
      const deleted = await deletePlannedItem(item.id, testHouseholdOf(testUserId));

      expect(deleted.value?.removedShareLinks).toEqual([
        expect.objectContaining({ id: created.id, householdId: item.householdId }),
      ]);

      const again = await plan();
      const second = await share(again.id);
      const [recipe] = await getTestDb()
        .select({ version: schema.recipes.version })
        .from(schema.recipes)
        .where(eq(schema.recipes.id, testRecipeId));
      const removed = await deleteRecipesByIds([{ id: testRecipeId, version: recipe!.version }]);

      expect(removed.removedShareLinks).toEqual([
        expect.objectContaining({ id: second.created.id, householdId: again.householdId }),
      ]);
      expect(await getShareLinkById(second.created.id)).toBeNull();
    });

    it("shows in the inventory by the recipe's name, and is inactive once its maker leaves", async () => {
      const bob = (await createTestUser({ name: "Bob" }))!.id;
      const elsewhere = (await createTestUser({ name: "Elsewhere" }))!.id;

      await joinTestHousehold(bob, testUserId);
      const item = await plan();
      const { created, token } = await share(item.id, bob);
      const [{ name: recipeName }] = await getTestDb()
        .select({ name: schema.recipes.name })
        .from(schema.recipes)
        .where(eq(schema.recipes.id, testRecipeId));

      expect(
        (await getShareLinkInventoryByUserId(bob)).map((s) => [s.name, s.target.kind])
      ).toEqual([[recipeName, "plannedRecipe"]]);
      expect(
        (await getShareLinkInventoryForAdmin()).find((s) => s.id === created.id)?.makerMayView
      ).toBe(true);

      await getTestDb()
        .update(schema.householdUsers)
        .set({ householdId: testHouseholdOf(elsewhere) })
        .where(eq(schema.householdUsers.userId, bob));

      expect(await getActiveShareLinkByToken(token)).toBeNull();
      expect(await getShareLinkInventoryByUserId(bob)).toEqual([]);
      expect(
        (await getShareLinkInventoryForAdmin()).find((s) => s.id === created.id)?.makerMayView
      ).toBe(false);
    });
  });
});
