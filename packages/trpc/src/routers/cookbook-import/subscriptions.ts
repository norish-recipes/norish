import { cookbookImport } from "@norish/shared-server/realtime/cookbook-import";

import { realtimeSubscription } from "../../realtime-subscription";
import { router } from "../../trpc";

export const cookbookImportSubscriptions = router({
  onProgress: realtimeSubscription(cookbookImport, "progress"),
});
