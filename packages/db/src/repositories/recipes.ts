import type { SQL, SQLWrapper } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  and,
  asc,
  avg,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { alias, QueryBuilder } from "drizzle-orm/pg-core";
import z from "zod";

import type { PolicyAction } from "@norish/config/zod/server-config";
import type { Db, DbTransaction } from "@norish/db/drizzle";
import type {
  FullRecipeDTO,
  FullRecipeInsertDTO,
  FullRecipeUpdateDTO,
  MeasurementSystem,
  RecipeCategory,
  RecipeDashboardDTO,
} from "@norish/shared/contracts/dto/recipe";
import type {
  RecipeIngredientInsertDto,
  RecipeIngredientsDto,
} from "@norish/shared/contracts/dto/recipe-ingredient";
import type { StepDto, StepInsertDto } from "@norish/shared/contracts/dto/steps";
import type { FilterMode, SearchField, SortOrder } from "@norish/shared/contracts/store-types";
import type { LineJoin, LineReadings } from "@norish/shared/lib/line-foods";
import { policyReach, recipeSharesWiden } from "@norish/config/zod/server-config";
import { db, withSnapshot } from "@norish/db/drizzle";
import { dbLogger } from "@norish/db/logger";
import { entryFold } from "@norish/shared/lib/fold-name";
import { stripHtmlTags } from "@norish/shared/lib/helpers";
import { storedUnit } from "@norish/shared/lib/ingredient-line";
import { joinOf } from "@norish/shared/lib/line-foods";
import { normalizeOriginCountry } from "@norish/shared/lib/recipe-enrichment";
import { hasSearchText, searchTerms } from "@norish/shared/lib/search-terms";

import type { SharingHousehold } from "./household-shares";
import type {
  IngredientResolutions,
  LineFoods,
  NewRecipeLine,
  StoredLineAmount,
} from "./ingredients";
import type { EntryWriteOptions } from "./list-entries";
import type { MutationOutcome } from "./mutation-outcomes";
import type { HouseholdCopy, RecipeCopy } from "./saved-copies";
import type { RemovedShareLink } from "./share-link-helpers";
import type { StepInsertWithImages } from "./steps";
import {
  cookbookRecipes,
  measurementSystemEnum,
  plannedItems,
  recipeFavorites,
  recipeImages,
  recipeIngredients,
  recipeNutritionEstimates,
  recipeRatings,
  recipes,
  recipeTags,
  recipeVideos,
  stepImages,
  steps as stepsTable,
  tags,
} from "../schema";
import {
  FullRecipeInsertSchema,
  FullRecipeSchema,
  FullRecipeUpdateSchema,
  RecipeDashboardSchema,
} from "../zodSchemas";
import {
  attachCategoriesToRecipeByInputTx,
  categoryNamesToWrite,
  RECIPE_CATEGORY_NAMES_SQL,
} from "./categories";
import { TakenIdError } from "./constraint-violation";
import { lockListsPlanning } from "./grocery-list-lock";
import { MOVED, retryWhileMoved } from "./household-locks";
import { currentHouseholdIdSql, householdMemberIdsSql } from "./household-members";
import { lockRecipeHouseholdsTx } from "./household-rows";
import { getHouseholdsSharingWith, householdsSharingWithSql } from "./household-shares";
import {
  amountMaxToStore,
  attachIngredientsToRecipeByInputTx,
  insertRecipeLinesTx,
  resolvedRecipeLineValues,
  writeRecipeLineFoodsTx,
} from "./ingredients";
import {
  lockEntryNamesTx,
  recipeCarriesFoldsSql,
  replaceRecipeEntriesByNameTx,
  replaceRecipeEntryIdsTx,
} from "./list-entries";
import { endMealShares } from "./meal-shares";
import { appliedOutcome, staleOutcome } from "./mutation-outcomes";
import { pantryCoverageSql } from "./pantry-coverage";
import { pantryExpiringOf } from "./pantry-expiring";
import { assertOwnRecipeMedia } from "./recipe-media-references";
import { PRIMARY_IMAGE_SQL } from "./recipe-primary-image";
import {
  copyWithId,
  findSavedRecipe,
  householdCopy,
  lockHouseholdCopiesTx,
  rememberRecipeCopyTx,
} from "./saved-copies";
import { getRecipePermissionPolicy } from "./server-config";
import { deletePlannedItemShareLinks } from "./share-link-helpers";
import { getSiteIconAddress } from "./site-icons";
import {
  createManyRecipeStepsTx,
  loadIngredientLineIdsByOrderTx,
  syncStepIngredientsTx,
} from "./steps";
import { getUnits } from "./units";

const qb = new QueryBuilder();
const searchTagLink = alias(recipeTags, "search_rt");
const searchTag = alias(tags, "search_tag");
const searchLine = alias(recipeIngredients, "search_ri");
const searchStep = alias(stepsTable, "search_step");

export type { PolicyAction };

function nonEmpty(s: string | null | undefined): s is string {
  return typeof s === "string" && s.trim().length > 0;
}

export async function GetTotalRecipeCount(): Promise<number> {
  const result = await db.select({ count: sql<number>`count(*)::int` }).from(recipes);

  return Number(result?.[0]?.count ?? 0);
}

export async function deleteRecipeById(
  id: string,
  version?: number
): Promise<MutationOutcome<void>> {
  const whereConditions = [eq(recipes.id, id)];

  if (version) {
    whereConditions.push(eq(recipes.version, version));
  }

  const deleted = await db
    .delete(recipes)
    .where(and(...whereConditions))
    .returning({ id: recipes.id });

  if (deleted.length === 0 && version) {
    return staleOutcome();
  }

  return appliedOutcome(undefined);
}

/**
 * Delete each recipe whose version still matches. One edited since is kept
 * (stale); one already gone counts as deleted, so a replayed delete succeeds.
 * Answers the links of the plan entries that went with them.
 */
export async function deleteRecipesByIds(items: Array<{ id: string; version: number }>): Promise<{
  deletedIds: string[];
  staleIds: string[];
  removedShareLinks: RemovedShareLink[];
  /** The households whose plan lost the entries that went with the recipes. */
  changedPlans: string[];
}> {
  if (items.length === 0) {
    return { deletedIds: [], staleIds: [], removedShareLinks: [], changedPlans: [] };
  }

  const matching = or(
    ...items.map((item) => and(eq(recipes.id, item.id), eq(recipes.version, item.version)))
  );
  const deletion = await retryWhileMoved(MOVED, async (trx) => {
    const plannedMeanwhile = await lockListsPlanning(trx, matching);
    // Locked first, so the entries and their links go exactly with the recipes deleted below.
    const locked = (
      await trx
        .select({ id: recipes.id })
        .from(recipes)
        .where(matching)
        .orderBy(asc(recipes.id))
        .for("update")
    ).map((row) => row.id);

    if (await plannedMeanwhile()) return MOVED;
    const entries = inArray(plannedItems.recipeId, locked);
    const links = locked.length > 0 ? await deletePlannedItemShareLinks(trx, entries) : [];
    const planned =
      locked.length > 0
        ? await trx
            .select({ id: plannedItems.id, householdId: plannedItems.householdId })
            .from(plannedItems)
            .where(entries)
        : [];

    await endMealShares(
      trx,
      planned.map((item) => item.id)
    );
    const rows = await trx.delete(recipes).where(matching).returning({ id: recipes.id });

    return {
      deleted: rows,
      removedShareLinks: links,
      changedPlans: [...new Set(planned.map((item) => item.householdId))],
    };
  });

  if (deletion === MOVED) throw new Error("The recipes kept being planned while being deleted");
  const { deleted, removedShareLinks, changedPlans } = deletion;
  const deletedSet = new Set(deleted.map((row) => row.id));
  const rest = items.map((item) => item.id).filter((id) => !deletedSet.has(id));
  const surviving =
    rest.length > 0
      ? await db.select({ id: recipes.id }).from(recipes).where(inArray(recipes.id, rest))
      : [];
  const staleIds = surviving.map((row) => row.id);
  const staleSet = new Set(staleIds);

  return {
    deletedIds: items.map((item) => item.id).filter((id) => !staleSet.has(id)),
    staleIds,
    removedShareLinks,
    changedPlans,
  };
}

/** The household of each recipe that exists, which the Permission Policy is decided by. */
export async function getRecipeHouseholdIds(recipeIds: string[]): Promise<Map<string, string>> {
  if (recipeIds.length === 0) return new Map();

  const rows = await db
    .select({ id: recipes.id, householdId: recipes.householdId })
    .from(recipes)
    .where(inArray(recipes.id, recipeIds));

  return new Map(rows.map((row) => [row.id, row.householdId]));
}

export async function getRecipeByUrl(url: string): Promise<FullRecipeDTO | null> {
  const rows = await db.query.recipes.findFirst({
    where: eq(recipes.url, url),
    columns: { id: true },
  });

  if (!rows) return null;
  const recipe = await getRecipeFull(rows.id);

  return FullRecipeSchema.parse(recipe);
}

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

/** The household's recipe a copy of `sourceRecipeId` reuses: one by URL, else its copy however
 * saved. No title fallback as `findExistingRecipe` has. */
async function findRecipeCopy(
  householdId: string,
  sourceRecipeId: string | undefined,
  url: string | null | undefined,
  conn: Db = db
): Promise<string | null> {
  const byUrl = await findRecipeByUrl(householdId, url, conn);

  if (byUrl || !sourceRecipeId) return byUrl;

  return findSavedRecipe(householdId, sourceRecipeId, conn);
}

/** What the household holds of a recipe; null once it is gone. */
export async function recipeCopyState(
  householdId: string,
  recipeId: string
): Promise<HouseholdCopy | null> {
  const [row] = await db
    .select({ householdId: recipes.householdId, url: recipes.url })
    .from(recipes)
    .where(eq(recipes.id, recipeId));

  return householdCopy(row, householdId, recipeId, async () =>
    copyWithId(await findRecipeCopy(householdId, recipeId, row?.url))
  );
}

/**
 * Check if a recipe already exists within a household context.
 * First checks by URL (if provided), then falls back to exact title match.
 * A title match never crosses URLs: where both recipes carry one and they
 * differ, they are two recipes sharing a name. Nor is a title ever matched
 * to one of `notByName`: an archive import passes the recipes it already
 * wrote, so it never overwrites its own recipes by name (ADR-0022).
 * Returns the existing recipe ID if found, null otherwise.
 */
