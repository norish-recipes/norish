import type { SQL } from "drizzle-orm";
import { eq, inArray, isNull, or } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { FullRecipeDTO } from "@norish/shared/contracts";
import type {
  PublicRecipeViewDTO,
  ShareLinkDto,
  ShareLinkSummaryDto,
  ShareLinkTargetDto,
} from "@norish/shared/contracts/dto/share-links";
import {
  PublicRecipeViewSchema,
  ShareLinkSelectSchema,
  ShareLinkSummarySchema,
} from "@norish/shared/contracts/zod/share-links";

import { plannedItems } from "../schema/planned-items";
import { shareLinks } from "../schema/share-links";

export type ShareLinkStatus = "active" | "expired" | "revoked";
export type ShareLinkExpiryPolicy = "1day" | "1week" | "1month" | "1year" | "forever";

export function getShareLinkStatus(
  share: Pick<ShareLinkDto, "expiresAt" | "revokedAt">
): ShareLinkStatus {
  if (share.revokedAt) {
    return "revoked";
  }

  if (share.expiresAt && share.expiresAt.getTime() <= Date.now()) {
    return "expired";
  }

  return "active";
}

/** Whether a share kept its link: one made before 0.28 kept no token, and an empty one is none. */
export function hasKeptLink<T extends Pick<ShareLinkDto, "tokenEnc">>(
  share: T
): share is T & { tokenEnc: string } {
  return Boolean(share.tokenEnc);
}

/** The shares that kept no link, as `hasKeptLink` tells them, as a query condition. */
export const keptNoLink = or(isNull(shareLinks.tokenEnc), eq(shareLinks.tokenEnc, ""));

/** What the link names; the table's check keeps exactly one target column set. */
export function shareLinkTarget(
  share: Pick<ShareLinkDto, "recipeId" | "cookbookId" | "plannedItemId">
): ShareLinkTargetDto {
  if (share.recipeId) return { kind: "recipe", id: share.recipeId };
  if (share.cookbookId) return { kind: "cookbook", id: share.cookbookId };
  if (share.plannedItemId) return { kind: "plannedRecipe", id: share.plannedItemId };

  throw new Error("Share link names no target");
}

const TARGET_COLUMNS = {
  recipe: shareLinks.recipeId,
  cookbook: shareLinks.cookbookId,
  plannedRecipe: shareLinks.plannedItemId,
} as const;

/** The target's own column, to write or match a link by. */
export function shareLinkTargetColumn(target: ShareLinkTargetDto) {
  return TARGET_COLUMNS[target.kind];
}

export function toShareLinkSummary(share: ShareLinkDto): ShareLinkSummaryDto {
  return ShareLinkSummarySchema.parse({
    ...share,
    target: shareLinkTarget(share),
    status: getShareLinkStatus(share),
    hasLink: hasKeptLink(share),
  });
}

/** A link a planned item took along, with the household whose plan the item was on. */
export type RemovedShareLink = ShareLinkSummaryDto & { householdId: string };

/** Deletes the links of the planned items `items` names, in the caller's transaction, before the
 * item goes or becomes a note (a note has none), and answers them to be announced. */
export async function deletePlannedItemShareLinks(
  trx: DbTransaction,
  items: SQL | undefined
): Promise<RemovedShareLink[]> {
  const rows = await trx
    .select({ share: shareLinks, householdId: plannedItems.householdId })
    .from(shareLinks)
    .innerJoin(plannedItems, eq(shareLinks.plannedItemId, plannedItems.id))
    .where(items);

  if (rows.length === 0) return [];
  await trx.delete(shareLinks).where(
    inArray(
      shareLinks.id,
      rows.map((row) => row.share.id)
    )
  );

  return rows.map(({ share, householdId }) => ({
    ...toShareLinkSummary(ShareLinkSelectSchema.parse(share)),
    householdId,
  }));
}

export function resolveShareLinkExpiresAt(
  policy: ShareLinkExpiryPolicy,
  now = new Date()
): Date | null {
  const expiresAt = new Date(now);

  switch (policy) {
    case "1day":
      expiresAt.setDate(expiresAt.getDate() + 1);

      return expiresAt;
    case "1week":
      expiresAt.setDate(expiresAt.getDate() + 7);

      return expiresAt;
    case "1month":
      expiresAt.setMonth(expiresAt.getMonth() + 1);

      return expiresAt;
    case "1year":
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);

      return expiresAt;
    case "forever":
      return null;
  }
}

