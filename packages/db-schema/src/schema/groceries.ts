import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { households } from "./households";
import { ingredientAliases, ingredients } from "./ingredients";
import { recipeIngredients } from "./recipe-ingredients";
import { recurringGroceries } from "./recurring-groceries";
import { versionColumn } from "./shared";
import { stores } from "./stores";

export const groceries = pgTable(
  "groceries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    /** Who added it; null once their account is deleted (ADR-0041). */
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    recipeIngredientId: uuid("recipe_ingredient_id").references(() => recipeIngredients.id, {
      onDelete: "set null",
    }),
    recurringGroceryId: uuid("recurring_grocery_id").references(() => recurringGroceries.id, {
      onDelete: "set null",
    }),
    storeId: uuid("store_id").references(() => stores.id, {
      onDelete: "set null",
    }),
    /** The line's text as written, which is what the list shows. */
    name: text("name"),
    /** The Ingredient Alias the name resolved to (ADR-0037); null where it names no food, or its food was deleted. */
    ingredientAliasId: uuid("ingredient_alias_id").references(() => ingredientAliases.id, {
      onDelete: "set null",
    }),
    /**
     * The alias's Ingredient, kept beside it so every read of the list has
     * the food a price, an aisle and a store preference are keyed by. Written
     * with the alias; a merge re-points both.
     */
    ingredientId: uuid("ingredient_id").references(() => ingredients.id, {
      onDelete: "set null",
    }),
    unit: text("unit"),
    amount: numeric("amount", { precision: 10, scale: 3 }),
    purchaseAmount: numeric("purchase_amount", { precision: 10, scale: 3 }),
    isDone: boolean("is_done").notNull().default(false),
    /** Cleared off the list: nobody sees it again, and it is kept only for Completions. */
    isArchived: boolean("is_archived").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ...versionColumn,
  },
  (t) => [
    index("idx_groceries_household_id").on(t.householdId),
    index("idx_groceries_user_id").on(t.userId),
    index("idx_groceries_recipe_ingredient_id").on(t.recipeIngredientId),
    index("idx_groceries_recurring_grocery_id").on(t.recurringGroceryId),
    index("idx_groceries_store_id").on(t.storeId),
    index("idx_groceries_ingredient_alias_id").on(t.ingredientAliasId),
    index("idx_groceries_ingredient_id").on(t.ingredientId),
    index("idx_groceries_is_done").on(t.isDone),
    index("idx_groceries_sort_order").on(t.sortOrder),
  ]
);
