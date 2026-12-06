import { TRPCError } from "@trpc/server";

import type {
  HouseholdShareRow,
  ShareWriteRefusal,
  ShareWritten,
} from "@norish/db/repositories/household-shares";
import type { HouseholdShareEventDto } from "@norish/shared/contracts/dto/household-shares";
import {
  acceptHouseholdShare,
  changeHouseholdShare,
  createHouseholdShare,
  endHouseholdShare,
  extendHouseholdShare,
  householdShareDto,
  listHouseholdShares,
  renewHouseholdShareInvite,
  viewHouseholdShareInvite,
} from "@norish/db/repositories/household-shares";
import { getRecipePermissionPolicy } from "@norish/shared-server/config/server-config-loader";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { announceHouseholdShare } from "@norish/shared-server/realtime/household-shares";
import {
  ChangeHouseholdShareInputSchema,
  CreateHouseholdShareInputSchema,
  ExtendHouseholdShareInputSchema,
  HouseholdShareInviteSchema,
  HouseholdShareRefInputSchema,
  HouseholdSharesSchema,
  HouseholdShareTokenInputSchema,
  ShareInviteViewSchema,
} from "@norish/shared/contracts/zod/household-shares";
import { SHARE_INVITE_REFUSALS } from "@norish/shared/lib/household-shares";

import { authedProcedure } from "../../middleware";
import { refusedError } from "../../refusal";
import { router } from "../../trpc";
import { sharedCopyProcedures } from "./shared-copies";

/** Under the Everyone policy every household sees the recipes already, so no write changes them. */
const recipePolicy = async () => ({
  recipesFixed: (await getRecipePermissionPolicy()).view === "everyone",
});

/** An admin's write: refused, or announced to both households. */
async function announced<T extends ShareWritten>(
  outcome: T | ShareWriteRefusal,
  kind: HouseholdShareEventDto["kind"]
): Promise<T> {
  if ("refused" in outcome) {
    throw outcome.refused === "forbidden"
      ? new TRPCError({ code: "FORBIDDEN", message: "Only the household admin can do this" })
      : outcome.refused === "empty"
        ? new TRPCError({ code: "BAD_REQUEST", message: "Share something" })
        : new TRPCError({ code: "CONFLICT", message: "Share not changed" });
  }
  await announceHouseholdShare(outcome.share, kind);

  return outcome;
}

/** A new invite's answer: the only time its link is seen. */
const inviteAnswer = (written: { share: HouseholdShareRow; token: string }) =>
  HouseholdShareInviteSchema.parse({
    share: householdShareDto(written.share, null),
    url: `/invite/${written.token}`,
  });

const list = authedProcedure
  .output(HouseholdSharesSchema)
  .query(({ ctx }) => listHouseholdShares(ctx.householdId));

const create = authedProcedure
  .input(CreateHouseholdShareInputSchema)
  .output(HouseholdShareInviteSchema)
  .mutation(async ({ ctx, input }) => {
    log.info({ userId: ctx.user.id }, "Creating household share");

    return inviteAnswer(
      await announced(
        await createHouseholdShare(ctx.user.id, input, await recipePolicy()),
        "created"
      )
    );
  });

const renewInvite = authedProcedure
  .input(HouseholdShareRefInputSchema)
  .output(HouseholdShareInviteSchema)
  .mutation(async ({ ctx, input }) =>
    inviteAnswer(await announced(await renewHouseholdShareInvite(ctx.user.id, input), "invited"))
  );

const invite = authedProcedure
  .input(HouseholdShareTokenInputSchema)
  .output(ShareInviteViewSchema)
  .query(({ ctx, input }) => viewHouseholdShareInvite(ctx.user.id, input.token));

const accept = authedProcedure
  .input(HouseholdShareTokenInputSchema)
  .mutation(async ({ ctx, input }) => {
    const outcome = await acceptHouseholdShare(ctx.user.id, input.token);

    if ("refused" in outcome) {
      throw refusedError(
        outcome.refused === "not-admin" ? "FORBIDDEN" : "BAD_REQUEST",
        outcome.refused,
        SHARE_INVITE_REFUSALS[outcome.refused]
      );
    }
    log.info({ userId: ctx.user.id, shareId: outcome.share.id }, "Household share accepted");
    if (outcome.ended) await announceHouseholdShare(outcome.ended, "ended");
    await announceHouseholdShare(outcome.share, "accepted");

    return { success: true };
  });

const change = authedProcedure
  .input(ChangeHouseholdShareInputSchema)
  .mutation(async ({ ctx, input }) => {
    await announced(
      await changeHouseholdShare(ctx.user.id, input, input, await recipePolicy()),
      "changed"
    );

    return { success: true };
  });

const extend = authedProcedure
  .input(ExtendHouseholdShareInputSchema)
  .mutation(async ({ ctx, input }) => {
    await announced(
      await extendHouseholdShare(ctx.user.id, input, input, await recipePolicy()),
      "extended"
    );

    return { success: true };
  });

const end = authedProcedure.input(HouseholdShareRefInputSchema).mutation(async ({ ctx, input }) => {
  await announced(await endHouseholdShare(ctx.user.id, input), "ended");
  log.info({ userId: ctx.user.id, shareId: input.id }, "Household share ended");

  return { success: true };
});

export const householdSharesRouter = router({
  list,
  create,
  renewInvite,
  invite,
  accept,
  change,
  extend,
  end,
  ...sharedCopyProcedures,
});
