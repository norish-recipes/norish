import { format } from "date-fns/format";
import { startOfMonth } from "date-fns/startOfMonth";
import { subMonths } from "date-fns/subMonths";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { deleteAgedOutGroceriesBefore } from "@norish/db/repositories/groceries";
import { schedulerLogger } from "@norish/shared-server/logger";

// Archived groceries, and done non-recurring ones on the list, older than the retention period.
export async function cleanupOldGroceries(): Promise<{ deleted: number }> {
  try {
    // Calculate cutoff date - first day of (currentMonth - X)
    const retentionMonths = SERVER_CONFIG.SCHEDULER_CLEANUP_MONTHS;
    const today = new Date();
    const cutoffDate = startOfMonth(subMonths(today, retentionMonths));
    const cutoffDateString = format(cutoffDate, "yyyy-MM-dd");

    schedulerLogger.info(
      { cutoffDate: cutoffDateString, retentionMonths },
      "Deleting aged-out groceries"
    );

    const deleted = await deleteAgedOutGroceriesBefore(cutoffDateString);

    schedulerLogger.info({ deleted }, "Old groceries cleanup complete");

    return { deleted };
  } catch (err) {
    schedulerLogger.error({ err }, "Fatal error during groceries cleanup");

    return { deleted: 0 };
  }
}
