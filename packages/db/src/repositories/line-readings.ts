import type { SQL } from "drizzle-orm";
import { and, eq, inArray } from "drizzle-orm";

import { db } from "@norish/db/drizzle";
import { cookbookRecipes, ingredients, recipeIngredients, recipes } from "@norish/db/schema";

import { isAnyOf } from "./array-params";
import { lineFoodOutsideCatalogue, withLineFoods } from "./line-foods";
import { buildPolicyCondition, recipeOpenCondition } from "./recipes";

/** Which lines to look at: these, or these recipes', of those the household may open by id; or a
 * cookbook's or all, of those it lists. A line out of view is as missing. */
export type LineScope =
  | { of: "lines"; ids: readonly string[] }
  | { of: "recipes"; ids: readonly string[] }
  | { of: "cookbook"; id: string }
  | { of: "visible" };

/** A recipe line's text as stored, for reading it again. */
interface StoredLineText {
  id: string;
  recipeId: string;
  name: string;
  amount: string | null;
  unit: string | null;
}

async function linesWithin(householdId: string, scope: LineScope): Promise<SQL | undefined> {
  const listed = () => buildPolicyCondition({ householdId }, recipes.householdId, "view");

  switch (scope.of) {
    case "lines":
      return and(
        await recipeOpenCondition(householdId),
        isAnyOf(recipeIngredients.id, scope.ids, "uuid")
      );
    case "recipes":
      return and(
        await recipeOpenCondition(householdId),
        isAnyOf(recipeIngredients.recipeId, scope.ids, "uuid")
      );
    case "cookbook":
      return and(
        await listed(),
        inArray(
          recipeIngredients.recipeId,
          db
            .select({ id: cookbookRecipes.recipeId })
            .from(cookbookRecipes)
            .where(eq(cookbookRecipes.cookbookId, scope.id))
        )
      );
    case "visible":
      return listed();
  }
}

/**
 * The lines that name a spelling or food outside the household's catalogue (ADR-0042): another
 * household's recipe, or a leaver's still pointing at their old household's.
 */
export async function findLinesOutsideCatalogue(
  householdId: string,
  scope: LineScope
): Promise<StoredLineText[]> {
  if ((scope.of === "lines" || scope.of === "recipes") && scope.ids.length === 0) return [];

  const within = await linesWithin(householdId, scope);

  return await withLineFoods(
    db
      .selectDistinct({
        id: recipeIngredients.id,
        recipeId: recipeIngredients.recipeId,
        name: recipeIngredients.name,
        amount: recipeIngredients.amount,
        unit: recipeIngredients.unit,
      })
      .from(recipeIngredients)
      .$dynamic()
  )
    .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
    .where(and(lineFoodOutsideCatalogue(householdId), within));
}

/** Which of these foods the recipe's own lines name outside the household's catalogue, none where
 * the household may not open the recipe. */
export async function findRecipeFoodsOutsideCatalogue(
  householdId: string,
  recipeId: string,
  ingredientIds: readonly string[]
): Promise<string[]> {
  if (ingredientIds.length === 0) return [];
  const rows = await withLineFoods(
    db.selectDistinct({ id: ingredients.id }).from(recipeIngredients).$dynamic()
  )
    .innerJoin(recipes, eq(recipes.id, recipeIngredients.recipeId))
    .where(
      and(
        await recipeOpenCondition(householdId),
        eq(recipeIngredients.recipeId, recipeId),
        isAnyOf(ingredients.id, ingredientIds, "uuid"),
        lineFoodOutsideCatalogue(householdId)
      )
    );

  return rows.map((row) => row.id);
}
