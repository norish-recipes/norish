import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type { GroceryUpdateDto } from "@norish/shared/contracts";
import {
  getGroceriesByIds,
  getGroceryRecipeLine,
  GroceryCreateSchema,
  GroceryDeleteSchema,
  GrocerySelectBaseSchema,
  GroceryToggleSchema,
  GroceryUpdateBaseSchema,
  GroceryUpdateInputSchema,
  listAddedMeals,
  markAllDoneInStore,
  reorderGroceriesInStore,
  undoGroceryClear,
  undoMealAdd,
  updateGroceries,
} from "@norish/db";
import { groceryPartsOf } from "@norish/shared-server/ingredients/groceries";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { groceries } from "@norish/shared-server/realtime/groceries";
import {
  AssignGroceryToStoreInputSchema,
  MarkAllDoneGroceriesInputSchema,
  MealAddSchema,
  ReorderGroceriesInStoreInputSchema,
  UndoGroceryClearSchema,
} from "@norish/shared/contracts/zod";
import { DateStringSchema } from "@norish/shared/lib/validation/schemas";

import { afterCommit } from "../../after-commit";
import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";
import { noticeGroceries } from "../stores/pricing";
import { assertStoreAccess } from "../stores/stores-helpers";
import {
  announceFollowedGroceries,
  assignGroceryToStoreData,
  createGroceriesData,
  deleteGroceriesData,
  groceriesOfHousehold,
  listGroceriesData,
  listGroceryNamesData,
  listUsualsData,
  otherFoods,
  parseEditedGrocery,
  rememberStorePreference,
  toggleGroceriesData,
} from "./groceries-helpers";
import {
  assignGroceryToStoreApiInputSchema,
  createGroceryApiInputSchema,
  deleteGroceryOutputSchema,
  groceryIdVersionSchema,
  groceryMutationOutputSchema,
} from "./groceries-openapi-types";

const list = authedProcedure.query(async ({ ctx }) => {
  return listGroceriesData(ctx);
});

const names = authedProcedure.query(({ ctx }) => listGroceryNamesData(ctx));

const usuals = authedProcedure.query(({ ctx }) => listUsualsData(ctx));

const create = authedProcedure
  .input(z.array(GroceryCreateSchema))
  .mutation(async ({ ctx, input }) => {
    log.info({ userId: ctx.user.id, count: input.length }, "Creating groceries");

    try {
      const result = await createGroceriesData(ctx, input);

      return result;
    } catch (err) {
      log.error({ err, userId: ctx.user.id }, "Failed to create groceries");
      throw err;
    }
  });

/** The Planned Meals from a day on that groceries were added for before. */
const addedMeals = authedProcedure
  .input(z.object({ from: DateStringSchema }))
  .query(({ ctx, input }) => listAddedMeals(ctx.householdId, input.from));

/** Takes an add for Planned Meals back off the list, by what `create` answered for it. */
const undoAdd = authedProcedure.input(MealAddSchema).mutation(async ({ ctx, input }) => {
  try {
    const undone = await undoMealAdd(ctx.householdId, input);

    await announceFollowedGroceries(ctx, undone);

    return { updatedGroceries: undone.changed, deletedIds: undone.deletedIds };
  } catch (err) {
    log.error({ err, userId: ctx.user.id }, "Failed to undo an add for planned meals");
    throw err;
  }
});

