import type { z } from "zod";

import type {
  AdminShareLinkInventorySchema,
  CreateShareLinkInputSchema,
  PublicRecipeViewSchema,
  ReactivateShareLinkInputSchema,
  ShareLinkCreatedSchema,
  ShareLinkDeleteResultSchema,
  ShareLinkInventorySchema,
  ShareLinkLifecycleEventSchema,
  ShareLinkMutationResultSchema,
  ShareLinkSelectSchema,
  ShareLinkSummarySchema,
  ResolveSharedRecipeInputSchema,
  UpdateShareLinkInputSchema,
} from "@norish/shared/contracts/zod/share-links";

export type ShareLinkDto = z.output<typeof ShareLinkSelectSchema>;
export type ShareLinkSummaryDto = z.output<typeof ShareLinkSummarySchema>;
export type ShareLinkInventoryDto = z.output<typeof ShareLinkInventorySchema>;
export type AdminShareLinkInventoryDto = z.output<typeof AdminShareLinkInventorySchema>;
export type ShareLinkCreatedDto = z.output<typeof ShareLinkCreatedSchema>;
export type ShareLinkMutationResultDto = z.output<typeof ShareLinkMutationResultSchema>;
export type ShareLinkDeleteResultDto = z.output<typeof ShareLinkDeleteResultSchema>;
export type ShareLinkLifecycleEventDto = z.output<typeof ShareLinkLifecycleEventSchema>;
export type CreateShareLinkInputDto = z.input<typeof CreateShareLinkInputSchema>;
export type UpdateShareLinkInputDto = z.input<typeof UpdateShareLinkInputSchema>;
export type ReactivateShareLinkInputDto = z.input<typeof ReactivateShareLinkInputSchema>;
export type ResolveSharedRecipeInputDto = z.input<typeof ResolveSharedRecipeInputSchema>;
export type PublicRecipeViewDTO = z.output<typeof PublicRecipeViewSchema>;
