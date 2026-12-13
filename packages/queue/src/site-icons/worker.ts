import type { SiteIconJobData } from "@norish/queue/contracts/job-types";
import { fetchMissingSiteIcon } from "@norish/shared-server/media/site-icon";

import { createWorker } from "../create-worker";
import { reportStep } from "../job-steps";
import { QUEUE_NAMES } from "../queue-names";

export function startSiteIconsWorker(): void {
  createWorker<SiteIconJobData>(QUEUE_NAMES.SITE_ICONS, async (job) => {
    await reportStep(job, "running");
    await fetchMissingSiteIcon(job.data.origin);
  });
}
