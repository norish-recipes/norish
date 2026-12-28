import { defineRealtimeDomain } from "@norish/shared-server/realtime/domain";
import { cookbookImportRealtime } from "@norish/shared/contracts/realtime/cookbook-import";

export const cookbookImport = defineRealtimeDomain(cookbookImportRealtime);
