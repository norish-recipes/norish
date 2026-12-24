import { z } from "zod";

/** The language spoken, as "nl" or "pt-BR". */
export const SpokenLocaleSchema = z.string().regex(/^[a-z]{2,3}(-[a-z0-9]+)*$/i);

export const SpokenPhraseReadSchema = z.object({
  phrase: z.string().trim().min(1).max(2000),
  locale: SpokenLocaleSchema,
});

/** Spoken groceries not added yet, `storeId` where the member picked a Store by hand. */
export const SpokenGroceriesSchema = z
  .array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      unit: z.string().nullable(),
      storeId: z.uuid().nullable(),
    })
  )
  .max(500);
