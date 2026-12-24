import { browserStorage } from "@/lib/browser-storage";
import { useLocale } from "next-intl";

import { useSpokenChoice } from "@norish/shared-react/groceries";
import { spokenLanguages } from "@norish/shared/lib/spoken-languages";

// Not a Device Preference: those are synced by the server to all the member's devices of a kind.
const SPOKEN_LANGUAGE_KEY = "norish.spoken-language";
const LANGUAGES = spokenLanguages();

/** The language spoken here: the one last chosen in this browser, else the app's. */
export const useSpokenLanguage = () =>
  useSpokenChoice(LANGUAGES, useLocale(), {
    load: () => browserStorage.getItem(SPOKEN_LANGUAGE_KEY),
    save: (code) => browserStorage.setItem(SPOKEN_LANGUAGE_KEY, code),
  });
