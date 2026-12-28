/**
 * Job Step Reporting
 *
 * Workers report their processing steps so the admin job monitor can show a
 * per-attempt pipeline view: which steps ran on each attempt, how long they
 * took, and where a given attempt failed. Progress keeps one timeline per
 * attempt (retries no longer overwrite earlier attempts); job.log keeps a
 * plain-text step history as a fallback.
 */

import type { Job } from "bullmq";

import type { ModelUse } from "@norish/shared-server/ai/runtime/model-use-ledger";
import { createLogger } from "@norish/shared-server/logger";

import type { QueueName } from "./queue-names";
import { QUEUE_NAMES } from "./queue-names";

const log = createLogger("queue:job-steps");

export interface JobStepEvent {
  id: string;
  startedAt: number;
  endedAt?: number;
  /** Small JSON-able summary recorded when the step completed */
  detail?: unknown;
  /** The model requests the step made, where a job counts them per step as well as per attempt */
  models?: ModelUse[];
}

export interface JobAttemptTimeline {
  /** 1-based attempt number (job.attemptsMade + 1 at processing time) */
  attempt: number;
  timeline: JobStepEvent[];
  /** Every model request the attempt made, in order, as the AI Runtime recorded it */
  models?: ModelUse[];
}

export interface JobStepProgress {
  /** Current step id (shown in the jobs table) */
  step: string;
  updatedAt: number;
  /** One timeline per attempt, in attempt order */
  attempts: JobAttemptTimeline[];
}

/**
 * Declared step sequence per queue, in execution order. Used to render
 * steps that never ran (skipped/pending) in the pipeline view. Timeline
 * ids are matched on their base id (the part before ":"), so dynamic ids
 * like "creating-recipes:2/5" map onto "creating-recipes".
 */
export const JOB_PIPELINES: Record<QueueName, string[]> = {
  [QUEUE_NAMES.RECIPE_IMPORT]: [
    "dedupe-check",
    "fetch-allergies",
    "parsing",
    "saving",
    "post-processing",
  ],
  [QUEUE_NAMES.IMAGE_IMPORT]: ["preparing-images", "ai-extraction", "saving"],
  [QUEUE_NAMES.PASTE_IMPORT]: ["parsing-text", "creating-recipes", "saving", "post-processing"],
  [QUEUE_NAMES.COOKBOOK_IMPORT]: [
    "loading-book",
    "extracting-recipes",
    "filing-cookbook",
    "cleanup",
  ],
  [QUEUE_NAMES.NUTRITION_ESTIMATION]: ["ai-request", "saving"],
  [QUEUE_NAMES.AUTO_TAGGING]: ["ai-request", "saving"],
  [QUEUE_NAMES.AUTO_CATEGORIZATION]: ["ai-request", "saving"],
  [QUEUE_NAMES.ALLERGY_DETECTION]: ["ai-request", "saving"],
  [QUEUE_NAMES.RECIPE_PROVENANCE]: ["ai-request", "saving"],
  [QUEUE_NAMES.INGREDIENT_LINKING]: ["ai-request", "saving"],
  [QUEUE_NAMES.IMAGE_GENERATION]: ["ai-request", "saving"],
  // CalDAV runs either a sync or a delete flow; no fixed sequence
  [QUEUE_NAMES.CALDAV_SYNC]: [],
  [QUEUE_NAMES.SCHEDULED_TASKS]: ["running"],
  [QUEUE_NAMES.STORE_LOOKUP]: ["searching", "reading-product", "saving-link"],
  // One step per food, "asking-ai:3/12", each carrying what came of it.
  [QUEUE_NAMES.INGREDIENT_REVIEW]: ["asking-ai"],
  // One step per food, "drawing-icon:3/12", each carrying what came of it.
  [QUEUE_NAMES.INGREDIENT_ICONS]: ["drawing-icon"],
  // One step per food, "filling-gaps:3/12", each carrying what came of it.
  [QUEUE_NAMES.INGREDIENT_FILL]: ["filling-gaps"],
  [QUEUE_NAMES.ENRICH_ALL]: ["running"],
};

/**
 * Parse a progress value into step progress, if it has the expected shape.
 */
export function readStepProgress(progress: unknown): JobStepProgress | null {
  if (
    typeof progress !== "object" ||
    progress === null ||
    !("step" in progress) ||
    typeof (progress as { step: unknown }).step !== "string"
  ) {
    return null;
  }

  const parsed = progress as Partial<JobStepProgress>;

  return {
    step: parsed.step as string,
    updatedAt: parsed.updatedAt ?? 0,
    attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
  };
}

/**
 * Extract the current step id from a job's progress value, if present.
 */
export function getJobStep(progress: unknown): string | null {
  return readStepProgress(progress)?.step ?? null;
}

/** Deep-copy the recorded attempts so we can mutate before persisting. */
function cloneAttempts(job: Job): JobAttemptTimeline[] {
  const prev = readStepProgress(job.progress);

  if (!prev) return [];

  return prev.attempts.map((entry) => ({
    attempt: entry.attempt,
    timeline: entry.timeline.map((event) => ({ ...event })),
    ...(entry.models ? { models: entry.models.map((use) => ({ ...use })) } : {}),
  }));
}

/** Get (or create) the timeline entry for the job's current attempt. */
function currentAttemptEntry(attempts: JobAttemptTimeline[], job: Job): JobAttemptTimeline {
  const attemptNumber = job.attemptsMade + 1;
  let entry = attempts.find((a) => a.attempt === attemptNumber);

  if (!entry) {
    entry = { attempt: attemptNumber, timeline: [] };
    attempts.push(entry);
  }

  return entry;
}

