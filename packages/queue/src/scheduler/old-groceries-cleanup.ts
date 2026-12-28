import { format } from "date-fns/format";
import { startOfMonth } from "date-fns/startOfMonth";
import { subHours } from "date-fns/subHours";
import { subMonths } from "date-fns/subMonths";

import { SERVER_CONFIG } from "@norish/config/env-config-server";
import { deleteArchivedGroceriesBefore } from "@norish/db/repositories/archived-groceries";
import { deleteDoneGroceriesBefore } from "@norish/db/repositories/groceries";
import { deleteGroceryClearsBefore } from "@norish/db/repositories/grocery-clears";
import { schedulerLogger } from "@norish/shared-server/logger";

// Done non-recurring groceries and Archived Groceries older than the retention period.
export async function cleanupOldGroceries(): Promise<{ deleted: number }> {
  try {
    // Calculate cutoff date - first day of (currentMonth - X)
    const retentionMonths = SERVER_CONFIG.SCHEDULER_CLEANUP_MONTHS;
    const today = new Date();
    const cutoffDate = startOfMonth(subMonths(today, retentionMonths));
    const cutoffDateString = format(cutoffDate, "yyyy-MM-dd");

    schedulerLogger.info(
      { cutoffDate: cutoffDateString, retentionMonths },
      "Deleting done and archived groceries"
    );

    // Delete old done groceries (excludes recurring ones)
    const deleted =
      (await deleteDoneGroceriesBefore(cutoffDateString)) +
      (await deleteArchivedGroceriesBefore(cutoffDateString));

    // An Undo is offered for seconds; a day leaves room for one queued offline.
    await deleteGroceryClearsBefore(subHours(today, 24));

    schedulerLogger.info({ deleted }, "Old groceries cleanup complete");

    return { deleted };
  } catch (err) {
    schedulerLogger.error({ err }, "Fatal error during groceries cleanup");

    return { deleted: 0 };
  }
}
