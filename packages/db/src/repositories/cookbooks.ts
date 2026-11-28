import type { SQL } from "drizzle-orm";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";

import type { Db } from "@norish/db/drizzle";
import type { CookbookSummaryDTO } from "@norish/shared/contracts";
import type { SortOrder } from "@norish/shared/contracts/store-types";
import { db } from "@norish/db/drizzle";
import { SEARCH_WORDS_MAX } from "@norish/shared/lib/search-terms";

import type { MutationOutcome } from "./mutation-outcomes";
import type { RecipeListContext } from "./recipes";
import type { CookbookSavedFrom } from "./share-link-copies";
import { cookbookRecipes, cookbooks, recipes, recipeTags, tags } from "../schema";
import { COOKBOOK_DESCRIPTION_TITLE_LIMIT, CookbookSummarySchema } from "../zodSchemas";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";
import { buildPolicyCondition, PRIMARY_IMAGE_SQL, withSharers } from "./recipes";
import {
  findCookbookCopy,
  lockHouseholdCopiesTx,
  rememberCookbookCopyTx,
} from "./share-link-copies";

/** How many member images the derived cover mosaic asks for. */
const COVER_TILE_COUNT = 4;

/**
 * What a card can say about a cookbook without the cookbook storing any of it.
 *
 * Derived from the members the reader can see, at read time, exactly as the
 * cover is — so none of it can go stale and none of it is a field anyone has
 * to maintain.
 */
type MemberSummary = {
  memberCount: number;
  coverImages: string[];
  memberTitles: string[];
  memberTags: string[];
  totalMinutes: number | null;
  minServings: number | null;
};

function emptyMemberSummary(): MemberSummary {
  return {
    memberCount: 0,
    coverImages: [],
    memberTitles: [],
    memberTags: [],
    totalMinutes: null,
    minServings: null,
  };
}

/**
 * One member's cooking time, read the way every recipe surface reads it:
 * the stated total when there is one, otherwise prep and cook added up. A
 * recipe that states none of the three contributes nothing rather than zero,
 * so a cookbook of untimed recipes says nothing instead of saying "0m".
 */
const MEMBER_MINUTES_SQL = sql<number | null>`CASE
  WHEN ${recipes.totalMinutes} IS NOT NULL THEN ${recipes.totalMinutes}
  WHEN ${recipes.prepMinutes} IS NOT NULL OR ${recipes.cookMinutes} IS NOT NULL
    THEN COALESCE(${recipes.prepMinutes}, 0) + COALESCE(${recipes.cookMinutes}, 0)
  ELSE NULL
END`;

type CookbookRow = {
  id: string;
  userId: string;
  householdId: string;
  title: string;
  image: string | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
};

const COOKBOOK_COLUMNS = {
  id: cookbooks.id,
  userId: cookbooks.userId,
  householdId: cookbooks.householdId,
  title: cookbooks.title,
  image: cookbooks.image,
  createdAt: cookbooks.createdAt,
  updatedAt: cookbooks.updatedAt,
  version: cookbooks.version,
} as const;

/** The four sorts both kinds of Library row can answer. */
export function cookbookOrderBy(sortMode: SortOrder) {
  switch (sortMode) {
    case "titleAsc":
      return asc(cookbooks.title);
    case "titleDesc":
      return desc(cookbooks.title);
    case "dateAsc":
      return asc(cookbooks.createdAt);
    case "none":
      return undefined;
    default:
      return desc(cookbooks.createdAt);
  }
}

/**
 * A cookbook title matches on its title alone — a cookbook has nothing else
 * to offer a search, which is why it can never be found by its members'
 * names (ADR-0026). Plain prefix matching rather than a tsvector: one short
 * field, and a rank that could not be compared with a recipe's anyway.
 */
export function cookbookTitleMatch(search: string) {
  const terms = search
    .trim()
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => /[\p{L}\p{M}\p{N}]/u.test(term))
    .slice(0, SEARCH_WORDS_MAX);

  if (terms.length === 0) return undefined;

  const patterns = terms.map(
    (term) => `%${term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`
  );

  return sql.join(
    patterns.map((pattern) => sql`${cookbooks.title} ILIKE ${pattern}`),
    sql` OR `
  );
}

