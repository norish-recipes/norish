import { z } from "zod";

import { expiryPolicies } from "../../lib/expiry-policies";
import { DateStringSchema } from "../../lib/validation/schemas";
import { PlanPlaceSchema } from "./planned-items";
import { measurementSystems } from "./recipe";
import { StepIngredientOutputSchema } from "./step-ingredients";

export const shareLinkStatuses = ["active", "expired", "revoked"] as const;
export const shareLinkLifecycleEventTypes = [
  "created",
  "updated",
  "revoked",
  "reactivated",
  "deleted",
] as const;

export const shareLinkKinds = ["recipe", "cookbook", "plannedRecipe"] as const;

/** What a Share Link names: exactly one thing, of one kind. */
export const ShareLinkTargetSchema = z.object({
  kind: z.enum(shareLinkKinds),
  id: z.uuid(),
});

export const ShareLinkSelectSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  recipeId: z.uuid().nullable(),
  cookbookId: z.uuid().nullable(),
  plannedItemId: z.uuid().nullable(),
  tokenHash: z.string(),
  tokenEnc: z.string().nullable(),
  expiresAt: z.date().nullable(),
  revokedAt: z.date().nullable(),
  lastAccessedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  version: z.number().int().positive(),
});
export const ShareLinkExpiryPolicySchema = z.enum(expiryPolicies);
export const ShareLinkStatusSchema = z.enum(shareLinkStatuses);
export const ShareLinkLifecycleEventTypeSchema = z.enum(shareLinkLifecycleEventTypes);

const ShareLinkManagementBaseSchema = ShareLinkSelectSchema.omit({
  recipeId: true,
  cookbookId: true,
  plannedItemId: true,
  tokenHash: true,
  tokenEnc: true,
});

export const ShareLinkSummarySchema = ShareLinkManagementBaseSchema.extend({
  target: ShareLinkTargetSchema,
  status: ShareLinkStatusSchema,
  hasLink: z.boolean(),
});

export const ShareLinkInventorySchema = ShareLinkSummarySchema.extend({
  /** The recipe's name (a planned recipe's too) or the cookbook's title. */
  name: z.string(),
  /** Its picture: the recipe's first photo, or the cookbook's own cover. */
  image: z.string().nullable(),
});

export const AdminShareLinkInventorySchema = ShareLinkInventorySchema.omit({ image: true }).extend({
  ownerId: z.string(),
  ownerName: z.string().nullable(),
  /** False while the maker may not view what it names: the link is inactive until they may again. */
  makerMayView: z.boolean(),
});

export const CreateShareLinkInputSchema = z.object({
  target: ShareLinkTargetSchema,
  expiresIn: ShareLinkExpiryPolicySchema.default("1day"),
});

export const ListShareLinksInputSchema = z.object({
  target: ShareLinkTargetSchema,
});

export const GetShareLinkInputSchema = z.object({
  id: z.uuid(),
});

export const UpdateShareLinkInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  expiresIn: ShareLinkExpiryPolicySchema,
});

export const RevokeShareLinkInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});

export const ReactivateShareLinkInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});

export const DeleteShareLinkInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});

export const ResolveShareLinkInputSchema = z.object({
  token: z.string().trim().min(1),
});

/** A shared page: the link's own target, or with `recipeId` a recipe of the cookbook it names. */
export const ResolveSharedViewInputSchema = ResolveShareLinkInputSchema.extend({
  recipeId: z.uuid().optional(),
});

/** A save from a shared page; `recipeOnly` saves a planned recipe's recipe without planning it. */
export const SaveSharedCopyInputSchema = ResolveSharedViewInputSchema.extend({
  recipeOnly: z.boolean().optional(),
});

export const ShareLinkUrlSchema = z.object({
  url: z.string().startsWith("/share/").nullable(),
});

export const ShareLinkCreatedSchema = ShareLinkSummarySchema.extend({
  url: z.string().startsWith("/share/"),
});

export const ShareLinkMutationResultSchema = ShareLinkSummarySchema.extend({
  stale: z.boolean(),
});

export const ShareLinkDeleteResultSchema = z.object({
  success: z.literal(true),
  stale: z.boolean(),
});

export const ShareLinkLifecycleEventSchema = z.object({
  type: ShareLinkLifecycleEventTypeSchema,
  target: ShareLinkTargetSchema,
  shareId: z.uuid(),
  version: z.number().int().positive(),
});

