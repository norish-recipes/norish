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
/** An iOS tag's region: "NL" of "en-NL", "" of "en". */
const regionOf = (tag: string) =>
  tag
    .split(/[-_]/)
    .slice(1)
    .find((part) => /^[A-Z]{2}$/i.test(part))
    ?.toUpperCase() ?? "";
const sameTag = (a: string, b: string) =>
  a.replace("_", "-").toLowerCase() === b.replace("_", "-").toLowerCase();

// Locales the recogniser turned down at a start, until the app comes back, and the one that ran.
const turnedDown = new Set<string>();
let worked: string | null = null;

/** iOS answers so at a start where the locale can't run on the device, and also, by these
 * messages, where the microphone or speech recognition is refused. */
const TURNED_DOWN = new Set(["not-allowed", "service-not-allowed", "language-not-supported"]);
const REFUSED = new Set([
  "Not permitted to record audio",
  "Not authorized to recognize speech",
  "Request is not authorized.",
]);

/** How a talk ended: `turned-down` where none of its locales runs on the phone, `refused` where
 * the microphone or speech recognition is. */
export type SpeechEnd = "done" | "turned-down" | "refused";

const NORTH_AMERICA = new Set(["US", "CA", "MX"]);

/** The recogniser's locales to try in turn: iOS tells on-device support for the phone's language
 * but not its region, so the phone's own, the region's likely ones, then any of the language. */
export function chooseSpeechLocales(
  appLocale: string,
  phone: string,
  supported: readonly string[],
  onDevice: boolean
): string[] {
  const language = languageOf(phone);

  if (!onDevice || !catalogueLanguagesFor(appLocale).includes(language)) return [];
  const likely =
    language === "en" ? (NORTH_AMERICA.has(regionOf(phone)) ? ["en-US"] : ["en-GB", "en-US"]) : [];
  const usual = `${language}-${language.toUpperCase()}`;
  const ofLanguage = supported.filter((id) => languageOf(id) === language && !turnedDown.has(id));
  const wanted = [worked, phone, ...likely, usual].flatMap((tag) =>
    tag === null ? [] : ofLanguage.filter((id) => sameTag(id, tag))
  );

  return [...new Set([...wanted, ...ofLanguage])];
}

/** Where this iPhone recognises the app's language on the device: the locales to listen in, best
 * first. `again` forgets the ones turned down, as on coming back to the app. */
export async function speechLocales(appLocale: string, again = false): Promise<string[] | null> {
  if (again) turnedDown.clear();
  const phone = deviceLanguage(
    Settings.get("AppleLanguages"),
    Intl.DateTimeFormat().resolvedOptions().locale
  );
  const onDevice = Speech.supportsOnDeviceRecognition();
  const { locales } = await Speech.getSupportedLocales({});
  const found = chooseSpeechLocales(appLocale, phone, locales, onDevice);

  return found.length > 0 ? found : null;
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

/** Listens on the device in the first of `locales` iOS takes, once an earlier session ended, until
 * `stop` (the last words still come) or `abort` (nothing more comes). Permission must be granted. */
export function listen(
  locales: readonly string[],
  events: {
    /** The new words of the phrase so far; `final` where it ended at a pause or a stop. */
    heard: (text: string, final: boolean) => void;
    ended: (why: SpeechEnd) => void;
  }
) {
  // One native stop or abort per session: a second would send an "end" the next one hears.
  let state: "waiting" | "started" | "ending" | "ended" = "waiting";
  let silent = false;
  let done = () => {};
  const previous = ending;

  ending = new Promise((resolve) => (done = resolve));
  const finish = (why: SpeechEnd) => {
    state = "ended";
    useSpeechLevel.setState({ level: QUIET_LEVEL });
    done();
    if (!silent) events.ended(why);
  };

  const attempt = () => {
    const locale = locales.find((id) => !turnedDown.has(id));

    if (state !== "waiting" || locale === undefined) return finish(locale === undefined ? "turned-down" : "done");
    const found = Speech.getAudioSessionCategoryAndOptionsIOS();
    const newWords = newWordsOf(Number.parseInt(String(Platform.Version), 10) >= 26, locale);
    let failed: Exclude<SpeechEnd, "done"> | null = null;
    let heardAny = false;
    const over = () => {
      subscriptions.forEach((subscription) => subscription.remove());
      handBack(found);
      if (failed === "refused") return finish(failed);
      if (failed === null || heardAny) {
        worked = locale;

        return finish("done");
      }
      // Turned down before a word: the next locale starts at once.
      turnedDown.add(locale);
      if (state === "started") state = "waiting";
      attempt();
    };
    const subscriptions = [
      Speech.addListener("result", (result) => {
        heardAny = true;
        if (!silent) events.heard(newWords(result), result.isFinal);
      }),
      // An empty final comes as "nomatch" alone: the phrase ends with nothing in it.
      Speech.addListener("nomatch", () => {
        if (!silent) events.heard("", true);
      }),
      Speech.addListener("volumechange", ({ value }) => {
        if (!silent) useSpeechLevel.setState({ level: value });
      }),
      // Every error comes with an "end", but a start that threw natively: its error names a Swift type.
      Speech.addListener("error", ({ error, message }) => {
        if (REFUSED.has(message)) failed = "refused";
        else if (TURNED_DOWN.has(error)) failed = "turned-down";
        if (message.includes("RecognizerError")) over();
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
      finish("done");
    }
  };

  void previous.then(attempt);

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