const update = authedProcedure.input(GroceryUpdateInputSchema).mutation(({ ctx, input }) => {
  const { groceryId, raw, version, storeId, purchaseAmount } = input;

  log.debug({ userId: ctx.user.id, groceryId }, "Updating grocery");

  return groceriesOfHousehold(ctx, [groceryId])
    .then(async (present) => {
      // A line another member deleted lost to an earlier write: stale, as a changed version is.
      if (!present.has(groceryId)) return { success: true, stale: true };

      // The Store the grocery is filed under, and priced through, is the
      // household's own — as it is for a drag or an assignment.
      if (storeId) await assertStoreAccess(ctx, storeId);

      const parsedIngredient = await parseEditedGrocery(ctx, groceryId, raw);

      // A grocery keeps its food while its text is unchanged, so an amount or
      // Store edit re-points nothing; one from a recipe line also follows the line.
      // The stored line, kept as it is even when its recipe is out of view.
      const recipeIngredientId = await getGroceryRecipeLine(groceryId, ctx.householdId);
      // A new name joining foods renames it to the first and adds the rest, each finding its own
      // Store and pack count as a typed add does.
      const [renamed, ...others] = await groceryPartsOf(ctx.householdId, {
        name: parsedIngredient.name,
        recipeIngredientId,
        groceryId,
        householdId: ctx.householdId,
      });
      const { edited } = await createGroceriesData(
        ctx,
        otherFoods(others, parsedIngredient, recipeIngredientId),
        {
          name: renamed,
          keptRecipeLine: recipeIngredientId,
          write: async (ingredient, tx) => {
            const updateData: GroceryUpdateDto = {
              id: groceryId,
              version,
              name: renamed.name,
              ingredientAliasId: ingredient.ingredientAliasId,
              ingredientId: ingredient.ingredientId,
              amount: parsedIngredient.amount,
              purchaseAmount,
              unit: parsedIngredient.unit,
            };

            // When storeId is explicitly provided, include it in the update
            // (null means "unsorted", undefined means "don't change")
            if (storeId !== undefined) {
              updateData.storeId = storeId;
            }

            const parsed = GroceryUpdateBaseSchema.safeParse(updateData);

            if (!parsed.success) {
              throw new TRPCError({
                code: "BAD_REQUEST",
                message: "Invalid grocery data",
              });
            }

            const [updated] = await updateGroceries(
              [parsed.data as GroceryUpdateDto],
              ctx.householdId,
              tx
            );

            return updated ?? null;
          },
        }
      );

      if (!edited) {
        log.info(
          { userId: ctx.user.id, groceryId, version },
          "Stale grocery update; requesting client refresh"
        );
        void groceries.publish(
          "stale",
          {
            reason: "Grocery was updated elsewhere",
          },
          { householdId: ctx.householdId }
        );

        return { success: true, stale: true };
      }

      // Editing the store through the panel implies "remember this store for
      // this ingredient", matching the previous assignToStore behaviour.
      await afterCommit(ctx, "remembering the Store", () =>
        rememberStorePreference(ctx.householdId, ctx.user.id, edited.ingredientId, storeId)
      );

      log.debug({ userId: ctx.user.id, groceryId }, "Grocery updated");

      return { success: true, stale: false };
    })
    .catch((err) => {
      log.error({ err, userId: ctx.user.id, groceryId }, "Failed to update grocery");
      throw err;
    });
});

const toggle = authedProcedure.input(GroceryToggleSchema).mutation(async ({ ctx, input }) => {
  try {
    const { stale } = await toggleGroceriesData(ctx, input);

    return { success: true, stale };
  } catch (err) {
    const groceryIds = input.groceries.map((grocery) => grocery.id);

    log.error({ err, userId: ctx.user.id, groceryIds }, "Failed to toggle groceries");
    throw err;
  }
});

/** `delete` deletes one grocery. `clear` is every bulk removal (Delete done, Clear all, clearing
 * the list): it deletes the groceries and remembers them as Archived Groceries. */
const removeGroceries = (remember: boolean) =>
  authedProcedure.input(GroceryDeleteSchema).mutation(async ({ ctx, input }) => {
    try {
      const { staleIds } = await deleteGroceriesData(ctx, input, { remember });

      return { success: true, stale: staleIds.length > 0 };
    } catch (err) {
      const groceryIds = input.groceries.map((grocery) => grocery.id);

      log.error({ err, userId: ctx.user.id, groceryIds, remember }, "Failed to remove groceries");
      throw err;
    }
  });

/** Puts a clear's groceries back on the list, by the id it was sent with. */
const undoClear = authedProcedure.input(UndoGroceryClearSchema).mutation(async ({ ctx, input }) => {
  try {
    const undone = await undoGroceryClear(ctx.householdId, input.clearId);

    await announceFollowedGroceries(ctx, undone);

    return {
      restoredGroceries: undone.restored,
      updatedGroceries: undone.changed,
      deletedIds: undone.deletedIds,
    };
  } catch (err) {
    log.error({ err, userId: ctx.user.id }, "Failed to undo a clear of groceries");
    throw err;
  }
});

