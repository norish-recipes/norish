import type JSZip from "jszip";

import type { CookbookFiling, ImportProgressListener } from "@norish/shared-server/archive/parser";
import type {
  ArchiveImportError,
  ArchiveImportNote,
  RecipeDashboardDTO,
} from "@norish/shared/contracts";
import { getRecipeHouseholdIds } from "@norish/db/repositories/recipes";
import { announceUsableRecipe } from "@norish/queue/enrichment/announce";
import { ArchiveLimitError, loadArchive } from "@norish/shared-server/archive/limits";
import {
  ArchiveFormat,
  calculateBatchSize,
  getArchiveInfo,
  importArchive as runArchiveImport,
} from "@norish/shared-server/archive/parser";
import { trpcLogger as log } from "@norish/shared-server/logger";
import { archive } from "@norish/shared-server/realtime/archive";
import {
  acrossShares,
  cookbookAudience,
  policyAudience,
  shareAudiences,
  sharedCard,
} from "@norish/shared-server/realtime/audience";
import { cookbooks } from "@norish/shared-server/realtime/cookbooks";
import { recipes } from "@norish/shared-server/realtime/recipes";
import { ARCHIVE_LIMIT_CODE } from "@norish/shared/contracts/uploads";

import type { AuthedProcedureContext } from "../../middleware";
import { formDataInputSchema, getUploadedFile } from "../../form-data";
import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";

/**
 * Import recipes from an archive (Norish .norishrecipes, Mela .melarecipes,
 * Paprika .paprikarecipes, MyRecipeBox .rtk, or Mealie/Tandoor/Recipe Keeper .zip export).
 */
const importArchive = authedProcedure
  .input(formDataInputSchema)
  .mutation(async ({ ctx, input }) => {
    log.debug({ userId: ctx.user.id }, "Starting archive import");

    const file = getUploadedFile(input, "file");

    if (!file) {
      log.warn({ userId: ctx.user.id }, "Archive import: no file in FormData");

      return { success: false, error: "No file provided" };
    }

    // Validate file name - accept .norishrecipes, .melarecipes, .paprikarecipes, .rtk, and .zip
    const fileName = file.name.toLowerCase();
    const isNorish = fileName.endsWith(".norishrecipes");
    const isMela = fileName.endsWith(".melarecipes");
    const isPaprikaRecipes = fileName.endsWith(".paprikarecipes");
    const isMyRecipeBox = fileName.endsWith(".rtk");
    const isZip = fileName.endsWith(".zip");

    log.debug(
      { userId: ctx.user.id, fileName: file.name, size: file.size },
      "Archive file received"
    );

    if (!isNorish && !isMela && !isPaprikaRecipes && !isMyRecipeBox && !isZip) {
      log.warn({ userId: ctx.user.id, fileName: file.name }, "Archive import: invalid file type");

      return {
        success: false,
        error:
          "Invalid file type. Expected .norishrecipes, .melarecipes, .paprikarecipes, .rtk, or .zip file.",
      };
    }

    try {
      // Parse archive and detect format + count using shared function
      const buffer = Buffer.from(await file.arrayBuffer());

      const zip = await loadArchive(buffer);

      const { format, count: total } = await getArchiveInfo(zip);

      log.debug({ userId: ctx.user.id, format, total }, "Archive format detected");

      if (format === ArchiveFormat.UNKNOWN) {
        log.warn({ userId: ctx.user.id, fileName: file.name }, "Archive import: unknown format");

        return {
          success: false,
          error:
            "Unknown archive format. Expected .norishrecipes, .melarecipes, .paprikarecipes, .rtk, or a Mealie, Tandoor or Recipe Keeper .zip export",
        };
      }

      if (total === 0) {
        log.warn({ userId: ctx.user.id, format }, "Archive import: no recipes found");

        return { success: false, error: "No recipes found in archive" };
      }

      log.info(
        { userId: ctx.user.id, fileName: file.name, total },
        "Archive validated, starting async import"
      );

      // Run import in background (fire-and-forget)
      runArchiveImportAsync(ctx, zip, total).catch((err) => {
        log.error({ err, userId: ctx.user.id }, "Archive import failed");
        void archive.publish(
          "archiveCompleted",
          { imported: 0, notes: [], errors: [{ file: "archive", error: String(err) }] },
          { userId: ctx.user.id }
        );
      });

      return { success: true, total };
    } catch (error) {
      if (error instanceof ArchiveLimitError) {
        log.warn({ userId: ctx.user.id, fileName: file.name }, "Archive import: over the limits");

        return { success: false, error: error.message, code: ARCHIVE_LIMIT_CODE };
      }

      const message = error instanceof Error ? error.message : "Failed to parse archive";

      log.error({ userId: ctx.user.id, error }, "Failed to parse archive");

      return { success: false, error: message };
    }
  });

