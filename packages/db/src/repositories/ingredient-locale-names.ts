import { and, inArray } from "drizzle-orm";

import type { LocaleNames } from "@norish/shared/lib/ingredient-names";
import { db } from "@norish/db/drizzle";
import { ingredientAliases } from "@norish/db/schema";
import { CATALOGUE_LANGUAGES, chooseLocaleNames } from "@norish/shared/lib/ingredient-names";

import { inCatalogue } from "./household-scope";

/** Each Ingredient's best spelling in every language a Norish locale reads, for surfaces that show
 * the Ingredient in the viewer's language. */
export async function findLocaleNames(
  householdId: string | null,
  ingredientIds: readonly string[],
  tx: Pick<typeof db, "select"> = db
): Promise<Map<string, LocaleNames>> {
  const unique = Array.from(new Set(ingredientIds));

  if (unique.length === 0) return new Map();

  const rows = await tx
    .select({
      ingredientId: ingredientAliases.ingredientId,
      text: ingredientAliases.text,
      locale: ingredientAliases.locale,
      seeded: ingredientAliases.seeded,
    })
    .from(ingredientAliases)
    .where(
      and(
        inArray(ingredientAliases.ingredientId, unique),
        inCatalogue(ingredientAliases.householdId, householdId),
        inArray(ingredientAliases.locale, [...CATALOGUE_LANGUAGES])
      )
    );
  const byIngredient = new Map<string, typeof rows>();

  for (const row of rows) {
    byIngredient.set(row.ingredientId, [...(byIngredient.get(row.ingredientId) ?? []), row]);
  }

  return new Map(unique.map((id) => [id, chooseLocaleNames(byIngredient.get(id) ?? [])]));
}