export const listGroceriesProcedure = authedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/groceries",
      protect: true,
      tags: ["Groceries"],
      summary: "Get all groceries",
      errorResponses: {
        401: "Missing or invalid API credentials",
      },
    },
  })
  .output(z.array(GrocerySelectBaseSchema))
  .query(async ({ ctx }) => {
    const { groceries } = await listGroceriesData(ctx);

    return groceries;
  });

export const createGroceryProcedure = authedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/groceries",
      protect: true,
      tags: ["Groceries"],
      summary: "Create a grocery",
      description:
        "Answers with a grocery per food the name names: `zout en peper` is `zout` and `peper`. A name already on the list adds to that grocery.",
      errorResponses: {
        401: "Missing or invalid API credentials",
      },
    },
  })
  .input(createGroceryApiInputSchema)
  .output(z.array(GrocerySelectBaseSchema))
  .mutation(async ({ ctx, input }) => {
    log.info({ userId: ctx.user.id }, "Creating grocery via API");

    try {
      const { returnedGroceries } = await createGroceriesData(ctx, [input]);

      return returnedGroceries;
    } catch (err) {
      log.error({ err, userId: ctx.user.id }, "Failed to create grocery via API");
      void groceries.publish(
        "failed",
        {
          reason: "Failed to create grocery item",
        },
        { userId: ctx.user.id }
      );
      throw err;
    }
  });

export const markGroceryDoneProcedure = authedProcedure
  .meta({
    openapi: {
      method: "PATCH",
      path: "/groceries/{id}/done",
      protect: true,
      tags: ["Groceries"],
      summary: "Mark a grocery as done",
      description:
        "Send the grocery's current `version` from the list. If it no longer matches, nothing changes and the response has `stale: true`: fetch the list again and retry.",
      errorResponses: {
        401: "Missing or invalid API credentials",
        404: "Grocery not found",
      },
    },
  })
  .input(groceryIdVersionSchema)
  .output(groceryMutationOutputSchema)
  .mutation(async ({ ctx, input }) => {
    try {
      const { groceries: updated, stale } = await toggleGroceriesData(
        ctx,
        {
          groceries: [{ id: input.id, version: input.version }],
          isDone: true,
        },
        { rejectMissing: true }
      );

      return { grocery: updated.find(({ id }) => id === input.id) ?? null, stale };
    } catch (err) {
      log.error(
        { err, userId: ctx.user.id, groceryId: input.id },
        "Failed to mark grocery done via API"
      );
      void groceries.publish(
        "failed",
        {
          reason: err instanceof Error ? err.message : "Failed to update grocery",
        },
        { userId: ctx.user.id }
      );
      throw err;
    }
  });

export const markGroceryUndoneProcedure = authedProcedure
  .meta({
    openapi: {
      method: "PATCH",
      path: "/groceries/{id}/undone",
      protect: true,
      tags: ["Groceries"],
      summary: "Mark a grocery as not done",
      description:
        "Send the grocery's current `version` from the list. If it no longer matches, nothing changes and the response has `stale: true`: fetch the list again and retry.",
      errorResponses: {
        401: "Missing or invalid API credentials",
        404: "Grocery not found",
      },
    },
  })
  .input(groceryIdVersionSchema)
  .output(groceryMutationOutputSchema)
  .mutation(async ({ ctx, input }) => {
    try {
      const { groceries: updated, stale } = await toggleGroceriesData(
        ctx,
        {
          groceries: [{ id: input.id, version: input.version }],
          isDone: false,
        },
        { rejectMissing: true }
      );

      return { grocery: updated.find(({ id }) => id === input.id) ?? null, stale };
    } catch (err) {
      log.error(
        { err, userId: ctx.user.id, groceryId: input.id },
        "Failed to mark grocery undone via API"
      );
      void groceries.publish(
        "failed",
        {
          reason: err instanceof Error ? err.message : "Failed to update grocery",
        },
        { userId: ctx.user.id }
      );
      throw err;
    }
  });