/**
 * Every distinct tag name across the members this reader can see.
 *
 * The reader's allergy list lives on the client — it is their household's
 * list, or their own — so the server cannot answer "which allergens are in
 * here" and answers "which tags are in here" instead. Every one of them: a
 * cap drops whichever tags it orders last, and the whole point of this field
 * is a warning that must not go missing.
 *
 * Ordered by the column itself rather than by `lower()`, which `SELECT
 * DISTINCT` would refuse for not being in the select list.
 */
async function memberTags(
  cookbookIds: string[],
  policyCondition: SQL | undefined
): Promise<Map<string, string[]>> {
  const byCookbook = new Map<string, string[]>();
  const membership = inArray(cookbookRecipes.cookbookId, cookbookIds);

  const rows = await db
    .selectDistinct({ cookbookId: cookbookRecipes.cookbookId, name: tags.name })
    .from(cookbookRecipes)
    .innerJoin(recipes, eq(cookbookRecipes.recipeId, recipes.id))
    .innerJoin(recipeTags, eq(recipeTags.recipeId, recipes.id))
    .innerJoin(tags, eq(recipeTags.tagId, tags.id))
    .where(policyCondition ? and(membership, policyCondition) : membership)
    .orderBy(asc(tags.name));

  for (const row of rows) {
    const names = byCookbook.get(row.cookbookId) ?? [];

    names.push(row.name);
    byCookbook.set(row.cookbookId, names);
  }

  return byCookbook;
}

/**
 * The viewer-scoped read model each card needs: how many members this reader
 * can see, the first few of their primary images for the derived cover, and
 * the handful of derived facts a card states about the set as a whole.
 *
 * One membership join under the same view-policy condition the recipe list
 * applies, so the count and the list agree by construction and two readers
 * may honestly see two different counts (ADR-0027). Images resolve through
 * the same gallery-first SQL recipes use. Ordered by the member's own creation time so the mosaic and
 * the derived description are stable between reads.
 */
async function memberSummaries(
  ctx: RecipeListContext,
  cookbookIds: string[]
): Promise<Map<string, MemberSummary>> {
  const summaries = new Map<string, MemberSummary>();

  if (cookbookIds.length === 0) return summaries;

  const policyCondition = await buildPolicyCondition(ctx, recipes.householdId, "view");
  const membership = inArray(cookbookRecipes.cookbookId, cookbookIds);

  const [rows, tagsByCookbook] = await Promise.all([
    db
      .select({
        cookbookId: cookbookRecipes.cookbookId,
        image: PRIMARY_IMAGE_SQL,
        name: recipes.name,
        servings: recipes.servings,
        minutes: MEMBER_MINUTES_SQL,
      })
      .from(cookbookRecipes)
      .innerJoin(recipes, eq(cookbookRecipes.recipeId, recipes.id))
      .where(policyCondition ? and(membership, policyCondition) : membership)
      .orderBy(asc(recipes.createdAt), asc(recipes.id)),
    memberTags(cookbookIds, policyCondition),
  ]);

  for (const row of rows) {
    const entry = summaries.get(row.cookbookId) ?? emptyMemberSummary();

    entry.memberCount += 1;

    if (row.image && entry.coverImages.length < COVER_TILE_COUNT) {
      entry.coverImages.push(row.image);
    }

    if (entry.memberTitles.length < COOKBOOK_DESCRIPTION_TITLE_LIMIT) {
      entry.memberTitles.push(row.name);
    }

    const minutes = row.minutes === null ? null : Number(row.minutes);

    if (minutes !== null && Number.isFinite(minutes)) {
      entry.totalMinutes = (entry.totalMinutes ?? 0) + minutes;
    }

    if (row.servings > 0) {
      entry.minServings =
        entry.minServings === null ? row.servings : Math.min(entry.minServings, row.servings);
    }

    summaries.set(row.cookbookId, entry);
  }

  for (const [cookbookId, names] of tagsByCookbook) {
    const entry = summaries.get(cookbookId);

    if (entry) entry.memberTags = names;
  }

  return summaries;
}

