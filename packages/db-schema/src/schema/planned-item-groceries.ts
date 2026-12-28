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
    /** The line it is on, or was when that left the list; none once a repeating line opened again. */
    groceryId: uuid("grocery_id"),
    recipeIngredientId: uuid("recipe_ingredient_id").references(() => recipeIngredients.id, {
      onDelete: "set null",
    }),
    /** The food as added, and its unit. */
    name: text("name"),
    unit: text("unit"),
    /** The amount added at `servings`, never rewritten; null for none, 0 on a line made for an extra. */
    amount: doublePrecision("amount"),
    servings: doublePrecision("servings").notNull(),
    /** What the line holds for the meal, or held when it was ticked or left the list. */
    held: doublePrecision("held").notNull(),
    /** What members cut from that by hand, which the meal asks for no more. */
    cut: doublePrecision("cut").notNull().default(0),
    /** The line also holds an add no meal follows, so it stays when its meals go. */
    mixed: boolean("mixed").notNull().default(false),
    /** The line whose deletion while open ended this food for the meal; such a share changes nothing.
     * Its own id where an edit ended it, or its line changed since: no Undo revives it. */
    endedBy: uuid("ended_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_planned_item_groceries_planned_item_id").on(t.plannedItemId),
    index("idx_planned_item_groceries_grocery_id").on(t.groceryId),
    index("idx_planned_item_groceries_recipe_ingredient_id").on(t.recipeIngredientId),
    index("idx_planned_item_groceries_ended_by").on(t.endedBy),
  ]
);