export const deleteGroceryProcedure = authedProcedure
  .meta({
    openapi: {
      method: "DELETE",
      path: "/groceries/{id}",
      protect: true,
      tags: ["Groceries"],
      summary: "Delete a grocery",
      description:
        "Send the grocery's current `version` from the list. If it no longer matches, nothing changes and the response has `stale: true`: fetch the list again and retry.",
      errorResponses: {
        401: "Missing or invalid API credentials",
        404: "Grocery not found",
      },
    },
  })
  .input(groceryIdVersionSchema)
  .output(deleteGroceryOutputSchema)
  .mutation(async ({ ctx, input }) => {
    try {
      const result = await deleteGroceriesData(
        ctx,
        { groceries: [{ id: input.id, version: input.version }] },
        { rejectMissing: true }
      );

      return { success: true, stale: result.staleIds.length > 0 };
    } catch (err) {
      log.error(
        { err, userId: ctx.user.id, groceryId: input.id },
        "Failed to delete grocery via API"
      );
      void groceries.publish(
        "failed",
        {
          reason: err instanceof Error ? err.message : "Failed to delete grocery",
        },
        { userId: ctx.user.id }
      );
      throw err;
    }
  });

export const assignGroceryToStoreProcedure = authedProcedure
  .meta({
    openapi: {
      method: "PATCH",
      path: "/groceries/{id}/store",
      protect: true,
      tags: ["Groceries"],
      summary: "Assign a grocery to a store",
      description:
        "Send the grocery's current `version` from the list; a stale version changes nothing and returns `stale: true`. A `storeId` of `null` removes the store. With `savePreference` (on by default) the same ingredient goes to this store next time.",
      errorResponses: {
        401: "Missing or invalid API credentials",
        404: "Grocery or store not found",
      },
    },
  })
  .input(assignGroceryToStoreApiInputSchema)
  .output(groceryMutationOutputSchema)
  .mutation(async ({ ctx, input }) => {
    try {
      const updated = await assignGroceryToStoreData(
        ctx,
        {
          groceryId: input.id,
          version: input.version,
          storeId: input.storeId,
          savePreference: input.savePreference,
        },
        { rejectMissing: true }
      );

      return { grocery: updated, stale: updated === null };
    } catch (err) {
      log.error(
        { err, userId: ctx.user.id, groceryId: input.id, storeId: input.storeId },
        "Failed to assign grocery to store via API"
      );
      void groceries.publish(
        "failed",
        {
          reason: err instanceof Error ? err.message : "Failed to assign grocery to store",
        },
        { userId: ctx.user.id }
      );
      throw err;
    }
  });

// Assign a grocery to a store and save preference
const assignToStore = authedProcedure
  .input(AssignGroceryToStoreInputSchema)
  .mutation(async ({ ctx, input }) => {
    try {
      const updated = await assignGroceryToStoreData(ctx, input);

      return { success: true, stale: updated === null };
    } catch (err) {
      log.error(
        { err, userId: ctx.user.id, groceryId: input.groceryId, storeId: input.storeId },
        "Failed to assign grocery to store"
      );
      throw err;
    }
  });