function toCookbookSummary(
  row: CookbookRow,
  members: MemberSummary | undefined
): CookbookSummaryDTO {
  const parsed = CookbookSummarySchema.safeParse({
    ...row,
    ...(members ?? emptyMemberSummary()),
  });

  if (!parsed.success) throw new Error("CookbookSummaryDTO parse failed");

  return parsed.data;
}

export async function withMemberSummaries(
  ctx: RecipeListContext,
  rows: CookbookRow[]
): Promise<CookbookSummaryDTO[]> {
  const members = await memberSummaries(
    ctx,
    rows.map((row) => row.id)
  );

  return rows.map((row) => toCookbookSummary(row, members.get(row.id)));
}

/** The cookbook as stored, its household included, or null when there is none. */
export async function getCookbookRow(id: string): Promise<CookbookRow | null> {
  const [row] = await db
    .select(COOKBOOK_COLUMNS)
    .from(cookbooks)
    .where(eq(cookbooks.id, id))
    .limit(1);

  return row ?? null;
}

/** One cookbook, as its own page reads it, or null when out of view. */
export async function getCookbookForViewer(
  reader: RecipeListContext,
  id: string
): Promise<CookbookSummaryDTO | null> {
  const ctx = await withSharers(reader);
  const policyCondition = await buildPolicyCondition(ctx, cookbooks.householdId, "view");
  const [row] = await db
    .select(COOKBOOK_COLUMNS)
    .from(cookbooks)
    .where(policyCondition ? and(eq(cookbooks.id, id), policyCondition) : eq(cookbooks.id, id))
    .limit(1);

  if (!row) return null;

  const [summary] = await withMemberSummaries(ctx, [row]);

  return summary ?? null;
}

export async function createCookbook(input: {
  id?: string;
  userId: string;
  title: string;
}): Promise<CookbookSummaryDTO> {
  const [row] = await db
    .insert(cookbooks)
    .values({ ...(input.id ? { id: input.id } : {}), userId: input.userId, title: input.title })
    .returning(COOKBOOK_COLUMNS);

  if (!row) throw new Error("Failed to create cookbook");

  return toCookbookSummary(row, undefined);
}

/** A household's cookbook saved from a Share Link or a Household Share: the one saved from it
 * before, untouched, else a new one holding `recipeIds` that remembers where it came from. One
 * transaction, under the household's lock. */
export async function createCookbookCopy(input: {
  id: string;
  userId: string;
  householdId: string;
  title: string;
  image: string | null;
  savedFrom: CookbookSavedFrom;
  recipeIds: string[];
}): Promise<{ cookbookId: string; created: boolean }> {
  return db.transaction(async (tx) => {
    await lockHouseholdCopiesTx(tx, input.householdId);
    const saved = await findCookbookCopy(input.householdId, input.savedFrom, tx);

    if (saved) return { cookbookId: saved, created: false };
    const [row] = await tx
      .insert(cookbooks)
      .values({ id: input.id, userId: input.userId, title: input.title, image: input.image })
      .returning({ id: cookbooks.id });

    if (!row) throw new Error("Failed to create cookbook");
    await rememberCookbookCopyTx(tx, row.id, input.savedFrom);
    await insertCookbookRecipes(tx, row.id, input.recipeIds);

    return { cookbookId: row.id, created: true };
  });
}

/** Retitle a cookbook, and set or clear its image when `image` is given. */
export async function updateCookbook(
  id: string,
  changes: { title: string; image?: string | null },
  version: number
): Promise<MutationOutcome<CookbookRow>> {
  const [row] = await db
    .update(cookbooks)
    .set({ ...changes, updatedAt: new Date(), version: sql`${cookbooks.version} + 1` })
    .where(and(eq(cookbooks.id, id), eq(cookbooks.version, version)))
    .returning(COOKBOOK_COLUMNS);

  if (!row) return staleOutcome();

  return appliedOutcome(row);
}

/**
 * Delete a cookbook. Its members' rows go with it through the membership
 * cascade; the recipes themselves are never touched.
 */
export async function deleteCookbookById(
  id: string,
  version?: number
): Promise<MutationOutcome<string | null>> {
  const conditions = [eq(cookbooks.id, id)];

  if (version) conditions.push(eq(cookbooks.version, version));

  const deleted = await db
    .delete(cookbooks)
    .where(and(...conditions))
    .returning({ householdId: cookbooks.householdId });

  if (deleted.length === 0 && version) return staleOutcome();

  // The household the row was in as it went, or null when it was already gone.
  return appliedOutcome(deleted[0]?.householdId ?? null);
}

