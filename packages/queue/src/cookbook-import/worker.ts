import { randomUUID } from "node:crypto";
import type { Job } from "bullmq";

import type {
  CookbookImportJobData,
  CookbookImportJobResult,
} from "@norish/queue/contracts/job-types";
import type { CookbookImportItemError } from "@norish/shared/contracts";
import { dashboardRecipe } from "@norish/db";
import { listCategoryNamesForHousehold } from "@norish/db/repositories/categories";
import {
  addRecipesToCookbook,
  createCookbook,
  findOwnCookbookIdByTitle,
  updateCookbook,
} from "@norish/db/repositories/cookbooks";
import { requireQueueApiHandler } from "@norish/queue/api-handlers";
import {
  deleteCookbookSession,
  loadCookbookSession,
  readCookbookMediaBytes,
  readCookbookSectionText,
} from "@norish/shared-server/cookbook-import/index";
import { createLogger } from "@norish/shared-server/logger";
import { saveCookbookImageBytes, saveImageBytes } from "@norish/shared-server/media/storage";
import { acrossShares, cookbookAudience } from "@norish/shared-server/realtime/audience";
import { cookbookImport } from "@norish/shared-server/realtime/cookbook-import";
import { cookbooks } from "@norish/shared-server/realtime/cookbooks";
import { createImportedRecipe } from "@norish/shared-server/recipes/imported-recipe";
import { hasRecipeNameIngredientsAndSteps } from "@norish/shared/lib/helpers";

import { publishImported } from "../announce-import";
import { createWorker } from "../create-worker";
import { announceUsableRecipe } from "../enrichment/announce";
import { importerHouseholdId } from "../importer-household";
import { completeStep, reportStep } from "../job-steps";
import { QUEUE_NAMES } from "../queue-names";

const log = createLogger("worker:cookbook-import");

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildProvenanceNote(title: string, author: string | undefined, page?: number): string {
  const base = author ? `${title} by ${author}` : title;

  return page != null ? `${base} — p. ${page}` : base;
}

