/** The words between a range's two amounts ("1 bis 2"), by language: shipped data, not a setting.
 * The parser's own "or" and "to" join a range in every language. */
export const RANGE_WORDS_BY_LANGUAGE: Readonly<Record<string, readonly string[]>> = {
  en: ["to"],
  nl: ["tot"],
  de: ["bis"],
  fr: ["à"],
  es: ["a"],
  it: ["a"],
  pt: ["a"],
  da: ["til"],
  no: ["til"],
  fi: ["tai"],
  pl: ["do"],
  ru: ["до"],
  bg: ["до"],
  ko: ["~"],
  uk: ["до"],
  sv: ["till"],
  ar: ["إلى", "الى"],
  cs: ["až", "do"],
};
