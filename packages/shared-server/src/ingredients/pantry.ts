import type { PantryAdded, PantryAdder } from "@norish/db/repositories/pantry";
import type { PantryStock } from "@norish/shared/lib/pantry";
import { findRecipeLineAliases } from "@norish/db/repositories/ingredient-aliases";
import { addPantryIngredients, findIngredientOwnSpelling } from "@norish/db/repositories/pantry";
import { distinctFoods } from "@norish/shared/lib/line-foods";

import { chipFood, readLines } from "./line-readings";
import { readCommaFoods, resolveIngredients, typedParts, writeResolved } from "./resolver";

type PantryAdd = PantryAdder & { stock?: PantryStock };

/**
 * Put what a member typed in the Pantry: each food its words join (`typedParts`), alternatives too,
 * and with `splitCommas` each its commas separate, all or none, each with the stock given. The first
 * takes the id; one folded into an entry held is `created: false`.
 */
export async function addToPantry(
  id: string,
  {
    name,
    splitCommas = false,
    stock,
    ...member
  }: PantryAdd & { name: string; splitCommas?: boolean }
): Promise<PantryAdded[]> {
  const { householdId, userId } = member;

  return await writeResolved(
    async () => {
      const read = splitCommas ? await readCommaFoods(householdId, name) : [name];

      if (!Array.isArray(read)) return [read];
      const parts = await typedParts(
        householdId,
        read.map((text) => ({ name: text })),
        { alternatives: "each" }
      );

      return await resolveIngredients(
        parts.flat().map((part) => part.name),
        { userId, householdId }
      );
    },
    (foods) =>
      addPantryIngredients(
        distinctFoods(foods.filter((food) => food !== null)).map((food, index) => ({
          id: index === 0 ? id : crypto.randomUUID(),
          ingredientAliasId: food.aliasId,
          ingredientId: food.ingredientId,
          ...stock,
        })),
        member
      )
  );
}

/**
 * Put a food a member picked in the Pantry as picked, under its own spelling; none where the
 * Ingredient is gone (merged away or deleted since it was picked). Picked off a recipe line read
 * through the household's catalogue (ADR-0042), it is the line's food there (`chipFood`), else the
 * line's own text resolved there; another household's food is never kept.
 */
export async function addPickedToPantry(
  id: string,
  {
    ingredientId,
    recipeIngredientId,
    stock,
    ...member
  }: PantryAdd & { ingredientId: string; recipeIngredientId?: string }
): Promise<PantryAdded[]> {
  const lineIds = recipeIngredientId ? [recipeIngredientId] : [];
  const [read, stored] = await Promise.all([
    readLines(member.householdId, { of: "lines", ids: lineIds }),
    findRecipeLineAliases(lineIds, member.householdId),
  ]);
  const line = read.get(lineIds[0] ?? "");
  const chip = line && chipFood(line, stored.get(lineIds[0] ?? "")?.foods, ingredientId);

  if (line && chip) {
    return chip.food
      ? await addPantryIngredients(
          [
            {
              id,
              ingredientAliasId: chip.food.aliasId,
              ingredientId: chip.food.ingredientId,
              ...stock,
            },
          ],
          member
        )
      : await addToPantry(id, { ...member, stock, name: line.meaning });
  }
  const spelling = await findIngredientOwnSpelling(member.householdId, ingredientId);

  return spelling ? await addPantryIngredients([{ id, ...spelling, ...stock }], member) : [];
}