export async function findExistingRecipe(
  householdId: string,
  url: string | null | undefined,
  title: string,
  notByName: readonly string[] = []
): Promise<string | null> {
  const trimmedUrl = url?.trim();

  // First try to find by URL if provided (most reliable)
  const byUrl = await findRecipeByUrl(householdId, trimmedUrl);

  if (byUrl) {
    dbLogger.debug({ url, recipeId: byUrl }, "Found existing recipe by URL");

    return byUrl;
  }

  // Fall back to exact title match (case-insensitive)
  const trimmedTitle = title.trim();

  if (trimmedTitle) {
    const byTitle = await db.query.recipes.findFirst({
      where: and(
        eq(recipes.householdId, householdId),
        ilike(recipes.name, trimmedTitle),
        // Any URL a stored recipe carries here differs from this one, or the
        // URL lookup above would have found it.
        trimmedUrl ? or(isNull(recipes.url), eq(recipes.url, "")) : undefined,
        // ponytail: one bound parameter per recipe already written, so a run
        // of tens of thousands of recipes nears Postgres's parameter limit;
        // a temporary table is the way past it.
        notByName.length > 0 ? notInArray(recipes.id, [...notByName]) : undefined
      ),
      columns: { id: true },
    });

    if (byTitle) {
      dbLogger.debug(
        { title: trimmedTitle, recipeId: byTitle.id },
        "Found existing recipe by title"
      );

      return byTitle.id;
    }
  }

  return null;
}

/** Who is reading: the account and the household it is in. */
export interface RecipeListContext {
  userId: string;
  householdId: string;
  /** The households sharing recipes with the reader's, read once for a request (`withSharers`). */
  sharers?: readonly string[];
}

/** The households whose recipes and cookbooks the reader views through a live recipe share. */
export async function recipeSharers(
  householdId: string,
  executor: Db = db
): Promise<SharingHousehold[]> {
  return recipeSharesWiden(await getRecipePermissionPolicy(executor))
    ? await getHouseholdsSharingWith(householdId, "recipes", executor)
    : [];
}

/** The reader with its sharers read, so every view condition of one request shares one read. */
export async function withSharers<C extends Pick<RecipeListContext, "householdId" | "sharers">>(
  ctx: C,
  executor: Db = db
): Promise<C & { sharers: readonly string[] }> {
  if (ctx.sharers) return { ...ctx, sharers: ctx.sharers };

  return { ...ctx, sharers: (await recipeSharers(ctx.householdId, executor)).map((s) => s.id) };
}

/** The Permission Policy's rule (`policyReach`) as SQL on a recipe's or cookbook's household
 * column (ADR-0027); a hidden row reads as a missing one. The shares are read once, not per row. */
export async function buildPolicyCondition(
  ctx: Pick<RecipeListContext, "householdId" | "sharers">,
  householdColumn: AnyPgColumn,
  action: PolicyAction = "view",
  executor: Db = db
) {
  const policy = await getRecipePermissionPolicy(executor);
  const sharers =
    action === "view" && recipeSharesWiden(policy)
      ? (ctx.sharers ??
        (await getHouseholdsSharingWith(ctx.householdId, "recipes", executor)).map((s) => s.id))
      : [];
  const reach = policyReach(policy, action, ctx.householdId, sharers);

  if (reach === null) return undefined;

  return reach.length === 1
    ? eq(householdColumn, ctx.householdId)
    : inArray(householdColumn, reach);
}

/** A plan entry planned as this recipe: a note that links a recipe names none. */
export function entryNamesRecipe(recipeId: AnyPgColumn) {
  return and(eq(plannedItems.itemType, "recipe"), eq(plannedItems.recipeId, recipeId));
}

/** Whether a shared plan's entry names its recipe to the reader, on an entry joined to its recipe:
 * one the reader may view on its own, or the sharing household's own (ADR-0045). */
export async function sharedEntryNamesRecipe(readerHouseholdId: string) {
  const view = await buildPolicyCondition({ householdId: readerHouseholdId }, recipes.householdId);

  return view && or(view, eq(recipes.householdId, plannedItems.householdId));
}

/** On the `recipes` row: an entry on the plan of one of `sharers`, households sharing their plan
 * with the reader's, is planned as it, the recipe that household's own (ADR-0045). */
function onSharedPlan(sharers: readonly string[] | SQLWrapper) {
  return and(
    inArray(recipes.householdId, sharers),
    exists(
      db
        .select({ id: plannedItems.id })
        .from(plannedItems)
        .where(and(entryNamesRecipe(recipes.id), eq(plannedItems.householdId, recipes.householdId)))
    )
  );
}

/** Which of these recipes the reader opens through a shared plan (`recipeAccessOf`). */
export async function sharedPlanRecipeIds(
  householdId: string,
  recipeIds: readonly string[]
): Promise<Set<string>> {
  const sharers =
    recipeIds.length > 0
      ? (await getHouseholdsSharingWith(householdId, "mealPlan")).map((sharer) => sharer.id)
      : [];

  if (sharers.length === 0) return new Set();
  const rows = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(and(inArray(recipes.id, [...recipeIds]), onSharedPlan(sharers)));

  return new Set(rows.map((row) => row.id));
}

/** `recipeAccessOf`'s view as SQL on the `recipes` row, for a recipe page's own reads by id;
 * everything that lists keeps `buildPolicyCondition`. */
export async function recipeOpenCondition(householdId: string): Promise<SQL | undefined> {
  const view = await buildPolicyCondition({ householdId }, recipes.householdId);

  return view && or(view, onSharedPlan(householdsSharingWithSql(householdId, "mealPlan")));
}

/** What an account read by its id may use, in the household it is in now: never a row it only
 * sees through a Household Share. */
export async function accountUseCondition(userId: string, householdColumn: AnyPgColumn) {
  const [current] = await currentHouseholdIdSql(userId);

  return current ? buildPolicyCondition(current, householdColumn, "use") : sql`false`;
}

/** A recipe with this URL the account may use now, for an import to end on instead. */
export async function findRecipeIdByUrlForAccount(
  url: string,
  userId: string
): Promise<string | null> {
  const [row] = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(and(eq(recipes.url, url), await accountUseCondition(userId, recipes.householdId)))
    .limit(1);

  return row?.id ?? null;
}

/** Which of these recipes a household may use: what its own recipes may link to. */
export async function usableRecipeIdsOf(
  householdId: string,
  recipeIds: readonly string[]
): Promise<Set<string>> {
  if (recipeIds.length === 0) return new Set();
  const rows = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(
      and(
        inArray(recipes.id, [...recipeIds]),
        await buildPolicyCondition({ householdId }, recipes.householdId, "use")
      )
    );

  return new Set(rows.map((row) => row.id));
}

/** Whether the account, in its household now, may use the recipe. */
export async function accountCanUseRecipe(userId: string, recipeId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(and(eq(recipes.id, recipeId), await accountUseCondition(userId, recipes.householdId)));

  return row !== undefined;
}

/** The recipe list's own view condition. */
async function buildViewPolicyCondition(ctx: RecipeListContext) {
  return buildPolicyCondition(ctx, recipes.householdId, "view");
}

/** Every recipe id the reader may use, as a Recipe Archive carries them: never one it only views
 * through a Household Share. */
export async function listUsableRecipeIds(ctx: RecipeListContext): Promise<string[]> {
  const policyCondition = await buildPolicyCondition(ctx, recipes.householdId, "use");

  const rows = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(policyCondition)
    .orderBy(asc(recipes.createdAt));

  return rows.map((row) => row.id);
}

export { PRIMARY_IMAGE_SQL } from "./recipe-primary-image";

/** The text as a prefix-OR tsquery body, or null when nothing searchable is left: no word at all,
 * as for "^", which the query parser drops and so would match no recipe. */
export function searchTsqueryTerms(search: string): string | null {
  if (!hasSearchText(search)) return null;

  return (
    searchTerms(search)
      .map((term) => `${term}:*`)
      .join(" | ") || null
  );
}

/**
 * The weighted search document and its rank, for whichever fields the reader
 * has chosen.
 *
 * Priority is title (A) > tags (B) > ingredients (C) > description/steps (D),
 * and the terms are prefix-matched so "om" finds "oma". Returns null when
 * there is nothing to search for, either because no term survived
 * sanitisation or because the reader unticked every field.
 *
 * The correlated parts are builder subqueries, so `"recipes"."id"` renders qualified
 * in both the recipe list and the Library union.
 */
export function recipeSearchSql(
  search: string | undefined,
  searchFields: SearchField[]
): { match: ReturnType<typeof sql>; rank: ReturnType<typeof sql<number>> } | null {
  if (!search || searchFields.length === 0) return null;

  const searchTerms = searchTsqueryTerms(search);

  if (!searchTerms) return null;

  const parts: ReturnType<typeof sql>[] = [];

  for (const field of searchFields) {
    switch (field) {
      case "title":
        parts.push(sql`setweight(to_tsvector('simple', coalesce(${recipes.name}, '')), 'A')`);
        break;
      case "tags":
        parts.push(
          sql`setweight(to_tsvector('simple', coalesce(${qb
            .select({ text: sql`string_agg(${searchTag.name}, ' ')` })
            .from(searchTagLink)
            .innerJoin(searchTag, eq(searchTagLink.tagId, searchTag.id))
            .where(eq(searchTagLink.recipeId, recipes.id))}, '')), 'B')`
        );
        break;
      case "ingredients":
        parts.push(
          sql`setweight(to_tsvector('simple', coalesce(${qb
            .select({ text: sql`string_agg(${searchLine.name}, ' ')` })
            .from(searchLine)
            .where(eq(searchLine.recipeId, recipes.id))}, '')), 'C')`
        );
        break;
      case "description":
        parts.push(
          sql`setweight(to_tsvector('simple', coalesce(${recipes.description}, '')), 'D')`
        );
        break;
      case "steps":
        parts.push(
          sql`setweight(to_tsvector('simple', coalesce(${qb
            .select({ text: sql`string_agg(${searchStep.step}, ' ')` })
            .from(searchStep)
            .where(eq(searchStep.recipeId, recipes.id))}, '')), 'D')`
        );
        break;
    }
  }

  if (parts.length === 0) return null;

  const document = sql.join(parts, sql` || `);
  const query = sql`to_tsquery('simple', ${searchTerms})`;

  return {
    match: sql`(${document}) @@ ${query}`,
    rank: sql<number>`ts_rank(${document}, ${query})`,
  };
}

/**
 * The dashboard projection, in one place.
 *
 * Three reads answer in this shape — the recipe list, one recipe by id, and a
 * known set of ids for the Library union — and a field added to
 * RecipeDashboardSchema has to reach all three or the cards disagree.
 */
const DASHBOARD_COLUMNS = {
  id: true,
  userId: true,
  householdId: true,
  name: true,
  description: true,
  notes: true,
  url: true,
  servings: true,
  prepMinutes: true,
  cookMinutes: true,
  totalMinutes: true,
  calories: true,
  // Only the country: the dashboard flies its flag, and the rest of the
  // provenance group has nothing to show at that size.
  originCountry: true,
  createdAt: true,
  updatedAt: true,
  version: true,
} as const;

