import type { Queue } from "bullmq";

import type { SiteIconJobData } from "@norish/queue/contracts/job-types";
import { recipeSitesDue } from "@norish/db/repositories/site-icons";
import { urlHost } from "@norish/shared/lib/url-host";

/** A recipe write or a sweep of existing sources, sharing pending jobs by host. */
export async function queueSiteIcons(
  queue: Queue<SiteIconJobData>,
  recipeId?: string
): Promise<void> {
  const origins = await recipeSitesDue(recipeId);

  for (let start = 0; start < origins.length; start += 100) {
    await queue.addBulk(
      origins.slice(start, start + 100).map((origin) => ({
        name: "fetch",
        data: { origin },
        opts: { deduplication: { id: urlHost(origin) } },
      }))
    );
  }
}
