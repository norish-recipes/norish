import { and, eq, isNull, ne, sql } from "drizzle-orm";

import type { DbTransaction } from "@norish/db/drizzle";
import type { TaggedFood } from "@norish/shared/lib/barcode";
import { db } from "@norish/db/drizzle";
import { householdBarcodes, ingredients, openFoodFactsProducts } from "@norish/db/schema";

import { isAnyOf } from "./array-params";
import { ancestryCte, KIND_DEPTH_MAX } from "./ingredient-kinds";
import { fromNumeric, toNumeric } from "./numeric-amount";

/** A pack's size, its unit stored as a Grocery's. */
export interface PackSize {
  amount: number | null;
  unit: string | null;
}

/** What a code means to one household: its food and the size its first answer gave. */
export interface HouseholdBarcode extends PackSize {
  ingredientId: string;
  name: string;
}

/** Open Food Facts' answer for a code, as the instance keeps it. */
export interface OpenFoodFactsProduct {
  code: string;
  productName: string | null;
  quantity: number | null;
  quantityUnit: string | null;
  ingredientTags: string[];
}

/** The household's own answer for a code, with its food's name; null where it taught none. */
export async function findHouseholdBarcode(
  householdId: string,
  code: string
): Promise<HouseholdBarcode | null> {
  const [row] = await db
    .select({
      ingredientId: householdBarcodes.ingredientId,
      name: ingredients.name,
      amount: householdBarcodes.amount,
      unit: householdBarcodes.unit,
    })
    .from(householdBarcodes)
    .innerJoin(ingredients, eq(ingredients.id, householdBarcodes.ingredientId))
    .where(and(eq(householdBarcodes.householdId, householdId), eq(householdBarcodes.code, code)));

  return row ? { ...row, amount: fromNumeric(row.amount) } : null;
}

/** Open Food Facts' kept answer for a code, null where none is kept. */
export async function findOpenFoodFactsProduct(code: string): Promise<OpenFoodFactsProduct | null> {
  const [row] = await db
    .select()
    .from(openFoodFactsProducts)
    .where(eq(openFoodFactsProducts.code, code));

  return row
    ? {
        code: row.code,
        productName: row.productName,
        quantity: fromNumeric(row.quantity),
        quantityUnit: row.quantityUnit,
        ingredientTags: row.ingredientTags,
      }
    : null;
}

/** Keep Open Food Facts' answer for every household; one kept already stays. */
export async function saveOpenFoodFactsProduct(product: OpenFoodFactsProduct): Promise<void> {
  await db
    .insert(openFoodFactsProducts)
    .values({
      ...product,
      quantity: toNumeric(product.quantity),
    })
    .onConflictDoNothing();
}

/** The seeded foods these Open Food Facts taxonomy ids stand for, named, with their ancestors. */
export async function findTaggedSeedFoods(
  offIds: readonly string[]
): Promise<Array<TaggedFood & { name: string }>> {
  if (offIds.length === 0) return [];
  const tagged = and(isNull(ingredients.householdId), isAnyOf(ingredients.offId, offIds, "text"))!;
  const walked = ancestryCte(tagged, KIND_DEPTH_MAX);
  const [rows, lines] = await Promise.all([
    db.select({ id: ingredients.id, name: ingredients.name }).from(ingredients).where(tagged),
    db.with(walked).select().from(walked),
  ]);

  return rows.map((row) => ({
    ...row,
    ancestorIds: lines.filter((line) => line.start === row.id).map((line) => line.ancestor),
  }));
}

/**
 * Teach the household a code inside an add's transaction: a new food, and the size only where it
 * had no answer yet. One statement, so two members teaching one code at once wait on its row.
 */
export async function teachBarcodeTx(
  tx: DbTransaction,
  householdId: string,
  code: string,
  food: { ingredientId: string; ingredientAliasId: string | null },
  size: PackSize
): Promise<void> {
  const taught = { ingredientId: food.ingredientId, ingredientAliasId: food.ingredientAliasId };

  await tx
    .insert(householdBarcodes)
    .values({
      householdId,
      code,
      ...taught,
      amount: toNumeric(size.amount),
      unit: size.unit,
    })
    .onConflictDoUpdate({
      target: [householdBarcodes.householdId, householdBarcodes.code],
      set: { ...taught, version: sql`${householdBarcodes.version} + 1`, updatedAt: new Date() },
      // The food it names already keeps the spelling it was taught by.
      setWhere: ne(householdBarcodes.ingredientId, food.ingredientId),
    });
}