const DASHBOARD_WITH = {
  recipeTags: {
    with: { tag: { columns: { id: true, name: true, version: true } } },
    /**
     * Tag order is the editor's, so the cards read the same way the recipe
     * does. A getter, not a value: reading a schema column while this module
     * is still loading breaks any consumer that mocks `@norish/db/schema`,
     * and it is only ever needed when a query is actually built.
     */
    get orderBy() {
      return [asc(recipeTags.order)];
    },
  },
  ratings: { columns: { rating: true } },
} as const;

type DashboardRow = {
  id: string;
  userId: string;
  householdId: string;
  name: string;
  description: string | null;
  notes: string | null;
  url: string | null;
  image: string | null;
  pantryCoverage?: number | null;
  servings: number | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  totalMinutes: number | null;
  calories: number | null;
  originCountry: string | null;
  categories: RecipeCategory[] | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
  recipeTags?: { tag?: { name?: string; version?: number } | null }[];
  ratings?: { rating: number }[];
};

/** Whether a reader may use a row of a household: one it only views through a Household Share
 * carries none of that household's ratings or favourites. */
export async function usableBy(reader: Pick<RecipeListContext, "householdId">) {
  const reach = policyReach(await getRecipePermissionPolicy(), "use", reader.householdId);

  return (householdId: string) => reach === null || reach.includes(householdId);
}

/** What a list filtered to the Pantry says of its cards, by recipe id, read in the ranking's `tx`. */
export async function pantryFactsOf(
  ranked: readonly { id: string; share: number | null; score: number }[],
  reader: Parameters<typeof pantryExpiringOf>[1],
  tx: Db
) {
  const expiring = await pantryExpiringOf(
    // Only food expiring within the week scores. Postgres sends a sum as text.
    ranked.filter((row) => Number(row.score) > 0).map((row) => row.id),
    reader,
    tx
  );

  return new Map(
    ranked.map(({ id, share }) => {
      const pantryExpiring = expiring.get(id);

      return [id, { pantryCoverage: share ?? 0, ...(pantryExpiring && { pantryExpiring }) }];
    })
  );
}

/** One projected row as the cards read it, ratings averaged; none on a row the reader may not use. */
function toDashboardRecipe(r: DashboardRow, usable: (householdId: string) => boolean) {
  const ratingValues = usable(r.householdId)
    ? (r.ratings ?? []).map((rating) => rating.rating)
    : [];
  const ratingCount = ratingValues.length;

  return {
    id: r.id,
    userId: r.userId,
    householdId: r.householdId,
    name: r.name,
    description: r.description ?? null,
    notes: r.notes ?? null,
    url: r.url ?? null,
    image: r.image ?? null,
    servings: r.servings ?? 1,
    prepMinutes: r.prepMinutes ?? null,
    cookMinutes: r.cookMinutes ?? null,
    totalMinutes: r.totalMinutes ?? null,
    calories: r.calories ?? null,
    originCountry: r.originCountry ?? null,
    categories: r.categories ?? [],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    version: r.version,
    tags: (r.recipeTags ?? []).flatMap((rt) =>
      rt.tag && typeof rt.tag.name === "string" && typeof rt.tag.version === "number"
        ? [{ name: rt.tag.name, version: rt.tag.version }]
        : []
    ),
    averageRating:
      ratingCount > 0 ? ratingValues.reduce((sum, value) => sum + value, 0) / ratingCount : null,
    ratingCount,
    ...(typeof r.pantryCoverage === "number" ? { pantryCoverage: r.pantryCoverage } : {}),
  };
}

export async function listRecipes(
  ctx: RecipeListContext,
  limit: number,
  offset: number = 0,
  search?: string,
  searchFields: SearchField[] = ["title", "ingredients"],
  tagNames?: string[],
  filterMode: FilterMode = "OR",
  sortMode: SortOrder = "dateDesc",
  minRating?: number,
  maxCookingTime?: number,
  categories?: RecipeCategory[],
  /**
   * Narrow the list to one cookbook's members. The rest of this function is
   * untouched by it, so a cookbook's page gets the reader's own sort, search
   * and filters for free — and the members answer the same view policy the
   * Library applies, which is what makes a cookbook's count and its list
   * agree by construction (ADR-0027).
   */
  options?: {
    cookbookId?: string;
    favoritesOnly?: boolean;
    pantryToday?: string;
    /** With `pantryToday`, the lines read through the reader's catalogue (`lineReadingsOf`). */
    lineReadings?: LineReadings;
    /** Only what the reader may use, as a picker that plans or files offers: no shared recipe. */
    usable?: boolean;
  }
): Promise<{ recipes: RecipeDashboardDTO[]; total: number }> {
  const whereConditions: any[] = [];

  // Apply view policy filtering
  const policyCondition = options?.usable
    ? await buildPolicyCondition(ctx, recipes.householdId, "use")
    : await buildViewPolicyCondition(ctx);

  if (policyCondition) {
    whereConditions.push(policyCondition);
  }

  // Favourites and ratings are the reader's own, as on the Library: never of a shared recipe.
  if (options?.favoritesOnly || minRating !== undefined) {
    const usable = await buildPolicyCondition(ctx, recipes.householdId, "use");

    if (usable) whereConditions.push(usable);
  }

  if (minRating !== undefined) whereConditions.push(ratedAtLeastSql(minRating));

  if (options?.favoritesOnly) {
    whereConditions.push(
      exists(
        qb
          .select({ recipeId: recipeFavorites.recipeId })
          .from(recipeFavorites)
          .where(
            and(eq(recipeFavorites.recipeId, recipes.id), eq(recipeFavorites.userId, ctx.userId))
          )
      )
    );
  }

  const pantryCoverage = options?.pantryToday
    ? pantryCoverageSql(ctx.householdId, options.pantryToday, options.lineReadings)
    : undefined;

  if (options?.cookbookId) {
    whereConditions.push(
      exists(
        qb
          .select({ recipeId: cookbookRecipes.recipeId })
          .from(cookbookRecipes)
          .where(
            and(
              eq(cookbookRecipes.cookbookId, options.cookbookId),
              eq(cookbookRecipes.recipeId, recipes.id)
            )
          )
      )
    );
  }

  // Build full-text search with weighted ranking, through the one builder
  // the Library union uses too.
  const searchSql = recipeSearchSql(search, searchFields);
  let searchRank: ReturnType<typeof sql<number>> | null = null;

  if (searchSql) {
    whereConditions.push(searchSql.match);
    searchRank = searchSql.rank;
  }

  if (tagNames?.length) {
    // Across households a Tag filter matches on the folded name (ADR-0043).
    whereConditions.push(
      recipeCarriesFoldsSql(
        "tag",
        tagNames,
        filterMode === "AND" ? new Set(tagNames.map(entryFold)).size : 1
      )
    );
  }

  if (categories?.length) {
    whereConditions.push(recipeCarriesFoldsSql("category", categories));
  }

  if (maxCookingTime !== undefined) {
    const hasTime = sql`(${recipes.totalMinutes} IS NOT NULL OR ${recipes.prepMinutes} IS NOT NULL OR ${recipes.cookMinutes} IS NOT NULL)`;
    const effectiveMinutes = sql<number>`CASE WHEN ${recipes.totalMinutes} IS NOT NULL THEN ${recipes.totalMinutes} ELSE COALESCE(${recipes.prepMinutes}, 0) + COALESCE(${recipes.cookMinutes}, 0) END`;

    whereConditions.push(and(hasTime, lte(effectiveMinutes, maxCookingTime)));
  }

  const whereClause = whereConditions.length ? and(...whereConditions) : undefined;

  const sortMap = {
    titleAsc: asc(recipes.name),
    titleDesc: desc(recipes.name),
    dateAsc: asc(recipes.createdAt),
    dateDesc: desc(recipes.createdAt),
    none: undefined,
  };
  const baseOrderBy = sortMap[sortMode as keyof typeof sortMap] ?? desc(recipes.createdAt);

  // When searching, order by relevance rank first (descending), then by the selected sort
  const orderBy = [
    ...(searchRank ? [desc(searchRank)] : []),
    ...(baseOrderBy ? [baseOrderBy] : []),
  ];

  if (pantryCoverage) {
    const { scores, coverage } = pantryCoverage;
    const where = and(whereClause, gt(coverage.share, 0));
    const [{ page, facts }, [total]] = await Promise.all([
      withSnapshot(async (tx) => {
        const page = await tx
          .with(scores)
          .select({
            id: recipes.id,
            share: coverage.share,
            score: coverage.score,
          })
          .from(recipes)
          .crossJoinLateral(coverage)
          .where(where)
          .orderBy(desc(coverage.score), desc(coverage.share), ...orderBy, asc(recipes.id))
          .limit(limit)
          .offset(offset);
        const reader = {
          householdId: ctx.householdId,
          today: pantryCoverage.today,
          readings: options?.lineReadings,
        };

        return { page, facts: await pantryFactsOf(page, reader, tx) };
      }),
      db
        .with(scores)
        .select({ count: count() })
        .from(recipes)
        .crossJoinLateral(coverage)
        .where(where),
    ]);
    const cards = await listDashboardRecipesByIds(
      page.map((row) => row.id),
      ctx
    );

    return {
      recipes: cards.map((card) => ({ ...card, ...facts.get(card.id) })),
      total: total?.count ?? 0,
    };
  }

  const [rows, totalCount] = await Promise.all([
    db.query.recipes.findMany({
      columns: DASHBOARD_COLUMNS,
      extras: {
        // The resolved primary: the first gallery image.
        image: PRIMARY_IMAGE_SQL.as("image"),
        categories: RECIPE_CATEGORY_NAMES_SQL.as("categories"),
      },
      with: DASHBOARD_WITH,
      where: whereClause,
      orderBy: orderBy.length > 0 ? orderBy : undefined,
      limit,
      offset,
    }),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(recipes)
      .where(whereClause),
  ]);

  const usable = await usableBy(ctx);
  const parsed = z
    .array(RecipeDashboardSchema)
    .safeParse(rows.map((row) => toDashboardRecipe(row, usable)));

  if (!parsed.success) throw new Error("RecipeDashboardDTO parse failed");

  return { recipes: parsed.data, total: Number(totalCount?.[0]?.count ?? 0) };
}

/** A recipe whose ratings average at least `minRating`; in SQL, so a page has no gaps. */
export function ratedAtLeastSql(minRating: number): SQL {
  const rating = qb
    .select({ rating: avg(recipeRatings.rating) })
    .from(recipeRatings)
    .where(eq(recipeRatings.recipeId, recipes.id));

  return sql`COALESCE(${rating}, -1) >= ${minRating}`;
}

/**
 * The dashboard projection for a known set of ids, in the order the caller
 * asked for them.
 *
 * The Library union decides the order in SQL and then hydrates, so this is
 * how a page of mixed rows gets its recipe halves without the union having to
 * carry every card field through it.
 */
/**
 * The dashboard projection for a known set of ids, in the order the caller
 * asked for them.
 *
 * The Library union decides the order in SQL and then hydrates, so this is
 * how a page of mixed rows gets its recipe halves without the union having to
 * carry every card field through it.
 */
