import { z } from "zod";

import { measurementSystems } from "./recipe";
import { StepIngredientOutputSchema } from "./step-ingredients";

export const shareLinkExpiryPolicies = ["1day", "1week", "1month", "1year", "forever"] as const;
export const shareLinkStatuses = ["active", "expired", "revoked"] as const;
export const shareLinkLifecycleEventTypes = [
  "created",
  "updated",
  "revoked",
  "reactivated",
  "deleted",
] as const;

export const ShareLinkSelectSchema = z.object({
  id: z.uuid(),
  userId: z.string(),
  recipeId: z.uuid(),
  tokenHash: z.string(),
  tokenEnc: z.string().nullable(),
  expiresAt: z.date().nullable(),
  revokedAt: z.date().nullable(),
  lastAccessedAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  version: z.number().int().positive(),
});
export const ShareLinkExpiryPolicySchema = z.enum(shareLinkExpiryPolicies);
export const ShareLinkStatusSchema = z.enum(shareLinkStatuses);
export const ShareLinkLifecycleEventTypeSchema = z.enum(shareLinkLifecycleEventTypes);

const ShareLinkManagementBaseSchema = ShareLinkSelectSchema.omit({
  tokenHash: true,
  tokenEnc: true,
});

export const ShareLinkSummarySchema = ShareLinkManagementBaseSchema.extend({
  status: ShareLinkStatusSchema,
  hasLink: z.boolean(),
});

export const ShareLinkInventorySchema = ShareLinkSummarySchema.extend({
  recipeName: z.string(),
});

export const AdminShareLinkInventorySchema = ShareLinkInventorySchema.extend({
  ownerId: z.string(),
  ownerName: z.string().nullable(),
  /** False while the maker may not view the recipe: the link is inactive until they may again. */
  makerMayView: z.boolean(),
});

export const CreateShareLinkInputSchema = z.object({
  recipeId: z.uuid(),
  expiresIn: ShareLinkExpiryPolicySchema.default("forever"),
});

export const ListShareLinksInputSchema = z.object({
  recipeId: z.uuid(),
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

export const ResolveSharedRecipeInputSchema = z.object({
  token: z.string().trim().min(1),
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
  recipeId: z.uuid(),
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
