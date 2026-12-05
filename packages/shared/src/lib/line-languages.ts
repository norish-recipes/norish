/**
 * Each language's thousands mark, as `Intl.NumberFormat` writes it with Latin digits; a space
 * where it is one. Shipped as data so web, server and Hermes read alike; a test checks it.
 */
export const GROUP_MARKS = {
  en: ",",
  ko: ",",
  ar: ",",
  nl: ".",
  de: ".",
  es: ".",
  it: ".",
  pt: ".",
  da: ".",
  fr: " ",
  no: " ",
  fi: " ",
  pl: " ",
  ru: " ",
  bg: " ",
  uk: " ",
  sv: " ",
  cs: " ",
} as const satisfies Record<string, "," | "." | " ">;

/** A language an ingredient line can be read in: one of the units map's 18. */
export type LineLanguage = keyof typeof GROUP_MARKS;

/**
 * Unit spellings that hold in one language only: shipped data, not a setting. `units` adds
 * spellings to a unit id; `notUnits` are words the parser must not read as any unit there.
 */
export const ONE_LANGUAGE_SPELLINGS: Readonly<
  Partial<
    Record<
      LineLanguage,
      { units?: Readonly<Record<string, readonly string[]>>; notUnits?: readonly string[] }
    >
  >
> = {
  // "1 lt di latte": Italian recipes shorten litro to "lt".
  it: { units: { liter: ["lt", "lt."] } },
  // A cup is "tasse", "taza", "xícara"; there "c." shortens a spoon ("c. à s.", "c. de sopa").
  fr: { notUnits: ["c."] },
  es: { notUnits: ["c."] },
  pt: { notUnits: ["c."] },
};

/** A locale ("de-DE", "pt-BR", "de-formal") as a line language; null outside the 18. */
export function lineLanguageOf(locale: string | null | undefined): LineLanguage | null {
  const base = locale?.trim().split(/[-_]/)[0]?.toLowerCase() ?? "";

  return Object.hasOwn(GROUP_MARKS, base) ? (base as LineLanguage) : null;
}