/** Every cookbook's id and uploaded cover, for the nightly media cleanup. */
export async function listCookbookCovers(): Promise<Array<{ id: string; image: string | null }>> {
  return db.select({ id: cookbooks.id, image: cookbooks.image }).from(cookbooks);
}

/** Every cookbook this reader may see, under the active sort. */
export async function listCookbooks(
  reader: RecipeListContext,
  {
    limit,
    offset = 0,
    search,
    sortMode = "dateDesc",
  }: { limit: number; offset?: number; search?: string; sortMode?: SortOrder }
): Promise<{ cookbooks: CookbookSummaryDTO[]; total: number }> {
  const ctx = await withSharers(reader);
  const conditions: SQL[] = [];
  const policyCondition = await buildPolicyCondition(ctx, cookbooks.householdId, "view");

  if (policyCondition) conditions.push(policyCondition);

  if (search) {
    const titleMatch = cookbookTitleMatch(search);

    if (titleMatch) conditions.push(sql`(${titleMatch})`);
  }

  const whereClause = conditions.length ? and(...conditions) : undefined;
  const orderBy = cookbookOrderBy(sortMode);

  const [rows, totals] = await Promise.all([
    orderBy
      ? db
          .select(COOKBOOK_COLUMNS)
          .from(cookbooks)
          .where(whereClause)
          .orderBy(orderBy)
          .limit(limit)
          .offset(offset)
      : db.select(COOKBOOK_COLUMNS).from(cookbooks).where(whereClause).limit(limit).offset(offset),
    db.select({ total: count() }).from(cookbooks).where(whereClause),
  ]);

  return {
    cookbooks: await withMemberSummaries(ctx, rows),
    total: Number(totals[0]?.total ?? 0),
  };
}

/** A known set of cookbooks, in the order the caller asked for them. */
export async function listCookbooksByIds(
  reader: RecipeListContext,
  ids: string[]
): Promise<CookbookSummaryDTO[]> {
  if (ids.length === 0) return [];

  const ctx = await withSharers(reader);
  const policyCondition = await buildPolicyCondition(ctx, cookbooks.householdId, "view");
  const idCondition = inArray(cookbooks.id, ids);

  const rows = await db
    .select(COOKBOOK_COLUMNS)
    .from(cookbooks)
    .where(policyCondition ? and(idCondition, policyCondition) : idCondition);

  const summaries = await withMemberSummaries(ctx, rows);
  const byId = new Map(summaries.map((summary) => [summary.id, summary]));

  return ids.flatMap((id) => {
    const summary = byId.get(id);

    return summary ? [summary] : [];
  });
}

/** The cookbooks holding a recipe, as its own page lists them. */
export async function listCookbooksForRecipe(
  reader: RecipeListContext,
  recipeId: string
): Promise<CookbookSummaryDTO[]> {
  const ctx = await withSharers(reader);
  const policyCondition = await buildPolicyCondition(ctx, cookbooks.householdId, "view");
  const membership = eq(cookbookRecipes.recipeId, recipeId);

  const rows = await db
    .select(COOKBOOK_COLUMNS)
    .from(cookbookRecipes)
    .innerJoin(cookbooks, eq(cookbookRecipes.cookbookId, cookbooks.id))
    .where(policyCondition ? and(membership, policyCondition) : membership)
    .orderBy(asc(cookbooks.title));

  return withMemberSummaries(ctx, rows);
}

/**
 * Every cookbook this reader may edit — the membership panel's whole list.
 *
 * Deliberately not scoped to a recipe: which cookbooks a reader may edit is
 * the same answer whatever they are filing, so one read serves every recipe
 * page and the Warm Set has one thing to guarantee rather than one per
 * recipe (ADR-0009). Whether a given cookbook already holds the recipe comes
 * from the recipe's own membership read.
 */
