import { useState } from "react";

import type { SpokenLanguage } from "@norish/shared/lib/spoken-languages";
import { spokenChoice } from "@norish/shared/lib/spoken-languages";

/** The language spoken here, of `languages`: the one the app's `storage` kept on this device, else
 * the app's own. `locale` is what a phrase is read in, `name` the language's own name. */
export function useSpokenChoice(
  languages: readonly SpokenLanguage[],
  appLocale: string,
  storage: { load: () => string | null; save: (code: string) => void }
) {
  const [chosen, setChosen] = useState(storage.load);
  const { language, locale } = spokenChoice(languages, chosen, appLocale);

  return {
    language,
    locale,
    languages,
    name: languages.find(({ code }) => code === language)?.name ?? language,
    choose: (code: string) => {
      storage.save(code);
      setChosen(code);
    },
  };
}
