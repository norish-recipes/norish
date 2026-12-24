/**
 * The household's Categories as an appended prompt section (ADR-0016): the
 * only names auto-categorization and extraction may give (ADR-0040).
 */
export function householdCategoriesSection(categories: readonly string[]): string {
  return ["HOUSEHOLD CATEGORIES:", ...categories.map((category) => `- ${category}`)].join("\n");
}

/** A locale's language, a region kept ("pt-BR"); "de-formal" is a tone of ours, not a region. */
export const languageOf = (locale: string): string => locale.replace(/-(in)?formal$/, "");

/** The language a request's words are in or are to be in, named in English. */
export function languageSection(tag: string): string {
  return `LANGUAGE: ${new Intl.DisplayNames(["en"], { type: "language" }).of(tag)}`;
}
