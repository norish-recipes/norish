import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { addCookbookImportJob } from "@norish/queue/cookbook-import/producer";
import { getQueues } from "@norish/queue/registry";
import { isAIEnabled } from "@norish/shared-server/config/server-config-loader";
import {
  deleteCookbookSession,
  DRMProtectedCookbookError,
  loadCookbookSession,
  MAX_COOKBOOK_UPLOAD_BYTES,
  parseCookbookUpload,
} from "@norish/shared-server/cookbook-import/index";
import { trpcLogger as log } from "@norish/shared-server/logger";

import { formDataInputSchema, getUploadedFile } from "../../form-data";
import { authedProcedure } from "../../middleware";
import { router } from "../../trpc";

/**
 * Phase 1: Accept an uploaded EPUB or PDF, unpack its sections and photos
 * into a short-lived staged session, and return a preview for user selection.
 */
const preview = authedProcedure.input(formDataInputSchema).mutation(async ({ ctx, input }) => {
  if (!(await isAIEnabled())) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "An AI provider must be configured to import EPUB/PDF cookbooks.",
    });
  }

  const file = getUploadedFile(input, "file");

  if (!file) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "No cookbook file provided." });
  }

  const lower = file.name.toLowerCase();

  if (!lower.endsWith(".epub") && !lower.endsWith(".pdf")) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Unsupported file type. Please upload an .epub or .pdf cookbook.",
    });
  }

  if (file.size > MAX_COOKBOOK_UPLOAD_BYTES) {
    throw new TRPCError({
      code: "PAYLOAD_TOO_LARGE",
      message: "Cookbook file exceeds the 100 MB upload limit.",
    });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await parseCookbookUpload(buffer, file.name, ctx.user.id);

    log.info(
      {
        userId: ctx.user.id,
        sessionId: result.sessionId,
        format: result.format,
        sections: result.sections.length,
      },
      "Cookbook preview staged"
    );

    return result;
  } catch (err) {
    if (err instanceof DRMProtectedCookbookError) {
      throw new TRPCError({ code: "BAD_REQUEST", message: err.message });
    }
    const message = err instanceof Error ? err.message : "Failed to inspect cookbook file.";

    log.error({ userId: ctx.user.id, err }, "Cookbook preview failed");
    throw new TRPCError({ code: "BAD_REQUEST", message });
  }
});

/**
 * Phase 2: Enqueue background extraction for the user's confirmed section selection.
 */
const start = authedProcedure
  .input(
    z.object({
      sessionId: z.uuid(),
      selectedSectionIds: z.array(z.string().min(1)).min(1),
      cookbookTitle: z.string().trim().max(200).optional(),
      createCookbook: z.boolean().default(true),
    })
  )
  .mutation(async ({ ctx, input }) => {
    if (!(await isAIEnabled())) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "An AI provider must be configured to import EPUB/PDF cookbooks.",
      });
    }

    const meta = await loadCookbookSession(input.sessionId, ctx.user.id).catch(() => null);

    if (!meta) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Cookbook preview session expired or was not found. Please upload again.",
      });
    }

    const validIds = new Set(meta.sections.map((s) => s.id));
    const filteredIds = input.selectedSectionIds.filter((id) => validIds.has(id));

    if (filteredIds.length === 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Please select at least one section to import.",
      });
    }

    const queued = await addCookbookImportJob(getQueues().cookbookImport, {
      sessionId: input.sessionId,
      userId: ctx.user.id,
      selectedSectionIds: filteredIds,
      cookbookTitle: input.cookbookTitle?.trim() || meta.title,
      createCookbook: input.createCookbook,
    });

    if (queued.status === "duplicate") {
      throw new TRPCError({
        code: "CONFLICT",
        message: "This cookbook import is already in progress.",
      });
    }

    return {
      sessionId: input.sessionId,
      jobId: queued.job.id ?? input.sessionId,
      total: filteredIds.length,
    };
  });

/** Discard a staged Phase 1 preview if the user cancels before starting. */
const cancelPreview = authedProcedure
  .input(z.object({ sessionId: z.uuid() }))
  .mutation(async ({ ctx, input }) => {
    const meta = await loadCookbookSession(input.sessionId, ctx.user.id).catch(() => null);

    if (meta) {
      await deleteCookbookSession(input.sessionId);
    }

    return { cancelled: true };
  });

export const cookbookImportProcedures = router({
  preview,
  start,
  cancelPreview,
});
