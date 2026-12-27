import crypto from "node:crypto";
import type { SQL } from "drizzle-orm";
import type { PgColumn, PgSelect } from "drizzle-orm/pg-core";
import { and, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";

import type {
  AdminShareLinkInventoryDto,
  CreateShareLinkInputDto,
  PublicCookbookViewDTO,
  PublicRecipeViewDTO,
  ShareLinkCreatedDto,
  ShareLinkDto,
  ShareLinkInventoryDto,
  ShareLinkSummaryDto,
  ShareLinkTargetDto,
  UpdateShareLinkInputDto,
} from "@norish/shared/contracts/dto/share-links";
import type { PlanPlace } from "@norish/shared/contracts/zod/planned-items";
import { decrypt, encrypt, hashToken } from "@norish/config/crypto";
import { policyAllows } from "@norish/config/zod/server-config";
import { db } from "@norish/db/drizzle";
import { users } from "@norish/db/schema/auth";
import { cookbookRecipes, cookbooks } from "@norish/db/schema/cookbooks";
import { householdUsers } from "@norish/db/schema/household-users";
import { plannedItems } from "@norish/db/schema/planned-items";
import { recipes } from "@norish/db/schema/recipes";
import { shareLinks } from "@norish/db/schema/share-links";
import {
  AdminShareLinkInventorySchema,
  CreateShareLinkInputSchema,
  PublicCookbookViewSchema,
  ShareLinkCreatedSchema,
  ShareLinkInventorySchema,
  shareLinkKinds,
  ShareLinkSelectSchema,
  ShareLinkSummarySchema,
  UpdateShareLinkInputSchema,
} from "@norish/shared/contracts/zod/share-links";
import { SHARE_LINK_TOKEN_BYTES } from "@norish/shared/lib/app-links";
import { resolveExpiresAt } from "@norish/shared/lib/expiry-policies";

import type { MutationOutcome } from "./mutation-outcomes";
import { currentHouseholdIdSql } from "./household-members";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";
import { PRIMARY_IMAGE_SQL } from "./recipe-primary-image";
import {
  accountCanUseRecipe,
  accountUseCondition,
  buildPolicyCondition,
  entryNamesRecipe,
  getRecipeFull,
  sharedEntryNamesRecipe,
} from "./recipes";
import { getRecipePermissionPolicy } from "./server-config";
import {
  coverFilename,
  getShareLinkStatus,
  hasKeptLink,
  mapRecipeToPublicRecipeView,
  sharedRecipePath,
  toSharedCoverUrl,
  toSharedMediaUrl,
} from "./share-link-helpers";

type ActiveShareOptions = {
  touchLastAccessedAt?: boolean;
};

/** What a link of one kind needs here; the table's check keeps exactly one target column set. */
type ShareTargetKind = {
  /** The link's own column for it. */
  field: "recipeId" | "cookbookId" | "plannedItemId";
  /** Whether the link's maker may view it now; the link is inactive while not. */
  makerMayView: (share: ShareLinkDto, id: string) => Promise<boolean>;
  /** The recipe the link opens, or with `recipeId` one inside it now; null when none. */
  openRecipe: (share: ShareLinkDto, id: string, recipeId: string | null) => Promise<string | null>;
};

const SHARE_TARGETS: Record<ShareLinkTargetDto["kind"], ShareTargetKind> = {
  recipe: {
    field: "recipeId",
    makerMayView: (share, id) => accountCanUseRecipe(share.userId, id),
    openRecipe: async (_share, id, recipeId) => (recipeId === null ? id : null),
  },
  cookbook: {
    field: "cookbookId",
    makerMayView: async (share, id) => {
      const [row] = await db
        .select({ id: cookbooks.id })
        .from(cookbooks)
        .where(
          and(eq(cookbooks.id, id), await accountUseCondition(share.userId, cookbooks.householdId))
        );

      return row !== undefined;
    },
    openRecipe: async (share, id, recipeId) => {
      if (recipeId === null) return null;
      const [row] = await db
        .select({ id: cookbookRecipes.recipeId })
        .from(cookbookRecipes)
        .innerJoin(recipes, eq(recipes.id, cookbookRecipes.recipeId))
        .where(and(eq(cookbookRecipes.recipeId, recipeId), await sharedMembersCondition(share, id)))
        .limit(1);

      return row?.id ?? null;
    },
  },
  plannedRecipe: {
    field: "plannedItemId",
    makerMayView: async (share) => (await getSharedPlannedRecipe(share)) !== null,
    openRecipe: async (share, _id, recipeId) =>
      recipeId === null ? ((await getSharedPlannedRecipe(share))?.recipeId ?? null) : null,
  },
};

/** What the link names. */
export function shareLinkTarget(
  share: Pick<ShareLinkDto, "recipeId" | "cookbookId" | "plannedItemId">
): ShareLinkTargetDto {
  for (const kind of shareLinkKinds) {
    const id = share[SHARE_TARGETS[kind].field];

    if (id) return { kind, id };
  }

  throw new Error("Share link names no target");
}

/** The target's own column, to write or match a link by. */
export function shareLinkTargetColumn(target: ShareLinkTargetDto) {
  return shareLinks[SHARE_TARGETS[target.kind].field];
}

export function toShareLinkSummary(share: ShareLinkDto): ShareLinkSummaryDto {
  return ShareLinkSummarySchema.parse({
    ...share,
    target: shareLinkTarget(share),
    status: getShareLinkStatus(share),
    hasLink: hasKeptLink(share),
  });
}

// A reader's visit is no edit: it keeps the version, so the maker's next write is not stale.
async function touchShareLinkLastAccessed(share: ShareLinkDto): Promise<ShareLinkDto> {
  const [updated] = await db
    .update(shareLinks)
    .set({ lastAccessedAt: new Date(), updatedAt: new Date() })
    .where(eq(shareLinks.id, share.id))
    .returning();

  return updated ? ShareLinkSelectSchema.parse(updated) : share;
}

export async function createShareLink(
  userId: string,
  input: CreateShareLinkInputDto
): Promise<ShareLinkCreatedDto> {
  const validated = CreateShareLinkInputSchema.parse(input);
  const token = crypto.randomBytes(SHARE_LINK_TOKEN_BYTES).toString("base64url");

  const [row] = await db
    .insert(shareLinks)
    .values({
      userId,
      [SHARE_TARGETS[validated.target.kind].field]: validated.target.id,
      tokenHash: hashToken(token),
      tokenEnc: encrypt(token),
      expiresAt: resolveExpiresAt(validated.expiresIn),
    })
    .returning();

  const share = ShareLinkSelectSchema.parse(row);

  return ShareLinkCreatedSchema.parse({
    ...toShareLinkSummary(share),
    url: `/share/${token}`,
  });
}

export async function getShareLinkById(id: string): Promise<ShareLinkDto | null> {
  const [row] = await db.select().from(shareLinks).where(eq(shareLinks.id, id)).limit(1);

  if (!row) {
    return null;
  }

  return ShareLinkSelectSchema.parse(row);
}

/** The share's link while it is active, or null; a share with no stored token has no link. */
export function getShareLinkUrl(share: ShareLinkDto): string | null {
  if (!hasKeptLink(share) || getShareLinkStatus(share) !== "active") return null;

  try {
    return `/share/${decrypt(share.tokenEnc)}`;
  } catch {
    // An unreadable token (say, a changed key) answers no link and logs nothing.
    return null;
  }
}

export async function getShareLinkByToken(token: string): Promise<ShareLinkDto | null> {
  const [row] = await db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.tokenHash, hashToken(token)))
    .limit(1);

  if (!row) {
    return null;
  }

  return ShareLinkSelectSchema.parse(row);
}

