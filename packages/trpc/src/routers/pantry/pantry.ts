import { TRPCError } from "@trpc/server";

import type { PantryIngredientDto, PantrySuggestionDto } from "@norish/shared/contracts";
import {
  listPantryIngredientsByHousehold,
  listPantrySuggestions,
  removePantryFood,
  savePantryFood,
} from "@norish/db/repositories/pantry";
import { getUnits } from "@norish/shared-server/config/server-config-loader";
import { addPickedToPantry, addToPantry } from "@norish/shared-server/ingredients/pantry";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { pantry } from "@norish/shared-server/realtime/pantry";
import {
  PantryFoodSaveSchema,
  PantryIngredientAddSchema,
  PantryIngredientRemoveSchema,
} from "@norish/shared/contracts/zod";
import { pantryStock, withStoredUnit, withStoredUnits } from "@norish/shared/lib/pantry";
import { readerToday } from "@norish/shared/lib/reader-today";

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
  const entry = {
    userId: ctx.user.id,
    householdId: ctx.householdId,
    today: readerToday(ctx.readerTimeZone),
    stock: withStoredUnit(pantryStock(input), await getUnits()),
  };
  const items =
    "ingredientId" in input
      ? await addPickedToPantry(id, {
          ...entry,
          ingredientId: input.ingredientId,
          recipeIngredientId: input.recipeIngredientId,
        })
      : await addToPantry(id, { ...entry, name: input.name, splitCommas: input.splitCommas });
  const [first] = items;

  if (!first) {
    throw "ingredientId" in input
      ? new TRPCError({ code: "NOT_FOUND", message: "Ingredient not found" })
      : new TRPCError({ code: "BAD_REQUEST", message: "Names no food" });
  }

  for (const { item, created, updated, removedIds } of items) {
    if (!created && !updated) continue;
    log.info({ userId: ctx.user.id, pantryIngredientId: item.id, created }, "Added to the Pantry");
    void pantry.publish(
      created ? "added" : "updated",
      { item, removedIds },
      { householdId: ctx.householdId }
    );
  }

  return first.item.id;
});

function publishRemoved(householdId: string, itemIds: readonly string[]): void {
  for (const itemId of itemIds) void pantry.publish("removed", { itemId }, { householdId });
}

/** Apply everything a member changed in one food's panel, or refuse all of it as stale. */
const saveFood = authedProcedure.input(PantryFoodSaveSchema).mutation(async ({ ctx, input }) => {
  const { householdId } = ctx;
  const userId = ctx.user.id;
  const outcome = await savePantryFood(withStoredUnits(input, await getUnits()), {
    userId,
    householdId,
    today: readerToday(ctx.readerTimeZone),
  });

  if (!outcome.applied) {
    log.info({ userId, pantryIngredientId: input.id }, "Ignoring stale Pantry save");

    return { success: true, stale: true, removedIds: [] };
  }
  const { updated, added, removedIds } = outcome.value;

  log.info({ userId, pantryIngredientId: input.id, removedIds }, "Pantry food saved");
  for (const item of updated) void pantry.publish("updated", { item, removedIds }, { householdId });
  for (const item of added) void pantry.publish("added", { item, removedIds }, { householdId });
  // Each entry left of the food says what is gone; where none changed, that is told by itself.
  if (updated.length + added.length === 0) publishRemoved(householdId, removedIds);

  return { success: true, stale: false, removedIds };
});

/** Take a food out of the Pantry, all its entries, whatever they are now: for a client that removes
 * one entry by id. */
const remove = authedProcedure
  .input(PantryIngredientRemoveSchema)
  .mutation(async ({ ctx, input: { id } }) => {
    const removedIds = await removePantryFood(id, ctx.householdId);

    log.info({ userId: ctx.user.id, pantryIngredientIds: removedIds }, "Pantry food removed");
    publishRemoved(ctx.householdId, removedIds);

    return { success: true, stale: false };
  });

export const pantryProcedures = router({
  list,
  suggestions,
  add,
  saveFood,
  remove,
});
