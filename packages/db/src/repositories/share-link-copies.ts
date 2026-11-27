import { and, eq, isNull } from "drizzle-orm";

import type { Db, DbTransaction } from "@norish/db/drizzle";
import { db, holdLock } from "@norish/db/drizzle";
import { cookbooks, recipes, shareLinkCopies } from "@norish/db/schema";

/** Where a recipe copy is saved from: a Share Link and the recipe it showed. */
export type SavedFrom = { shareLinkId: string; recipeId: string };

/** A recipe write that is a household's copy: it reuses one the household has instead. */
export type RecipeCopy = { householdId: string; savedFrom?: SavedFrom };

/** The household's recipe with this URL, the way imports find one. */
export async function findRecipeByUrl(
  householdId: string,
  url: string | null | undefined,
  conn: Db = db
): Promise<string | null> {
  const trimmed = url?.trim();

  if (!trimmed) return null;
  const [row] = await conn
    .select({ id: recipes.id })
    .from(recipes)
    .where(and(eq(recipes.householdId, householdId), eq(recipes.url, trimmed)))
    .limit(1);

  return row?.id ?? null;
}

/** The household's copy saved before from the same link and recipe. */
async function findSavedRecipe(householdId: string, savedFrom: SavedFrom, conn: Db) {
  const [row] = await conn
    .select({ id: recipes.id })
    .from(shareLinkCopies)
    .innerJoin(recipes, eq(recipes.id, shareLinkCopies.recipeId))
    .where(
      and(
        eq(shareLinkCopies.shareLinkId, savedFrom.shareLinkId),
        eq(shareLinkCopies.sourceRecipeId, savedFrom.recipeId),
        eq(recipes.householdId, householdId)
      )
    )
    .limit(1);

  return row?.id ?? null;
}

/** The household's recipe a copy reuses: the one saved from the same link, else one by URL. */
export async function findRecipeCopy(
  copy: RecipeCopy,
  url: string | null | undefined,
  conn: Db = db
): Promise<string | null> {
  const saved = copy.savedFrom
    ? await findSavedRecipe(copy.householdId, copy.savedFrom, conn)
    : null;

  return saved ?? (await findRecipeByUrl(copy.householdId, url, conn));
}

/** Serialises a household's copies, so two saves at once find each other's copy. */
export async function lockHouseholdCopiesTx(tx: DbTransaction, householdId: string) {
  await holdLock(tx, `share-link-copy:${householdId}`);
}

export async function rememberRecipeCopyTx(tx: DbTransaction, recipeId: string, from: SavedFrom) {
  await tx
    .insert(shareLinkCopies)
    .values({ shareLinkId: from.shareLinkId, sourceRecipeId: from.recipeId, recipeId });
}

/** The household's cookbook saved before from this link. */
export async function findCookbookCopy(
  householdId: string,
  shareLinkId: string,
  conn: Db = db
): Promise<string | null> {
  const [row] = await conn
    .select({ id: cookbooks.id })
    .from(shareLinkCopies)
    .innerJoin(cookbooks, eq(cookbooks.id, shareLinkCopies.cookbookId))
    .where(
      and(
        eq(shareLinkCopies.shareLinkId, shareLinkId),
        isNull(shareLinkCopies.sourceRecipeId),
        eq(cookbooks.householdId, householdId)
      )
    )
    .limit(1);

  return row?.id ?? null;
}

export async function rememberCookbookCopyTx(
  tx: DbTransaction,
  cookbookId: string,
  shareLinkId: string
) {
  await tx.insert(shareLinkCopies).values({ shareLinkId, cookbookId });
}

/** What a household holds of a shared thing: `own` when it is the household's itself; `id` is
 * the household's recipe or cookbook for it (itself, or its copy), null when it has none. */
export type HouseholdCopy = { own: boolean; id: string | null };

/** What the household holds of a recipe, read through a Share Link; null once it is gone. */
export async function recipeCopyState(
  householdId: string,
  recipeId: string,
  shareLinkId: string
): Promise<HouseholdCopy | null> {
  const [row] = await db
    .select({ householdId: recipes.householdId, url: recipes.url })
    .from(recipes)
    .where(eq(recipes.id, recipeId));

  if (!row) return null;
  if (row.householdId === householdId) return { own: true, id: recipeId };

  return {
    own: false,
    id: await findRecipeCopy({ householdId, savedFrom: { shareLinkId, recipeId } }, row.url),
  };
}

/** What the household holds of a cookbook its Share Link names; null once it is gone. */
export async function cookbookCopyState(
  householdId: string,
  cookbookId: string,
  shareLinkId: string
): Promise<HouseholdCopy | null> {
  const [row] = await db
    .select({ householdId: cookbooks.householdId })
    .from(cookbooks)
    .where(eq(cookbooks.id, cookbookId));

  if (!row) return null;
  if (row.householdId === householdId) return { own: true, id: cookbookId };

  return { own: false, id: await findCookbookCopy(householdId, shareLinkId) };
}