/** The account's links to one target. */
export async function getShareLinksByUserId(
  userId: string,
  target: ShareLinkTargetDto
): Promise<ShareLinkSummaryDto[]> {
  const rows = await db
    .select()
    .from(shareLinks)
    .where(and(eq(shareLinks.userId, userId), eq(shareLinkTargetColumn(target), target.id)))
    .orderBy(desc(shareLinks.createdAt));

  return rows.map((row) => toShareLinkSummary(ShareLinkSelectSchema.parse(row)));
}

export async function getShareLinkInventoryByUserId(
  userId: string
): Promise<ShareLinkInventoryDto[]> {
  const [recipeView, cookbookView] = await Promise.all([
    accountUseCondition(userId, recipes.householdId),
    accountUseCondition(userId, cookbooks.householdId),
  ]);
  const rows = await joinTargets(
    db
      .select({
        share: shareLinks,
        recipeName: recipes.name,
        recipeImage: PRIMARY_IMAGE_SQL,
        cookbookTitle: cookbooks.title,
        cookbookImage: cookbooks.image,
      })
      .from(shareLinks)
      .$dynamic()
  )
    // What the maker may no longer view is left out until they may again.
    .where(
      and(
        eq(shareLinks.userId, userId),
        targetsPresent(
          recipeView,
          cookbookView,
          inArray(plannedItems.householdId, currentHouseholdIdSql(userId))
        )
      )
    )
    .orderBy(desc(shareLinks.createdAt));

  return rows.map(({ share, recipeName, recipeImage, cookbookTitle, cookbookImage }) =>
    ShareLinkInventorySchema.parse({
      ...toShareLinkSummary(ShareLinkSelectSchema.parse(share)),
      name: recipeName ?? cookbookTitle,
      image: recipeName === null ? cookbookImage : recipeImage,
    })
  );
}

