import type { ExpoSpeechRecognitionNativeEventMap as Events } from "expo-speech-recognition";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Listeners = { [K in keyof Events]?: Set<(event: Events[K]) => void> };

/** The library's iOS functions only, with the events the test sends through it. */
const native = vi.hoisted(() => {
  const listeners: Listeners = {};

  return {
    listeners,
    phone: ["en-US"],
    ios: "18.2",
    supported: ["de-AT", "de-DE", "en-GB", "en-US", "nl-BE", "nl-NL"],
    emit: <K extends keyof Events>(name: K, event: Events[K]) =>
      [...(listeners[name] ?? [])].forEach((listener) => listener(event)),
    module: {
      addListener: <K extends keyof Events>(name: K, listener: (event: Events[K]) => void) => {
        const set: Set<(event: Events[K]) => void> = listeners[name] ?? new Set();

        listeners[name] = set.add(listener) as Listeners[K];

        return { remove: () => set.delete(listener) };
      },
      start: vi.fn(),
      stop: vi.fn(),
      abort: vi.fn(),
      supportsOnDeviceRecognition: () => true,
      getSupportedLocales: async () => ({ locales: native.supported }),
      getAudioSessionCategoryAndOptionsIOS: () => ({
        category: "ambient",
        categoryOptions: ["mixWithOthers"],
        mode: "default",
      }),
      setCategoryIOS: vi.fn<(options: object) => void>(),
      setAudioSessionActiveIOS: vi.fn(),
    },
  };
});

vi.mock("react-native", () => ({
  Settings: { get: () => native.phone },
  Platform: {
    get Version() {
      return native.ios;
    },
  },
}));
vi.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: native.module }));

const { chooseSpeechLocales, listen, speechEnded, speechLanguages, speechLocales } =
  await import("@/lib/speech");

const SUPPORTED = ["de-AT", "de-DE", "en-GB", "en-US", "fi-FI", "nb-NO", "nl-BE", "nl-NL"];
const choose = (app: string, phone: string, supported = SUPPORTED) =>
  chooseSpeechLocales(app, phone, supported);
/** What a start that threw natively says: a Swift error's description names its type. */
const START_THREW =
  "The operation couldn’t be completed. (ExpoSpeechRecognition.RecognizerError error 0.)";
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const end = () => native.emit("end", null);
const result = (isFinal: boolean, transcript: string) =>
  native.emit("result", { isFinal, results: [{ transcript, confidence: 1, segments: [] }] });

async function talk(locales = ["en-US"]) {
  const heard = vi.fn();
  const ended = vi.fn();
  const listening = listen(locales, { heard, ended });

  await flush();

  return { heard, ended, listening };
}

describe("chooseSpeechLocales", () => {
  it("tries the phone's own locale first, where it speaks the app's language", () => {
    expect(choose("nl", "nl-NL")).toEqual(["nl-NL", "nl-BE"]);
    expect(choose("nl", "nl-BE")).toEqual(["nl-BE", "nl-NL"]);
    expect(choose("de-formal", "de-AT")).toEqual(["de-AT", "de-DE"]);
    expect(choose("en", "en-GB")).toEqual(["en-GB", "en-US"]);
    expect(choose("no", "nb-NO")).toEqual(["nb-NO"]);
    expect(choose("nl", "nl_NL", ["nl_NL"])).toEqual(["nl_NL"]);
  });

  it("listens in the app's language whatever the phone speaks, in the phone's region first", () => {
    expect(choose("nl", "en-US")).toEqual(["nl-NL", "nl-BE"]);
    expect(choose("nl", "en-BE")).toEqual(["nl-BE", "nl-NL"]);
    expect(choose("nl", "fr-BE")).toEqual(["nl-BE", "nl-NL"]);
    expect(choose("en", "nl-NL")).toEqual(["en-GB", "en-US"]);
    expect(choose("en", "fr-CA")).toEqual(["en-US", "en-GB"]);
    expect(choose("no", "en-US")).toEqual(["nb-NO"]);
  });

  it("tries the app locale's own region after the phone's region, before the usual one", () => {
    const portuguese = ["pt-BR", "pt-PT"];

    expect(choose("pt-BR", "en-US", portuguese)).toEqual(["pt-BR", "pt-PT"]);
    expect(choose("pt-BR", "en-PT", portuguese)).toEqual(["pt-PT", "pt-BR"]);
    expect(choose("pt-BR", "pt-PT", portuguese)).toEqual(["pt-PT", "pt-BR"]);
    expect(choose("de-formal", "en-US")).toEqual(["de-DE", "de-AT"]);
  });

  it("goes on to the likely regions, en-GB before en-US outside North America", () => {
    expect(choose("en", "en-NL")).toEqual(["en-GB", "en-US"]);
    expect(choose("en", "en")).toEqual(["en-GB", "en-US"]);
    expect(choose("en", "en-CA")).toEqual(["en-US", "en-GB"]);
    expect(choose("de", "de-CH")).toEqual(["de-DE", "de-AT"]);
    expect(choose("fi", "fi")).toEqual(["fi-FI"]);
  });

  it("offers nothing where iOS lists no locale of the app's language", () => {
    expect(choose("ko", "ko-KR")).toEqual([]);
    expect(choose("nl", "nl-NL", ["en-US"])).toEqual([]);
  });
});

