import { asc, inArray } from "drizzle-orm";

import type { PantryExpiringDto } from "@norish/shared/contracts";
import type { LineReadings, LineWithFoods } from "@norish/shared/lib/line-foods";
import { db } from "@norish/db/drizzle";
import { ingredientAliases, ingredients, recipeIngredients } from "@norish/db/schema";
import { linesAsRead } from "@norish/shared/lib/line-foods";
import { expiringEntryFor } from "@norish/shared/lib/pantry";

import { withLineFoods } from "./line-foods";
import { listPantryIngredientsByHousehold } from "./pantry";

type Line = Pick<LineWithFoods, "id" | "joined"> & { foods: NonNullable<LineWithFoods["foods"]> };

/** The entry that ranks each of these recipes up (`pantryCoverageSql`), by recipe id, for its card
 * to say why. A recipe no line of which expires within the week has none. */
export async function pantryExpiringOf(
  recipeIds: readonly string[],
  reader: { householdId: string; today: string; readings?: LineReadings }
): Promise<Map<string, PantryExpiringDto>> {
  if (recipeIds.length === 0) return new Map();
  const [entries, foods] = await Promise.all([
    listPantryIngredientsByHousehold(reader.householdId),
    withLineFoods(
      db
        .select({
          recipeId: recipeIngredients.recipeId,
          lineId: recipeIngredients.id,
          joined: recipeIngredients.joined,
          ingredientId: ingredientAliases.ingredientId,
          name: ingredients.name,
        })
        .from(recipeIngredients)
        .$dynamic()
    )
      .where(inArray(recipeIngredients.recipeId, [...recipeIds]))
      .orderBy(asc(recipeIngredients.id)),
  ]);
  const recipes = new Map<string, Map<string, Line>>();

  for (const { recipeId, lineId, joined, ingredientId, name } of foods) {
    const lines = recipes.get(recipeId) ?? new Map<string, Line>();
    const line = lines.get(lineId) ?? { id: lineId, joined, foods: [] };

    line.foods.push({ ingredientId, name });
    recipes.set(recipeId, lines.set(lineId, line));
  }

  return new Map(
    [...recipes].flatMap(([recipeId, lines]) => {
      const read = linesAsRead([...lines.values()], reader.readings ?? {});
      const entry = expiringEntryFor(reader.today, entries, read);

      return entry?.expiryDate
        ? [
            [
              recipeId,
              { name: entry.name, localeNames: entry.localeNames, expiryDate: entry.expiryDate },
            ] as const,
          ]
        : [];
    })
  );
}