/** The rows a link names: its planned item, its recipe (its own, or a planned recipe's while that
 * item is still a recipe) and its cookbook. */
function joinTargets<T extends PgSelect>(query: T) {
  return query
    .leftJoin(plannedItems, eq(shareLinks.plannedItemId, plannedItems.id))
    .leftJoin(
      recipes,
      or(
        eq(shareLinks.recipeId, recipes.id),
        and(eq(plannedItems.recipeId, recipes.id), eq(plannedItems.itemType, "recipe"))
      )
    )
    .leftJoin(cookbooks, eq(shareLinks.cookbookId, cookbooks.id));
}

/** The links of the kind `column` holds, while every condition does. */
function targetArm(column: PgColumn, ...conditions: Array<SQL | undefined>) {
  return and(isNotNull(column), ...conditions);
}

/** Links whose target `joinTargets` still finds, each kind also under its view condition. */
function targetsPresent(recipeView?: SQL, cookbookView?: SQL, planView?: SQL) {
  return or(
    targetArm(shareLinks.recipeId, isNotNull(recipes.id), recipeView),
    targetArm(shareLinks.cookbookId, isNotNull(cookbooks.id), cookbookView),
    targetArm(shareLinks.plannedItemId, isNotNull(recipes.id), recipeView, planView)
  );
}

/** Every account's share links, for admin moderation across households. */
export async function getShareLinkInventoryForAdmin(): Promise<AdminShareLinkInventoryDto[]> {
  const [policy, rows] = await Promise.all([
    getRecipePermissionPolicy(),
    joinTargets(
      db
        .select({
          share: shareLinks,
          recipeName: recipes.name,
          recipeHouseholdId: recipes.householdId,
          cookbookTitle: cookbooks.title,
          cookbookHouseholdId: cookbooks.householdId,
          ownerId: users.id,
          ownerName: users.name,
          makerHouseholdId: householdUsers.householdId,
          planHouseholdId: plannedItems.householdId,
        })
        .from(shareLinks)
        .$dynamic()
    )
      .innerJoin(users, eq(shareLinks.userId, users.id))
      .leftJoin(householdUsers, eq(householdUsers.userId, shareLinks.userId))
      .where(targetsPresent())
      .orderBy(desc(shareLinks.createdAt)),
  ]);

  return rows.map((row) => {
    const targetHouseholdId = row.recipeHouseholdId ?? row.cookbookHouseholdId;

    return AdminShareLinkInventorySchema.parse({
      ...toShareLinkSummary(ShareLinkSelectSchema.parse(row.share)),
      name: row.recipeName ?? row.cookbookTitle,
      ownerId: row.ownerId,
      ownerName: row.ownerName ? decrypt(row.ownerName) : null,
      // The same rule as `makerMayViewTarget`, read once for the whole list.
      makerMayView:
        row.makerHouseholdId !== null &&
        targetHouseholdId !== null &&
        policyAllows(policy, "use", row.makerHouseholdId, targetHouseholdId) &&
        (row.share.plannedItemId === null || row.planHouseholdId === row.makerHouseholdId),
    });
  });
}

export async function updateShareLink(
  input: UpdateShareLinkInputDto
): Promise<MutationOutcome<ShareLinkSummaryDto>> {
  const validated = UpdateShareLinkInputSchema.parse(input);

  const [row] = await db
    .update(shareLinks)
    .set({
      expiresAt: resolveExpiresAt(validated.expiresIn),
      updatedAt: new Date(),
      version: sql`${shareLinks.version} + 1`,
    })
    .where(and(eq(shareLinks.id, validated.id), eq(shareLinks.version, validated.version)))
    .returning();

  if (!row) {
    return staleOutcome();
  }

  return appliedOutcome(toShareLinkSummary(ShareLinkSelectSchema.parse(row)));
}

