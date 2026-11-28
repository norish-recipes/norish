import type { z } from "zod";

import type {
  ChangeHouseholdShareInputSchema,
  CreateHouseholdShareInputSchema,
  HouseholdShareEventSchema,
  HouseholdShareInviteSchema,
  HouseholdShareSchema,
  HouseholdSharesSchema,
  SharedWhatSchema,
  ShareInviteViewSchema,
} from "@norish/shared/contracts/zod/household-shares";

export type HouseholdShareDto = z.output<typeof HouseholdShareSchema>;
export type HouseholdSharesDto = z.output<typeof HouseholdSharesSchema>;
export type HouseholdShareInviteDto = z.output<typeof HouseholdShareInviteSchema>;
export type CreateHouseholdShareInputDto = z.input<typeof CreateHouseholdShareInputSchema>;
export type ChangeHouseholdShareInputDto = z.input<typeof ChangeHouseholdShareInputSchema>;
export type SharedWhatDto = z.output<typeof SharedWhatSchema>;
export type ShareInviteViewDto = z.output<typeof ShareInviteViewSchema>;
export type HouseholdShareEventDto = z.output<typeof HouseholdShareEventSchema>;
