import { index, jsonb, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

import type { groceries } from "./groceries";
import type { plannedItemGroceries } from "./planned-item-groceries";
import { households } from "./households";

type GroceryRow = typeof groceries.$inferSelect;

/** A cleared line as it was; JSON keeps its dates as text. */
export type ClearedGrocery = Omit<GroceryRow, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};

/** A meal's share as a clear left it. */
export type ClearedShare = Pick<
  typeof plannedItemGroceries.$inferSelect,
  "id" | "groceryId" | "endedBy" | "held" | "mixed"
> & {
  /** Its meal and food, as one key. */
  food: string;
};

export interface GroceryClearUndo {
  lines: ClearedGrocery[];
  archivedIds: string[];
  /** The other meals' shares it marked `mixed`. */
  mixedIds: string[];
  /** The shares of the foods it ended for their meals, and every share on the lines those are on. */
  shares: ClearedShare[];
  /** The versions of those lines that stayed on the list, by id. */
  versions: Record<string, number>;
  /** It was taken back; kept to answer an Undo sent again after a lost answer. */
  undone?: true;
}

/** A clear of groceries, by its client's id, until the nightly cleanup forgets it. */
export const groceryClears = pgTable(
  "grocery_clears",
  {
    id: uuid("id").primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    undo: jsonb("undo").$type<GroceryClearUndo>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_grocery_clears_household_id").on(t.householdId),
    index("idx_grocery_clears_created_at").on(t.createdAt),
  ]
);
