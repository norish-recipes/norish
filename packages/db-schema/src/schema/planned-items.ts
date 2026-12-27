import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { date, index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { households } from "./households";
import { recipes } from "./recipes";
import { versionColumn } from "./shared";

export const slotTypeEnum = pgEnum("slot_type", ["Breakfast", "Lunch", "Dinner", "Snack"]);

export const itemTypeEnum = pgEnum("item_type", ["recipe", "note"]);

export const plannedItems = pgTable(
  "planned_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    /** Who added it; null once their account is deleted (ADR-0041). */
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    date: date("date").notNull(),
    slot: slotTypeEnum("slot").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    itemType: itemTypeEnum("item_type").notNull(),

    // Recipe-specific (NULL for notes)
    recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "cascade" }),

    // Note-specific (NULL for recipes, optional for notes with linked recipe)
    title: text("title"),

    /** The meal's own servings; null reads as the recipe's. Notes never have any. */
    servings: integer("servings"),

    /** The shared planned item this one was added from ("Add to plan"); null once that one goes. */
    sourcePlannedItemId: uuid("source_planned_item_id").references(
      (): AnyPgColumn => plannedItems.id,
      { onDelete: "set null" }
    ),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ...versionColumn,
  },
  (t) => [
    index("idx_planned_items_household_date").on(t.householdId, t.date),
    index("idx_planned_items_user").on(t.userId),
    index("idx_planned_items_date_slot_order").on(t.date, t.slot, t.sortOrder),
    index("idx_planned_items_recipe").on(t.recipeId),
    index("idx_planned_items_source").on(t.sourcePlannedItemId),
  ]
);
