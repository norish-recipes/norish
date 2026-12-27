import {
  boolean,
  doublePrecision,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { plannedItems } from "./planned-items";
import { recipeIngredients } from "./recipe-ingredients";

/**
 * A Planned Meal's share of a grocery: what was added for the meal, and what the line holds for it
 * now (`followServings`). It outlives its line, so `grocery_id` references none, and goes with its meal.
 */
export const plannedItemGroceries = pgTable(
  "planned_item_groceries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    plannedItemId: uuid("planned_item_id")
      .notNull()
      .references(() => plannedItems.id, { onDelete: "cascade" }),
    /** The line it is on, or was when that left the list; null once the line was renamed. */
    groceryId: uuid("grocery_id"),
    recipeIngredientId: uuid("recipe_ingredient_id").references(() => recipeIngredients.id, {
      onDelete: "set null",
    }),
    /** The food as added, and its unit. */
    name: text("name"),
    unit: text("unit"),
    /** The amount added at `servings`, never rewritten; null for none, 0 on a line made for an extra. */
    amount: doublePrecision("amount"),
    /** For an extra, the meal's servings when `held` was last written. */
    servings: doublePrecision("servings").notNull(),
    /** What the line holds for the meal, or held when it was ticked or left the list. */
    held: doublePrecision("held").notNull(),
    /** The line also holds an add no meal follows, so it stays when its meals go. */
    mixed: boolean("mixed").notNull().default(false),
    /** The line left the list open, or was renamed: this part of the food stays off. */
    off: boolean("off").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_planned_item_groceries_planned_item_id").on(t.plannedItemId),
    index("idx_planned_item_groceries_grocery_id").on(t.groceryId),
    index("idx_planned_item_groceries_recipe_ingredient_id").on(t.recipeIngredientId),
  ]
);
