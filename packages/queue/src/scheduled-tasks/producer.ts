/**
 * Scheduled Tasks Producer - Application Logic
 *
 * Enqueue logic for scheduled task jobs.
 * Accepts a queue instance - does not manage lifecycle.
 */

import type { Queue } from "bullmq";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { createLogger } from "@norish/shared-server/logger";

import type { ScheduledTaskJobData } from "./tasks";
import { SCHEDULED_TASKS } from "./tasks";

const log = createLogger("queue:scheduled-tasks");

function isKnownTask(data: ScheduledTaskJobData | undefined): boolean {
  return SCHEDULED_TASKS.some((task) => task === data?.taskType);
}

/**
 * What a removed scheduled task leaves behind. Taking its schedule away does
 * not take away the jobs that schedule already put in the queue, so a task
 * type this build no longer knows keeps arriving — and keeps failing, every
 * few seconds, in a Valkey nobody thinks to empty. Clear those out here, where
 * the list of tasks that do exist is already in hand.
 */
async function removeStrandedTasks(queue: Queue<ScheduledTaskJobData>): Promise<void> {
  const queued = await queue.getJobs(["waiting", "delayed", "failed"]);
  const stranded = queued.filter((job) => !isKnownTask(job.data));

  for (const job of stranded) {
    await job.remove().catch((err: unknown) => {
      log.warn({ err, jobId: job.id }, "Could not remove a stranded scheduled task");
    });
  }

  if (stranded.length > 0) {
    log.info(
      {
        count: stranded.length,
        taskTypes: [...new Set(stranded.map((job) => job.data?.taskType))],
      },
      "Removed scheduled tasks this build no longer knows"
    );
  }
}

/**
 * Register every scheduled task as a Job Scheduler. Called once during server
 * startup.
 */
export async function initializeScheduledJobs(queue: Queue<ScheduledTaskJobData>): Promise<void> {
  // Remove every existing schedule first, so a task this build dropped stops running.
  const existing = await queue.getJobSchedulers();

  for (const job of existing) {
    await queue.removeJobScheduler(job.key);
  }
  await removeStrandedTasks(queue);

  // A Demo Instance resets every hour: no nightly job and no catalogue refresh is worth running.
  if (SERVER_CONFIG.DEMO_MODE) {
    log.info("Demo Instance: no scheduled tasks registered");

    return;
  }

  for (const taskType of SCHEDULED_TASKS) {
    await queue.upsertJobScheduler(
      taskType,
      { pattern: SERVER_CONFIG.SCHEDULER_CRON },
      { name: taskType, data: { taskType } }
    );
  }

  // Discover existing recipes on upgrade and retry missed sites on later scheduled runs.
  await queue.add(
    "site-icon-lookup",
    { taskType: "site-icon-lookup" },
    {
      deduplication: { id: "boot-site-icon-lookup" },
    }
  );

  // The first boot seeds the catalogue before the server starts; every boot
  // still asks once here, so a seed that failed at boot is retried without
  // waiting for the nightly run. The fetch is conditional, so asking about a seed
  // already applied costs one small request. Once is once: while the ask is
  // still queued or running (a dev server restarts on every saved file), a
  // second boot's ask is deduplicated onto it; BullMQ frees the id once the
  // ask finishes, so the next boot asks again.
  await queue.add(
    "ingredient-catalogue-refresh",
    { taskType: "ingredient-catalogue-refresh" },
    { deduplication: { id: "boot-ingredient-catalogue-refresh" } }
  );

  log.info({ pattern: SERVER_CONFIG.SCHEDULER_CRON }, "Scheduled tasks registered");
}
