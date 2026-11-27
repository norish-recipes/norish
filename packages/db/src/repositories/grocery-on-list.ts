import { and, eq } from "drizzle-orm";

import { groceries } from "@norish/db/schema";

/** A grocery still on its household's list: not an Archived Grocery. */
export const onTheList = () => eq(groceries.isArchived, false);

/** The household's groceries on the list filed under the Store. */
export const listedInStore = (storeId: string, householdId: string) =>
  and(eq(groceries.storeId, storeId), eq(groceries.householdId, householdId), onTheList());
