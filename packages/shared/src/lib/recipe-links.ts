/** A link the editor writes into a recipe's text to another recipe: `[name](id:<recipe id>)`. */
const RECIPE_LINK = /\[([^[\]]+)\]\(id:([a-zA-Z0-9-]+)\)/g;

/** The ids of the recipes these texts link to, each once. */
export function linkedRecipeIds(texts: readonly string[]): string[] {
  return [...new Set(texts.flatMap((text) => [...text.matchAll(RECIPE_LINK)].map((m) => m[2]!)))];
}

/** The text with each link to a recipe `keep` refuses left as the recipe's name alone. */
export function unlinkRecipes(text: string, keep: (recipeId: string) => boolean): string {
  return text.replace(RECIPE_LINK, (link, name: string, id: string) => (keep(id) ? link : name));
}
