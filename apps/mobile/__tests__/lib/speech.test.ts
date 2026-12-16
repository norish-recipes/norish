import { beforeEach, describe, expect, it, vi } from "vitest";

type Listener = (event: never) => void;

/** The library's iOS functions only, with the events the test sends through it. */
const native = vi.hoisted(() => {
  const listeners = new Map<string, Set<Listener>>();

  return {
    listeners,
    emit: (name: string, event: unknown = {}) =>
      [...(listeners.get(name) ?? [])].forEach((listener) => listener(event as never)),
    module: {
      addListener: (name: string, listener: Listener) => {
        listeners.set(name, (listeners.get(name) ?? new Set()).add(listener));

        return { remove: () => listeners.get(name)!.delete(listener) };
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

vi.mock("react-native", () => ({ Settings: { get: () => ["en-US"] } }));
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

async function talk() {
  const heard = vi.fn();
  const ended = vi.fn();
  const listening = listen("en-US", { heard, ended });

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
    native.emit("end");
    await flush();
    native.listeners.clear();
  });

  it("starts a new talk only once the aborted one has ended, and that end is not the new one's", async () => {
    const first = await talk();

    first.listening.abort();
    const second = await talk();

    expect(native.module.start).toHaveBeenCalledOnce();
    native.emit("end");
    await flush();
    expect(native.module.start).toHaveBeenCalledTimes(2);
    expect(second.ended).not.toHaveBeenCalled();
    expect(first.ended).not.toHaveBeenCalled();
    native.emit("end");
    expect(second.ended).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("gives the audio session back as it found it after each end, so music plays on", async () => {
    await talk();
    native.emit("end");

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
    for (const error of ["service-not-allowed", "language-not-supported"]) {
      const { ended } = await talk();

      native.emit("error", { error });
      native.emit("end");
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
