import type { RemovedShareLink } from "@norish/db/repositories/share-link-helpers";
import type {
  ShareLinkLifecycleEventDto,
  ShareLinkSummaryDto,
} from "@norish/shared/contracts/dto/share-links";
import { ShareLinkLifecycleEventSchema } from "@norish/shared/contracts/zod/share-links";

import type { PolicyTarget } from "./domain";
import { planAudience } from "./audience";
import { shareLinks } from "./share-links";

export type AnnouncedShare = Pick<ShareLinkSummaryDto, "id" | "target" | "version" | "userId">;

/** The target's audience hears it, and the maker's own devices whether or not they may view it. */
export async function publishShareLinkEvent(
  share: AnnouncedShare,
  type: ShareLinkLifecycleEventDto["type"],
  audience: PolicyTarget | null
) {
  if (audience) {
    const event = ShareLinkLifecycleEventSchema.parse({
      type,
      target: share.target,
      shareId: share.id,
      version: share.version,
    });

    await shareLinks.publish("event", { kind: type, share: event }, audience);
  }

  await shareLinks.publish("myEvent", { kind: type, shareId: share.id }, { userId: share.userId });
}

/** Announces links gone with their planned item, as a deleted link is, to that plan's household. */
export async function announceRemovedShareLinks(removed: RemovedShareLink[]) {
  for (const share of removed) {
    await publishShareLinkEvent(share, "deleted", planAudience(share.householdId));
  }
}
