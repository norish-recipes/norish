import type { z } from "zod";

import type {
  AdminShareLinkInventorySchema,
  CreateShareLinkInputSchema,
  PublicCookbookViewSchema,
  PublicRecipeViewSchema,
  PublicSharedViewSchema,
  ReactivateShareLinkInputSchema,
  ResolveSharedViewInputSchema,
  SavedCopySchema,
  SharedCopySchema,
  ShareLinkCreatedSchema,
  ShareLinkDeleteResultSchema,
  ShareLinkInventorySchema,
  ShareLinkLifecycleEventSchema,
  ShareLinkMutationResultSchema,
  ShareLinkSelectSchema,
  ShareLinkSummarySchema,
  ShareLinkTargetSchema,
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
export type ResolveSharedViewInputDto = z.input<typeof ResolveSharedViewInputSchema>;
export type ShareLinkTargetDto = z.output<typeof ShareLinkTargetSchema>;
export type ShareLinkKind = ShareLinkTargetDto["kind"];
export type PublicCookbookViewDTO = z.output<typeof PublicCookbookViewSchema>;
export type PublicSharedViewDTO = z.output<typeof PublicSharedViewSchema>;
export type PublicRecipeViewDTO = z.output<typeof PublicRecipeViewSchema>;
export type SharedCopyDto = z.output<typeof SharedCopySchema>;
export type SavedCopyDto = z.output<typeof SavedCopySchema>;
