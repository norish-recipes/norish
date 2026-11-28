import { z } from "zod";

import { SHARE_INVITE_REFUSALS } from "../../lib/household-shares";
import { ShareLinkExpiryPolicySchema } from "./share-links";

/** What a Household Share opens. */
export const SharedWhatSchema = z.object({ recipes: z.boolean(), mealPlan: z.boolean() });

/** A Household Share opens at least one of the two. */
const SHARES_SOMETHING = [
  (what: z.output<typeof SharedWhatSchema>) => what.recipes || what.mealPlan,
  { message: "Share something" },
] as const;

/** A share as one side's list shows it; `householdName` is the other side, none until accepted. */
export const HouseholdShareSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  householdName: z.string().nullable(),
  recipes: z.boolean(),
  mealPlan: z.boolean(),
  expiryPolicy: ShareLinkExpiryPolicySchema,
  expiresAt: z.date().nullable(),
  inviteExpiresAt: z.date(),
  acceptedAt: z.date().nullable(),
  createdAt: z.date(),
});

export const HouseholdSharesSchema = z.object({
  given: z.array(HouseholdShareSchema),
  received: z.array(HouseholdShareSchema),
});

export const CreateHouseholdShareInputSchema = SharedWhatSchema.extend({
  expiresIn: ShareLinkExpiryPolicySchema,
}).refine(...SHARES_SOMETHING);

/** A new invite: its link is answered once and can't be read again. */
export const HouseholdShareInviteSchema = z.object({
  share: HouseholdShareSchema,
  url: z.string(),
});

export const HouseholdShareRefInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});
export const ChangeHouseholdShareInputSchema = HouseholdShareRefInputSchema.extend(
  SharedWhatSchema.shape
).refine(...SHARES_SOMETHING);
export const ExtendHouseholdShareInputSchema = HouseholdShareRefInputSchema.extend({
  ...SharedWhatSchema.shape,
  expiresIn: ShareLinkExpiryPolicySchema,
}).refine(...SHARES_SOMETHING);

export const HouseholdShareTokenInputSchema = z.object({ token: z.string().min(1).max(200) });

const ShareInviteRefusalSchema = z.enum(
  Object.keys(SHARE_INVITE_REFUSALS) as [
    keyof typeof SHARE_INVITE_REFUSALS,
    ...(keyof typeof SHARE_INVITE_REFUSALS)[],
  ]
);

/** What an invite's page shows: who shares what, or why it can't be accepted. */
export const ShareInviteViewSchema = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("open"),
    sharingHouseholdName: z.string(),
    receivingHouseholdName: z.string(),
    recipes: z.boolean(),
    mealPlan: z.boolean(),
    expiryPolicy: ShareLinkExpiryPolicySchema,
    /** The reader's household admin, who alone can accept; null when that is the reader. */
    adminName: z.string().nullable(),
  }),
  z.object({ state: z.literal("refused"), refusal: ShareInviteRefusalSchema }),
]);

export const householdShareEventKinds = [
  "created",
  "invited",
  "accepted",
  "changed",
  "extended",
  "ended",
] as const;

/** A share changed: heard on each household's channel, naming that household. No token. */
export const HouseholdShareEventSchema = z.object({
  householdId: z.uuid(),
  shareId: z.uuid(),
  kind: z.enum(householdShareEventKinds),
});

/** What a household views through its received shares changed; it names only that household. */
export const SharedViewChangedEventSchema = z.object({ householdId: z.uuid() });

/** A recipe, cookbook or planned recipe the reader views through a Household Share: what to save,
 * or to open the copy of. */
export const SharedThingInputSchema = z.object({
  kind: z.enum(["recipe", "cookbook", "plannedRecipe"]),
  id: z.uuid(),
});