/** Where a shared recipe is read: the link itself, or a recipe of the cookbook it names. */
export function sharedRecipePath(shareToken: string, cookbookRecipeId: string | null): string {
  return cookbookRecipeId
    ? `/share/${shareToken}/recipes/${cookbookRecipeId}`
    : `/share/${shareToken}`;
}

/** A recipe's stored media address as the shared recipe at `sharePath` serves it. */
export function toSharedMediaUrl(url: string | null | undefined, sharePath: string): string | null {
  if (!url) {
    return null;
  }

  if (!url.startsWith("/recipes/")) {
    return url;
  }

  const [pathname] = url.split("?", 1);
  const stepMatch = pathname?.match(/^\/recipes\/[^/]+\/steps\/([^/]+)$/);

  if (stepMatch?.[1]) {
    return `${sharePath}/steps/${stepMatch[1]}`;
  }

  const mediaMatch = pathname?.match(/^\/recipes\/[^/]+\/([^/]+)$/);

  if (mediaMatch?.[1]) {
    return `${sharePath}/media/${mediaMatch[1]}`;
  }

  return url;
}

/** The file name of a cookbook's uploaded cover, or null when it has none. */
export function coverFilename(url: string | null): string | null {
  return url?.match(/^\/cookbooks\/[^/]+\/([^/?]+)/)?.[1] ?? null;
}

/** A cookbook's uploaded cover as its Share Link serves it. */
export function toSharedCoverUrl(url: string | null, shareToken: string): string | null {
  const filename = coverFilename(url);

  return filename ? `/share/${shareToken}/cover/${filename}` : null;
}

/**
 * A recipe as a signed-out reader sees it through a share link: no ids, its
 * media at the shared recipe's own addresses (`sharePath`), and each line's Ingredient Icon by
 * address (`icons`, by Ingredient id), since there is no id to look one up by.
 */
export function mapRecipeToPublicRecipeView(
  recipe: FullRecipeDTO,
  sharePath: string,
  icons: ReadonlyMap<string, string | null>
): PublicRecipeViewDTO {
  return PublicRecipeViewSchema.parse({
    name: recipe.name,
    description: recipe.description ?? null,
    notes: recipe.notes ?? null,
    url: recipe.url ?? null,
    // The Dish Colour travels to the share page so a shared link tints the
    // way the app does (ADR-0023); it stays a colour, never a media URL.
    dishColor: recipe.dishColor ?? null,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes ?? null,
    cookMinutes: recipe.cookMinutes ?? null,
    totalMinutes: recipe.totalMinutes ?? null,
    systemUsed: recipe.systemUsed,
    calories: recipe.calories ?? null,
    fat: recipe.fat ?? null,
    carbs: recipe.carbs ?? null,
    protein: recipe.protein ?? null,
    categories: recipe.categories ?? [],
    tags: (recipe.tags ?? []).map((tag) => ({ name: tag.name })),
    recipeIngredients: (recipe.recipeIngredients ?? []).map((ingredient) => ({
      ingredientName: ingredient.ingredientName,
      amount: ingredient.amount,
      unit: ingredient.unit ?? null,
      systemUsed: ingredient.systemUsed,
      order: ingredient.order,
      icon: ingredient.ingredientId ? (icons.get(ingredient.ingredientId) ?? null) : null,
    })),
    steps: (recipe.steps ?? []).map((step) => ({
      step: step.step,
      systemUsed: step.systemUsed,
      order: step.order,
      images: (step.images ?? []).map((image) => ({
        image: toSharedMediaUrl(image.image, sharePath),
        order: image.order,
      })),
      stepIngredients: step.stepIngredients ?? [],
    })),
    author: recipe.author
      ? {
          name: recipe.author.name ?? null,
          image: recipe.author.image ?? null,
        }
      : null,
    images: (recipe.images ?? []).map((image) => ({
      image: toSharedMediaUrl(image.image, sharePath),
      order: image.order,
    })),
    videos: (recipe.videos ?? []).map((video) => ({
      video: toSharedMediaUrl(video.video, sharePath),
      thumbnail: toSharedMediaUrl(video.thumbnail ?? null, sharePath),
      duration: video.duration ?? null,
      order: video.order,
    })),
  });
}