const reorderInStore = authedProcedure
  .input(ReorderGroceriesInStoreInputSchema)
  .mutation(({ ctx, input }) => {
    const { updates, savePreference } = input;

    if (updates.length === 0) {
      return { success: true, stale: false };
    }

    log.debug({ userId: ctx.user.id, count: updates.length }, "Reordering groceries");

    // Verify all groceries exist and user has access
    const groceryIds = updates.map((u) => u.id);

    // Collect unique store IDs that need access verification
    const storeIdsToVerify = new Set<string>();

    for (const u of updates) {
      if (u.storeId !== undefined && u.storeId !== null) {
        storeIdsToVerify.add(u.storeId);
      }
    }

    return groceriesOfHousehold(ctx, groceryIds)
      .then(async (existing) => {
        // A line another member deleted lost to an earlier write: left out, it answers stale.
        const present = updates.filter((u) => existing.has(u.id));

        // Verify access to any stores being assigned to
        for (const storeId of storeIdsToVerify) await assertStoreAccess(ctx, storeId);

        // Perform reorder (and optional store changes)
        const updated =
          present.length > 0 ? await reorderGroceriesInStore(present, ctx.householdId) : [];

        if (updated.length !== updates.length) {
          log.info(
            {
              userId: ctx.user.id,
              requestedCount: updates.length,
              updatedCount: updated.length,
            },
            updated.length === 0
              ? "Stale grocery reorder; requesting client refresh"
              : "Grocery reorder partially applied due to stale versions; requesting client refresh"
          );
          void groceries.publish(
            "stale",
            {
              reason: "Groceries were updated elsewhere",
            },
            { householdId: ctx.householdId }
          );
        }

        log.info({ userId: ctx.user.id, count: updated.length }, "Groceries reordered");

        // Dragging a grocery into another Store asks that Store the same
        // question its panel would: what that Store already knows reaches the
        // list there and then, and a name it does not know goes to the lookup
        // queue. Without this a dragged grocery is unpriced until the whole
        // list is fetched again.
        const moved = new Set(updates.filter((u) => u.storeId !== undefined).map((u) => u.id));
        const movedGroceries = updated.filter((grocery) => moved.has(grocery.id));

        await afterCommit(ctx, "pricing and remembering the Stores", async () => {
          if (movedGroceries.length > 0) {
            await noticeGroceries(ctx, movedGroceries);
          }

          // Save store preferences for any items that changed stores
          if (!savePreference) return;
          const itemsWithStoreChange = updates.filter(
            (u) => u.storeId !== undefined && u.storeId !== null
          );

          if (itemsWithStoreChange.length > 0) {
            // Get grocery names for preference saving
            const changedIds = itemsWithStoreChange.map((u) => u.id);
            const groceriesForPreference = await getGroceriesByIds(changedIds, ctx.householdId);

            for (const grocery of groceriesForPreference) {
              const update = itemsWithStoreChange.find((u) => u.id === grocery.id);

              await rememberStorePreference(
                ctx.householdId,
                ctx.user.id,
                grocery.ingredientId,
                update?.storeId
              );
            }
          }
        });

        if (updated.length > 0) {
          void groceries.publish(
            "updated",
            {
              changedGroceries: updated,
            },
            { householdId: ctx.householdId }
          );
        }

        return { success: true, stale: updated.length !== updates.length };
      })
      .catch((err) => {
        log.error({ err, userId: ctx.user.id, updates }, "Failed to reorder groceries");
        throw err;
      });
  });

const markAllDone = authedProcedure
  .input(MarkAllDoneGroceriesInputSchema)
  .mutation(({ ctx, input }) => {
    const { storeId, groceries: targets } = input;

    log.info({ userId: ctx.user.id, storeId }, "Marking all groceries done in store");

    return markAllDoneInStore(ctx.householdId, storeId, targets)
      .then((updated) => {
        if (updated.length < targets.length) {
          log.info(
            { userId: ctx.user.id, requested: targets.length, applied: updated.length },
            "Stale grocery mark-all-done mutations; requesting client refresh"
          );
          void groceries.publish(
            "stale",
            {
              reason: "Groceries were updated elsewhere",
            },
            { householdId: ctx.householdId }
          );
        }

        if (updated.length > 0) {
          log.info({ userId: ctx.user.id, count: updated.length }, "Groceries marked done");
          void groceries.publish(
            "updated",
            {
              changedGroceries: updated,
            },
            { householdId: ctx.householdId }
          );
        }

        return { success: true, stale: updated.length < targets.length };
      })
      .catch((err) => {
        log.error({ err, userId: ctx.user.id, storeId }, "Failed to mark groceries as done");
        throw err;
      });
  });

export const groceriesProcedures = router({
  list,
  names,
  usuals,
  addedMeals,
  create,
  undoAdd,
  update,
  toggle,
  delete: removeGroceries(false),
  assignToStore,
  reorderInStore,
  markAllDone,
  clear: removeGroceries(true),
  undoClear,
});
