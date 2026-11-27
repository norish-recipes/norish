import { and, eq, sql } from "drizzle-orm";

import { groceries } from "@norish/db/schema";

import { householdRow } from "./household-rows";

/** A grocery still on its household's list: not an Archived Grocery. */
export const onTheList = () => eq(groceries.isArchived, false);

/** The write that archives a grocery. `updatedAt` stays: the cleanup ages it from its last change. */
export const archiveWrite = () => ({ isArchived: true, version: sql`${groceries.version} + 1` });

/** The household's groceries on the list filed under the Store. */
export const listedInStore = (storeId: string, householdId: string) =>
  and(eq(groceries.storeId, storeId), eq(groceries.householdId, householdId), onTheList());

/** The household's grocery `id` while it is on the list, at `version` when one is given. */
export const listedGrocery = (householdId: string, id: string, version?: number | null) =>
  and(householdRow(groceries, householdId, id, version), onTheList());
