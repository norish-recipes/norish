import { useEffect, useState } from "react";
import { speechLocales } from "@/lib/speech";

/** The recogniser's locales where this iPhone lists `locale`'s language, else null, also while
 * the lookup for a new `locale` runs. */
export function useSpeechLocales(locale: string) {
  const [speech, setSpeech] = useState<{ locale: string; found: string[] | null } | null>(null);

  useEffect(() => {
    let current = true;
    const settle = (found: string[] | null) => current && setSpeech({ locale, found });

    speechLocales(locale).then(settle, () => settle(null));

    return () => {
      current = false;
    };
  }, [locale]);

  return speech?.locale === locale ? speech.found : null;
}