export async function listDashboardRecipesByIds(
  ids: string[],
  reader: Pick<RecipeListContext, "householdId">
): Promise<RecipeDashboardDTO[]> {
  if (ids.length === 0) return [];

  const rows = await db.query.recipes.findMany({
    where: inArray(recipes.id, ids),
    columns: DASHBOARD_COLUMNS,
    extras: {
      image: PRIMARY_IMAGE_SQL.as("image"),
      categories: RECIPE_CATEGORY_NAMES_SQL.as("categories"),
    },
    with: DASHBOARD_WITH,
  });

  const usable = await usableBy(reader);
  const parsed = z
    .array(RecipeDashboardSchema)
    .safeParse(rows.map((row) => toDashboardRecipe(row, usable)));

  if (!parsed.success) throw new Error("RecipeDashboardDTO parse failed");

  const byId = new Map(parsed.data.map((recipe) => [recipe.id, recipe]));

  return ids.flatMap((id) => {
    const recipe = byId.get(id);

    return recipe ? [recipe] : [];
  });
}

export async function dashboardRecipe(id: string): Promise<RecipeDashboardDTO | null> {
  const rows = await db.query.recipes.findMany({
    where: eq(recipes.id, id),
    columns: DASHBOARD_COLUMNS,
    extras: {
      // The resolved primary: the first gallery image.
      image: PRIMARY_IMAGE_SQL.as("image"),
      categories: RECIPE_CATEGORY_NAMES_SQL.as("categories"),
    },
    with: {
      recipeTags: {
        columns: {},
        with: {
          tag: { columns: { id: true, name: true, version: true } },
        },
        orderBy: (rt, { asc }) => [asc(rt.order)],
      },
      ratings: {
        columns: { rating: true },
      },
    },
    limit: 1,
  });

  if (rows.length === 0) return null;
  const r = rows[0];

  if (!r) return null;

  // Compute average rating
  const ratingValues = (r.ratings ?? []).map((rating) => rating.rating);
  const ratingCount = ratingValues.length;
  const averageRating =
    ratingCount > 0 ? ratingValues.reduce((sum, val) => sum + val, 0) / ratingCount : null;

  const dto = {
    id: r.id,
    userId: r.userId,
    householdId: r.householdId,
    name: r.name,
    description: r.description ?? null,
    notes: r.notes ?? null,
    url: r.url ?? null,
    image: r.image ?? null,
    servings: r.servings ?? null,
    prepMinutes: r.prepMinutes ?? null,
    cookMinutes: r.cookMinutes ?? null,
    totalMinutes: r.totalMinutes ?? null,
    calories: r.calories ?? null,
    originCountry: r.originCountry ?? null,
    categories: r.categories ?? [],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    version: r.version,
    tags: (r.recipeTags ?? [])
      .map((rt: any) => rt.tag)
      .filter((tag: { name?: string; version?: number } | null | undefined) => tag?.name)
      .map((tag: { name: string; version: number }) => ({ name: tag.name, version: tag.version })),
    averageRating,
    ratingCount,
  };

  const parsed = RecipeDashboardSchema.safeParse(dto);

  return parsed.success ? parsed.data : null;
}

/**
 * Outcome of a recipe creation attempt.
 *
 * `inserted` distinguishes a genuinely new recipe from a URL that already
 * resolved to one. Only a new insert becomes a usable recipe for the first
 * time, and only that may enroll Automatic Recipe Enrichment — an ambiguous
 * identifier alone cannot tell the caller which happened.
 */
export type CreateRecipeResult =
  { status: "inserted"; recipeId: string } | { status: "existing"; recipeId: string };

/**
 * A recipe payload whose line texts the ingredient resolver has answered
 * (`withResolvedIngredients` in `@norish/shared-server/ingredients`). Recipe
 * writes take nothing else, so no path can store a line the resolver never
 * saw.
 */
export type WithIngredientResolutions<T> = T & { ingredientResolutions: IngredientResolutions };

/** The Tag and Category folds a recipe write creates entries of, in one sorted call before any
 * list row, so two writes naming the same new Tag and Category cannot deadlock. */
function lockRecipeEntryFoldsTx(
  tx: DbTransaction,
  payload: { tags?: readonly { name: string }[]; categories?: readonly string[] },
  entryOptions: EntryWriteOptions
) {
  if (entryOptions.createEntries === false) return;

  return lockEntryNamesTx(tx, {
    tag: payload.tags?.map((tag) => tag.name),
    category: payload.categories && categoryNamesToWrite(payload.categories, entryOptions),
  });
}

/** The files a recipe's gallery rows name: images, videos and their thumbnails. */
function galleryMedia(
  images: ReadonlyArray<{ image: string }> = [],
  videos: ReadonlyArray<{ video: string; thumbnail?: string | null }> = []
): Array<string | null | undefined> {
  return [...images.map((i) => i.image), ...videos.flatMap((v) => [v.video, v.thumbnail])];
}

