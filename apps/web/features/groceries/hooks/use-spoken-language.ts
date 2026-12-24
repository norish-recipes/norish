import { useState } from "react";
import { browserStorage } from "@/lib/browser-storage";
import { useLocale } from "next-intl";

import { spokenChoice, spokenLanguages } from "@norish/shared/lib/spoken-languages";

// Not a Device Preference: those are synced by the server to all the member's devices of a kind.
const SPOKEN_LANGUAGE_KEY = "norish.spoken-language";
const LANGUAGES = spokenLanguages();

/** The language spoken here: the one last chosen in this browser, else the app's. `locale` is what
 * a phrase is heard and read in. */
export function useSpokenLanguage() {
  const appLocale = useLocale();
  const [chosen, setChosen] = useState(() => browserStorage.getItem(SPOKEN_LANGUAGE_KEY));

  return {
    ...spokenChoice(LANGUAGES, chosen, appLocale),
    languages: LANGUAGES,
    choose: (code: string) => {
      browserStorage.setItem(SPOKEN_LANGUAGE_KEY, code);
      setChosen(code);
    },
  };
}
