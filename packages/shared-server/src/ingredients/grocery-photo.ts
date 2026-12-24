/** The groceries on a photo, as the language model sees them (`grocery-photo`). */
import { z } from "zod";

import type { PantryPhotoBox, PantryPhotoItemDto } from "@norish/shared/contracts";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { isHoldablePantryAmount } from "@norish/shared/lib/pantry";
import { readPantryText } from "@norish/shared/lib/pantry-text";

import type { AIImage } from "../ai/runtime/runtime";
import { generateStructured } from "../ai/runtime/runtime";
import { getUnits } from "../config/server-config-loader";

/** Null for anything not of `schema`'s shape; `.catch` would put a `default` in what is asked. */
const orNull = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (schema.safeParse(value).success ? value : null), schema.nullable());

// A thing whose amount or box is not of the shape asked keeps its row.
const photoSchema = z
  .object({
    items: z.array(
      z
        .object({
          name: z.string(),
          amount: orNull(z.string()),
          box: orNull(
            z
              .object({
                left: z.number(),
                top: z.number(),
                right: z.number(),
                bottom: z.number(),
              })
              .strict()
          ),
        })
        .strict()
    ),
  })
  .strict();

/** A box in another unit (pixels, 0-1000) or inside out is worse than none. */
function usableBox(box: PantryPhotoBox | null): PantryPhotoBox | null {
  if (!box || box.right <= box.left || box.bottom <= box.top) return null;

  return Object.values(box).every((edge) => edge >= 0 && edge <= 1) ? box : null;
}

/** What `photo` shows, named in the language of `locale`. Throws whatever the runtime throws. */
export async function readGroceryPhoto(
  photo: AIImage,
  locale: string
): Promise<PantryPhotoItemDto[]> {
  // "de-formal" is a tone of ours, not a language or a region.
  const language = locale.replace(/-(in)?formal$/, "");
  const { items } = await generateStructured({
    prompt: "grocery-photo",
    schema: photoSchema,
    sections: [`LANGUAGE: ${new Intl.DisplayNames(["en"], { type: "language" }).of(language)}`],
    images: [photo],
  });
  const units = await getUnits();

  return items.flatMap(({ name, amount, box }) => {
    const food = name.trim().slice(0, PANTRY_INGREDIENT_NAME_MAX_LENGTH);

    if (!food) return [];
    // Read as the Pantry's field reads it in front of a food; words left over make it unreadable.
    const read = amount ? readPantryText(`${amount} food`, language, units) : null;
    const held = read?.name === "food" && isHoldablePantryAmount(read.amount) ? read : null;

    return {
      name: food,
      amount: held?.amount ?? null,
      unit: held?.amount != null ? held.unit : null,
      box: usableBox(box),
    };
  });
}
