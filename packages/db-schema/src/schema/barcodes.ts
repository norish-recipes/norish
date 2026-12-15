import {
  index,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { households } from "./households";
import { ingredientAliases, ingredients } from "./ingredients";
import { mutableRowColumns } from "./shared";

/**
 * A household's Barcodes (ADR-0042): what one code means to it, the food a save taught last and
 * the pack size its first answer gave, its unit stored as a Grocery's. It follows its food and
 * spelling as a Pantry Ingredient does.
 */
export const householdBarcodes = pgTable(
  "household_barcodes",
  {
    householdId: uuid("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    ingredientId: uuid("ingredient_id")
      .notNull()
      .references(() => ingredients.id, { onDelete: "cascade" }),
    ingredientAliasId: uuid("ingredient_alias_id").references(() => ingredientAliases.id, {
      onDelete: "cascade",
    }),
    amount: numeric("amount", { precision: 10, scale: 3 }),
    unit: text("unit"),
    ...mutableRowColumns,
  },
  (t) => [
    primaryKey({ columns: [t.householdId, t.code], name: "pk_household_barcodes" }),
    index("idx_household_barcodes_ingredient_id").on(t.ingredientId),
    index("idx_household_barcodes_ingredient_alias_id").on(t.ingredientAliasId),
  ]
);

/** Open Food Facts' answer for a code, kept once for the instance: only what Norish reads. */
export const openFoodFactsProducts = pgTable("open_food_facts_products", {
  code: text("code").primaryKey(),
  productName: text("product_name"),
  /** The pack's quantity as Open Food Facts gives it, a multipack's total. */
  quantity: numeric("quantity", { precision: 10, scale: 3 }),
  quantityUnit: text("quantity_unit"),
  /** Its ingredients' taxonomy ids ("en:semi-skimmed-milk"), as given. */
  ingredientTags: jsonb("ingredient_tags").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
