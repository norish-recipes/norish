import { boolean, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { households } from "./households";

/**
 * An Archived Grocery: a grocery a bulk removal took off the list, remembered by name for
 * Completions and usuals, with the grocery's own dates, until the nightly cleanup ages it out.
 */
export const archivedGroceries = pgTable(
  "archived_groceries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Not from a recipe or for a Planned Meal: only such a name can be a usual. */
    writtenByHand: boolean("written_by_hand").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("idx_archived_groceries_household_id").on(t.householdId),
    index("idx_archived_groceries_updated_at").on(t.updatedAt),
  ]
);
