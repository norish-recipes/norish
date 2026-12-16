import type { ExpoSpeechRecognitionNativeEventMap as Events } from "expo-speech-recognition";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readSpokenPhrase } from "@norish/shared/lib/spoken-pantry";

type Listeners = { [K in keyof Events]?: Set<(event: Events[K]) => void> };

/** The library's iOS functions only, with the events the test sends through it. */
const native = vi.hoisted(() => {
  const listeners: Listeners = {};

  return {
    listeners,
    phone: ["en-US"],
    ios: "18.2",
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
  Platform: {
    get Version() {
      return native.ios;
    },
  },
}));
vi.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: native.module }));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel pulls the whole domain; the store comes by path
  ...(await import("../../../../packages/shared-react/src/groceries/speech-level-store")),
}));

const { chooseSpeechLocales, listen, speechEnded, speechLocales } = await import("@/lib/speech");

const SUPPORTED = ["de-AT", "de-DE", "en-GB", "en-US", "fi-FI", "nb-NO", "nl-BE", "nl-NL"];
const choose = (app: string, phone: string, supported = SUPPORTED, onDevice = true) =>
  chooseSpeechLocales(app, phone, supported, onDevice);
/** What a start that threw natively says: a Swift error's description names its type. */
const START_THREW =
  "The operation couldn’t be completed. (ExpoSpeechRecognition.RecognizerError error 0.)";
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

async function talk(locales = ["en-US"]) {
  const heard = vi.fn();
  const ended = vi.fn();
  const listening = listen(locales, { heard, ended });

  await flush();

  return { heard, ended, listening };
}

/** The rows the add list ends with: each phrase is a group its newer words replace. */
function rowsOf(heard: ReturnType<typeof vi.fn>) {
  const groups: string[] = [];
  let open = false;

  for (const [text, final] of heard.mock.calls as Array<[string, boolean]>) {
    if (text !== "" || open) {
      if (!open) groups.push("");
      open = true;
      groups[groups.length - 1] = text;
    }
    if (final) open = false;
  }

  return groups.flatMap((text) =>
    readSpokenPhrase(text, "en", {}).map(({ name, amount }) =>
      `${amount ?? ""} ${name}`.trim().toLowerCase()
    )
  );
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

  it("goes on to the likely regions, en-GB before en-US outside North America", () => {
    expect(choose("en", "en-NL")).toEqual(["en-GB", "en-US"]);
    expect(choose("en", "en")).toEqual(["en-GB", "en-US"]);
    expect(choose("en", "en-CA")).toEqual(["en-US", "en-GB"]);
    expect(choose("de", "de-CH")).toEqual(["de-DE", "de-AT"]);
    expect(choose("fi", "fi")).toEqual(["fi-FI"]);
  });

  it("offers nothing where the phone can't tell it listens on the device", () => {
    expect(choose("nl", "nl-NL", SUPPORTED, false)).toEqual([]);
    expect(choose("nl", "en-US")).toEqual([]);
    expect(choose("ko", "ko-KR")).toEqual([]);
  });
});

describe("listen", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    end();
    await flush();
    for (const key of Object.keys(native.listeners)) delete native.listeners[key as keyof Events];
    native.phone = ["en-US"];
    native.ios = "18.2";
    await speechLocales("en", true);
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

  it("goes on to the next region iOS takes, remembers it, and hides the mic only when none runs", async () => {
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
    expect(heard).toHaveBeenCalledWith("Milk.", true);
    expect(ended).toHaveBeenCalledExactlyOnceWith("done");
    expect(await speechLocales("en", true)).toEqual(["en-GB", "en-US"]);

    for (const error of ["service-not-allowed", "not-allowed"] as const) {
      const refused = await talk(["en-GB", "en-US"]);

      native.emit("error", { error, message: "" });
      end();
      await flush();
      native.emit("error", { error, message: "" });
      end();
      await flush();
      expect(refused.ended).toHaveBeenCalledExactlyOnceWith("turned-down");
      expect(await speechLocales("en")).toBeNull();
      expect(await speechLocales("en", true)).toEqual(["en-GB", "en-US"]);
    }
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
      ["milk", false],
      ["", true],
    ]);
    expect(rowsOf(heard)).toEqual([]);
  });

  type Said = [final: boolean, transcript: string, times?: Array<[number, number]>];
  const TALKS: Array<{ name: string; ios: string; said: Said[]; rows: string[] }> = [
    {
      name: "iOS 17: one final at the stop, each partial the whole phrase",
      ios: "17.5",
      said: [
        [false, "milk"],
        [false, "milk and eggs"],
        [true, "milk and eggs", [[0, 300]]],
      ],
      rows: ["milk", "eggs"],
    },
    {
      name: "iOS 18: a fresh transcript after each pause",
      ios: "18.2",
      said: [
        [false, "Milk"],
        [true, "Milk.", [[0, 500]]],
        [false, " Milk"],
        [
          true,
          " Milk, eggs.",
          [
            [2000, 2400],
            [2600, 3000],
          ],
        ],
        [false, " bread"],
      ],
      rows: ["milk", "milk", "eggs", "bread"],
    },
    {
      name: "iOS 18: zero times, milk said again after a pause",
      ios: "18.2",
      said: [
        [true, "Milk."],
        [false, " Milk"],
        [true, " Milk, eggs."],
      ],
      rows: ["milk", "milk", "eggs"],
    },
    {
      name: "iOS 26: a transcript that grows on, its numbers rewritten",
      ios: "26.1",
      said: [
        [
          true,
          "Two apples.",
          [
            [0, 300],
            [300, 800],
          ],
        ],
        [false, "2 apples, bread"],
        [
          true,
          "2 apples, bread.",
          [
            [0, 300],
            [300, 800],
            [1500, 1900],
          ],
        ],
        [false, "2 apples, bread, eggs"],
        [
          true,
          "2 apples, bread, eggs.",
          [
            [0, 300],
            [300, 800],
            [1500, 1900],
            [2500, 2900],
          ],
        ],
      ],
      rows: ["2 apples", "bread", "eggs"],
    },
    {
      name: "iOS 26: rewritten case and punctuation, timed partials",
      ios: "26.1",
      said: [
        [true, "Milk.", [[0, 500]]],
        [
          false,
          "milk, eggs",
          [
            [0, 500],
            [2000, 2400],
          ],
        ],
        [
          true,
          "milk, eggs.",
          [
            [0, 500],
            [2000, 2400],
          ],
        ],
        [false, "Milk, eggs, bread"],
      ],
      rows: ["milk", "eggs", "bread"],
    },
    {
      name: "iOS 26: zero times on a fresh start, settled by its timed final",
      ios: "26.1",
      said: [
        [true, "Milk.", [[0, 500]]],
        [false, "Milk, eggs"],
        [
          true,
          "Milk, eggs.",
          [
            [2000, 2400],
            [2600, 3000],
          ],
        ],
        [false, " Milk"],
      ],
      rows: ["milk", "milk", "eggs", "milk"],
    },
    {
      name: "iOS 26: milk said twice in a growing transcript",
      ios: "26.1",
      said: [
        [true, "Milk.", [[0, 500]]],
        [false, "Milk, milk"],
        [
          true,
          "Milk, milk.",
          [
            [0, 500],
            [1500, 1900],
          ],
        ],
      ],
      rows: ["milk", "milk"],
    },
  ];

  it.each(TALKS)("$name", async ({ ios, said, rows }) => {
    native.ios = ios;
    const { heard } = await talk();

    for (const [final, transcript, times] of said) result(final, transcript, times);
    expect(rowsOf(heard)).toEqual(rows);
  });
});
