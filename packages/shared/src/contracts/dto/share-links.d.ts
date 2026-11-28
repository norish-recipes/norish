import type { z } from "zod";

import type {
  AdminShareLinkInventorySchema,
  CreateShareLinkInputSchema,
  PublicCookbookViewSchema,
  PublicRecipeViewSchema,
  PublicSharedViewSchema,
  SavedCopySchema,
  ShareLinkCreatedSchema,
  ShareLinkInventorySchema,
  ShareLinkLifecycleEventSchema,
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
export type ShareLinkLifecycleEventDto = z.output<typeof ShareLinkLifecycleEventSchema>;
export type CreateShareLinkInputDto = z.input<typeof CreateShareLinkInputSchema>;
export type UpdateShareLinkInputDto = z.input<typeof UpdateShareLinkInputSchema>;
export type ShareLinkTargetDto = z.output<typeof ShareLinkTargetSchema>;
export type PublicCookbookViewDTO = z.output<typeof PublicCookbookViewSchema>;
export type PublicSharedViewDTO = z.output<typeof PublicSharedViewSchema>;
export type PublicRecipeViewDTO = z.output<typeof PublicRecipeViewSchema>;
export type SavedCopyDto = z.output<typeof SavedCopySchema>;