export async function listEditableCookbooks(ctx: RecipeListContext): Promise<CookbookSummaryDTO[]> {
  const policyCondition = await buildPolicyCondition(ctx, cookbooks.householdId, "edit");

  const rows = await db
    .select(COOKBOOK_COLUMNS)
    .from(cookbooks)
    .where(policyCondition)
    .orderBy(asc(cookbooks.title));

  return withMemberSummaries(ctx, rows);
}

/**
 * The user's own cookbook bearing a title, matched the way an archive import
 * files by one: case-insensitively and trimmed (ADR-0022).
 */
export async function findOwnCookbookIdByTitle(
  userId: string,
  title: string
): Promise<string | null> {
  const [row] = await db
    .select({ id: cookbooks.id })
    .from(cookbooks)
    .where(
      and(
        eq(cookbooks.userId, userId),
        sql`lower(trim(${cookbooks.title})) = ${title.trim().toLowerCase()}`
      )
    )
    .orderBy(asc(cookbooks.createdAt))
    .limit(1);

  return row?.id ?? null;
}

/**
 * The titles of the cookbooks this reader can see that hold each recipe:
 * what a Recipe Archive says a recipe is filed under.
 */
export async function listCookbookTitlesByRecipeIds(
  ctx: RecipeListContext,
  recipeIds: string[]
): Promise<Map<string, string[]>> {
  const titles = new Map<string, string[]>();

  if (recipeIds.length === 0) return titles;

  const policyCondition = await buildPolicyCondition(ctx, cookbooks.householdId, "view");
  const membership = inArray(cookbookRecipes.recipeId, recipeIds);

  const rows = await db
    .select({ recipeId: cookbookRecipes.recipeId, title: cookbooks.title })
    .from(cookbookRecipes)
    .innerJoin(cookbooks, eq(cookbookRecipes.cookbookId, cookbooks.id))
    .where(policyCondition ? and(membership, policyCondition) : membership)
    .orderBy(asc(cookbooks.title));

  for (const row of rows) {
    titles.set(row.recipeId, [...(titles.get(row.recipeId) ?? []), row.title]);
  }

  return titles;
}

/**
 * File a recipe into a cookbook. Idempotent by the unique pair, so a double
 * tap changes nothing, and the recipe row is never written (ADR-0027).
 */
export async function addRecipeToCookbook(cookbookId: string, recipeId: string): Promise<void> {
  await addRecipesToCookbook(cookbookId, [recipeId]);
}

/** File recipes into a cookbook; ones already in it stay as they are. */
export async function addRecipesToCookbook(cookbookId: string, recipeIds: string[]): Promise<void> {
  await insertCookbookRecipes(db, cookbookId, recipeIds);
}

async function insertCookbookRecipes(conn: Db, cookbookId: string, recipeIds: string[]) {
  if (recipeIds.length === 0) return;

  await conn
    .insert(cookbookRecipes)
    .values(recipeIds.map((recipeId) => ({ cookbookId, recipeId })))
    .onConflictDoNothing();
}

/** Take a recipe out of a cookbook. Removing what is not there is a no-op. */
export async function removeRecipeFromCookbook(
  cookbookId: string,
  recipeId: string
): Promise<void> {
  await removeRecipesFromCookbook(cookbookId, [recipeId]);
}

/** Take recipes out of a cookbook. Removing what is not there is a no-op. */
export async function removeRecipesFromCookbook(
  cookbookId: string,
  recipeIds: string[]
): Promise<void> {
  if (recipeIds.length === 0) return;

  await db
    .delete(cookbookRecipes)
    .where(
      and(eq(cookbookRecipes.cookbookId, cookbookId), inArray(cookbookRecipes.recipeId, recipeIds))
    );
}

/** The cookbook's members the reader may view; one out of view comes back when the policy widens. */
export async function listCookbookMemberIds(
  ctx: RecipeListContext,
  cookbookId: string
): Promise<string[]> {
  const rows = await db
    .select({ recipeId: cookbookRecipes.recipeId })
    .from(cookbookRecipes)
    .innerJoin(recipes, eq(recipes.id, cookbookRecipes.recipeId))
    .where(
      and(
        eq(cookbookRecipes.cookbookId, cookbookId),
        await buildPolicyCondition(ctx, recipes.householdId, "view")
      )
    );

  return rows.map((row) => row.recipeId);
}

export type { CookbookRow };
