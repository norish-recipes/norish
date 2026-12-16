import type { ExpoSpeechRecognitionResultEvent } from "expo-speech-recognition";
import { Platform, Settings } from "react-native";
import { deviceLanguage } from "@/lib/i18n/locale-state";
import { ExpoSpeechRecognitionModule as Speech } from "expo-speech-recognition";

import { QUIET_LEVEL, useSpeechLevel } from "@norish/shared-react/groceries";
import { catalogueLanguagesFor } from "@norish/shared/lib/ingredient-names";
import { createClientLogger } from "@norish/shared/lib/logger";
import { spokenNumber } from "@norish/shared/lib/spoken-pantry";

const log = createClientLogger("speech");

/** An iOS tag's language: "en" of "en_US", "nb" of "nb-NO". */
const languageOf = (tag: string) => tag.split(/[-_]/)[0]!.toLowerCase();
const sameTag = (a: string, b: string) =>
  a.replace("_", "-").toLowerCase() === b.replace("_", "-").toLowerCase();

// A language the recogniser turned down at a start: not offered again until the app comes back.
const turnedDown = new Set<string>();

/** iOS answers so at a start where the language can't run on the device. */
const TURNED_DOWN = new Set(["not-allowed", "service-not-allowed", "language-not-supported"]);

/** The recogniser's locale: the phone's own, which alone iOS tells on-device support for, or the
 * only one of its language. Null where it can't run on the phone or speaks no app language. */
export function chooseSpeechLocale(
  appLocale: string,
  phone: string,
  supported: readonly string[],
  onDevice: boolean
): string | null {
  const language = languageOf(phone);

  if (!onDevice || !catalogueLanguagesFor(appLocale).includes(language)) return null;
  if (turnedDown.has(language)) return null;
  const ofLanguage = supported.filter((id) => languageOf(id) === language);

  return (
    ofLanguage.find((id) => sameTag(id, phone)) ?? (ofLanguage.length === 1 ? ofLanguage[0]! : null)
  );
}

/** Where this iPhone recognises the app's language on the device: the locale to listen in.
 * `again` forgets a language turned down, as on coming back to the app. */
export async function speechLocale(appLocale: string, again = false): Promise<string | null> {
  if (again) turnedDown.clear();
  const phone = deviceLanguage(
    Settings.get("AppleLanguages"),
    Intl.DateTimeFormat().resolvedOptions().locale
  );
  const onDevice = Speech.supportsOnDeviceRecognition();
  const { locales } = await Speech.getSupportedLocales({});

  return chooseSpeechLocale(appLocale, phone, locales, onDevice);
}

/** Whether the microphone and speech recognition are granted. */
export async function mayListen(): Promise<boolean> {
  return (await Speech.getPermissionsAsync()).granted;
}

/** Asks for the microphone and speech recognition; true where both are granted. */
export async function askToListen(): Promise<boolean> {
  return (await Speech.requestPermissionsAsync()).granted;
}

// The last session until its "end": a new one, and the scanner's camera, wait for it.
let ending: Promise<void> = Promise.resolve();

/** Resolves once no recogniser holds the microphone. */
export const speechEnded = () => ending;

const plain = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Each result as only the words this talk hasn't finished. Before iOS 26 the transcript starts
 * afresh after a pause; later it may grow on, and the finished words come off by their times. */
function newWordsOf(grows: boolean, locale: string) {
  let fresh = !grows;
  let finished: string[] = [];
  let finishedEnd = 0;
  const alike = (said: string, now: string | undefined) => {
    if (now === undefined) return false;
    const number = spokenNumber(plain(said), locale);

    return (
      plain(said) === plain(now) || (number !== null && number === spokenNumber(plain(now), locale))
    );
  };

  return ({ isFinal, results }: ExpoSpeechRecognitionResultEvent) => {
    const best = results[0];
    const words = (best?.transcript ?? "").split(/\s+/).filter(Boolean);
    const segments = best?.segments ?? [];
    const timed = segments.some((segment) => segment.endTimeMillis > 0);

    // A timed phrase that begins after the finished ones is a fresh start, and so is the talk.
    if (timed && finishedEnd > 0 && segments[0]!.startTimeMillis >= finishedEnd) fresh = true;
    if (fresh) return words.join(" ");
    // Partials may have no times: their finished words come off where they still read alike.
    const done = timed
      ? segments.filter((segment) => segment.endTimeMillis <= finishedEnd).length
      : finished.every((word, at) => alike(word, words[at]))
        ? finished.length
        : 0;

    if (isFinal && words.length > 0) {
      finished = words;
      if (timed) finishedEnd = Math.max(...segments.map((segment) => segment.endTimeMillis));
    }

    return words.slice(done).join(" ");
  };
}