export async function createRecipeWithRefs(
  recipeId: string,
  userId: string,
  input: WithIngredientResolutions<FullRecipeInsertDTO>,
  entryOptions: EntryWriteOptions = {},
  copy?: RecipeCopy
): Promise<CreateRecipeResult | null> {
  const resolutions = input.ingredientResolutions;
  const parsed = FullRecipeInsertSchema.safeParse(input);

  dbLogger.debug({ parsed }, "Parsed full recipe insert");
  if (!parsed.success) {
    throw new Error("Could not parse recipe data.");
  }

  const payload = parsed.data;

  const toInsert = {
    id: recipeId,
    name: stripHtmlTags(payload.name),
    userId,
    description: payload.description ? stripHtmlTags(payload.description) : null,
    notes: payload.notes ?? null,
    url: payload.url ?? null,
    dishColor: payload.dishColor ?? null,
    servings: payload.servings ?? 1,
    systemUsed: payload.systemUsed,
    prepMinutes: payload.prepMinutes ?? null,
    cookMinutes: payload.cookMinutes ?? null,
    totalMinutes: payload.totalMinutes ?? null,
    calories: payload.calories ?? null,
    fat: payload.fat ?? null,
    carbs: payload.carbs ?? null,
    protein: payload.protein ?? null,
    nutritionExtras: payload.nutritionExtras ?? null,
    originCountry: normalizeOriginCountry(payload.originCountry),
    // The written name is the code's companion: without a code there is no
    // country to name, so a name supplied alone is dropped with it.
    originCountryName:
      normalizeOriginCountry(payload.originCountry) && payload.originCountryName
        ? stripHtmlTags(payload.originCountryName)
        : null,
    originRegion: payload.originRegion ? stripHtmlTags(payload.originRegion) : null,
    provenanceNote: payload.provenanceNote ? stripHtmlTags(payload.provenanceNote) : null,
  };

  const result = await db.transaction(async (tx): Promise<CreateRecipeResult> => {
    if (copy) {
      // Decided under the household's lock, so of two saves at once the second finds the first.
      await lockHouseholdCopiesTx(tx, copy.householdId);
      const reused = await findRecipeCopy(
        copy.householdId,
        copy.savedFrom?.recipeId,
        toInsert.url,
        tx
      );

      if (reused) return { status: "existing", recipeId: reused };
    }

    const [inserted] = await tx
      .insert(recipes)
      .values(toInsert)
      .onConflictDoNothing()
      .returning({ id: recipes.id });

    if (!inserted) {
      // A replayed create: its id is already stored, answered as the same owner's recipe.
      const sameId = await tx.query.recipes.findFirst({
        where: eq(recipes.id, recipeId),
        columns: { userId: true },
      });

      if (sameId) {
        if (sameId.userId !== userId) throw new TakenIdError();

        return { status: "existing", recipeId };
      }

      const existing = await tx.query.recipes.findFirst({
        where: and(eq(recipes.url, toInsert.url!), eq(recipes.userId, userId)),
        columns: { id: true },
      });

      if (!existing) {
        throw new Error("Failed to save recipe");
      }

      return { status: "existing", recipeId: existing.id };
    }

    const rid = inserted.id;

    if (copy?.savedFrom) await rememberRecipeCopyTx(tx, rid, copy.savedFrom);
    await lockRecipeHouseholdsTx(tx, { recipeIds: [rid] });
    await lockRecipeEntryFoldsTx(tx, payload, entryOptions);
    if (payload.tags.length) {
      await replaceRecipeEntriesByNameTx(
        tx,
        "tag",
        rid,
        payload.tags.map((t) => t.name),
        entryOptions
      );
    }

    if (payload.cuisines.length) {
      await replaceRecipeEntryIdsTx(tx, "cuisine", rid, payload.cuisines);
    }

    if (payload.categories.length) {
      await attachCategoriesToRecipeByInputTx(tx, rid, payload.categories, entryOptions);
    }

    if (payload.recipeIngredients.length) {
      await attachIngredientsToRecipeByInputTx(
        tx,
        payload.recipeIngredients.map((ri) => ({
          ...ri,
          recipeId: rid,
          systemUsed: ri.systemUsed ?? payload.systemUsed,
        })),
        resolutions
      );
    }

    if (payload.steps.length) {
      await createManyRecipeStepsTx(
        tx,
        payload.steps.map((s) => ({
          ...s,
          recipeId: rid,
        }))
      );
    }

    // Insert gallery images, which hold a recipe's pictures.
    const galleryImages = payload.images ?? [];

    assertOwnRecipeMedia(rid, { gallery: galleryMedia(galleryImages, payload.videos) });

    if (galleryImages.length > 0) {
      await tx.insert(recipeImages).values(
        galleryImages.map((img) => ({
          recipeId: rid,
          image: img.image,
          order: String(img.order ?? 0),
          generated: img.generated === true,
        }))
      );
    }

    // Insert videos if provided
    if (payload.videos && payload.videos.length > 0) {
      await tx.insert(recipeVideos).values(
        payload.videos.map((v) => ({
          recipeId: rid,
          video: v.video,
          thumbnail: v.thumbnail ?? null,
          duration: v.duration != null ? String(v.duration) : null,
          order: String(v.order ?? 0),
        }))
      );
    }

    return { status: "inserted", recipeId: rid };
  });

  return result;
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Switches a recipe to `system`, only while it is at `version` when one is given; whether a row
 * moved. `originalFrom` becomes the original system if none was recorded. */
async function switchSystemTx(
  tx: typeof db | Transaction,
  recipeId: string,
  system: MeasurementSystem,
  version?: number,
  originalFrom?: MeasurementSystem
): Promise<boolean> {
  const switched = await tx
    .update(recipes)
    .set({
      systemUsed: system,
      version: sql`${recipes.version} + 1`,
      ...(originalFrom && {
        originalSystem: sql`coalesce(${recipes.originalSystem}, ${originalFrom}::${sql.identifier(measurementSystemEnum.enumName)})`,
      }),
    })
    .where(and(eq(recipes.id, recipeId), version ? eq(recipes.version, version) : undefined))
    .returning({ id: recipes.id });

  return switched.length > 0;
}

export async function setActiveSystemForRecipe(
  recipeId: string,
  system: MeasurementSystem,
  version?: number
): Promise<MutationOutcome<void>> {
  const switched = await switchSystemTx(db, recipeId, system, version);

  return !switched && version ? staleOutcome() : appliedOutcome(undefined);
}

export async function updateRecipeCategories(
  recipeId: string,
  categories: RecipeCategory[],
  version?: number
): Promise<MutationOutcome<void>> {
  const whereConditions = [eq(recipes.id, recipeId)];

  if (version) {
    whereConditions.push(eq(recipes.version, version));
  }

  return await db.transaction(async (tx) => {
    await lockRecipeHouseholdsTx(tx, { recipeIds: [recipeId] });
    const updated = await tx
      .update(recipes)
      .set({ updatedAt: new Date(), version: sql`${recipes.version} + 1` })
      .where(and(...whereConditions))
      .returning({ id: recipes.id });

    if (updated.length === 0) {
      return version ? staleOutcome() : appliedOutcome(undefined);
    }

    await attachCategoriesToRecipeByInputTx(tx, recipeId, categories);

    return appliedOutcome(undefined);
  });
}

/** Every recipe on the server, with its Owner and household, for Recipe Enrichment enrollment. */
export async function getAllRecipesForEnrichment(): Promise<
  { recipeId: string; userId: string; householdId: string }[]
> {
  return await db
    .select({
      recipeId: recipes.id,
      userId: recipes.userId,
      householdId: recipes.householdId,
    })
    .from(recipes)
    .orderBy(recipes.id);
}

/**
 * How many images an Enrich All Recipes sweep would generate (ADR-0025): the
 * one kind whose cost is per recipe and lands on a bill, so the confirmation
 * names the number before it starts. A per-request read, never stored.
 *
 * Mirrors the coordinator's eligibility exactly: a recipe with no ingredient
 * rows is insufficient input for the kind, and "missing" means no gallery
 * row. Do not loosen either side to make the count easier; the default sweep
 * must stay incapable of touching a stored image.
 */
export async function getImageGenerationSweepCounts(): Promise<{
  /** Recipes the overwrite sweep would draw for: everything with ingredients. */
  eligible: number;
  /** The default sweep's subset: eligible recipes holding no image at all. */
  missingImage: number;
}> {
  const hasIngredients = sql`EXISTS (
    SELECT 1 FROM ${recipeIngredients} WHERE ${recipeIngredients.recipeId} = ${recipes.id}
  )`;
  const hasNoImage = sql`NOT EXISTS (
    SELECT 1 FROM ${recipeImages} WHERE ${recipeImages.recipeId} = ${recipes.id}
  )`;

  const [row] = await db
    .select({
      eligible: sql<number>`COUNT(*) FILTER (WHERE ${hasIngredients})`,
      missingImage: sql<number>`COUNT(*) FILTER (WHERE ${hasIngredients} AND ${hasNoImage})`,
    })
    .from(recipes);

  return {
    eligible: Number(row?.eligible ?? 0),
    missingImage: Number(row?.missingImage ?? 0),
  };
}

/** A stored line's foods, each with its spelling, and how they go together where it names several. */
function lineFoodsOf(line: {
  joined: LineJoin | null;
  foods?: Array<{ alias: { ingredientId: string; text: string } }>;
}): Pick<RecipeIngredientsDto, "joined" | "foods"> {
  const foods = (line.foods ?? []).map(({ alias }) => ({
    ingredientId: alias.ingredientId,
    name: alias.text,
  }));

  return { joined: joinOf(foods, line.joined), foods };
}

export async function getRecipeFull(id: string): Promise<FullRecipeDTO | null> {
  const full = await db.query.recipes.findFirst({
    where: eq(recipes.id, id),
    columns: {
      id: true,
      userId: true,
      name: true,
      description: true,
      notes: true,
      url: true,
      dishColor: true,
      servings: true,
      prepMinutes: true,
      cookMinutes: true,
      totalMinutes: true,
      systemUsed: true,
      originalSystem: true,
      calories: true,
      fat: true,
      carbs: true,
      protein: true,
      nutritionExtras: true,
      originCountry: true,
      originCountryName: true,
      originRegion: true,
      provenanceNote: true,
      householdId: true,
      createdAt: true,
      updatedAt: true,
      version: true,
    },
    extras: { categories: RECIPE_CATEGORY_NAMES_SQL.as("categories") },
    with: {
      recipeTags: {
        columns: {},
        with: { tag: { columns: { id: true, name: true, version: true } } },
        orderBy: (rt, { asc }) => [asc(rt.order)],
      },
      recipeCuisines: {
        columns: {},
        with: { cuisine: { columns: { id: true, name: true, version: true } } },
        orderBy: (rc, { asc }) => [asc(rc.order)],
      },
      ingredients: {
        columns: {
          id: true,
          name: true,
          joined: true,
          amount: true,
          amountMax: true,
          unit: true,
          systemUsed: true,
          order: true,
          version: true,
        },
        with: {
          foods: {
            columns: {},
            with: { alias: { columns: { ingredientId: true, text: true } } },
            orderBy: (foods, { asc }) => [asc(foods.position)],
          },
        },
        orderBy: (ingredients, { asc }) => [asc(ingredients.order)],
      },
      steps: {
        columns: { step: true, systemUsed: true, order: true, version: true },
        with: {
          images: {
            columns: { id: true, image: true, order: true, version: true },
            orderBy: (images, { asc }) => [asc(images.order)],
          },
          stepIngredients: {
            columns: { share: true, order: true },
            // The reference resolves by the line's order within the step's
            // system; the join carries just enough to say which line.
            with: { recipeIngredient: { columns: { order: true } } },
            orderBy: (stepIngredients, { asc }) => [asc(stepIngredients.order)],
          },
        },
        orderBy: (steps, { asc }) => [asc(steps.order)],
      },
      images: {
        columns: { id: true, image: true, order: true, generated: true, version: true },
        orderBy: (images, { asc }) => [asc(images.order)],
      },
      videos: {
        columns: {
          id: true,
          video: true,
          thumbnail: true,
          duration: true,
          order: true,
          version: true,
        },
        orderBy: (videos, { asc }) => [asc(videos.order)],
      },
    },
  });

  if (!full) return null;

  // The language model's share of the lines a worked-out total leaves out (ADR-0039).
  const [[nutritionEstimate], siteIcon] = await Promise.all([
    db
      .select({ lines: recipeNutritionEstimates.lines })
      .from(recipeNutritionEstimates)
      .where(eq(recipeNutritionEstimates.recipeId, id)),
    getSiteIconAddress(full.url),
  ]);

  // fetch author if exists
  let author:
    { id: string; name: string | null; image: string | null; version: number } | undefined;

  if (full.userId) {
    const { getUserAuthorInfo } = await import("./users");
    const userInfo = await getUserAuthorInfo(full.userId!);

    if (userInfo) {
      author = userInfo;
    }
  }

  const dto = {
    id: full.id,
    userId: full.userId,
    householdId: full.householdId,
    name: full.name,
    description: full.description ?? null,
    notes: full.notes ?? null,
    url: full.url ?? null,
    siteIcon,
    dishColor: full.dishColor ?? null,
    servings: full.servings ?? 1,
    prepMinutes: full.prepMinutes ?? null,
    cookMinutes: full.cookMinutes ?? null,
    totalMinutes: full.totalMinutes ?? null,
    systemUsed: full.systemUsed,
    originalSystem: full.originalSystem ?? null,
    calories: full.calories ?? null,
    fat: full.fat ?? null,
    carbs: full.carbs ?? null,
    protein: full.protein ?? null,
    nutritionExtras: full.nutritionExtras ?? null,
    originCountry: full.originCountry ?? null,
    originCountryName: full.originCountryName ?? null,
    originRegion: full.originRegion ?? null,
    provenanceNote: full.provenanceNote ?? null,
    categories: full.categories ?? [],
    steps: (full.steps ?? []).map((s: any) => ({
      step: s.step,
      systemUsed: s.systemUsed,
      order: s.order,
      version: s.version,
      images: (s.images ?? []).map((img: any) => ({
        id: img.id,
        image: img.image,
        order: Number(img.order) || 0,
        version: img.version,
      })),
      stepIngredients: (s.stepIngredients ?? []).flatMap((ref: any) =>
        ref.recipeIngredient
          ? [
              {
                ingredientOrder: Number(ref.recipeIngredient.order) || 0,
                share: Number(ref.share) || 1,
                order: Number(ref.order) || 0,
              },
            ]
          : []
      ),
    })),
    createdAt: full.createdAt,
    updatedAt: full.updatedAt,
    version: full.version,
    tags: (full.recipeTags ?? [])
      .map((rt: any) => rt.tag)
      .filter((tag: { name?: string; version?: number } | null | undefined) => tag?.name)
      .map((tag: { name: string; version: number }) => ({ name: tag.name, version: tag.version })),
    cuisines: (full.recipeCuisines ?? [])
      .map((rc: any) => rc.cuisine)
      .filter((cuisine: { name?: string } | null | undefined) => cuisine?.name)
      .map((cuisine: { id: string; name: string; version: number }) => ({
        id: cuisine.id,
        name: cuisine.name,
        version: cuisine.version,
      })),
    recipeIngredients: (full.ingredients ?? []).map((ri: any) => ({
      id: ri.id,
      // The line's first food is the one the recipe shows.
      ingredientId: ri.foods?.[0]?.alias?.ingredientId ?? null,
      ...lineFoodsOf(ri),
      amount: ri.amount ? Number(ri.amount) : null,
      amountMax: ri.amountMax != null ? Number(ri.amountMax) : null,
      unit: ri.unit ?? null,
      systemUsed: ri.systemUsed,
      ingredientName: ri.name,
      order: ri.order,
      version: ri.version,
    })),
    author,
    images: (full.images ?? []).map((img: any) => ({
      id: img.id,
      image: img.image,
      order: Number(img.order) || 0,
      generated: img.generated === true,
      version: img.version,
    })),
    videos: (full.videos ?? []).map((vid: any) => ({
      id: vid.id,
      video: vid.video,
      thumbnail: vid.thumbnail ?? null,
      duration: vid.duration ?? null,
      order: Number(vid.order) || 0,
      version: vid.version,
    })),
    nutritionEstimate: nutritionEstimate ?? null,
  };

  const parsed = FullRecipeSchema.safeParse(dto);

  if (!parsed.success) {
    dbLogger.error({ err: parsed.error }, "Failed to parse FullRecipeDTO");

    throw new Error("Failed to parse FullRecipeDTO");
  }

  return parsed.data;
}

/** Writes a recipe's converted copy over any in the target system and switches to it, only while
 * the recipe is at `version`; the system converted from becomes the original if none was. */
export async function writeConvertedCopy(
  recipeId: string,
  conversion: { from: MeasurementSystem; to: MeasurementSystem },
  version: number,
  steps: StepInsertWithImages[],
  ingredients: RecipeIngredientInsertDto[],
  resolutions: IngredientResolutions
): Promise<MutationOutcome<void>> {
  return db.transaction(async (tx) => {
    // The household before the row, as a leave takes them; the version check then keeps an edit's lines.
    await lockRecipeHouseholdsTx(tx, { recipeIds: [recipeId] });
    if (!(await switchSystemTx(tx, recipeId, conversion.to, version, conversion.from)))
      return staleOutcome();

    await tx
      .delete(recipeIngredients)
      .where(
        and(
          eq(recipeIngredients.recipeId, recipeId),
          eq(recipeIngredients.systemUsed, conversion.to)
        )
      );
    await tx
      .delete(stepsTable)
      .where(and(eq(stepsTable.recipeId, recipeId), eq(stepsTable.systemUsed, conversion.to)));
    await addStepsAndIngredientsTx(tx, steps, ingredients, resolutions);

    return appliedOutcome(undefined);
  });
}

export async function addStepsAndIngredientsToRecipeByInput(
  steps: StepInsertDto[],
  ingredients: RecipeIngredientInsertDto[],
  resolutions: IngredientResolutions
): Promise<{ steps: StepDto[]; ingredients: RecipeIngredientsDto[] }> {
  if (!steps?.length && !ingredients?.length) {
    return { steps: [], ingredients: [] };
  }

  return db.transaction((tx) => addStepsAndIngredientsTx(tx, steps, ingredients, resolutions));
}

async function addStepsAndIngredientsTx(
  tx: any,
  steps: StepInsertWithImages[],
  ingredients: RecipeIngredientInsertDto[],
  resolutions: IngredientResolutions
): Promise<{ steps: StepDto[]; ingredients: RecipeIngredientsDto[] }> {
  let createdSteps: StepDto[] = [];
  let createdIngredients: RecipeIngredientsDto[] = [];

  // Ingredients before steps, so step payloads that carry Step Ingredient
  // references can land them on the lines this same call creates.
  if (ingredients?.length) {
    createdIngredients = await attachIngredientsToRecipeByInputTx(tx, ingredients, resolutions);
  }

  if (steps?.length) {
    createdSteps = await createManyRecipeStepsTx(tx, steps);
  }

  return {
    steps: createdSteps,
    ingredients: createdIngredients,
  };
}

async function syncRecipeIngredientsTx(
  tx: any,
  recipeId: string,
  systemUsed: MeasurementSystem,
  inputs: NonNullable<FullRecipeUpdateDTO["recipeIngredients"]>,
  resolutions: IngredientResolutions
): Promise<void> {
  const existing: StoredLineAmount[] = await tx
    .select({
      id: recipeIngredients.id,
      amount: recipeIngredients.amount,
      amountMax: recipeIngredients.amountMax,
      unit: recipeIngredients.unit,
    })
    .from(recipeIngredients)
    .where(
      and(eq(recipeIngredients.recipeId, recipeId), eq(recipeIngredients.systemUsed, systemUsed))
    );
  const existingById = new Map(existing.map((row) => [row.id, row]));
  const units = await getUnits();
  const retainedIds = new Set<string>();
  const kept: LineFoods[] = [];
  const added: NewRecipeLine[] = [];

  for (const [index, ingredient] of inputs.entries()) {
    const line = resolvedRecipeLineValues(ingredient, resolutions);

    if (!line) continue;

    const amount = ingredient.amount != null ? Number(ingredient.amount) : null;
    const unit = storedUnit(ingredient.unit, units);
    const values = {
      name: line.name,
      joined: line.joined,
      amount,
      amountMax: amountMaxToStore(
        amount,
        unit,
        ingredient.amountMax == null ? ingredient.amountMax : Number(ingredient.amountMax),
        ingredient.id ? existingById.get(ingredient.id) : undefined
      ),
      unit,
      order: Number(ingredient.order ?? index),
      systemUsed,
    };

    if (ingredient.id && existingById.has(ingredient.id)) {
      retainedIds.add(ingredient.id);
      kept.push({ id: ingredient.id, aliasIds: line.aliasIds });
      await tx
        .update(recipeIngredients)
        .set({ ...values, version: sql`${recipeIngredients.version} + 1` })
        .where(eq(recipeIngredients.id, ingredient.id));
      continue;
    }

    added.push({ row: { recipeId, ...values }, aliasIds: line.aliasIds });
  }
  await writeRecipeLineFoodsTx(tx, kept);
  await insertRecipeLinesTx(tx, added);

  const idsToDelete = existing
    .map((row: { id: string }) => row.id)
    .filter((id: string) => !retainedIds.has(id));

  if (idsToDelete.length > 0) {
    await tx.delete(recipeIngredients).where(inArray(recipeIngredients.id, idsToDelete));
  }
}

async function syncStepImagesTx(
  tx: any,
  recipeId: string,
  stepId: string,
  images: Array<{ id?: string; image: string; order?: unknown; version?: number }>
): Promise<void> {
  assertOwnRecipeMedia(recipeId, { steps: images.map((image) => image.image) });
  const existing = await tx
    .select({ id: stepImages.id })
    .from(stepImages)
    .where(eq(stepImages.stepId, stepId));
  const existingById = new Map(existing.map((row: { id: string }) => [row.id, row]));
  const retainedIds = new Set<string>();

  for (const [index, image] of images.entries()) {
    const values = {
      image: image.image,
      order: String(typeof image.order === "number" ? image.order : index),
    };

    if (image.id && existingById.has(image.id)) {
      retainedIds.add(image.id);
      await tx
        .update(stepImages)
        .set({ ...values, version: sql`${stepImages.version} + 1` })
        .where(eq(stepImages.id, image.id));
      continue;
    }

    await tx.insert(stepImages).values({ stepId, ...values });
  }

  const idsToDelete = existing
    .map((row: { id: string }) => row.id)
    .filter((id: string) => !retainedIds.has(id));

  if (idsToDelete.length > 0) {
    await tx.delete(stepImages).where(inArray(stepImages.id, idsToDelete));
  }
}

async function syncRecipeStepsTx(
  tx: any,
  recipeId: string,
  systemUsed: MeasurementSystem,
  inputs: NonNullable<FullRecipeUpdateDTO["steps"]>
): Promise<void> {
  const normalized = inputs
    .map((step, index) => ({
      ...step,
      order: step.order ?? index,
      step: stripHtmlTags(step.step),
    }))
    .filter((step) => step.step.length > 0);
  const existing = await tx
    .select({ id: stepsTable.id })
    .from(stepsTable)
    .where(and(eq(stepsTable.recipeId, recipeId), eq(stepsTable.systemUsed, systemUsed)))
    .orderBy(asc(stepsTable.order));
  // The ingredient sync has already run (updateRecipeWithRefs orders it
  // first), so the payload's by-order Step Ingredient references resolve
  // against the lines exactly as this save left them.
  const lineIdByOrder = await loadIngredientLineIdsByOrderTx(tx, recipeId, systemUsed);

  for (const [index, step] of normalized.entries()) {
    const existingStep = existing[index];
    const values = {
      recipeId,
      step: step.step,
      order: index,
      systemUsed,
    };

    if (existingStep) {
      await tx
        .update(stepsTable)
        .set({ ...values, version: sql`${stepsTable.version} + 1` })
        .where(eq(stepsTable.id, existingStep.id));
      await syncStepImagesTx(tx, recipeId, existingStep.id, step.images ?? []);
      await syncStepIngredientsTx(tx, existingStep.id, step.stepIngredients ?? [], lineIdByOrder);
      continue;
    }

    const [insertedStep] = await tx
      .insert(stepsTable)
      .values(values)
      .returning({ id: stepsTable.id });

    if (insertedStep) {
      await syncStepImagesTx(tx, recipeId, insertedStep.id, step.images ?? []);
      await syncStepIngredientsTx(tx, insertedStep.id, step.stepIngredients ?? [], lineIdByOrder);
    }
  }

  const idsToDelete = existing.slice(normalized.length).map((row: { id: string }) => row.id);

  if (idsToDelete.length > 0) {
    await tx.delete(stepsTable).where(inArray(stepsTable.id, idsToDelete));
  }
}

async function syncRecipeImagesTx(
  tx: any,
  recipeId: string,
  images: NonNullable<FullRecipeUpdateDTO["images"]>
): Promise<void> {
  assertOwnRecipeMedia(recipeId, { gallery: galleryMedia(images) });
  const existing = await tx
    .select({ id: recipeImages.id })
    .from(recipeImages)
    .where(eq(recipeImages.recipeId, recipeId));
  const existingById = new Map(existing.map((row: { id: string }) => [row.id, row]));
  const retainedIds = new Set<string>();

  for (const [index, image] of images.entries()) {
    const values = {
      image: image.image,
      order: String(image.order ?? index),
      // An absent field carries no intent: an edit-form save must not clear
      // a stored marking, so only an explicit value is written on update.
      ...(image.generated !== undefined ? { generated: image.generated } : {}),
    };

    if (image.id && existingById.has(image.id)) {
      retainedIds.add(image.id);
      await tx
        .update(recipeImages)
        .set({ ...values, version: sql`${recipeImages.version} + 1` })
        .where(eq(recipeImages.id, image.id));
      continue;
    }

    await tx.insert(recipeImages).values({ recipeId, generated: false, ...values });
  }

  const idsToDelete = existing
    .map((row: { id: string }) => row.id)
    .filter((id: string) => !retainedIds.has(id));

  if (idsToDelete.length > 0) {
    await tx.delete(recipeImages).where(inArray(recipeImages.id, idsToDelete));
  }
}

async function syncRecipeVideosTx(
  tx: any,
  recipeId: string,
  videos: NonNullable<FullRecipeUpdateDTO["videos"]>
): Promise<void> {
  assertOwnRecipeMedia(recipeId, { gallery: galleryMedia([], videos) });
  const existing = await tx
    .select({ id: recipeVideos.id })
    .from(recipeVideos)
    .where(eq(recipeVideos.recipeId, recipeId));
  const existingById = new Map(existing.map((row: { id: string }) => [row.id, row]));
  const retainedIds = new Set<string>();

  for (const [index, video] of videos.entries()) {
    const values = {
      video: video.video,
      thumbnail: video.thumbnail ?? null,
      duration: video.duration != null ? String(video.duration) : null,
      order: String(video.order ?? index),
    };

    if (video.id && existingById.has(video.id)) {
      retainedIds.add(video.id);
      await tx
        .update(recipeVideos)
        .set({ ...values, version: sql`${recipeVideos.version} + 1` })
        .where(eq(recipeVideos.id, video.id));
      continue;
    }

    await tx.insert(recipeVideos).values({ recipeId, ...values });
  }

  const idsToDelete = existing
    .map((row: { id: string }) => row.id)
    .filter((id: string) => !retainedIds.has(id));

  if (idsToDelete.length > 0) {
    await tx.delete(recipeVideos).where(inArray(recipeVideos.id, idsToDelete));
  }
}

/** An editor's save named an entry its recipe's lists no longer have: they changed under it. */
class ListsChangedError extends Error {}

export async function updateRecipeWithRefs(
  recipeId: string,
  userId: string,
  input: WithIngredientResolutions<FullRecipeUpdateDTO>,
  version?: number,
  entryOptions: EntryWriteOptions = {}
): Promise<MutationOutcome<number | null>> {
  const resolutions = input.ingredientResolutions;
  const parsed = FullRecipeUpdateSchema.safeParse(input);

  if (!parsed.success) {
    throw new Error("Invalid FullRecipeUpdateDTO");
  }

  const payload = parsed.data;
  // An editor attaches only what its lists hold, so an entry gone means it saved from an old list.
  const attached = (missing: number) => {
    if (missing > 0 && entryOptions.createEntries === false) throw new ListsChangedError();
  };

  const written = db.transaction(async (tx): Promise<MutationOutcome<number | null>> => {
    // The household first, as a leave or join locks it before the recipe row.
    await lockRecipeHouseholdsTx(tx, { recipeIds: [recipeId] });
    // Update recipe base fields
    const updateData: any = {};

    if (payload.name !== undefined) updateData.name = stripHtmlTags(payload.name);
    if (payload.description !== undefined)
      updateData.description = payload.description ? stripHtmlTags(payload.description) : null;
    if (payload.notes !== undefined) updateData.notes = payload.notes;
    if (payload.url !== undefined) updateData.url = payload.url;
    if (payload.dishColor !== undefined) updateData.dishColor = payload.dishColor;
    if (payload.servings !== undefined) updateData.servings = payload.servings;
    if (payload.prepMinutes !== undefined) updateData.prepMinutes = payload.prepMinutes;
    if (payload.cookMinutes !== undefined) updateData.cookMinutes = payload.cookMinutes;
    if (payload.totalMinutes !== undefined) updateData.totalMinutes = payload.totalMinutes;
    if (payload.systemUsed !== undefined) updateData.systemUsed = payload.systemUsed;
    if (payload.calories !== undefined) updateData.calories = payload.calories;
    if (payload.fat !== undefined) updateData.fat = payload.fat;
    if (payload.carbs !== undefined) updateData.carbs = payload.carbs;
    if (payload.protein !== undefined) updateData.protein = payload.protein;
    if (payload.nutritionExtras !== undefined) updateData.nutritionExtras = payload.nutritionExtras;
    if (payload.originCountry !== undefined)
      updateData.originCountry = normalizeOriginCountry(payload.originCountry);
    if (payload.originCountryName !== undefined || payload.originCountry !== undefined)
      // The written name accompanies the code: clearing or changing the code
      // without a fresh name clears the stale name with it.
      updateData.originCountryName =
        normalizeOriginCountry(payload.originCountry) && payload.originCountryName
          ? stripHtmlTags(payload.originCountryName)
          : null;
    if (payload.originRegion !== undefined)
      updateData.originRegion = payload.originRegion ? stripHtmlTags(payload.originRegion) : null;
    if (payload.provenanceNote !== undefined)
      updateData.provenanceNote = payload.provenanceNote
        ? stripHtmlTags(payload.provenanceNote)
        : null;

    updateData.updatedAt = new Date();

    const whereConditions = [eq(recipes.id, recipeId)];

    if (version) {
      whereConditions.push(eq(recipes.version, version));
    }

    const [updatedRecipeRow] = await tx
      .update(recipes)
      .set({ ...updateData, version: sql`${recipes.version} + 1` })
      .where(and(...whereConditions))
      .returning({ id: recipes.id, version: recipes.version });

    if (!updatedRecipeRow && version) {
      return staleOutcome();
    }

    await lockRecipeEntryFoldsTx(tx, payload, entryOptions);
    // Replace Cuisines if provided. An empty array is an editor clearing them,
    // which is deliberately distinct from an enrichment run writing nothing.
    if (payload.cuisines !== undefined) {
      attached(await replaceRecipeEntryIdsTx(tx, "cuisine", recipeId, payload.cuisines));
    }

    // Replace Categories if provided: an empty list clears them, as it does Tags and Cuisines.
    if (payload.categories !== undefined) {
      attached(
        await attachCategoriesToRecipeByInputTx(tx, recipeId, payload.categories, entryOptions)
      );
    }

    // Replace tags if provided
    if (payload.tags !== undefined) {
      attached(
        await replaceRecipeEntriesByNameTx(
          tx,
          "tag",
          recipeId,
          payload.tags.map((t) => t.name),
          entryOptions
        )
      );
    }

    // Replace ingredients if provided
    if (payload.recipeIngredients !== undefined) {
      // Determine which system is being updated
      let systemToUpdate = payload.systemUsed;

      // If systemUsed is not provided at top level, infer it from the ingredients themselves
      if (!systemToUpdate && payload.recipeIngredients.length > 0) {
        const inferredSystems = new Set(
          payload.recipeIngredients.map((ri) => ri.systemUsed).filter(Boolean)
        );

        // If all ingredients use the same system, use that
        if (inferredSystems.size === 1) {
          systemToUpdate = Array.from(inferredSystems)[0];
        }
      }

      // Only delete ingredients for the system being updated (preserve other systems)
      if (systemToUpdate) {
        await syncRecipeIngredientsTx(
          tx,
          recipeId,
          systemToUpdate,
          payload.recipeIngredients.map((ri) => ({
            ...ri,
            recipeId,
            ingredientId: ri.ingredientId ?? null,
            amount: ri.amount ?? null,
            order: ri.order ?? 0,
          })),
          resolutions
        );
      } else {
        // If we still can't determine the system, this is an error
        throw new Error("Cannot determine which measurement system to update.");
      }
    }

    // Replace steps if provided
    if (payload.steps !== undefined) {
      // Determine which system is being updated
      let systemToUpdate = payload.systemUsed;

      // If systemUsed is not provided at top level, infer it from the steps themselves
      if (!systemToUpdate && payload.steps.length > 0) {
        const inferredSystems = new Set(payload.steps.map((s) => s.systemUsed).filter(Boolean));

        // If all steps use the same system, use that
        if (inferredSystems.size === 1) {
          systemToUpdate = Array.from(inferredSystems)[0];
        }
      }

      // Only delete steps for the system being updated (preserve other systems)
      if (systemToUpdate) {
        await syncRecipeStepsTx(tx, recipeId, systemToUpdate, payload.steps);
      } else {
        // If we still can't determine the system, this is an error
        throw new Error("Cannot determine which measurement system to update.");
      }
    }

    // Replace images if provided
    if (payload.images !== undefined) {
      await syncRecipeImagesTx(tx, recipeId, payload.images);
    }

    // Replace videos if provided
    if (payload.videos !== undefined) {
      await syncRecipeVideosTx(tx, recipeId, payload.videos);
    }

    // The version this write stored, so a client can send its next edit on top of it.
    return appliedOutcome(updatedRecipeRow?.version ?? null);
  });

  return written.catch((error: unknown) => {
    if (error instanceof ListsChangedError) return staleOutcome<number | null>();
    throw error;
  });
}

export interface RandomRecipeCandidate {
  id: string;
  name: string;
  image: string | null;
  categories: RecipeCategory[];
  servings: number | null;
  householdFavoriteCount: number;
  householdAverageRating: number | null;
}

export async function getRandomRecipeCandidates(
  ctx: RecipeListContext,
  category?: RecipeCategory
): Promise<RandomRecipeCandidate[]> {
  const whereConditions: any[] = [];

  // A plan picks from what the household may use, never what it only sees through a share.
  const policyCondition = await buildPolicyCondition(ctx, recipes.householdId, "use");

  if (policyCondition) {
    whereConditions.push(policyCondition);
  }

  if (category) {
    whereConditions.push(recipeCarriesFoldsSql("category", [category]));
  }

  const whereClause = whereConditions.length ? and(...whereConditions) : undefined;

  const members = householdMemberIdsSql(ctx.householdId);

  const rows = await db
    .select({
      id: recipes.id,
      name: recipes.name,
      image: PRIMARY_IMAGE_SQL,
      categories: RECIPE_CATEGORY_NAMES_SQL,
      servings: recipes.servings,
    })
    .from(recipes)
    .where(whereClause);

  if (rows.length === 0) return [];

  const recipeIds = rows.map((r) => r.id);

  const { recipeFavorites } = await import("../schema/recipe-favorites");

  const [favoriteCounts, ratingAverages] = await Promise.all([
    db
      .select({
        recipeId: recipeFavorites.recipeId,
        count: sql<number>`count(*)::int`,
      })
      .from(recipeFavorites)
      .where(
        and(inArray(recipeFavorites.recipeId, recipeIds), inArray(recipeFavorites.userId, members))
      )
      .groupBy(recipeFavorites.recipeId),

    db
      .select({
        recipeId: recipeRatings.recipeId,
        avgRating: sql<number>`avg(${recipeRatings.rating})::float`,
      })
      .from(recipeRatings)
      .where(
        and(inArray(recipeRatings.recipeId, recipeIds), inArray(recipeRatings.userId, members))
      )
      .groupBy(recipeRatings.recipeId),
  ]);

  const favoriteMap = new Map(favoriteCounts.map((f) => [f.recipeId, f.count]));
  const ratingMap = new Map(ratingAverages.map((r) => [r.recipeId, r.avgRating]));

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    image: r.image,
    categories: r.categories ?? [],
    servings: r.servings,
    householdFavoriteCount: favoriteMap.get(r.id) ?? 0,
    householdAverageRating: ratingMap.get(r.id) ?? null,
  }));
}

