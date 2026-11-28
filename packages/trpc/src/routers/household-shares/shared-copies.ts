import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { HouseholdCopy } from "@norish/db/repositories/share-link-copies";
import { resourceAccess } from "@norish/auth/permissions";
import { getCookbookRow, listCookbookMemberIds } from "@norish/db/repositories/cookbooks";
import { getHouseholdsSharingWith } from "@norish/db/repositories/household-shares";
import {
  getPlannedItemHouseholdId,
  plannedItemCopyState,
} from "@norish/db/repositories/planned-items";
import { recipeCopyState } from "@norish/db/repositories/recipes";
import { cookbookCopyState, HOUSEHOLD_SHARE } from "@norish/db/repositories/share-link-copies";
import { getHouseholdPlannedRecipe } from "@norish/db/repositories/share-links";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { SharedThingInputSchema } from "@norish/shared/contracts/zod/household-shares";
import { SavedCopySchema, SharedCopySchema } from "@norish/shared/contracts/zod/share-links";

import type { AuthedProcedureContext } from "../../middleware";
import { authedProcedure, viewerOf } from "../../middleware";
import { planFromEntry } from "../calendar/plan-from-entry";
import { canViewRecipe, notFoundError, recipeAccess } from "../recipes/helpers";
import { saveCookbookCopy, saveRecipeCopies } from "../share-links/save-copy";

type Thing = z.infer<typeof SharedThingInputSchema>;
/** The household's copy: a recipe or cookbook by id, a plan entry with its day. */
type SavedEntry = { id: string; date?: string };
type Ctx = Pick<AuthedProcedureContext, "user" | "householdId">;

/** A recipe saved as the household's copy, remembering where it was read. */
async function saveRecipe(ctx: Ctx, id: string) {
  const [copy] = await saveRecipeCopies(ctx, [
    { recipeId: id, savedFrom: { source: HOUSEHOLD_SHARE, recipeId: id } },
  ]);

  if (!copy) throw notFoundError("recipe");

  return copy.recipeId;
}

/** A planned recipe on the plan of a household sharing its plan with the reader's, with its
 * recipe in view; null for anything else. */
async function sharedPlannedRecipe(ctx: Ctx, id: string) {
  const sharers = await getHouseholdsSharingWith(ctx.householdId, "mealPlan");
  const owner = await getPlannedItemHouseholdId(id);
  const planned =
    owner && sharers.some((sharer) => sharer.id === owner)
      ? await getHouseholdPlannedRecipe(owner, id)
      : null;

  return planned && (await canViewRecipe(ctx, planned.recipeId)) ? planned : null;
}

/** Per kind: whether the reader may use the thing (undefined out of view), what the household
 * holds of it, and the save. */
const KINDS = {
  recipe: {
    usable: async (ctx: Ctx, id: string) => (await recipeAccess(ctx, [id], "use")).get(id),
    state: (householdId: string, id: string) => recipeCopyState(householdId, id, HOUSEHOLD_SHARE),
    save: async (ctx: Ctx, id: string) => ({ id: await saveRecipe(ctx, id) }),
  },
  cookbook: {
    usable: async (ctx: Ctx, id: string) => {
      const owner = (await getCookbookRow(id))?.householdId;

      return owner === undefined ? undefined : resourceAccess("use", ctx.householdId, owner);
    },
    state: (householdId: string, id: string) => cookbookCopyState(householdId, id, HOUSEHOLD_SHARE),
    save: async (ctx: Ctx, id: string) => {
      const cookbook = await getCookbookRow(id);

      if (!cookbook) throw notFoundError("cookbook");

      const recipeIds = await listCookbookMemberIds(viewerOf(ctx), id);

      return { id: await saveCookbookCopy(ctx, cookbook, HOUSEHOLD_SHARE, recipeIds) };
    },
  },
  // Add to plan from a shared plan's entry: Share Link's rule, with no link (ticket 07).
  plannedRecipe: {
    usable: async (ctx: Ctx, id: string) => {
      if ((await getPlannedItemHouseholdId(id)) === ctx.householdId) return true;

      return (await sharedPlannedRecipe(ctx, id)) ? false : undefined;
    },
    state: plannedItemCopyState,
    save: async (ctx: Ctx, id: string) => {
      const planned = await sharedPlannedRecipe(ctx, id);

      if (!planned) throw notFoundError("recipe");

      return planFromEntry(ctx, { id, ...planned }, () => saveRecipe(ctx, planned.recipeId));
    },
  },
};

/** What the reader's household holds of a thing it views only through a Household Share; null for
 * one it may use (its own, or any under the Everyone policy). Out of view reads as gone. */
async function sharedState(ctx: Ctx, thing: Thing): Promise<HouseholdCopy<SavedEntry> | null> {
  const usable = await KINDS[thing.kind].usable(ctx, thing.id);

  if (usable === undefined) throw notFoundError(thing.kind === "cookbook" ? "cookbook" : "recipe");
  if (usable) return null;

  return KINDS[thing.kind].state(ctx.householdId, thing.id);
}

/** The household's copy as the reader opens it; a plan entry's with its day. */
const savedCopy = (kind: Thing["kind"], entry: SavedEntry) =>
  SavedCopySchema.parse({ kind, ...entry });

/** Save, or Open copy once the household has one; null when the thing is the reader's to use. */
const copy = authedProcedure
  .input(SharedThingInputSchema)
  .output(SharedCopySchema)
  .query(async ({ ctx, input }) => {
    const state = await sharedState(ctx, input);

    if (!state || state.own) return null;

    return { saved: state.id ? savedCopy(input.kind, state) : null };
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
    return savedCopy(input.kind, state.id ? state : await KINDS[input.kind].save(ctx, input.id));
  });

export const sharedCopyProcedures = { copy, save };
