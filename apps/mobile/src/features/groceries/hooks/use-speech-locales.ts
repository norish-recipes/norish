import { useEffect, useState } from "react";
import { useForeground } from "@/hooks/use-foreground";
import { speechLocales } from "@/lib/speech";

/** The recogniser's locales where this iPhone lists `locale`'s language, else null. Checked again
 * on coming back: a language iOS turned down may be installed since. */
export function useSpeechLocales(locale: string) {
  const [speech, setSpeech] = useState<string[] | null>(null);
  const [checks, setChecks] = useState(0);

  useForeground(() => setChecks((count) => count + 1));
  useEffect(() => {
    let current = true;

    speechLocales(locale, checks > 0).then(
      (found) => current && setSpeech(found),
      () => {}
    );

    return () => {
      current = false;
    };
  }, [locale, checks]);

  return speech;
}