export async function processCookbookImportJob(
  job: Job<CookbookImportJobData, CookbookImportJobResult>
): Promise<CookbookImportJobResult> {
  const {
    sessionId,
    userId,
    selectedSectionIds,
    cookbookTitle,
    createCookbook: shouldCreateCb,
  } = job.data;
  const householdId = await importerHouseholdId(userId);
  const extractRecipeWithAI = requireQueueApiHandler("extractRecipeWithAI");

  const errors: CookbookImportItemError[] = [];
  const createdRecipeIds: string[] = [];
  let imported = 0;
  let skipped = 0;
  let resolvedCookbookId: string | undefined;
  let resolvedCookbookTitle: string | undefined;

  const publishProgress = (current: number, total: number, done: boolean) => {
    void cookbookImport.publish(
      "progress",
      {
        sessionId,
        current,
        total,
        imported,
        skipped,
        errors,
        cookbookId: resolvedCookbookId,
        cookbookTitle: resolvedCookbookTitle,
        done,
      },
      { userId }
    );
  };

  try {
    await reportStep(job, "loading-book");
    const meta = await loadCookbookSession(sessionId, userId);
    const selectedSet = new Set(selectedSectionIds);
    const sections = meta.sections.filter((s) => selectedSet.has(s.id));
    const total = sections.length;
    const householdCategories = await listCategoryNamesForHousehold(householdId);

    resolvedCookbookTitle = (cookbookTitle?.trim() || meta.title).trim();
    await completeStep(job, { total, title: meta.title });
    publishProgress(0, total, false);

    let current = 0;

    for (const section of sections) {
      current += 1;
      await reportStep(job, `extracting-recipes:${current}/${total}`);

      try {
        const rawText = await readCookbookSectionText(sessionId, section.textFile);

        if (!rawText.trim()) {
          skipped += 1;
          publishProgress(current, total, false);
          continue;
        }

        const recipeId = randomUUID();
        const html = `<html><body><main><h1>${escapeHtml(section.title)}</h1><p>${escapeHtml(rawText)}</p></main></body></html>`;
        const extracted = await extractRecipeWithAI(html, recipeId, { householdCategories });

        if (!hasRecipeNameIngredientsAndSteps(extracted)) {
          skipped += 1;
          errors.push({
            sectionId: section.id,
            title: section.title,
            message: "No complete recipe (ingredients & steps) detected in this section.",
          });
          publishProgress(current, total, false);
          continue;
        }

        // Persist matched dish photos into Norish's media storage for this recipe.
        const savedImages: Array<{ image: string; order: number }> = [];

        for (let idx = 0; idx < section.imageFiles.length && savedImages.length < 10; idx += 1) {
          const relImg = section.imageFiles[idx];

          if (!relImg) continue;
          try {
            const bytes = await readCookbookMediaBytes(sessionId, relImg);
            const url = await saveImageBytes(bytes, recipeId);

            savedImages.push({ image: url, order: savedImages.length });
          } catch (imgErr) {
            log.warn({ sessionId, recipeId, relImg, err: imgErr }, "Failed to save dish photo");
          }
        }

        const provenanceNote = buildProvenanceNote(meta.title, meta.author, section.page);
        const existingTags = extracted.tags ?? [];
        const hasBookTag = existingTags.some(
          (t) => t.name.trim().toLowerCase() === meta.title.trim().toLowerCase()
        );

        const recipeToStore = {
          ...extracted,
          provenanceNote: extracted.provenanceNote ?? provenanceNote,
          images: savedImages.length > 0 ? savedImages : extracted.images,
          tags: hasBookTag ? existingTags : [{ name: meta.title }, ...existingTags],
        };

        const created = await createImportedRecipe(recipeId, userId, householdId, recipeToStore);

        if (created) {
          createdRecipeIds.push(created.recipeId);
          imported += 1;
          const dto = await dashboardRecipe(created.recipeId);

          if (dto) await publishImported(dto, { pendingRecipeId: recipeId });
          await announceUsableRecipe(created, { userId, householdId });
        } else {
          skipped += 1;
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to extract recipe";

        log.warn({ sessionId, sectionId: section.id, err }, "Cookbook section import failed");
        errors.push({ sectionId: section.id, title: section.title, message });
      }

      publishProgress(current, total, false);
    }

    await completeStep(job, {
      imported,
      skipped,
      failed: errors.length,
    });

    if (shouldCreateCb && resolvedCookbookTitle && createdRecipeIds.length > 0) {
      await reportStep(job, "filing-cookbook");
      const existingId = await findOwnCookbookIdByTitle(userId, resolvedCookbookTitle);

      if (existingId) {
        resolvedCookbookId = existingId;
      } else {
        const createdCb = await createCookbook({ userId, title: resolvedCookbookTitle });

        resolvedCookbookId = createdCb.id;

        if (meta.coverFile) {
          try {
            const coverBytes = await readCookbookMediaBytes(sessionId, meta.coverFile);
            const coverUrl = await saveCookbookImageBytes(coverBytes, createdCb.id);

            await updateCookbook(
              createdCb.id,
              { title: createdCb.title, image: coverUrl },
              createdCb.version
            );
          } catch (coverErr) {
            log.warn(
              { sessionId, cookbookId: createdCb.id, err: coverErr },
              "Failed to save cookbook cover"
            );
          }
        }

        const cbAudience = await acrossShares(await cookbookAudience(createdCb.id));

        if (cbAudience) {
          void cookbooks.publish("created", { cookbook: createdCb }, cbAudience);
        }
      }

      await addRecipesToCookbook(resolvedCookbookId, createdRecipeIds);

      const cbAudience = await acrossShares(await cookbookAudience(resolvedCookbookId));

      if (cbAudience) {
        void cookbooks.publish(
          "membershipChanged",
          { cookbookId: resolvedCookbookId, recipeIds: createdRecipeIds, isMember: true },
          cbAudience
        );
      }
      await completeStep(job, {
        cookbookId: resolvedCookbookId,
        count: createdRecipeIds.length,
      });
    }

    publishProgress(total, total, true);

    return {
      recipeIds: createdRecipeIds,
      cookbookId: resolvedCookbookId,
      imported,
      skipped,
      failed: errors.length,
    };
  } finally {
    await reportStep(job, "cleanup").catch(() => undefined);
    await deleteCookbookSession(sessionId).catch(() => undefined);
    await completeStep(job).catch(() => undefined);
  }
}

export function startCookbookImportWorker() {
  return createWorker<CookbookImportJobData>(QUEUE_NAMES.COOKBOOK_IMPORT, processCookbookImportJob);
}
