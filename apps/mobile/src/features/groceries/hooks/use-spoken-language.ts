import { useEffect, useState } from "react";
import { loadSpokenLanguage, saveSpokenLanguage } from "@/lib/preferences/spoken-language-store";
import { speechLanguages } from "@/lib/speech";

import { useSpokenChoice } from "@norish/shared-react/groceries";
import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";

import { useSpeechLocales } from "./use-speech-locales";

type Languages = Awaited<ReturnType<typeof speechLanguages>>;

const log = createClientLogger("speech");

/** The language spoken here, of those the recogniser has: the one last chosen on this device, else
 * the app's, else the first. `locale` is what a phrase is read in, `locales` the recogniser's for
 * it, null where it has none. */
export function useSpokenLanguage(appLocale: string) {
  const [languages, setLanguages] = useState<Languages>([]);
  const choice = useSpokenChoice(languages, appLocale, {
    load: loadSpokenLanguage,
    save: saveSpokenLanguage,
  });
  const locales = useSpeechLocales(choice.locale);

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

  return { ...choice, locales };
}

export type SpokenLanguage = ReturnType<typeof useSpokenLanguage>;
