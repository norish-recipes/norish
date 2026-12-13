import z from "zod";

import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

import { clientMintedId } from "./common";
import { RecipeDashboardSchema, RecipeListInputSchema, SUGGEST_TEXT_MAX } from "./recipe";

/** The Cookbook title. Trimmed, because a title made of spaces is not a title. */
export const CookbookTitleSchema = z.string().trim().min(1).max(120);

/** How many Ingredients one Library search can be narrowed to. */
export const MAX_FILTER_INGREDIENTS = 20;

/** How many households the Library's From filter can name at once. */
export const MAX_FILTER_HOUSEHOLDS = 50;

/** How many member titles a cookbook's derived description names. */
export const COOKBOOK_DESCRIPTION_TITLE_LIMIT = 6;

/**
 * A cookbook as every list and card reads it.
 *
 * Everything below `version` is viewer-scoped: it answers the same view
 * policy the recipe list applies, so two readers can honestly see different
 * counts for the same cookbook and what a card says always agrees with what
 * is on screen (ADR-0027).
 *
 * A cookbook stores its title and, optionally, an image of its own. The
 * description and the metadata a card shows are derived from its members at
 * read time, so they can never go stale and there is nothing to maintain.
 */
export const CookbookSummarySchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  /** The Owner's household, which the Permission Policy decides by. */
  householdId: z.string(),
  title: z.string(),
  createdAt: z.date(),
  updatedAt: z.date(),
  version: z.number().int(),
  /** An uploaded cover, shown instead of the member mosaic when set. */
  image: z.string().nullable().default(null),
  memberCount: z.number().int().nonnegative(),
  /** Member images for the derived cover mosaic, resolved gallery-first. */
  coverImages: z.array(z.string()),
  /** The first few members' names — the cookbook's derived description. */
  memberTitles: z.array(z.string()).default([]),
  /**
   * Distinct member tag names, for the reader to find their allergens in.
   *
   * Whether a tag is an allergen is the reader's own answer — it comes from
   * their household's allergy list, or their own, and both live on the client
   * — so the server cannot send "the allergens" and sends every member tag
   * instead. Deliberately uncapped: any cap drops whichever tags it orders
   * last, and a card that silently omits an allergen is worse than a larger
   * row. The set is bounded by the members' own tag lists.
   */
  memberTags: z.array(z.string()).default([]),
  /** Every member's cooking time added up, or null when none states one. */
  totalMinutes: z.number().int().nonnegative().nullable().default(null),
  /**
   * The smallest number of people any member serves: cook the whole cookbook
   * and this is how many it feeds without scaling something up.
   */
  minServings: z.number().int().positive().nullable().default(null),
});

/** A cookbook as stored, nothing read for a reader: what a cookbook event carries, the same for
 * every household that hears it. */
export const CookbookRowSchema = CookbookSummarySchema.pick({
  id: true,
  userId: true,
  householdId: true,
  title: true,
  createdAt: true,
  updatedAt: true,
  version: true,
  image: true,
});

export const CookbookCreateInputSchema = z.object({
  // Client-minted so that filing queued behind an Offline create still points
  // at the right cookbook once replayed (ADR-0003).
  id: clientMintedId,
  title: CookbookTitleSchema,
  /** Filed in the same step; view rights on each suffice (ADR-0027), gone or unseen ones are left out. */
  recipeIds: z.array(z.uuid()).default([]),
});

export const CookbookMembershipInputSchema = z.object({
  cookbookId: z.uuid(),
  recipeIds: z.array(z.uuid()).min(1),
  /** Where the toggle has been left: in the cookbook, or out of it. */
  isMember: z.boolean(),
});

export const CookbookForRecipeInputSchema = z.object({
  recipeId: z.uuid(),
});

const PantryOnlySchema = z
  .boolean()
  .default(false)
  .describe("Recipes with ingredients at home, ordered by expiry score and then share.");

/**
 * A cookbook's members, read through the recipe list's own input so the page
 * honours the reader's sort, search and filters without inventing anything.
 */
export const CookbookRecipesInputSchema = RecipeListInputSchema.extend({
  cookbookId: z.uuid(),
  favoritesOnly: z
    .boolean()
    .default(false)
    .describe("Restrict to the caller's favourites, as the Library's own list does."),
  pantryOnly: PantryOnlySchema,
  today: DateStringSchema.optional(),
});

export const CookbookUpdateInputSchema = z
  .object({
    id: z.uuid(),
    version: z.number().int().positive(),
    title: CookbookTitleSchema,
    /** A URL from `uploadImage` to set, null to go back to the mosaic, absent to keep. */
    image: z.string().nullable().optional(),
  })
  // Only a file uploaded for this cookbook: anything else would have every
  // reader's browser fetch whatever URL the writer chose.
  .refine(
    ({ id, image }) => !image || new RegExp(`^/cookbooks/${id}/[\\w-]+\\.\\w+$`).test(image),
    { path: ["image"], message: "Not an image uploaded for this cookbook" }
  );

export const CookbookDeleteInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});

export const CookbookGetInputSchema = z.object({
  id: z.uuid(),
});

