import { storage } from "@/lib/storage/mmkv";

// Not a Device Preference: those are synced by the server to all the member's phones.
const SPOKEN_LANGUAGE_KEY = "preferences.spoken-language";

/** The language last chosen to speak in on this device, null where none was. */
export const loadSpokenLanguage = () => storage.getString(SPOKEN_LANGUAGE_KEY) ?? null;

export const saveSpokenLanguage = (language: string) => storage.set(SPOKEN_LANGUAGE_KEY, language);
