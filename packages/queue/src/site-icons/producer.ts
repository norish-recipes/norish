import type { Queue } from "bullmq";

import type { SiteIconJobData } from "@norish/queue/contracts/job-types";
import { recipeSitesDue } from "@norish/db/repositories/site-icons";
import { urlHost } from "@norish/shared/lib/url-host";

const BATCH_SIZE = 100;

/** A recipe write or a sweep of existing sources, sharing pending jobs by host. */
export async function queueSiteIcons(
  queue: Queue<SiteIconJobData>,
  recipeId?: string
): Promise<void> {
  const origins = await recipeSitesDue(recipeId);

  for (let start = 0; start < origins.length; start += BATCH_SIZE) {
    await queue.addBulk(
      origins.slice(start, start + BATCH_SIZE).map((origin) => ({
        name: "fetch",
        data: { origin },
        opts: { deduplication: { id: urlHost(origin) } },
      }))
    );
  }
}