/**
 * Run the archive import asynchronously, emitting progress events.
 * The parser detects the format and picks the reader for it.
 */
async function runArchiveImportAsync(
  ctx: Pick<AuthedProcedureContext, "user" | "householdId" | "isServerAdmin">,
  zip: JSZip,
  total: number
): Promise<void> {
  const { householdId, isServerAdmin } = ctx;
  const userId = ctx.user.id;
  const allImported: RecipeDashboardDTO[] = [];
  const allErrors: ArchiveImportError[] = [];
  const allNotes: ArchiveImportNote[] = [];
  // Calculate dynamic batch size based on total
  const batchSize = Math.max(1, calculateBatchSize(total));

  // Batch accumulators
  let batchRecipes: RecipeDashboardDTO[] = [];
  let batchErrors: ArchiveImportError[] = [];
  let batchFilings: Array<{ recipeId: string; filing: CookbookFiling }> = [];

  // Landed recipes reach the household a batch at a time, and so do the
  // cookbooks the import filed them into: a cookbook it made appears, and
  // each filing refreshes what it touched, as for a recipe filed by hand.
  // Each reaches whoever may see it when it is published, from its row's household then.
  const publishBatch = async () => {
    const landed = batchRecipes;
    const filings = batchFilings;

    batchRecipes = [];
    batchFilings = [];

    const households = await getRecipeHouseholdIds(landed.map(({ id }) => id));

    for (const household of new Set(households.values())) {
      const batch = landed.filter(({ id }) => households.get(id) === household);

      void recipes.publish(
        "recipeBatchCreated",
        { recipes: batch },
        await policyAudience(household)
      );
      // The imported ratings are the household's own: a receiving household's cards carry none.
      for (const shared of await shareAudiences(household)) {
        void recipes.publish("recipeBatchCreated", { recipes: batch.map(sharedCard) }, shared);
      }
    }

    for (const { recipeId, filing } of filings) {
      const audience = await acrossShares(await cookbookAudience(filing.cookbookId));

      if (!audience) continue;
      if (filing.created) void cookbooks.publish("created", { cookbook: filing.created }, audience);
      void cookbooks.publish(
        "membershipChanged",
        { cookbookId: filing.cookbookId, recipeIds: [recipeId], isMember: true },
        audience
      );
    }
  };

  let current = 0;

  const onProgress: ImportProgressListener = (currentCount, recipe, error, note, landed) => {
    current = currentCount;

    // An archive recipe enters the same automatic flow as one from any other
    // import path, as soon as it lands; what it overwrote was announced when
    // it was first made. A failed announcement never fails the import.
    const inserted = landed?.inserted;

    if (inserted) {
      announceUsableRecipe(inserted, { userId, householdId }).catch((err) =>
        log.warn({ err, recipeId: inserted.recipeId }, "Failed to announce archive recipe")
      );
    }

    if (recipe) {
      batchRecipes.push(recipe);
      allImported.push(recipe);

      for (const filing of landed?.cookbooks ?? []) {
        batchFilings.push({ recipeId: recipe.id, filing });
      }
    }

    if (error) {
      batchErrors.push(error);
      allErrors.push(error);
    }

    if (note) {
      allNotes.push(note);
    }

    // Emit on batch boundaries or completion
    // Always emit progress, even when nothing landed in this batch
    const shouldEmit = current % batchSize === 0 || current === total;

    if (shouldEmit) {
      const batchLanded = batchRecipes.length;

      // Emit recipe batch to household (so all members see new recipes)
      void publishBatch();

      // Always emit progress to importing user
      void archive.publish(
        "archiveProgress",
        {
          current,
          total,
          imported: allImported.length,
          errors: batchErrors,
        },
        { userId }
      );

      log.debug(
        {
          current,
          total,
          imported: allImported.length,
          notes: allNotes.length,
          batchSize: batchLanded,
          errors: batchErrors.length,
        },
        "Archive import progress"
      );

      // Reset batch accumulators
      batchErrors = [];
    }
  };

  try {
    // Import archive (auto-detects format)
    const result = await runArchiveImport({ userId, householdId, isServerAdmin }, zip, onProgress);

    // An archive whose entries outnumber or fall short of its count never
    // reaches the last boundary, so whatever landed since is sent now.
    await publishBatch();

    log.info(
      {
        total,
        batchSize,
        imported: result.imported.length,
        notes: allNotes.length,
        errors: result.errors.length,
      },
      "Archive import complete"
    );
  } catch (err) {
    log.error({ err }, "Archive import failed during processing");
    throw err;
  }

  // Emit completion to importing user only
  void archive.publish(
    "archiveCompleted",
    {
      imported: allImported.length,
      notes: allNotes,
      errors: allErrors,
    },
    { userId }
  );

  log.info(
    { imported: allImported.length, notes: allNotes.length, errors: allErrors.length },
    "Archive import completed"
  );
}

export const archiveRouter = router({
  importArchive,
});
