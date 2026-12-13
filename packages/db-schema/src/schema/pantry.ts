import { boolean, date, index, numeric, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { households } from "./households";
import { ingredientAliases, ingredients } from "./ingredients";
import { mutableRowColumns } from "./shared";

/** One Pantry entry per food, Expiry Date and unit, or a single run-out entry (ADR-0036);
 * points at the resolved Ingredient Alias and its Ingredient (ADR-0037). */
export const pantryIngredients = pgTable(
  "pantry_ingredients",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    /** Who added it; null once their account is deleted (ADR-0041). */
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    ingredientAliasId: uuid("ingredient_alias_id").references(() => ingredientAliases.id, {
      onDelete: "cascade",
    }),
    amount: numeric("amount", { precision: 10, scale: 3 }),
    unit: text("unit"),
    expiryDate: date("expiry_date"),
    runOut: boolean("run_out").notNull().default(false),
    ...mutableRowColumns,
  },
  (t) => [
    index("idx_pantry_ingredients_user_id").on(t.userId),
    index("idx_pantry_ingredients_ingredient_id").on(t.ingredientId),
    index("idx_pantry_ingredients_ingredient_alias_id").on(t.ingredientAliasId),
    index("idx_pantry_ingredients_household_ingredient").on(t.householdId, t.ingredientId),
  ]
);