/** Whether two details can be merged rather than one replacing the other. */
function isMergeable(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** For each job a worker here is running, whether an administrator cancelled it. */
const cancelChecks = new WeakMap<Job, () => boolean>();

/**
 * Registered by the worker for each job it starts, so the job's next step
 * report stops it once cancelled: a step boundary is where work that does not
 * watch its abort signal stops.
 */
export function stopAtNextStepOnceCancelled(job: Job, cancelled: () => boolean): void {
  cancelChecks.set(job, cancelled);
}

/**
 * Report that the job is entering a new processing step.
 *
 * A step may carry a detail from the start — what the step was given to work
 * with, rather than what it produced — so the pipeline view and the job log
 * still name it when the step goes on to fail. `completeStep` merges its own
 * detail on top rather than replacing it.
 *
 * Best-effort: monitoring must never fail the job itself. A job an
 * administrator cancelled stops here instead of entering the step.
 */
export async function reportStep(job: Job, step: string, detail?: unknown): Promise<void> {
  if (cancelChecks.get(job)?.()) throw new Error(`Cancelled before ${step}`);

  try {
    const now = Date.now();
    const attempts = cloneAttempts(job);
    const entry = currentAttemptEntry(attempts, job);
    const last = entry.timeline[entry.timeline.length - 1];

    if (last && last.endedAt === undefined) {
      last.endedAt = now;
    }

    entry.timeline.push({ id: step, startedAt: now, detail });

    const progress: JobStepProgress = { step, updatedAt: now, attempts };
    const note = detail === undefined ? "" : ` ${JSON.stringify(detail)}`;

    const results = await Promise.allSettled([
      job.updateProgress(progress),
      job.log(`${new Date().toISOString()} [attempt ${entry.attempt}] ${step}${note}`),
    ]);

    for (const result of results) {
      if (result.status === "rejected") {
        log.debug({ err: result.reason, jobId: job.id, step }, "Failed to report job step");
      }
    }
  } catch (err) {
    log.debug({ err, jobId: job.id, step }, "Failed to report job step");
  }
}

/**
 * Mark the current step as completed, optionally attaching a small
 * JSON-able summary shown in the pipeline view (e.g. {alreadyExists: false}).
 * A plain object is merged onto whatever `reportStep` already recorded.
 * Best-effort: never throws.
 */
export async function completeStep(job: Job, detail?: unknown): Promise<void> {
  try {
    const now = Date.now();
    const prev = readStepProgress(job.progress);

    if (!prev) return;

    const attempts = cloneAttempts(job);
    const entry = currentAttemptEntry(attempts, job);
    const last = entry.timeline[entry.timeline.length - 1];

    if (!last) return;

    last.endedAt = now;

    if (detail !== undefined) {
      last.detail =
        isMergeable(last.detail) && isMergeable(detail) ? { ...last.detail, ...detail } : detail;
    }

    await job.updateProgress({
      step: prev.step,
      updatedAt: now,
      attempts,
    } satisfies JobStepProgress);
  } catch (err) {
    log.debug({ err, jobId: job.id }, "Failed to complete job step");
  }
}

/**
 * Record steps that have already run, in one write. For a job with many short
 * steps: progress is one value, rewritten whole on every write and copied into
 * the queue's event stream each time, so a write per step stores the square
 * of the step count. Each step is still logged on its own.
 * Best-effort: never throws.
 */
export async function recordCompletedSteps(
  job: Job,
  steps: readonly (JobStepEvent & { endedAt: number })[]
): Promise<void> {
  const last = steps[steps.length - 1];

  if (!last) return;

  try {
    const attempts = cloneAttempts(job);
    const entry = currentAttemptEntry(attempts, job);

    entry.timeline.push(...steps.map((step) => ({ ...step })));

    const results = await Promise.allSettled([
      job.updateProgress({
        step: last.id,
        updatedAt: Date.now(),
        attempts,
      } satisfies JobStepProgress),
      ...steps.map((step) =>
        job.log(
          `${new Date(step.endedAt).toISOString()} [attempt ${entry.attempt}] ${step.id}` +
            (step.detail === undefined ? "" : ` ${JSON.stringify(step.detail)}`)
        )
      ),
    ]);

    for (const result of results) {
      if (result.status === "rejected") {
        log.debug({ err: result.reason, jobId: job.id }, "Failed to record completed job steps");
      }
    }
  } catch (err) {
    log.debug({ err, jobId: job.id }, "Failed to record completed job steps");
  }
}

/**
 * Record which models the current attempt asked, so the job monitor can say
 * "jev" or "openai" beside the job. Written once, when the attempt settles,
 * so it never races a step report. Best-effort: never throws.
 */
export async function recordModelUses(job: Job, models: ModelUse[]): Promise<void> {
  try {
    const now = Date.now();
    const prev = readStepProgress(job.progress);
    const attempts = cloneAttempts(job);
    const entry = currentAttemptEntry(attempts, job);

    entry.models = models.map((use) => ({ ...use }));

    await job.updateProgress({
      step: prev?.step ?? "",
      updatedAt: now,
      attempts,
    } satisfies JobStepProgress);
  } catch (err) {
    log.debug({ err, jobId: job.id }, "Failed to record the job's model uses");
  }
}