export async function revokeShareLink(
  id: string,
  version: number
): Promise<MutationOutcome<ShareLinkSummaryDto>> {
  const [row] = await db
    .update(shareLinks)
    .set({
      revokedAt: new Date(),
      updatedAt: new Date(),
      version: sql`${shareLinks.version} + 1`,
    })
    .where(and(eq(shareLinks.id, id), eq(shareLinks.version, version)))
    .returning();

  if (!row) {
    return staleOutcome();
  }

  return appliedOutcome(toShareLinkSummary(ShareLinkSelectSchema.parse(row)));
}

export async function reactivateShareLink(
  id: string,
  version: number
): Promise<MutationOutcome<ShareLinkSummaryDto>> {
  const [row] = await db
    .update(shareLinks)
    .set({
      revokedAt: null,
      updatedAt: new Date(),
      version: sql`${shareLinks.version} + 1`,
    })
    .where(and(eq(shareLinks.id, id), eq(shareLinks.version, version)))
    .returning();

  if (!row) {
    return staleOutcome();
  }

  return appliedOutcome(toShareLinkSummary(ShareLinkSelectSchema.parse(row)));
}

export async function deleteShareLink(id: string, version: number): Promise<MutationOutcome<void>> {
  const deleted = await db
    .delete(shareLinks)
    .where(and(eq(shareLinks.id, id), eq(shareLinks.version, version)))
    .returning({ id: shareLinks.id });

  if (deleted.length === 0) {
    return staleOutcome();
  }

  return appliedOutcome(undefined);
}

export async function getActiveShareLinkByToken(
  token: string,
  options: ActiveShareOptions = {}
): Promise<ShareLinkDto | null> {
  const share = await getShareLinkByToken(token);

  if (!share || getShareLinkStatus(share) !== "active") {
    return null;
  }

  // Inactive while its maker may not view what it names; it works again once they may.
  const target = shareLinkTarget(share);

  if (!(await SHARE_TARGETS[target.kind].makerMayView(share, target.id))) return null;

  if (!options.touchLastAccessedAt) {
    return share;
  }

  return touchShareLinkLastAccessed(share);
}

/** `servings`: the meal's own, null while it follows the recipe's. */
type PlannedRecipe = { recipeId: string; place: PlanPlace; servings: number | null };

/** A planned recipe (never a note) on a plan `onPlan` names, whose recipe `viewable` allows. */
async function selectPlannedRecipe(
  itemId: string,
  onPlan: SQL,
  viewable: SQL | undefined
): Promise<PlannedRecipe | null> {
  const [row] = await db
    .select({
      recipeId: recipes.id,
      date: plannedItems.date,
      slot: plannedItems.slot,
      servings: plannedItems.servings,
    })
    .from(plannedItems)
    .innerJoin(recipes, entryNamesRecipe(recipes.id))
    .where(and(eq(plannedItems.id, itemId), onPlan, viewable))
    .limit(1);

  if (!row) return null;

  const { recipeId, date, slot, servings } = row;

  return { recipeId, place: { date, slot }, servings };
}

/** A planned recipe on the household's own plan whose recipe it may view; a note is none. */
export async function getHouseholdPlannedRecipe(
  householdId: string,
  itemId: string
): Promise<PlannedRecipe | null> {
  return selectPlannedRecipe(
    itemId,
    eq(plannedItems.householdId, householdId),
    await buildPolicyCondition({ householdId }, recipes.householdId, "use")
  );
}

/** A planned recipe on a plan of `sharers`, households sharing their plan with the reader's, while
 * it names its recipe to the reader (`sharedEntryNamesRecipe`); else null, as a gone one. */
export async function getSharedPlanEntryRecipe(
  readerHouseholdId: string,
  sharers: readonly string[],
  itemId: string
): Promise<PlannedRecipe | null> {
  if (sharers.length === 0) return null;

  return selectPlannedRecipe(
    itemId,
    inArray(plannedItems.householdId, [...sharers]),
    await sharedEntryNamesRecipe(readerHouseholdId)
  );
}

