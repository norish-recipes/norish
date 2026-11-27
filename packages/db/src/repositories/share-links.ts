import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";

import type {
  AdminShareLinkInventoryDto,
  CreateShareLinkInputDto,
  PublicRecipeViewDTO,
  ShareLinkCreatedDto,
  ShareLinkDto,
  ShareLinkInventoryDto,
  ShareLinkSummaryDto,
  UpdateShareLinkInputDto,
} from "@norish/shared/contracts/dto/share-links";
import { decrypt, encrypt, hashToken } from "@norish/config/crypto";
import { policyAllows } from "@norish/config/zod/server-config";
import { db } from "@norish/db/drizzle";
import { users } from "@norish/db/schema/auth";
import { householdUsers } from "@norish/db/schema/household-users";
import { shareLinks } from "@norish/db/schema/share-links";
import { recipes } from "@norish/db/schema/recipes";
import {
  AdminShareLinkInventorySchema,
  CreateShareLinkInputSchema,
  ShareLinkCreatedSchema,
  ShareLinkInventorySchema,
  ShareLinkSelectSchema,
  UpdateShareLinkInputSchema,
} from "@norish/shared/contracts/zod/share-links";

import type { MutationOutcome } from "./mutation-outcomes";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";
import {
  getShareLinkStatus,
  hasKeptLink,
  mapRecipeToPublicRecipeView,
  resolveShareLinkExpiresAt,
  toShareLinkSummary,
} from "./share-link-helpers";
import { accountCanViewRecipe, accountViewCondition, getRecipeFull } from "./recipes";
import { getRecipePermissionPolicy } from "./server-config";

type ActiveShareOptions = {
  touchLastAccessedAt?: boolean;
};

async function touchShareLinkLastAccessed(share: ShareLinkDto): Promise<ShareLinkDto> {
  const [updated] = await db
    .update(shareLinks)
    .set({
      lastAccessedAt: new Date(),
      updatedAt: new Date(),
      version: sql`${shareLinks.version} + 1`,
    })
    .where(and(eq(shareLinks.id, share.id), eq(shareLinks.version, share.version)))
    .returning();

  if (updated) {
    return ShareLinkSelectSchema.parse(updated);
  }

  const latest = await getShareLinkById(share.id);

  return latest ?? share;
}

export async function createShareLink(
  userId: string,
  input: CreateShareLinkInputDto
): Promise<ShareLinkCreatedDto> {
  const validated = CreateShareLinkInputSchema.parse(input);
  const token = crypto.randomBytes(24).toString("base64url");

  const [row] = await db
    .insert(shareLinks)
    .values({
      userId,
      recipeId: validated.recipeId,
      tokenHash: hashToken(token),
      tokenEnc: encrypt(token),
      expiresAt: resolveShareLinkExpiresAt(validated.expiresIn),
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

export async function getShareLinksByUserId(
  userId: string,
  recipeId?: string
): Promise<ShareLinkSummaryDto[]> {
  const whereConditions = [eq(shareLinks.userId, userId)];

  if (recipeId) {
    whereConditions.push(eq(shareLinks.recipeId, recipeId));
  }

  const rows = await db
    .select()
    .from(shareLinks)
    .where(and(...whereConditions))
    .orderBy(desc(shareLinks.createdAt));

  return rows.map((row) => toShareLinkSummary(ShareLinkSelectSchema.parse(row)));
}

export async function getShareLinkInventoryByUserId(
  userId: string
): Promise<ShareLinkInventoryDto[]> {
  const rows = await db
    .select({
      share: shareLinks,
      recipeName: recipes.name,
    })
    .from(shareLinks)
    .innerJoin(recipes, eq(shareLinks.recipeId, recipes.id))
    // A recipe the maker may no longer view is left out until they may again.
    .where(
      and(eq(shareLinks.userId, userId), await accountViewCondition(userId, recipes.householdId))
    )
    .orderBy(desc(shareLinks.createdAt));

  return rows.map(({ share, recipeName }) =>
    ShareLinkInventorySchema.parse({
      ...toShareLinkSummary(ShareLinkSelectSchema.parse(share)),
      recipeName,
    })
  );
}

/** Every account's share links, for admin moderation across households. */
export async function getShareLinkInventoryForAdmin(): Promise<AdminShareLinkInventoryDto[]> {
  const [policy, rows] = await Promise.all([
    getRecipePermissionPolicy(),
    db
      .select({
        share: shareLinks,
        recipeName: recipes.name,
        recipeHouseholdId: recipes.householdId,
        ownerId: users.id,
        ownerName: users.name,
        makerHouseholdId: householdUsers.householdId,
      })
      .from(shareLinks)
      .innerJoin(recipes, eq(shareLinks.recipeId, recipes.id))
      .innerJoin(users, eq(shareLinks.userId, users.id))
      .leftJoin(householdUsers, eq(householdUsers.userId, shareLinks.userId))
      .orderBy(desc(shareLinks.createdAt)),
  ]);

  return rows.map(
    ({ share, recipeName, recipeHouseholdId, ownerId, ownerName, makerHouseholdId }) =>
      AdminShareLinkInventorySchema.parse({
        ...toShareLinkSummary(ShareLinkSelectSchema.parse(share)),
        recipeName,
        ownerId,
        ownerName: ownerName ? decrypt(ownerName) : null,
        // The same rule as `accountCanViewRecipe`, read once for the whole list.
        makerMayView:
          makerHouseholdId !== null &&
          policyAllows(policy, "view", makerHouseholdId, recipeHouseholdId),
      })
  );
}

export async function updateShareLink(
  input: UpdateShareLinkInputDto
): Promise<MutationOutcome<ShareLinkSummaryDto>> {
  const validated = UpdateShareLinkInputSchema.parse(input);

  const [row] = await db
    .update(shareLinks)
    .set({
      expiresAt: resolveShareLinkExpiresAt(validated.expiresIn),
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

export async function deleteShareLink(
  id: string,
  version: number
): Promise<MutationOutcome<void>> {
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

  // Inactive while its maker may not view the recipe; it works again once they may.
  if (!(await accountCanViewRecipe(share.userId, share.recipeId))) return null;

  if (!options.touchLastAccessedAt) {
    return share;
  }

  return touchShareLinkLastAccessed(share);
}

/**
 * A shared recipe's public view, with each line's Ingredient Icon read by
 * `iconsFor` (which icon a food shows is the ingredient module's to say).
 */
export async function getPublicRecipeView(
  recipeId: string,
  shareToken: string,
  iconsFor: (ingredientIds: string[]) => Promise<ReadonlyMap<string, string | null>>
): Promise<PublicRecipeViewDTO | null> {
  const recipe = await getRecipeFull(recipeId);

  if (!recipe) {
    return null;
  }

  const icons = await iconsFor(
    recipe.recipeIngredients.flatMap((line) => (line.ingredientId ? [line.ingredientId] : []))
  );

  return mapRecipeToPublicRecipeView(recipe, shareToken, icons);
}

export {
  getShareLinkStatus,
  hasKeptLink,
  mapRecipeToPublicRecipeView,
  resolveShareLinkExpiresAt,
  toShareLinkSummary,
};
