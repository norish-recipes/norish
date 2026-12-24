import { z } from "zod";

/** The language spoken, as "nl" or "pt-BR". */
export const SpokenLocaleSchema = z.string().regex(/^[a-z]{2,3}(-[a-z0-9]+)*$/i);

export const SpokenPhraseReadSchema = z.object({
  phrase: z.string().trim().min(1).max(2000),
  locale: SpokenLocaleSchema,
});