/** The recipes an editor may link to by name: only those the reader may use. */
export async function searchRecipesByName(
  ctx: RecipeListContext,
  query: string,
  limit: number = 10
): Promise<{ id: string; name: string; image: string | null }[]> {
  const rows = await db
    .select({ id: recipes.id, name: recipes.name, image: PRIMARY_IMAGE_SQL })
    .from(recipes)
    .where(
      and(
        await buildPolicyCondition(ctx, recipes.householdId, "use"),
        ilike(recipes.name, `%${query}%`)
      )
    )
    .orderBy(asc(recipes.name))
    .limit(limit);

  return rows.map((r) => ({ id: r.id, name: r.name, image: r.image }));
}

// --- Recipe Images Management ---

export interface RecipeImageInput {
  image: string;
  order: number;
}

/**
 * Add images to a recipe
 */
export async function addRecipeImages(
  recipeId: string,
  images: RecipeImageInput[]
): Promise<{ id: string; image: string; order: number; version: number }[]> {
  assertOwnRecipeMedia(recipeId, { gallery: galleryMedia(images) });
  if (!images.length) return [];

  const inserted = await db
    .insert(recipeImages)
    .values(
      images.map((img) => ({
        recipeId,
        image: img.image,
        order: String(img.order),
      }))
    )
    .returning({
      id: recipeImages.id,
      image: recipeImages.image,
      order: recipeImages.order,
      version: recipeImages.version,
    });

  return inserted.map((row) => ({
    id: row.id,
    image: row.image,
    order: Number(row.order) || 0,
    version: row.version,
  }));
}

