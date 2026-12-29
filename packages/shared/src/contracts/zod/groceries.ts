import { createSelectSchema } from "drizzle-zod";
import z from "zod";

import { groceries } from "@norish/db-schema/schema";

import { clientMintedId } from "./common";

export const PurchaseAmountSchema = z.number().positive().max(9999999).nullable().optional();

// A line's alias stays on the server: clients read and write its text.
export const GrocerySelectBaseSchema = createSelectSchema(groceries)
  .omit({
    ingredientAliasId: true,
    householdId: true,
    userId: true,
    recurringGroceryId: true,
    storeId: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    amount: z.coerce.number().nullable(),
    purchaseAmount: z.coerce.number().nullable().optional(),
    recipeIngredientId: z.uuid().nullable(),
    recurringGroceryId: z.uuid().nullable(),
    storeId: z.uuid().nullable(),
    sortOrder: z.number().int(),
    /**
     * The Ingredient the line's name resolved to, which a price, an aisle and
     * a store preference are looked up by. Absent on a line added offline
     * until the server has resolved it.
     */
    ingredientId: z.uuid().nullable().optional(),
  });

// Insert schema with explicit fields to avoid drizzle-zod type inference issues
export const GroceryInsertBaseSchema = z.object({
  purchaseAmount: PurchaseAmountSchema,
  householdId: z.uuid(),
  userId: z.string(),
  name: z.string().nullable(),
  /** The alias the name resolved to; set by the server, never taken from a client. */
  ingredientAliasId: z.uuid().nullable().optional(),
  /** The alias's Ingredient, written with it. */
  ingredientId: z.uuid().nullable().optional(),
  unit: z.string().nullable(),
  amount: z.coerce.number().nullable(),
  isDone: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  recipeIngredientId: z.uuid().nullable(),
  recurringGroceryId: z.uuid().nullable(),
  storeId: z.uuid().nullable().optional(),
});

// Base update schema with explicit field definitions
export const GroceryUpdateBaseSchema = z.object({
  purchaseAmount: PurchaseAmountSchema,
  id: z.uuid(),
  version: z.number().int().positive().optional(),
  name: z.string().nullable().optional(),
  /** The alias a new name resolved to; set by the server, never taken from a client. */
  ingredientAliasId: z.uuid().nullable().optional(),
  /** The alias's Ingredient, written with it. */
  ingredientId: z.uuid().nullable().optional(),
  unit: z.string().nullable().optional(),
  amount: z.coerce.number().nullable().optional(),
  isDone: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  userId: z.string().optional(),
  recipeIngredientId: z.uuid().nullable().optional(),
  recurringGroceryId: z.uuid().nullable().optional(),
  storeId: z.uuid().nullable().optional(),
});

const GroceryVersionInputSchema = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
});

const GroceryStoreReorderInputSchema = GroceryVersionInputSchema.extend({
  sortOrder: z.number().int().min(0),
  storeId: z.uuid().nullable().optional(),
});

/** The Planned Meal groceries are added for, which they then follow: the servings they are at, the
 * meal's own as the adding device knew them, and whether it knew of an earlier add for the meal. */
export const PlannedMealRefSchema = z.object({
  id: z.uuid(),
  servings: z.number().min(0.01),
  mealServings: z.number(),
  /** False leaves out the foods another device's add had since; true adds the meal again. */
  addedBefore: z.boolean().optional(),
});

export type PlannedMealRef = z.infer<typeof PlannedMealRefSchema>;

/** What an add for Planned Meals did, for its Undo: the shares it made, and the lines it merged into
 * that had no amount before. */
export const MealAddSchema = z.object({
  shareIds: z.array(z.uuid()),
  unamounted: z.array(z.uuid()),
});

export type MealAdd = z.infer<typeof MealAddSchema>;

// Create schema without userId (added server-side)
export const GroceryCreateSchema = z.object({
  purchaseAmount: PurchaseAmountSchema,
  id: clientMintedId,
  name: z.string().nullable(),
  unit: z.string().nullable(),
  amount: z.coerce.number().nullable(),
  isDone: z.boolean().default(false),
  recipeIngredientId: z.uuid().nullable().optional(),
  /** The line's food an untouched chip is, which the server reads through the line; none if edited. */
  lineFoodId: z.uuid().nullable().optional(),
  plannedMeal: PlannedMealRefSchema.nullable().optional(),
  recurringGroceryId: z.uuid().nullable().optional(),
  storeId: z.uuid().nullable().optional(),
});

// tRPC input schemas
export const GroceryUpdateInputSchema = z.object({
  purchaseAmount: PurchaseAmountSchema,
  groceryId: z.string(),
  raw: z.string(),
  version: z.number().int().positive(),
  storeId: z.uuid().nullable().optional(),
});

export const DetachRecurringGroceryInputSchema = z.object({
  purchaseAmount: PurchaseAmountSchema,
  recurringGroceryId: z.uuid(),
  recurringVersion: z.number().int().positive(),
  groceryId: z.uuid(),
  groceryVersion: z.number().int().positive(),
  raw: z.string(),
  storeId: z.uuid().nullable().optional(),
});

export const GroceryToggleSchema = z.object({
  groceries: z.array(GroceryVersionInputSchema),
  isDone: z.boolean(),
});

export const GroceryDeleteSchema = z.object({
  /** A clear's own id, which its Undo names. */
  id: clientMintedId,
  groceries: z.array(GroceryVersionInputSchema),
  /** Delete done: only the lines still done in this Store are removed. */
  done: z.object({ storeId: z.uuid().nullable() }).optional(),
});

/** The Undo of a clear, by the id it was sent with. */
export const UndoGroceryClearSchema = z.object({ clearId: z.uuid() });

export const AssignGroceryToStoreInputSchema = z.object({
  groceryId: z.uuid(),
  version: z.number().int().positive(),
  storeId: z.uuid().nullable(),
  savePreference: z.boolean().default(true),
});

export const ReorderGroceriesInStoreInputSchema = z.object({
  updates: z.array(GroceryStoreReorderInputSchema),
  savePreference: z.boolean().default(true),
});

export const MarkAllDoneGroceriesInputSchema = z.object({
  storeId: z.uuid().nullable(),
  groceries: z.array(GroceryVersionInputSchema),
});
