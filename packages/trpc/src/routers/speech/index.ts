/** Speaking, for the Pantry and the Groceries alike. Nothing here logs or stores the words. */
import { TRPCError } from "@trpc/server";

import { isTranscriptionConfigured } from "@norish/shared-server/config/server-config-loader";
import {
  hearClip,
  readSpokenFoods,
  SpokenClipError,
} from "@norish/shared-server/ingredients/spoken-phrase";
import { trpcLogger as log } from "@norish/shared-server/logger";
import {
  SpokenGroceriesSchema,
  SpokenLocaleSchema,
  SpokenPhraseReadSchema,
} from "@norish/shared/contracts/zod";

import { assertAIEnabled, readClipUpload } from "../../ai-uploads";
import { formDataInputSchema, getFormDataString, getUploadedFile } from "../../form-data";
import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";
import { plannedStores } from "../groceries/groceries-helpers";

/** The foods one phrase names, each in the words said. A mutation, so the words stay out of URLs. */
const readPhrase = authedProcedure
  .input(SpokenPhraseReadSchema)
  .mutation(async ({ ctx, input }): Promise<string[]> => {
    await assertAIEnabled();
    const foods = await readSpokenFoods(input.phrase, input.locale);

    log.info({ userId: ctx.user.id, found: foods.length }, "Read a spoken phrase");

    return foods;
  });

/** The words of one clip. Form fields: `clip`, and the spoken `locale`. */
const hear = authedProcedure
  .input(formDataInputSchema)
  .mutation(async ({ ctx, input }): Promise<string> => {
    if (!(await isTranscriptionConfigured())) {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Transcription is not set up" });
    }
    const upload = getUploadedFile(input, "clip");
    const locale = SpokenLocaleSchema.safeParse(getFormDataString(input, "locale"));

    if (!upload || !locale.success) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "A clip and its language are needed" });
    }
    const clip = await readClipUpload(upload);

    try {
      const text = await hearClip(clip, locale.data);

      log.info({ userId: ctx.user.id }, "Heard a spoken clip");

      return text;
    } catch (error) {
      if (!(error instanceof SpokenClipError)) throw error;
      throw new TRPCError({
        code: error.reason === "too-long" ? "PAYLOAD_TOO_LARGE" : "BAD_REQUEST",
        message: error.message,
      });
    }
  });

/** The Store each grocery heard goes to if added now, as `groceries.create` files it. */
const groceryStores = authedProcedure
  .input(SpokenGroceriesSchema)
  .query(({ ctx, input }) => plannedStores(ctx, input));

export const speechRouter = router({ readPhrase, hear, groceryStores });