/**
 * Delete a recipe image by ID
 */
export async function deleteRecipeImageById(
  imageId: string,
  version?: number
): Promise<MutationOutcome<void>> {
  const whereConditions = [eq(recipeImages.id, imageId)];

  if (version) {
    whereConditions.push(eq(recipeImages.version, version));
  }

  const deleted = await db
    .delete(recipeImages)
    .where(and(...whereConditions))
    .returning({ id: recipeImages.id });

  if (deleted.length === 0 && version) {
    return staleOutcome();
  }

  return appliedOutcome(undefined);
}

/**
 * Get all images for a recipe
 */
export async function getRecipeImages(
  recipeId: string
): Promise<{ id: string; image: string; order: number; version: number }[]> {
  const rows = await db
    .select({
      id: recipeImages.id,
      image: recipeImages.image,
      order: recipeImages.order,
      version: recipeImages.version,
    })
    .from(recipeImages)
    .where(eq(recipeImages.recipeId, recipeId))
    .orderBy(asc(recipeImages.order));

  return rows.map((row) => ({
    id: row.id,
    image: row.image,
    order: Number(row.order) || 0,
    version: row.version,
  }));
}

/**
 * Update order of recipe images
 */
export async function updateRecipeImageOrder(imageId: string, newOrder: number): Promise<void> {
  await db
    .update(recipeImages)
    .set({ order: String(newOrder), version: sql`${recipeImages.version} + 1` })
    .where(eq(recipeImages.id, imageId));
}

