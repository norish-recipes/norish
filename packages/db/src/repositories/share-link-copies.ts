import type { SQL } from "drizzle-orm";
import { and, eq, isNull } from "drizzle-orm";

import type { Db, DbTransaction } from "@norish/db/drizzle";
import { db, holdLock } from "@norish/db/drizzle";
import { cookbooks, recipes, shareLinkCopies } from "@norish/db/schema";

/** What a copy was saved through: a Share Link, or a Household Share. */
export type CopySource = { via: "shareLink"; shareLinkId: string } | { via: "householdShare" };

/** A copy saved through a Household Share. */
export const HOUSEHOLD_SHARE: CopySource = { via: "householdShare" };

/** The Share Link a copy was saved through, as the row stores it: none for a Household Share. */
const shareLinkIdOf = (source: CopySource) =>
  source.via === "shareLink" ? source.shareLinkId : null;

/** Where a recipe copy is saved from: what it was saved through, and the recipe it showed. */
export type SavedFrom = { source: CopySource; recipeId: string };

/** Where a cookbook copy is saved from: what it was saved through, and the cookbook. */
export type CookbookSavedFrom = { source: CopySource; cookbookId: string };

/** A recipe write that is a household's copy: it reuses one the household has instead. */
export type RecipeCopy = { householdId: string; savedFrom?: SavedFrom };

/** What a household holds of a shared thing: `own` when it is the household's itself; `id` is
 * the household's own for it (itself, or its copy), null when none; a copy may carry more (`C`). */
export type HouseholdCopy<C extends { id: string } = { id: string }> =
  { own: true; id: string } | { own: false; id: null } | ({ own: false } & C);

/** The household's recipe or cookbook a remembered copy matching `where` points at. */
async function findCopied(
  target: typeof recipes | typeof cookbooks,
  householdId: string,
  where: SQL | undefined,
  conn: Db
): Promise<string | null> {
  const link = target === recipes ? shareLinkCopies.recipeId : shareLinkCopies.cookbookId;
  const [row] = await conn
    .select({ id: target.id })
    .from(shareLinkCopies)
    .innerJoin(target, eq(target.id, link))
    .where(and(where, eq(target.householdId, householdId)))
    .limit(1);

  return row?.id ?? null;
}

/** The household's copy saved before from the same link and recipe; from a Household Share, any
 * copy of the recipe, whatever it was saved through. */
export function findSavedRecipe(householdId: string, savedFrom: SavedFrom, conn: Db = db) {
  const { source } = savedFrom;

  return findCopied(
    recipes,
    householdId,
    and(
      source.via === "shareLink" ? eq(shareLinkCopies.shareLinkId, source.shareLinkId) : undefined,
      eq(shareLinkCopies.sourceRecipeId, savedFrom.recipeId)
    ),
    conn
  );
}

/** The household's cookbook saved before from this link; from a Household Share, any copy of the
 * cookbook. */
export function findCookbookCopy(householdId: string, from: CookbookSavedFrom, conn: Db = db) {
  const { source } = from;

  return findCopied(
    cookbooks,
    householdId,
    source.via === "shareLink"
      ? and(
          eq(shareLinkCopies.shareLinkId, source.shareLinkId),
          isNull(shareLinkCopies.sourceRecipeId)
        )
      : eq(shareLinkCopies.sourceCookbookId, from.cookbookId),
    conn
  );
}

/** What the household holds of a thing whose owning household is `owner`; null once it is gone. */
export async function householdCopy<C extends { id: string }>(
  owner: { householdId: string | null } | undefined,
  householdId: string,
  id: string,
  findCopy: () => Promise<C | null>
): Promise<HouseholdCopy<C> | null> {
  if (!owner) return null;
  if (owner.householdId === householdId) return { own: true, id };
  const copy = await findCopy();

  return copy ? { own: false, ...copy } : { own: false, id: null };
}

/** A found copy's id as {@link householdCopy} takes it. */
export const copyWithId = (id: string | null) => (id ? { id } : null);

/** Serialises a household's copies, so two saves at once find each other's copy. */
export async function lockHouseholdCopiesTx(tx: DbTransaction, householdId: string) {
  await holdLock(tx, `share-link-copy:${householdId}`);
}

export async function rememberRecipeCopyTx(tx: DbTransaction, recipeId: string, from: SavedFrom) {
  await tx
    .insert(shareLinkCopies)
    .values({ shareLinkId: shareLinkIdOf(from.source), sourceRecipeId: from.recipeId, recipeId });
}

export async function rememberCookbookCopyTx(
  tx: DbTransaction,
  cookbookId: string,
  from: CookbookSavedFrom
) {
  await tx.insert(shareLinkCopies).values({
    shareLinkId: shareLinkIdOf(from.source),
    sourceCookbookId: from.cookbookId,
    cookbookId,
  });
}

/** What the household holds of a cookbook read through `source`; null once it is gone. */
export async function cookbookCopyState(
  householdId: string,
  cookbookId: string,
  source: CopySource
): Promise<HouseholdCopy | null> {
  const [row] = await db
    .select({ householdId: cookbooks.householdId })
    .from(cookbooks)
    .where(eq(cookbooks.id, cookbookId));

  return householdCopy(row, householdId, cookbookId, async () =>
    copyWithId(await findCookbookCopy(householdId, { source, cookbookId }))
  );
}
