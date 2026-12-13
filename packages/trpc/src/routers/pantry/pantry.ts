import { TRPCError } from "@trpc/server";

import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import {
  editPantryIngredient,
  listPantryIngredientsByHousehold,
  listPantrySuggestions,
  ownPantryIngredientExists,
  removePantryFood,
  useUpPantryIngredient,
} from "@norish/db/repositories/pantry";
import { addPickedToPantry, addToPantry } from "@norish/shared-server/ingredients/pantry";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { pantry } from "@norish/shared-server/realtime/pantry";
import {
  PantryIngredientAddSchema,
  PantryIngredientEditSchema,
  PantryIngredientRemoveSchema,
  PantryIngredientUseUpSchema,
} from "@norish/shared/contracts/zod";
import { dateInTimeZone } from "@norish/shared/lib/reader-today";

import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";

/** The household's Pantry in one round trip. */
const list = authedProcedure.query(async ({ ctx }): Promise<PantryIngredientDto[]> => {
  return listPantryIngredientsByHousehold(ctx.householdId);
});

/** The foods the household's own recipes use that its Pantry does not cover, most used first. */
const suggestions = authedProcedure.query(async ({ ctx }): Promise<PantrySuggestionDto[]> => {
  return listPantrySuggestions(ctx.householdId);
});

/**
 * Put a typed or picked food in the Pantry, announcing each entry made or added to, and answer the
 * first's id: the client's own for a new entry (ADR-0003), else the one it folded into.
 */
const add = authedProcedure.input(PantryIngredientAddSchema).mutation(async ({ ctx, input }) => {
  const id = input.id ?? crypto.randomUUID();
  const actor = {
    userId: ctx.user.id,
    householdId: ctx.householdId,
    today: dateInTimeZone(new Date(), ctx.readerTimeZone),
  };
  const { amount, unit, expiryDate } = input;
  const entry = { amount, unit, expiryDate };
  const items =
    "ingredientId" in input
      ? await addPickedToPantry(id, {
          ...actor,
          ...entry,
          ingredientId: input.ingredientId,
          recipeIngredientId: input.recipeIngredientId,
        })
      : await addToPantry(id, { ...actor, ...entry, name: input.name });
  const [first] = items;

  if (!first) {
    throw "ingredientId" in input
      ? new TRPCError({ code: "NOT_FOUND", message: "Ingredient not found" })
      : new TRPCError({ code: "BAD_REQUEST", message: "Names no food" });
  }

  for (const { item, created, updated } of items) {
    if (!created && !updated) continue;
    log.info({ userId: ctx.user.id, pantryIngredientId: item.id, created }, "Added to the Pantry");
    void pantry.publish(created ? "added" : "updated", { item }, { householdId: ctx.householdId });
  }

  return first.item.id;
});

/** A Pantry Ingredient a procedure names is the household's own. */
async function assertPantryIngredientAccess(householdId: string, id: string): Promise<void> {
  if (!(await ownPantryIngredientExists(householdId, id))) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Pantry ingredient not found" });
  }
}

/** A write's answer, with the entry it left, null where none: it may not be the one it named. */
const refusedStale = { success: true, stale: true, id: null };
const stored = (id: string | null) => ({ success: true, stale: false, id });

function publishRemoved(householdId: string, itemId: string): void {
  void pantry.publish("removed", { itemId }, { householdId });
}

/** Change an entry's amount, unit or Expiry Date, folding it into one it then matches. */
const edit = authedProcedure.input(PantryIngredientEditSchema).mutation(async ({ ctx, input }) => {
  const { id, version, ...fields } = input;

  // An entry another member used up lost to an earlier write: stale, as a changed version is.
  if (!(await ownPantryIngredientExists(ctx.householdId, id))) return refusedStale;

  const outcome = await editPantryIngredient(id, ctx.householdId, fields, version);

  if (!outcome.applied) {
    log.info(
      { userId: ctx.user.id, pantryIngredientId: id, version },
      "Ignoring stale Pantry edit"
    );

    return refusedStale;
  }

  const { item, removedId } = outcome.value;

  // An edit that changes nothing leaves the version, and nobody need hear of it.
  if (removedId || item.version !== version) {
    log.info({ userId: ctx.user.id, pantryIngredientId: item.id, removedId }, "Pantry edited");
    void pantry.publish("updated", { item }, { householdId: ctx.householdId });
  }
  if (removedId) publishRemoved(ctx.householdId, removedId);

  return stored(item.id);
});

/** Use up an entry, or throw an expired one away: a food's last one stays as run out. */
const markUsedUp = authedProcedure
  .input(PantryIngredientUseUpSchema)
  .mutation(async ({ ctx, input: { id, version } }) => {
    // An entry already gone was used up before: a no-op, not stale.
    if (!(await ownPantryIngredientExists(ctx.householdId, id))) return stored(null);

    const used = await useUpPantryIngredient(id, ctx.householdId, version);

    log.info(
      { userId: ctx.user.id, pantryIngredientId: id, action: used.action },
      "Pantry ingredient used up"
    );
    if (used.action === "stale") return refusedStale;
    if (used.action === "deleted") publishRemoved(ctx.householdId, used.removedId);
    if (used.action !== "runOut") return stored(null);
    void pantry.publish("updated", { item: used.item }, { householdId: ctx.householdId });

    return stored(used.item.id);
  });

/** Take a food out of the Pantry, all its entries: any member of the household may. */
const remove = authedProcedure
  .input(PantryIngredientRemoveSchema)
  .mutation(async ({ ctx, input }) => {
    await assertPantryIngredientAccess(ctx.householdId, input.id);

    const removed = await removePantryFood(input.id, ctx.householdId);

    log.info({ userId: ctx.user.id, pantryIngredientIds: removed }, "Pantry food removed");
    for (const id of removed) publishRemoved(ctx.householdId, id);

    return input.id;
  });

export const pantryProcedures = router({
  list,
  suggestions,
  add,
  edit,
  markUsedUp,
  remove,
});