/**
 * Get recipe image by ID (for permission checking)
 */
export async function getRecipeImageById(
  imageId: string
): Promise<{ id: string; recipeId: string; image: string } | null> {
  const [row] = await db
    .select({ id: recipeImages.id, recipeId: recipeImages.recipeId, image: recipeImages.image })
    .from(recipeImages)
    .where(eq(recipeImages.id, imageId))
    .limit(1);

  return row ?? null;
}

/**
 * Replace all images for a recipe (used during update)
 */
export async function replaceRecipeImages(
  recipeId: string,
  images: RecipeImageInput[]
): Promise<{ id: string; image: string; order: number; version: number }[]> {
  assertOwnRecipeMedia(recipeId, { gallery: galleryMedia(images) });

  return db.transaction(async (tx) => {
    // Delete existing images
    await tx.delete(recipeImages).where(eq(recipeImages.recipeId, recipeId));

    if (!images.length) return [];

    // Insert new images
    const inserted = await tx
      .insert(recipeImages)
      .values(
        images.map((img) => ({
          recipeId,
          image: img.image,
          order: String(img.order),
        }))
      )
      .returning({
        id: recipeImages.id,
        image: recipeImages.image,
        order: recipeImages.order,
        version: recipeImages.version,
      });

    return inserted.map((row) => ({
      id: row.id,
      image: row.image,
      order: Number(row.order) || 0,
      version: row.version,
    }));
  });
}

/**
 * Count images for a recipe
 */
export async function countRecipeImages(recipeId: string): Promise<number> {
  const [result] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(recipeImages)
    .where(eq(recipeImages.recipeId, recipeId));

  return Number(result?.count ?? 0);
}

// --- Recipe Videos Management ---

export interface RecipeVideoInput {
  video: string;
  thumbnail?: string | null;
  duration?: number | null;
  order: number;
}

/**
 * Count videos for a recipe
 */
export async function countRecipeVideos(recipeId: string): Promise<number> {
  const [result] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(recipeVideos)
    .where(eq(recipeVideos.recipeId, recipeId));

  return Number(result?.count ?? 0);
}

/**
 * Add videos to a recipe
 */
export async function addRecipeVideos(
  recipeId: string,
  videos: RecipeVideoInput[]
): Promise<
  {
    id: string;
    video: string;
    thumbnail: string | null;
    duration: number | null;
    order: number;
    version: number;
  }[]
> {
  assertOwnRecipeMedia(recipeId, { gallery: galleryMedia([], videos) });
  if (!videos.length) return [];

  const inserted = await db
    .insert(recipeVideos)
    .values(
      videos.map((v) => ({
        recipeId,
        video: v.video,
        thumbnail: v.thumbnail ?? null,
        duration: v.duration != null ? String(v.duration) : null,
        order: String(v.order),
      }))
    )
    .returning({
      id: recipeVideos.id,
      video: recipeVideos.video,
      thumbnail: recipeVideos.thumbnail,
      duration: recipeVideos.duration,
      order: recipeVideos.order,
      version: recipeVideos.version,
    });

  return inserted.map((row) => ({
    id: row.id,
    video: row.video,
    thumbnail: row.thumbnail,
    duration: row.duration != null ? Number(row.duration) : null,
    order: Number(row.order) || 0,
    version: row.version,
  }));
}

/**
 * Delete a recipe video by ID
 */
export async function deleteRecipeVideoById(
  videoId: string,
  version?: number
): Promise<MutationOutcome<void>> {
  const whereConditions = [eq(recipeVideos.id, videoId)];

  if (version) {
    whereConditions.push(eq(recipeVideos.version, version));
  }

  const deleted = await db
    .delete(recipeVideos)
    .where(and(...whereConditions))
    .returning({ id: recipeVideos.id });

  if (deleted.length === 0 && version) {
    return staleOutcome();
  }

  return appliedOutcome(undefined);
}

/**
 * Get all videos for a recipe
 */
export async function getRecipeVideos(recipeId: string): Promise<
  {
    id: string;
    video: string;
    thumbnail: string | null;
    duration: number | null;
    order: number;
    version: number;
  }[]
> {
  const rows = await db
    .select({
      id: recipeVideos.id,
      video: recipeVideos.video,
      thumbnail: recipeVideos.thumbnail,
      duration: recipeVideos.duration,
      order: recipeVideos.order,
      version: recipeVideos.version,
    })
    .from(recipeVideos)
    .where(eq(recipeVideos.recipeId, recipeId))
    .orderBy(asc(recipeVideos.order));

  return rows.map((row) => ({
    id: row.id,
    video: row.video,
    thumbnail: row.thumbnail,
    duration: row.duration != null ? Number(row.duration) : null,
    order: Number(row.order) || 0,
    version: row.version,
  }));
}

/**
 * Update order of recipe video
 */
export async function updateRecipeVideoOrder(videoId: string, newOrder: number): Promise<void> {
  await db
    .update(recipeVideos)
    .set({ order: String(newOrder), version: sql`${recipeVideos.version} + 1` })
    .where(eq(recipeVideos.id, videoId));
}

/**
 * Get recipe video by ID (for permission checking)
 */
export async function getRecipeVideoById(
  videoId: string
): Promise<{ id: string; recipeId: string; video: string } | null> {
  const [row] = await db
    .select({ id: recipeVideos.id, recipeId: recipeVideos.recipeId, video: recipeVideos.video })
    .from(recipeVideos)
    .where(eq(recipeVideos.id, videoId))
    .limit(1);

  return row ?? null;
}

/**
 * Replace all videos for a recipe (used during update)
 */
export async function replaceRecipeVideos(
  recipeId: string,
  videos: RecipeVideoInput[]
): Promise<
  {
    id: string;
    video: string;
    thumbnail: string | null;
    duration: number | null;
    order: number;
    version: number;
  }[]
> {
  assertOwnRecipeMedia(recipeId, { gallery: galleryMedia([], videos) });

  return db.transaction(async (tx) => {
    // Delete existing videos
    await tx.delete(recipeVideos).where(eq(recipeVideos.recipeId, recipeId));

    if (!videos.length) return [];

    // Insert new videos
    const inserted = await tx
      .insert(recipeVideos)
      .values(
        videos.map((v) => ({
          recipeId,
          video: v.video,
          thumbnail: v.thumbnail ?? null,
          duration: v.duration != null ? String(v.duration) : null,
          order: String(v.order),
        }))
      )
      .returning({
        id: recipeVideos.id,
        video: recipeVideos.video,
        thumbnail: recipeVideos.thumbnail,
        duration: recipeVideos.duration,
        order: recipeVideos.order,
        version: recipeVideos.version,
      });

    return inserted.map((row) => ({
      id: row.id,
      video: row.video,
      thumbnail: row.thumbnail,
      duration: row.duration != null ? Number(row.duration) : null,
      order: Number(row.order) || 0,
      version: row.version,
    }));
  });
}

/** Whether a gallery image or video row (its file or thumbnail) still names this media URL. */
export async function isRecipeMediaReferenced(url: string): Promise<boolean> {
  const [image] = await db
    .select({ id: recipeImages.id })
    .from(recipeImages)
    .where(eq(recipeImages.image, url))
    .limit(1);

  if (image) return true;

  const [video] = await db
    .select({ id: recipeVideos.id })
    .from(recipeVideos)
    .where(or(eq(recipeVideos.video, url), eq(recipeVideos.thumbnail, url)))
    .limit(1);

  return video !== undefined;
}

/**
 * List all media references stored in the database (gallery images and
 * videos), with every recipe id. Used by startup media cleanup to detect
 * orphaned files on disk.
 */
export async function listAllRecipeMediaReferences(): Promise<{
  recipeIds: string[];
  galleryImageUrls: string[];
  videoUrls: string[];
}> {
  const [allRecipes, galleryImages, videos] = await Promise.all([
    db.select({ id: recipes.id }).from(recipes),
    db.select({ image: recipeImages.image }).from(recipeImages),
    db.select({ video: recipeVideos.video }).from(recipeVideos),
  ]);

  return {
    recipeIds: allRecipes.map((row) => row.id),
    galleryImageUrls: galleryImages.map((row) => row.image),
    videoUrls: videos.map((row) => row.video),
  };
}

/** The Dish Colour (ADR-0023) a recipe leads with; null for none. */
export async function updateRecipeDishColor(
  recipeId: string,
  dishColor: string | null
): Promise<void> {
  await db.update(recipes).set({ dishColor }).where(eq(recipes.id, recipeId));
}

/**
 * The media a recipe's Dish Colour is derived from, for recomputing after a
 * direct gallery mutation. Null when the recipe does not exist.
 */
export async function getRecipeMediaForDishColor(recipeId: string): Promise<{
  galleryImages: { image: string; order: number | null }[];
} | null> {
  const [recipe] = await db
    .select({ id: recipes.id })
    .from(recipes)
    .where(eq(recipes.id, recipeId))
    .limit(1);

  if (!recipe) return null;

  const galleryImages = await getRecipeImages(recipeId);

  return {
    galleryImages: galleryImages.map((galleryImage) => ({
      image: galleryImage.image,
      order: galleryImage.order,
    })),
  };
}