export const PublicRecipeTagSchema = z.object({
  name: z.string(),
});

export const PublicRecipeAuthorSchema = z.object({
  name: z.string().nullable(),
  image: z.string().nullable(),
});

export const PublicRecipeIngredientSchema = z.object({
  ingredientName: z.string(),
  amount: z.number().nullable(),
  amountMax: z.number().nullable().optional(),
  unit: z.string().nullable(),
  systemUsed: z.enum(measurementSystems),
  order: z.coerce.number(),
  // The line's Ingredient Icon by address, resolved on the server, since the
  // public view exposes no ids to look one up by; null shows the placeholder.
  icon: z.string().nullable().default(null),
});

export const PublicRecipeImageSchema = z.object({
  image: z.string(),
  order: z.coerce.number().default(0),
});

export const PublicRecipeVideoSchema = z.object({
  video: z.string(),
  thumbnail: z.string().nullish(),
  duration: z.coerce.number().nullish(),
  order: z.coerce.number().default(0),
});

export const PublicRecipeStepSchema = z.object({
  step: z.string(),
  systemUsed: z.enum(measurementSystems),
  order: z.coerce.number(),
  images: z.array(PublicRecipeImageSchema).default([]),
  // Step Ingredients resolve by line order within the step's system, so the
  // public view carries them without exposing any ids.
  stepIngredients: z.array(StepIngredientOutputSchema).default([]),
});

export const PublicRecipeViewSchema = z.object({
  name: z.string(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  url: z.string().nullable(),
  siteIcon: z.string().nullable().default(null),
  dishColor: z.string().nullable().default(null),
  servings: z.number().int().positive(),
  prepMinutes: z.number().int().nullable(),
  cookMinutes: z.number().int().nullable(),
  totalMinutes: z.number().int().nullable(),
  systemUsed: z.enum(measurementSystems),
  calories: z.number().int().nullable(),
  fat: z.string().nullable(),
  carbs: z.string().nullable(),
  protein: z.string().nullable(),
  categories: z.array(z.string()).default([]),
  tags: z.array(PublicRecipeTagSchema).default([]),
  recipeIngredients: z.array(PublicRecipeIngredientSchema).default([]),
  steps: z.array(PublicRecipeStepSchema).default([]),
  author: PublicRecipeAuthorSchema.nullable(),
  images: z.array(PublicRecipeImageSchema).default([]),
  videos: z.array(PublicRecipeVideoSchema).default([]),
});

/** A recipe as a cookbook's Share Link lists it; `id` opens it under the same link. */
export const PublicCookbookRecipeSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  image: z.string().nullable(),
  totalMinutes: z.number().int().nullable(),
  servings: z.number().int().positive(),
});

export const PublicCookbookViewSchema = z.object({
  title: z.string(),
  image: z.string().nullable(),
  recipes: z.array(PublicCookbookRecipeSchema),
});

/** True when `id` is the original itself, which the reader may already use: it opens, never saves. */
const OriginalSchema = z.boolean().default(false);

/** A saved copy: the reader's household's recipe, cookbook, or plan entry and its day. */
export const SavedCopySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("recipe"), id: z.uuid(), original: OriginalSchema }),
  z.object({ kind: z.literal("cookbook"), id: z.uuid(), original: OriginalSchema }),
  z.object({ kind: z.literal("plannedRecipe"), id: z.uuid(), date: DateStringSchema }),
]);

/**
 * What a signed-in reader from another household can do with a page: save it (`saved` null) or
 * open the copy their household has. Null for anyone else: signed out, or the sharing household.
 */
export const SharedCopySchema = z.object({ saved: SavedCopySchema.nullable() }).nullable();

export const PublicSharedViewSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("recipe"), recipe: PublicRecipeViewSchema, copy: SharedCopySchema }),
  z.object({
    kind: z.literal("cookbook"),
    cookbook: PublicCookbookViewSchema,
    copy: SharedCopySchema,
  }),
  /** A planned recipe: where the plan holds it now, and the recipe; `recipeCopy` saves the recipe
   * alone, `copy` plans it. */
  z.object({
    kind: z.literal("plannedRecipe"),
    place: PlanPlaceSchema,
    recipe: PublicRecipeViewSchema,
    /** The meal's servings: its own, else the recipe's. */
    servings: z.number().int().positive(),
    copy: SharedCopySchema,
    recipeCopy: SharedCopySchema,
  }),
]);
