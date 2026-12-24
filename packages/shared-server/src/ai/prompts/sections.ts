/**
 * The household's Categories as an appended prompt section (ADR-0016): the
 * only names auto-categorization and extraction may give (ADR-0040).
 */
export function householdCategoriesSection(categories: readonly string[]): string {
  return ["HOUSEHOLD CATEGORIES:", ...categories.map((category) => `- ${category}`)].join("\n");
}

/** A locale's language, a region kept ("pt-BR"); "de-formal" is a tone of ours, not a region. */
export const languageOf = (locale: string): string => locale.replace(/-(in)?formal$/, "");

/** The language a request's words are in or are to be in, named in English: of a tag that names none
 * as it is ("en-a"), its language part. */
export function languageSection(tag: string): string {
  const names = new Intl.DisplayNames(["en"], { type: "language" });
  let name: string | undefined;

  try {
    name = names.of(tag);
  } catch {
    name = names.of(tag.split("-")[0]!);
  }

  return `LANGUAGE: ${name}`;
}
