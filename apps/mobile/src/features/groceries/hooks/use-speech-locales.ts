import { useEffect, useState } from "react";
import { speechLocales } from "@/lib/speech";

/** The recogniser's locales where this iPhone lists `locale`'s language, else null. */
export function useSpeechLocales(locale: string) {
  const [speech, setSpeech] = useState<string[] | null>(null);
  useEffect(() => {
    let current = true;

    speechLocales(locale).then(
      (found) => current && setSpeech(found),
      () => {}
    );

    return () => {
      current = false;
    };
  }, [locale]);

  return speech;
}
