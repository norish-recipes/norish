import { Settings } from "react-native";
import { deviceLanguage } from "@/lib/i18n/locale-state";
import { ExpoSpeechRecognitionModule as Speech } from "expo-speech-recognition";

/** A language's usual country, where neither the app's locale nor the phone names one it has. */
const HOME_REGION: Readonly<Record<string, string>> = {
  en: "US",
  ko: "KR",
  nb: "NO",
  da: "DK",
  uk: "UA",
  sv: "SE",
  ar: "SA",
  cs: "CZ",
  pt: "BR",
};

const languageOf = (tag: string) => {
  const language = tag.split(/[-_]/)[0]!.toLowerCase();

  // iOS names Norwegian Bokmål `nb`; the app's catalogue calls it `no`.
  return language === "no" ? "nb" : language;
};
const regionOf = (tag: string) => /[-_]([A-Z]{2})(?:$|[-_])/.exec(tag)?.[1];

// A language the recogniser turned down at a start: not offered again until the app restarts.
const turnedDown = new Set<string>();

/** The recogniser's locale for the app's language, in the app's region, else the phone's, else the
 * language's usual one. Null where it can't run on the phone: which iOS tells only for the phone's
 * own language (`onDevice`), so another app language gets no recogniser. */
export function chooseSpeechLocale(
  appLocale: string,
  phone: string,
  supported: readonly string[],
  onDevice: boolean
): string | null {
  const language = languageOf(appLocale);

  if (!onDevice || languageOf(phone) !== language || turnedDown.has(language)) return null;
  const regions = [regionOf(appLocale), regionOf(phone), HOME_REGION[language]];
  const tags = regions.flatMap((region) => (region ? [`${language}-${region}`] : []));
  const same = (id: string, tag: string) =>
    id.replace("_", "-").toLowerCase() === tag.toLowerCase();

  return (
    tags.flatMap((tag) => supported.filter((id) => same(id, tag)))[0] ??
    supported.find((id) => languageOf(id) === language) ??
    null
  );
}

/** Where this iPhone recognises the app's language on the device: the locale to listen in. */
export async function speechLocale(appLocale: string): Promise<string | null> {
  const phone = deviceLanguage(
    Settings.get("AppleLanguages"),
    Intl.DateTimeFormat().resolvedOptions().locale
  );
  const onDevice = Speech.supportsOnDeviceRecognition();
  const { locales } = await Speech.getSupportedLocales({});

  return chooseSpeechLocale(appLocale, phone, locales, onDevice);
}

/** The microphone and speech recognition: granted, refused, or still to be asked. */
export async function listenPermission(): Promise<"granted" | "refused" | "ask"> {
  const { granted, canAskAgain } = await Speech.getPermissionsAsync();

  return granted ? "granted" : canAskAgain ? "ask" : "refused";
}

/** Asks for the microphone and speech recognition; true where both are granted. */
export async function askToListen(): Promise<boolean> {
  return (await Speech.requestPermissionsAsync()).granted;
}

export interface ListenEvents {
  /** The words of the phrase so far; `final` where it ended at a pause or a stop. */
  heard: (text: string, final: boolean) => void;
  /** The input level, -2 (quiet) to 10. */
  level: (value: number) => void;
  /** The recogniser ended; `turnedDown` where it can't listen in this language on the phone. */
  ended: (turnedDown: boolean) => void;
}

/** Listens in `locale` on the device only, until `stop` (the last words still come) or `abort`
 * (nothing more comes). Permission must have been granted. */
export function listen(locale: string, events: ListenEvents) {
  let refused = false;
  const subscriptions = [
    Speech.addListener("result", ({ isFinal, results }) =>
      events.heard(results[0]?.transcript.trim() ?? "", isFinal)
    ),
    Speech.addListener("volumechange", ({ value }) => events.level(value)),
    // With permission granted, iOS says "not-allowed" where the language can't run on the device.
    Speech.addListener("error", ({ error }) => {
      if (error === "not-allowed") refused = true;
    }),
    Speech.addListener("end", () => {
      close();
      if (refused) turnedDown.add(languageOf(locale));
      events.ended(refused);
    }),
  ];
  const close = () => subscriptions.forEach((subscription) => subscription.remove());

  Speech.start({
    lang: locale,
    interimResults: true,
    continuous: true,
    requiresOnDeviceRecognition: true,
    addsPunctuation: true,
    iosTaskHint: "dictation",
    volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
  });

  return {
    stop: () => Speech.stop(),
    abort: () => {
      close();
      Speech.abort();
    },
  };
}

export type Listening = ReturnType<typeof listen>;
