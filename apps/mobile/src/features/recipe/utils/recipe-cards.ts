import type { RecipeField } from "@norish/shared-react/recipes";

/** The iPhone's cards, each drawn when one of its fields shows; ticket 04 redraws Info. */
const CARDS = [
  ["ingredients", ["ingredients"]],
  ["steps", ["steps"]],
  ["notes", ["notes"]],
  ["nutrition", ["nutrition"]],
  ["provenance", ["cuisines", "country", "region", "provenanceNote"]],
  ["source", ["author", "source"]],
  ["cookbooks", ["cookbooks"]],
  ["rating", ["rating"]],
] as const satisfies readonly (readonly [string, readonly RecipeField[]])[];

export type RecipeCard = (typeof CARDS)[number][0];

/** The cards a tab's fields draw, in the iPhone's order. */
export function recipeCards(fields: readonly RecipeField[]): RecipeCard[] {
  return CARDS.filter(([, own]) => own.some((field) => fields.includes(field))).map(
    ([card]) => card
  );
}
