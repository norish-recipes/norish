import { TRPCError } from "@trpc/server";
import { z } from "zod";

import type {
  PantryBarcodeDto,
  PantryIngredientAddInput,
  PantryIngredientDto,
  PantryPhotoItemDto,
  PantrySuggestionDto,
} from "@norish/shared/contracts";
import { SERVER_CONFIG } from "@norish/config/env-config-server";
import {
  listPantryIngredientsByHousehold,
  listPantrySuggestions,
  removePantryFood,
  savePantryFood,
} from "@norish/db/repositories/pantry";
import { isImageRefusal } from "@norish/shared-server/ai/runtime/errors";
import { getUnits, isAIEnabled } from "@norish/shared-server/config/server-config-loader";
import { barcodeTeaching, readBarcode } from "@norish/shared-server/ingredients/barcodes";
import { readGroceryPhoto } from "@norish/shared-server/ingredients/grocery-photo";
import { addPickedToPantry, addToPantry } from "@norish/shared-server/ingredients/pantry";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { isImageBuffer } from "@norish/shared-server/media/storage";
import { pantry } from "@norish/shared-server/realtime/pantry";
import {
  MODEL_MAY_NOT_READ_IMAGES_REFUSAL,
  PantryBarcodeReadSchema,
  PantryFoodSaveSchema,
  PantryIngredientAddSchema,
  PantryIngredientRemoveSchema,
} from "@norish/shared/contracts/zod";
import {
  groupPantryEntries,
  isInPantry,
  pantryStock,
  withStoredUnit,
  withStoredUnits,
} from "@norish/shared/lib/pantry";
import { readerToday } from "@norish/shared/lib/reader-today";

import type { AuthedProcedureContext } from "../../middleware";
import { formDataInputSchema, getFormDataString, getUploadedFile } from "../../form-data";
import { authedProcedure } from "../../middleware";
import { refusedError } from "../../refusal";
import { router } from "../../trpc";

/** The household's Pantry in one round trip, every entry of it. */
const entries = authedProcedure.query(async ({ ctx }): Promise<PantryIngredientDto[]> => {
  return listPantryIngredientsByHousehold(ctx.householdId);
});

/** `entries` for the 0.28 app, which takes each as a food at home: one at home for each food. */
const list = authedProcedure.query(async ({ ctx }): Promise<PantryIngredientDto[]> => {
  const today = readerToday(ctx.readerTimeZone);
  const held = await listPantryIngredientsByHousehold(ctx.householdId);

  return groupPantryEntries(held).flatMap(
    (food) => food.find((entry) => isInPantry(entry, today)) ?? []
  );
});

/** The foods the household's own recipes use that its Pantry does not cover, most used first. */
const suggestions = authedProcedure.query(async ({ ctx }): Promise<PantrySuggestionDto[]> => {
  return listPantrySuggestions(ctx.householdId);
});

/** What a scanned code means to the household: its food and pack size, or null where nothing knows it. */
const readBarcodeProcedure = authedProcedure
  .input(PantryBarcodeReadSchema)
  .query(async ({ ctx, input }): Promise<PantryBarcodeDto | null> => {
    return readBarcode(ctx.householdId, input.code);
  });

const PhotoLocaleSchema = z.string().regex(/^[a-z]{2,3}(-[A-Za-z]{2,8})?$/);

/**
 * The groceries on one photo, for the "to add" list: nothing is saved, and the photo stays in
 * memory. Form fields: `photo`, and the app's `locale` the names come back in.
 */
const readPhoto = authedProcedure
  .input(formDataInputSchema)
  .mutation(async ({ ctx, input }): Promise<PantryPhotoItemDto[]> => {
    if (!(await isAIEnabled())) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "AI features are disabled" });
    }
    const upload = getUploadedFile(input, "photo");
    const locale = PhotoLocaleSchema.safeParse(getFormDataString(input, "locale"));

    if (!upload || !locale.success) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "A photo and a locale are needed" });
    }
    if (upload.size > SERVER_CONFIG.MAX_IMAGE_FILE_SIZE) {
      throw new TRPCError({ code: "PAYLOAD_TOO_LARGE", message: "The photo is too large" });
    }
    const buffer = Buffer.from(await upload.arrayBuffer());

    if (!isImageBuffer(buffer)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "The file is not an image" });
    }

    try {
      const photo = { data: buffer.toString("base64"), mimeType: upload.type };
      const items = await readGroceryPhoto(photo, locale.data);

      log.info({ userId: ctx.user.id, found: items.length }, "Read a grocery photo");

      return items;
    } catch (error) {
      if (!isImageRefusal(error)) throw error;
      throw refusedError(
        "PRECONDITION_FAILED",
        MODEL_MAY_NOT_READ_IMAGES_REFUSAL,
        "The server's AI model may not read images"
      );
    }
  });

/**
 * Puts a typed or picked food in the Pantry, announcing each entry made or added to. The first is
 * under the client's own id where it is new (ADR-0003), else it is the one the add folded into.
 */
async function putIn(
  ctx: Pick<AuthedProcedureContext, "user" | "householdId" | "readerTimeZone">,
  input: PantryIngredientAddInput
) {
  const id = input.id ?? crypto.randomUUID();
  const entry = {
    userId: ctx.user.id,
    householdId: ctx.householdId,
    today: readerToday(ctx.readerTimeZone),
    stock: withStoredUnit(pantryStock(input), await getUnits()),
    barcode: input.barcode ? await barcodeTeaching(input.barcode) : undefined,
  };
  const items =
    "ingredientId" in input
      ? await addPickedToPantry(id, {
          ...entry,
          ingredientId: input.ingredientId,
          recipeIngredientId: input.recipeIngredientId,
        })
      : await addToPantry(id, {
          ...entry,
          name: input.name,
          splitCommas: input.splitCommas,
          oneFood: input.oneFood,
        });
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

  return {
    first: first.item,
    entries: items.map(({ item }) => item),
    removedIds: items.flatMap(({ removedIds }) => removedIds),
  };
}

/** Put a food in, answering its entries as stored and the ids they took the place of. */
const addFood = authedProcedure
  .input(PantryIngredientAddSchema)
  .mutation(async ({ ctx, input }) => {
    const { entries, removedIds } = await putIn(ctx, input);

    return { entries, removedIds };
  });

/** `addFood` for the 0.28 app, which reads the answer as the first entry's id. */
const add = authedProcedure
  .input(PantryIngredientAddSchema)
  .mutation(async ({ ctx, input }) => (await putIn(ctx, input)).first.id);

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
  entries,
  list,
  suggestions,
  readBarcode: readBarcodeProcedure,
  readPhoto,
  addFood,
  add,
  saveFood,
  remove,
});
