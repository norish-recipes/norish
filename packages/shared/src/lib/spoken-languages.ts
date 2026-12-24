import { BUNDLED_LOCALES } from "@norish/i18n/locales";

import { catalogueLanguagesFor } from "./ingredient-names";

export interface SpokenLanguage {
  code: string;
  name: string;
}

/** A locale tag's language: "en" of "en_US", "nb" of "nb-NO". */
export const languageOf = (tag: string): string => tag.split(/[-_]/)[0]!.toLowerCase();

/** Norish's languages, each by its own name: all of them, or those of which one is in `heard`. */
export function spokenLanguages(heard?: ReadonlySet<string>): SpokenLanguage[] {
  const found = new Map<string, string>();

  for (const { code, name } of BUNDLED_LOCALES)
    if (!heard || catalogueLanguagesFor(code).some((language) => heard.has(language)))
      // One "Deutsch" and one "Português", without the form or the region of the app's locale.
      found.set(languageOf(code), name.replace(/ \(.*/, ""));

  return [...found].map(([code, name]) => ({ code, name }));
}

/** The language spoken, of `languages`: the one last `chosen` on this device, else the app's, else
 * the first. `locale` is what a phrase is read in. */
export function spokenChoice(
  languages: readonly SpokenLanguage[],
  chosen: string | null,
  appLocale: string
) {
  const appLanguage = languageOf(appLocale);
  const language =
    [chosen, appLanguage].find((one) => languages.some(({ code }) => code === one)) ??
    languages[0]?.code ??
    appLanguage;

  // The app's own locale also says a region ("pt-BR"), so its language is read as that.
  return { language, locale: language === appLanguage ? appLocale : language };
}
