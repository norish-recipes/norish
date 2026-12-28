import { randomUUID } from "node:crypto";
import type { Queue } from "bullmq";

import type {
  AddCookbookImportJobResult,
  CookbookImportJobData,
  CookbookImportJobResult,
} from "@norish/queue/contracts/job-types";
import { createLogger } from "@norish/shared-server/logger";

const log = createLogger("queue:cookbook-import");

export async function addCookbookImportJob(
  queue: Queue<CookbookImportJobData, CookbookImportJobResult>,
  data: CookbookImportJobData
): Promise<AddCookbookImportJobResult> {
  const jobId = randomUUID();

  log.debug(
    { sessionId: data.sessionId, selectedCount: data.selectedSectionIds.length, jobId },
    "Adding cookbook import job"
  );

  const job = await queue.add("cookbook-import", data, {
    jobId,
    deduplication: { id: `cookbook-import_${data.sessionId}` },
  });

  if (job.id && job.id !== jobId) {
    log.warn(
      { sessionId: data.sessionId, existingJobId: job.id },
      "Duplicate cookbook import job rejected"
    );

    return { status: "duplicate", existingJobId: job.id };
  }

  log.info({ jobId: job.id, sessionId: data.sessionId }, "Cookbook import job added to queue");

  return { status: "queued", job };
}