/** Gives back the audio session as the recogniser found it, so other audio plays on. */
function handBack(found: ReturnType<typeof Speech.getAudioSessionCategoryAndOptionsIOS>) {
  try {
    Speech.setCategoryIOS(found);
    Speech.setAudioSessionActiveIOS(false, { notifyOthersOnDeactivation: true });
  } catch (error) {
    log.warn({ error }, "Could not give back the audio session");
  }
}

/** Listens in `locale` on the device only, once an earlier session has ended, until `stop` (the
 * last words still come) or `abort` (nothing more comes). Permission must have been granted. */
export function listen(
  locale: string,
  events: {
    /** The new words of the phrase so far; `final` where it ended at a pause or a stop. */
    heard: (text: string, final: boolean) => void;
    /** The recogniser ended; `turnedDown` where it can't listen in this language on the phone. */
    ended: (turnedDown: boolean) => void;
  }
) {
  // One native stop or abort per session: a second would send an "end" the next one hears.
  let state: "waiting" | "started" | "ending" | "ended" = "waiting";
  let silent = false;
  let refused = false;
  let done = () => {};
  const previous = ending;

  ending = new Promise((resolve) => (done = resolve));
  const finish = () => {
    state = "ended";
    useSpeechLevel.setState({ level: QUIET_LEVEL });
    done();
    if (!silent) events.ended(refused);
  };

  void previous.then(() => {
    if (state !== "waiting") return finish();
    const found = Speech.getAudioSessionCategoryAndOptionsIOS();
    const newWords = newWordsOf(Number.parseInt(String(Platform.Version), 10) >= 26, locale);
    let late: ReturnType<typeof setTimeout> | undefined;
    const over = () => {
      clearTimeout(late);
      subscriptions.forEach((subscription) => subscription.remove());
      handBack(found);
      if (refused) turnedDown.add(languageOf(locale));
      finish();
    };
    const subscriptions = [
      Speech.addListener("result", (result) => {
        if (!silent) events.heard(newWords(result), result.isFinal);
      }),
      // An empty final comes as "nomatch" alone: the phrase ends with nothing in it.
      Speech.addListener("nomatch", () => {
        if (!silent) events.heard("", true);
      }),
      Speech.addListener("volumechange", ({ value }) => {
        if (!silent) useSpeechLevel.setState({ level: value });
      }),
      // A start that fails sends an error and no "end".
      Speech.addListener("error", ({ error }) => {
        if (TURNED_DOWN.has(error)) refused = true;
        clearTimeout(late);
        late = setTimeout(over, 1000);
      }),
      Speech.addListener("end", over),
    ];

    try {
      Speech.start({
        lang: locale,
        interimResults: true,
        continuous: true,
        requiresOnDeviceRecognition: true,
        addsPunctuation: true,
        iosTaskHint: "dictation",
        volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      });
      state = "started";
    } catch (error) {
      log.error({ error }, "Could not start listening");
      subscriptions.forEach((subscription) => subscription.remove());
      finish();
    }
  });

  return {
    stop: () => {
      if (state === "started") Speech.stop();
      if (state === "started" || state === "waiting") state = "ending";
    },
    abort: () => {
      silent = true;
      if (state === "started") Speech.abort();
      if (state === "started" || state === "waiting") state = "ending";
    },
  };
}

export type Listening = ReturnType<typeof listen>;