/**
 * Which recipes a cookbook holds, as ids alone.
 *
 * Bulk-adding needs to know what is already in there, and the paged member
 * list cannot answer that — a page of it is a page, and the answer has to
 * cover the whole cookbook. Ids are what that question actually needs.
 */
export const CookbookMemberIdsInputSchema = z.object({
  cookbookId: z.uuid(),
});

export const CookbookListInputSchema = z.object({
  cursor: z
    .number()
    .int()
    .nonnegative()
    .default(0)
    .describe("Zero-based pagination offset. Defaults to 0."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(200)
    .default(50)
    .describe("Maximum number of cookbooks to return. Defaults to 50."),
  search: z.string().optional().describe("Optional title search term."),
  sortMode: z
    .enum(["titleAsc", "titleDesc", "dateAsc", "dateDesc", "none"])
    .default("dateDesc")
    .describe("Ordering. Defaults to newest first."),
});

export const CookbookListResultSchema = z.object({
  cookbooks: z.array(CookbookSummarySchema),
  total: z.number().int().nonnegative(),
  nextCursor: z.number().int().nonnegative().nullable(),
});

/** Why a recipe matched a search: its strongest field in scope and what was found there. */
export const LibraryMatchSchema = z.discriminatedUnion("field", [
  z.object({ field: z.literal("title") }),
  z.object({ field: z.literal("tags"), tag: z.string() }),
  z.object({
    field: z.literal("ingredients"),
    amount: z.number().nullable(),
    amountMax: z.number().nullable().optional(),
    unit: z.string().nullable(),
    name: z.string(),
  }),
  z.object({ field: z.literal("description"), snippet: z.string() }),
  /** `number` is the step's place among the recipe's numbered steps; a matching heading has none. */
  z.object({
    field: z.literal("steps"),
    snippet: z.string(),
    number: z.number().int().positive().optional(),
  }),
]);

/**
 * One Library row: a recipe or a cookbook, discriminated by kind.
 *
 * The Library is one list rather than two bands (ADR-0026), so its rows are a
 * discriminated union and every reader of them has to say which kind it is
 * drawing.
 */
export const LibraryItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("recipe"),
    recipe: RecipeDashboardSchema,
    /** Why the recipe matched the search text; only when the query asked for it. */
    match: LibraryMatchSchema.optional(),
  }),
  z.object({ kind: z.literal("cookbook"), cookbook: CookbookSummarySchema }),
]);

export const LibraryListInputSchema = RecipeListInputSchema.extend({
  /**
   * Which kind of thing to return. A parameter of the query rather than a
   * slice of an already-fetched page, so paging stays correct.
   */
  type: z
    .enum(["all", "recipes", "cookbooks"])
    .default("all")
    .describe("Which kind of Library row to return. Defaults to both."),
  favoritesOnly: z
    .boolean()
    .default(false)
    .describe("Restrict to the caller's favourites. Recipes only."),
  pantryOnly: PantryOnlySchema,
  today: DateStringSchema.optional(),
  ingredientIds: z
    .array(z.uuid())
    .max(MAX_FILTER_INGREDIENTS)
    .optional()
    .describe("Keep recipes with a line naming each Ingredient, or a kind of it. Recipes only."),
  from: z
    .array(z.uuid())
    .max(MAX_FILTER_HOUSEHOLDS)
    .optional()
    .describe(
      "Keep what these households own: the caller's own, or one with a live recipe share to it."
    ),
  sortBeatsRank: z
    .boolean()
    .default(false)
    .describe("Let an explicit sort order a search instead of relevance."),
  withMatch: z
    .boolean()
    .default(false)
    .describe("Say, for each recipe a search returns, which field matched and where."),
});

export const LibraryListResultSchema = z.object({
  items: z.array(LibraryItemSchema),
  /** Counts both kinds. Nothing may read this as a recipe count. */
  total: z.number().int().nonnegative(),
  nextCursor: z.number().int().nonnegative().nullable(),
});

export const LibrarySuggestionsInputSchema = z.object({
  text: z.string().max(SUGGEST_TEXT_MAX).describe("What the reader has typed."),
  exceptIngredientIds: z
    .array(z.uuid())
    .max(MAX_FILTER_INGREDIENTS)
    .default([])
    .describe("Ingredients already applied, left out before the cap."),
  exceptTags: z
    .array(z.string().max(SUGGEST_TEXT_MAX))
    .max(MAX_FILTER_INGREDIENTS)
    .default([])
    .describe("Tags already applied, in any case, left out before the cap."),
});

/** What the typed text can narrow a search to, each kind capped and most used first. */
export const LibrarySuggestionsSchema = z.object({
  ingredients: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      /** The best spelling per catalogue language, for the name in the reader's locale. */
      localeNames: z.record(z.string(), z.string()),
    })
  ),
  tags: z.array(z.string()),
  categories: z.array(z.string()),
});

/** What Search offers with no text: a few Categories with a photo, and the most-used Tags. */
export const LibraryDiscoverSchema = z.object({
  categories: z.array(
    z.object({
      name: z.string(),
      /** The primary image of the newest visible recipe in it that has one. */
      image: z.string().nullable(),
    })
  ),
  tags: z.array(z.string()),
});
