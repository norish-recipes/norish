import type { ExpoSpeechRecognitionNativeEventMap as Events } from "expo-speech-recognition";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Listeners = { [K in keyof Events]?: Set<(event: Events[K]) => void> };

/** The library's iOS functions only, with the events the test sends through it. */
const native = vi.hoisted(() => {
  const listeners: Listeners = {};

  return {
    listeners,
    phone: ["en-US"],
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
      getSupportedLocales: async () => ({ locales: ["en-GB", "en-US", "nl-NL"] }),
      getAudioSessionCategoryAndOptionsIOS: () => ({
        category: "ambient",
        categoryOptions: ["mixWithOthers"],
        mode: "default",
      }),
      setCategoryIOS: vi.fn(),
      setAudioSessionActiveIOS: vi.fn(),
    },
  };
});

vi.mock("react-native", () => ({
  Settings: { get: () => native.phone },
}));
vi.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: native.module }));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel pulls the whole domain; the store comes by path
  ...(await import("../../../../packages/shared-react/src/groceries/speech-level-store")),
}));

const { chooseSpeechLocale, listen, speechLocale } = await import("@/lib/speech");

const SUPPORTED = ["de-AT", "de-DE", "en-GB", "en-US", "fi-FI", "nb-NO", "nl-BE", "nl-NL"];
const choose = (app: string, phone: string, supported = SUPPORTED, onDevice = true) =>
  chooseSpeechLocale(app, phone, supported, onDevice);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const end = () => native.emit("end", null);
const result = (isFinal: boolean, transcript: string, times: Array<[number, number]> = []) =>
  native.emit("result", {
    isFinal,
    results: [
      {
        transcript,
        confidence: 1,
        segments: times.map(([startTimeMillis, endTimeMillis]) => ({
          startTimeMillis,
          endTimeMillis,
          segment: "",
          confidence: 1,
        })),
      },
    ],
  });

async function talk(locale = "en-US") {
  const heard = vi.fn();
  const ended = vi.fn();
  const listening = listen(locale, { heard, ended });

  await flush();

  return { heard, ended, listening };
}

describe("chooseSpeechLocale", () => {
  it("listens in the phone's own locale, the one iOS checked, where it speaks the app's language", () => {
    expect(choose("nl", "nl-NL")).toBe("nl-NL");
    expect(choose("nl", "nl-BE")).toBe("nl-BE");
    expect(choose("de-formal", "de-AT")).toBe("de-AT");
    expect(choose("en", "en-GB")).toBe("en-GB");
    expect(choose("no", "nb-NO")).toBe("nb-NO");
    expect(choose("nl", "nl_NL", ["nl_NL"])).toBe("nl_NL");
  });

  it("takes the only locale of the phone's language, and guesses no other region", () => {
    expect(choose("fi", "fi")).toBe("fi-FI");
    expect(choose("en", "en-NL")).toBeNull();
    expect(choose("en", "en")).toBeNull();
  });

  it("offers nothing where the phone can't tell it listens on the device", () => {
    expect(choose("nl", "nl-NL", SUPPORTED, false)).toBeNull();
    expect(choose("nl", "en-US")).toBeNull();
    expect(choose("ko", "ko-KR")).toBeNull();
  });
});

describe("listen", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    end();
    await flush();
    for (const key of Object.keys(native.listeners)) delete native.listeners[key as keyof Events];
    native.phone = ["en-US"];
    await speechLocale("en", true);
  });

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
    expect(second.ended).toHaveBeenCalledExactlyOnceWith(false);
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

  it("counts a language iOS can't run as turned down until the app comes back", async () => {
    expect(await speechLocale("en")).toBe("en-US");
    for (const error of ["service-not-allowed", "language-not-supported"] as const) {
      const { ended } = await talk();

      native.emit("error", { error, message: "" });
      end();
      expect(ended).toHaveBeenCalledWith(true);
      expect(await speechLocale("en")).toBeNull();
      expect(await speechLocale("en", true)).toBe("en-US");
    }
  });

  it("iOS 17: one final at the stop, each partial the whole phrase", async () => {
    const { heard } = await talk();

    result(false, "milk");
    result(false, "milk and eggs");
    result(true, "milk and eggs");
    expect(heard.mock.calls).toEqual([
      ["milk", false],
      ["milk and eggs", false],
      ["milk and eggs", true],
    ]);
  });

  it("iOS 18: a fresh transcript after each pause, a repeated food kept by its later time", async () => {
    const { heard } = await talk();

    result(false, "Milk");
    result(true, "Milk.", [[0, 500]]);
    result(false, " Milk", [[2000, 2400]]);
    result(true, " Milk, eggs.", [
      [2000, 2400],
      [2600, 3000],
    ]);
    result(false, " bread", [[4000, 4400]]);
    expect(heard.mock.calls).toEqual([
      ["Milk", false],
      ["Milk.", true],
      ["Milk", false],
      ["Milk, eggs.", true],
      ["bread", false],
    ]);
  });

  it("a transcript that grows on after a pause gives only its new words, rewritten or not", async () => {
    const { heard } = await talk();

    result(true, "Milk.", [[0, 500]]);
    result(false, "milk, eggs", [
      [0, 500],
      [2000, 2400],
    ]);
    result(true, "milk, eggs.", [
      [0, 500],
      [2000, 2400],
    ]);
    result(false, "Milk, eggs, bread");
    expect(heard.mock.calls).toEqual([
      ["Milk.", true],
      ["eggs", false],
      ["eggs.", true],
      ["bread", false],
    ]);
  });
});