describe("listen", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    end();
    await flush();
    for (const key of Object.keys(native.listeners)) delete native.listeners[key as keyof Events];
    native.phone = ["en-US"];
  });
  afterEach(() => vi.useRealTimers());

  it("starts a new talk only once the aborted one has ended, and that end is not the new one's", async () => {
    const first = await talk();

    first.listening.abort();
    const second = await talk();

    expect(native.module.start).toHaveBeenCalledOnce();
    end();
    await flush();
    expect(native.module.start).toHaveBeenCalledTimes(2);
    expect(second.ended).not.toHaveBeenCalled();
    expect(first.ended).not.toHaveBeenCalled();
    end();
    expect(second.ended).toHaveBeenCalledExactlyOnceWith("done");
  });

  it("ends the recogniser once: an abort after a stop sends nothing more", async () => {
    const first = await talk();

    first.listening.stop();
    first.listening.abort();
    end();
    first.listening.abort();
    first.listening.stop();
    expect(native.module.stop).toHaveBeenCalledOnce();
    expect(native.module.abort).not.toHaveBeenCalled();
  });

  it("gives the audio session back as it found it after each end, so music plays on", async () => {
    await talk();
    end();

    expect(native.module.setCategoryIOS).toHaveBeenCalledWith({
      category: "ambient",
      categoryOptions: ["mixWithOthers"],
      mode: "default",
    });
    expect(native.module.setAudioSessionActiveIOS).toHaveBeenCalledWith(false, {
      notifyOthersOnDeactivation: true,
    });
  });

  it("goes on to the next region iOS takes, remembers it, and turns down only when none runs", async () => {
    native.phone = ["en-CA"];
    expect(await speechLocales("en")).toEqual(["en-US", "en-GB"]);
    const { ended, heard } = await talk(["en-US", "en-GB"]);

    expect(native.module.start).toHaveBeenLastCalledWith(
      expect.objectContaining({ lang: "en-US" })
    );
    native.emit("error", { error: "language-not-supported", message: "" });
    end();
    await flush();
    expect(native.module.start).toHaveBeenLastCalledWith(
      expect.objectContaining({ lang: "en-GB" })
    );
    expect(ended).not.toHaveBeenCalled();
    result(true, "Milk.");
    end();
    expect(heard).toHaveBeenCalledWith("Milk.", true, false);
    expect(ended).toHaveBeenCalledExactlyOnceWith("done");
    expect(await speechLocales("en")).toEqual(["en-GB", "en-US"]);

    for (const error of ["service-not-allowed", "not-allowed"] as const) {
      const refused = await talk(["en-GB", "en-US"]);

      native.emit("error", { error, message: "" });
      end();
      await flush();
      native.emit("error", { error, message: "" });
      end();
      await flush();
      expect(refused.ended).toHaveBeenCalledExactlyOnceWith("turned-down");
      expect(await speechLocales("en")).toEqual(["en-GB", "en-US"]);
    }
  });

  it("remembers the locale that ran for its own language only", async () => {
    const english = await speechLocales("en");

    await talk(["nl-BE", "nl-NL"]);
    result(true, "Melk.");
    end();
    await flush();

    expect(await speechLocales("nl")).toEqual(["nl-BE", "nl-NL"]);
    expect(await speechLocales("en")).toEqual(english);
  });

  it("gives the session up even where its category can't be given back", async () => {
    native.module.setCategoryIOS.mockImplementationOnce(() => {
      throw new Error("Session busy");
    });
    await talk();
    end();

    expect(native.module.setAudioSessionActiveIOS).toHaveBeenCalledWith(false, {
      notifyOthersOnDeactivation: true,
    });
  });

  it("remembers a locale only where it heard or iOS started it", async () => {
    const tried = async (said: Parameters<typeof native.emit>) => {
      await talk(["de-AT", "de-DE"]);
      native.emit(...said);
      end();
      await flush();
    };

    await tried(["error", { error: "audio-capture", message: "The audio input is busy" }]);
    await tried(["error", { error: "aborted", message: "Speech recognition aborted." }]);
    expect(await speechLocales("de")).toEqual(["de-DE", "de-AT"]);
    await tried(["start", null]);
    expect(await speechLocales("de")).toEqual(["de-AT", "de-DE"]);
  });

  it("turns a locale without its dictation files down before the microphone opens", async () => {
    const { ended } = await talk(["nl-NL"]);

    native.emit("error", {
      error: "not-allowed",
      message: "On-device recognition is unavailable for this locale",
    });
    end();
    await flush();
    expect(ended).toHaveBeenCalledExactlyOnceWith("turned-down");
    expect(native.module.setAudioSessionActiveIOS).toHaveBeenCalledWith(false, {
      notifyOthersOnDeactivation: true,
    });
    expect(await speechLocales("nl")).toContain("nl-NL");
  });

  it("tries a locale turned down in an earlier talk again, as its files may be installed since", async () => {
    const first = await talk(["nl-NL"]);

    native.emit("error", { error: "language-not-supported", message: "" });
    end();
    await flush();
    expect(first.ended).toHaveBeenCalledExactlyOnceWith("turned-down");
    const again = await talk(["nl-NL"]);

    expect(native.module.start).toHaveBeenCalledTimes(2);
    result(true, "Melk.");
    end();
    expect(again.ended).toHaveBeenCalledExactlyOnceWith("done");
  });

  it("ends a talk whose start failed natively, the one error that comes with no end", async () => {
    const listening = listen(["en-US"], { heard: vi.fn(), ended: vi.fn() });
    let free = false;

    await flush();
    void speechEnded().then(() => (free = true));
    native.emit("error", { error: "not-allowed", message: START_THREW });
    await flush();
    expect(free).toBe(true);
    listening.abort();
    expect(native.module.abort).not.toHaveBeenCalled();
  });

  it("waits for the end of every other error, however late, so it can't end the next talk", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const ended = vi.fn();

    listen(["en-US"], { heard: vi.fn(), ended });
    let free = false;

    await vi.advanceTimersByTimeAsync(0);
    void speechEnded().then(() => (free = true));
    native.emit("error", { error: "audio-capture", message: "The audio input is busy" });
    await vi.advanceTimersByTimeAsync(3000);
    expect(free).toBe(false);
    expect(ended).not.toHaveBeenCalled();
    end();
    await vi.advanceTimersByTimeAsync(0);
    expect(free).toBe(true);
    expect(ended).toHaveBeenCalledOnce();
  });

  it("ends as refused where iOS refuses the microphone, keeping the mic and its regions", async () => {
    const { ended } = await talk(["en-GB", "en-US"]);

    native.emit("error", { error: "not-allowed", message: "Not permitted to record audio" });
    end();
    await flush();
    expect(native.module.start).toHaveBeenCalledOnce();
    expect(ended).toHaveBeenCalledExactlyOnceWith("refused");
    expect((await speechLocales("en"))?.toSorted()).toEqual(["en-GB", "en-US"]);
  });

  it("ends a phrase with no words where the final heard nothing", async () => {
    const { heard } = await talk();

    result(false, "milk");
    native.emit("nomatch", null);
    expect(heard.mock.calls).toEqual([
      ["milk", false, false],
      ["", true, false],
    ]);
  });
});

it("names Norish's languages the recogniser has once each, without a form or a region", async () => {
  const before = native.supported;

  native.supported = ["de-AT", "de-DE", "en-GB", "en-US", "ja-JP", "nb-NO", "nl-NL", "pt-PT"];
  const languages = await speechLanguages();

  native.supported = before;
  expect(languages.toSorted((a, b) => a.code.localeCompare(b.code))).toEqual([
    { code: "de", name: "Deutsch" },
    { code: "en", name: "English" },
    { code: "nl", name: "Nederlands" },
    { code: "no", name: "Norsk" },
    { code: "pt", name: "Português" },
  ]);
});
