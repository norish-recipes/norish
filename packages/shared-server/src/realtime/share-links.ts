import { defineRealtimeDomain } from "@norish/shared-server/realtime/domain";
import { shareLinksRealtime } from "@norish/shared/contracts/realtime/share-links";

export const shareLinks = defineRealtimeDomain(shareLinksRealtime);
