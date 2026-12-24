import { useEffect, useState } from "react";
import { languageOf } from "@/lib/i18n/locale-state";
import { loadSpokenLanguage, saveSpokenLanguage } from "@/lib/preferences/spoken-language-store";
import { speechLanguages } from "@/lib/speech";

import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";

import { useSpeechLocales } from "./use-speech-locales";

type Languages = Awaited<ReturnType<typeof speechLanguages>>;

const log = createClientLogger("speech");

/** The language spoken here: the one last chosen on this device, else the app's. `locale` is what a
 * phrase is read in, `locales` the recogniser's for it, null where it has none. */
export function useSpokenLanguage(appLocale: string) {
  const [languages, setLanguages] = useState<Languages>([]);
  const [chosen, setChosen] = useState(loadSpokenLanguage);
  const known = chosen !== null && languages.some(({ code }) => code === chosen);
  // The app's own locale also says a region ("pt-BR"), so its language is read as that.
  const locale = known && chosen !== languageOf(appLocale) ? chosen : appLocale;
  const locales = useSpeechLocales(locale);

  useEffect(() => {
    let current = true;

    speechLanguages().then(
      (found) => current && setLanguages(found),
      (error) => log.warn({ kind: errorKind(error) }, "Could not list the recogniser's languages")
    );

    return () => {
      current = false;
    };
  }, []);

  return {
    locale,
    locales,
    languages,
    language: languageOf(locale),
    choose: (code: string) => {
      saveSpokenLanguage(code);
      setChosen(code);
    },
  };
}

export type SpokenLanguage = ReturnType<typeof useSpokenLanguage>;
