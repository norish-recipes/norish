import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { HouseholdCopy } from "@norish/db/repositories/share-link-copies";
import { resourceAccess } from "@norish/auth/permissions";
import { getCookbookRow, listCookbookMemberIds } from "@norish/db/repositories/cookbooks";
import { getRecipeHouseholdIds, recipeCopyState } from "@norish/db/repositories/recipes";
import { cookbookCopyState, HOUSEHOLD_SHARE } from "@norish/db/repositories/share-link-copies";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { SharedThingInputSchema } from "@norish/shared/contracts/zod/household-shares";
import { SavedCopySchema, SharedCopySchema } from "@norish/shared/contracts/zod/share-links";

import type { AuthedProcedureContext } from "../../middleware";
import { authedProcedure, viewerOf } from "../../middleware";
import { notFoundError } from "../recipes/helpers";
import { saveCookbookCopy, saveRecipeCopies } from "../share-links/save-copy";

type Thing = z.infer<typeof SharedThingInputSchema>;
type Ctx = Pick<AuthedProcedureContext, "user" | "householdId">;

const KINDS = {
  recipe: {
    household: async (id: string) => (await getRecipeHouseholdIds([id])).get(id),
    state: recipeCopyState,
    save: async (ctx: Ctx, id: string) => {
      const [copy] = await saveRecipeCopies(ctx, [
        { recipeId: id, savedFrom: { source: HOUSEHOLD_SHARE, recipeId: id } },
      ]);

      if (!copy) throw notFoundError("recipe");

      return copy.recipeId;
    },
  },
  cookbook: {
    household: async (id: string) => (await getCookbookRow(id))?.householdId,
    state: cookbookCopyState,
    save: async (ctx: Ctx, id: string) => {
      const cookbook = await getCookbookRow(id);

      if (!cookbook) throw notFoundError("cookbook");

      const recipeIds = await listCookbookMemberIds(viewerOf(ctx), id);

      return saveCookbookCopy(ctx, cookbook, HOUSEHOLD_SHARE, recipeIds);
    },
  },
};

/** What the reader's household holds of a thing it views only through a Household Share; null for
 * one it may use (its own, or any under the Everyone policy). Out of view reads as gone. */
async function sharedState(ctx: Ctx, thing: Thing): Promise<HouseholdCopy | null> {
  const owner = await KINDS[thing.kind].household(thing.id);
  const usable =
    owner === undefined ? undefined : await resourceAccess("use", ctx.householdId, owner);

  if (usable === undefined) throw notFoundError(thing.kind);
  if (usable) return null;

  return KINDS[thing.kind].state(ctx.householdId, thing.id, HOUSEHOLD_SHARE);
}

/** Save, or Open copy once the household has one; null when the thing is the reader's to use. */
const copy = authedProcedure
  .input(SharedThingInputSchema)
  .output(SharedCopySchema)
  .query(async ({ ctx, input }) => {
    const state = await sharedState(ctx, input);

    if (!state || state.own) return null;

    return { saved: state.id ? SavedCopySchema.parse({ kind: input.kind, id: state.id }) : null };
  });

/** Saves the household's copy of a shared recipe or cookbook, or answers the one it has. */
const save = authedProcedure
  .input(SharedThingInputSchema)
  .output(SavedCopySchema)
  .mutation(async ({ ctx, input }) => {
    const state = await sharedState(ctx, input);

    if (!state || state.own) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Already the household's own" });
    }
    log.info({ userId: ctx.user.id, kind: input.kind }, "Saving a copy from a household share");
    const id = state.id ?? (await KINDS[input.kind].save(ctx, input.id));

    return SavedCopySchema.parse({ kind: input.kind, id });
  });

export const sharedCopyProcedures = { copy, save };
