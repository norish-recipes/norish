/** Mock for @norish/shared-server/realtime/share-links */
import { shareLinksRealtime } from "@norish/shared/contracts/realtime/share-links";

import { createFakeRealtimeDomain } from "../realtime";

export const shareLinks = createFakeRealtimeDomain(shareLinksRealtime);