/** What a planned recipe's link shows now: where the item is, while its maker's household plans it. */
export async function getSharedPlannedRecipe(share: ShareLinkDto): Promise<PlannedRecipe | null> {
  if (!share.plannedItemId) return null;

  return selectPlannedRecipe(
    share.plannedItemId,
    inArray(plannedItems.householdId, currentHouseholdIdSql(share.userId)),
    await accountUseCondition(share.userId, recipes.householdId)
  );
}

/** A cookbook's recipes its link shows now: those in it its maker may view. */
async function sharedMembersCondition(share: ShareLinkDto, cookbookId: string) {
  return and(
    eq(cookbookRecipes.cookbookId, cookbookId),
    await accountUseCondition(share.userId, recipes.householdId)
  );
}

/** The recipes a cookbook's link shows now, by id. */
export async function getSharedCookbookRecipeIds(share: ShareLinkDto): Promise<string[]> {
  if (!share.cookbookId) return [];
  const rows = await db
    .select({ id: cookbookRecipes.recipeId })
    .from(cookbookRecipes)
    .innerJoin(recipes, eq(recipes.id, cookbookRecipes.recipeId))
    .where(await sharedMembersCondition(share, share.cookbookId));

  return rows.map((row) => row.id);
}

/**
 * The recipe an active link opens: its own recipe or planned recipe's, or with `recipeId` a recipe
 * of the cookbook it names while that recipe is in it now; null otherwise.
 */
export async function resolveSharedRecipeId(
  share: ShareLinkDto,
  recipeId: string | null
): Promise<string | null> {
  const target = shareLinkTarget(share);

  return SHARE_TARGETS[target.kind].openRecipe(share, target.id, recipeId);
}

/**
 * A shared recipe's public view, with each line's Ingredient Icon read by
 * `iconsFor` (which icon a food shows is the ingredient module's to say).
 * `sharePath` is where the recipe is read, its media served under it.
 */
export async function getPublicRecipeView(
  recipeId: string,
  sharePath: string,
  iconsFor: (ingredientIds: string[]) => Promise<ReadonlyMap<string, string | null>>
): Promise<PublicRecipeViewDTO | null> {
  const recipe = await getRecipeFull(recipeId);

  if (!recipe) {
    return null;
  }

  const icons = await iconsFor(
    recipe.recipeIngredients.flatMap((line) => (line.ingredientId ? [line.ingredientId] : []))
  );

  return mapRecipeToPublicRecipeView(recipe, sharePath, icons);
}

/** The file name of the cover a cookbook's link shows now; no other file in its folder is served. */
export async function getSharedCoverFilename(share: ShareLinkDto): Promise<string | null> {
  if (!share.cookbookId) return null;

  const [cookbook] = await db
    .select({ image: cookbooks.image })
    .from(cookbooks)
    .where(eq(cookbooks.id, share.cookbookId));

  return coverFilename(cookbook?.image ?? null);
}

/** A cookbook's public view through its link: its title, cover and the recipes in it now. */
export async function getPublicCookbookView(
  share: ShareLinkDto,
  shareToken: string
): Promise<PublicCookbookViewDTO | null> {
  if (!share.cookbookId) return null;

  const [cookbook] = await db
    .select({ title: cookbooks.title, image: cookbooks.image })
    .from(cookbooks)
    .where(eq(cookbooks.id, share.cookbookId));

  if (!cookbook) return null;

  const members = await db
    .select({
      id: recipes.id,
      name: recipes.name,
      image: PRIMARY_IMAGE_SQL,
      totalMinutes: recipes.totalMinutes,
      prepMinutes: recipes.prepMinutes,
      cookMinutes: recipes.cookMinutes,
      servings: recipes.servings,
    })
    .from(cookbookRecipes)
    .innerJoin(recipes, eq(recipes.id, cookbookRecipes.recipeId))
    .where(await sharedMembersCondition(share, share.cookbookId))
    .orderBy(desc(cookbookRecipes.createdAt));

  return PublicCookbookViewSchema.parse({
    title: cookbook.title,
    image: toSharedCoverUrl(cookbook.image, shareToken),
    recipes: members.map(({ prepMinutes, cookMinutes, ...member }) => ({
      ...member,
      // The time a card shows: the stated total, else prep and cook added up.
      totalMinutes: member.totalMinutes ?? ((prepMinutes ?? 0) + (cookMinutes ?? 0) || null),
      image: toSharedMediaUrl(member.image, sharedRecipePath(shareToken, member.id)),
    })),
  });
}

export { sharedRecipePath, getShareLinkStatus, hasKeptLink, mapRecipeToPublicRecipeView };
