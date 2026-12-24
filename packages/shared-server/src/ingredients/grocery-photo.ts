/** The groceries on a photo, as the language model sees them (`grocery-photo`). */
import { z } from "zod";

import type { UnitsMap } from "@norish/config/zod/server-config";
import type { PantryPhotoBox, PantryPhotoItemDto } from "@norish/shared/contracts";
import { PANTRY_INGREDIENT_NAME_MAX_LENGTH } from "@norish/shared/contracts/zod";
import { parseGroceryLine, STAND_IN_FOOD } from "@norish/shared/lib/ingredient-line";
import { isHoldablePantryAmount, roundPantryAmount } from "@norish/shared/lib/pantry";

import type { AIImage } from "../ai/runtime/runtime";
import { languageSection } from "../ai/prompts/sections";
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

/** A box narrower or lower than this share of the photo is a sliver; the smallest kiwi measured .03. */
const MIN_SIDE = 0.01;
/** One that covers more than this share points at the whole photo; a pack held close measured .57. */
const MAX_AREA = 0.95;

/** A box in another unit (pixels, 0-1000), inside out, a sliver or the whole photo is worse than none. */
function usableBox(box: PantryPhotoBox | null): PantryPhotoBox | null {
  if (!box || !Object.values(box).every((edge) => edge >= 0 && edge <= 1)) return null;
  const width = box.right - box.left;
  const height = box.bottom - box.top;

  return Math.min(width, height) >= MIN_SIDE && width * height <= MAX_AREA ? box : null;
}

/** A whole count, or a number and a word: "24.12" may be a date, "1.000 g" one gram or a thousand. */
const AMOUNT = /^(?:\d+|\d+(?:[.,]\d{1,2})?\s*(\p{L}\D*))$/u;

/** An amount written alone, by the parse behind the Pantry's field: a number, or one and a unit. */
function readAmount(written: string | null, units: UnitsMap) {
  const none = { amount: null, unit: null };
  const match = AMOUNT.exec(written?.trim() ?? "");
  const line = match && parseGroceryLine(`${match[0]} ${STAND_IN_FOOD}`, units);

  if (line?.name !== STAND_IN_FOOD || line.amount === null || (match?.[1] && !line.unit)) {
    return none;
  }
  const amount = roundPantryAmount(line.amount);

  return isHoldablePantryAmount(amount) ? { amount, unit: line.unit } : none;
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
    sections: [languageSection(language)],
    images: [photo],
  });
  const units = await getUnits();

  return items.flatMap(({ name, amount, box }) => {
    const food = name.trim().slice(0, PANTRY_INGREDIENT_NAME_MAX_LENGTH);

    if (!food) return [];

    return { name: food, ...readAmount(amount, units), box: usableBox(box) };
  });
}
