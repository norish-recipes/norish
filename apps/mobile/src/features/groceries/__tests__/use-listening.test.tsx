// @vitest-environment jsdom
/** Speaking into the "to add" list: the recogniser's results through the real speech module, the
 * listening hook and the list, read off as the rows and the words on screen. */
import type { ExpoSpeechRecognitionNativeEventMap as Events } from "expo-speech-recognition";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { PhraseReader } from "@norish/shared-react/groceries";
import { usePantryToAdd } from "@norish/shared-react/groceries";
import { addDays, dateKey } from "@norish/shared/lib/helpers";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

import { fakeAppleModel } from "../../../../__tests__/mocks/apple-model";
import { useListening } from "../hooks/use-listening";

type Listeners = { [K in keyof Events]?: Set<(event: Events[K]) => void> };

/** The library's iOS functions only, with the events the test sends through it. */
const native = vi.hoisted(() => {
  const listeners: Listeners = {};

  return {
    listeners,
    ios: "18.2",
    emit: <K extends keyof Events>(name: K, event: Events[K]) =>
      [...(listeners[name] ?? [])].forEach((listener) => listener(event)),
    module: {
      addListener: <K extends keyof Events>(name: K, listener: (event: Events[K]) => void) => {
        const set: Set<(event: Events[K]) => void> = listeners[name] ?? new Set();

        listeners[name] = set.add(listener) as Listeners[K];

        return { remove: () => set.delete(listener) };
      },
      start: () => {},
      stop: () => {},
      abort: () => {},
      requestPermissionsAsync: async () => ({ granted: true }),
      getPermissionsAsync: async () => ({ granted: true }),
      getAudioSessionCategoryAndOptionsIOS: () => ({
        category: "ambient",
        categoryOptions: [],
        mode: "default",
      }),
      setCategoryIOS: () => {},
      setAudioSessionActiveIOS: () => {},
    },
  };
});

const apple = vi.hoisted(() => ({ fake: null as ReturnType<typeof fakeAppleModel> | null }));
/** The server's reader: what it was asked, and the answers it gives in turn. */
const server = vi.hoisted(() => ({
  asked: [] as Array<{ phrase: string; locale: string }>,
  answers: [] as Array<string[] | Error | (() => Promise<string[]>)>,
}));
// The household the list was marked in is still the one shown, until a test switches it.
const household = vi.hoisted((): { id: string | null } => ({ id: "a" }));
// Whether the sheet is on top: an entry step over it takes that away.
const screen = vi.hoisted(() => ({ focused: true }));
// What VoiceOver was told.
const announced = vi.hoisted(() => [] as string[]);

vi.mock("@react-native-ai/apple", async () => {
  const { fakeAppleModel: fake } = await import("../../../../__tests__/mocks/apple-model");

  apple.fake = fake();

  return apple.fake.module;
});
vi.mock("react-native", () => ({
  Settings: { get: () => ["en-US"] },
  Platform: {
    OS: "ios",
    get Version() {
      return native.ios;
    },
  },
  AppState: { currentState: "active", addEventListener: () => ({ remove: () => {} }) },
  AccessibilityInfo: { announceForAccessibility: (text: string) => announced.push(text) },
}));
// What the app's loggers were handed.
const logged = vi.hoisted(() => [] as unknown[][]);

vi.mock("@norish/shared/lib/logger", async (original) => ({
  ...(await original<typeof import("@norish/shared/lib/logger")>()),
  createClientLogger: () => {
    const log = (...args: unknown[]) => void logged.push(args);

    return { trace: log, debug: log, info: log, warn: log, error: log, fatal: log };
  },
}));
vi.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: native.module }));
vi.mock("expo-router", () => ({ useIsFocused: () => screen.focused }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ getQueryData: () => ({ household: { id: household.id } }) }),
}));
vi.mock("@norish/shared-react/config", () => ({
  useUnitsQuery: () => ({ units: {} }),
  useRecurrenceConfigQuery: () => ({}),
}));
vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: false }),
}));
// The list's own imports by path, with what reaches the server or the household stubbed.
vi.mock("../../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => ({ household: { id: household.id } }),
}));
vi.mock("../../../../../../packages/shared-react/src/trpc", () => ({
  useTRPCClient: () => ({
    speech: {
      readPhrase: {
        mutate: async (input: { phrase: string; locale: string }) => {
          server.asked.push(input);
          const answer = server.answers.shift() ?? [];

          if (answer instanceof Error) throw answer;

          return typeof answer === "function" ? answer() : answer;
        },
      },
    },
  }),
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({}),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel pulls the whole domain; the list comes by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-to-add")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/spoken-phrases")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-talk")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/talk-view")),
}));

/** Who reads now; `speak` sets it. */
const readers = vi.hoisted(() => ({ now: null as PhraseReader | null }));

vi.mock("../hooks/use-phrase-reader", () => ({
  usePhraseReader: () => ({ reader: readers.now, modelLine: null }),
}));

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const end = () => native.emit("end", null);

type Said = [final: boolean, transcript: string, times?: Array<[number, number]>];
/** A result the recogniser sends, or a row the member removes by its food. */
type Step = Said | { remove: string };

function speak(first: PhraseReader | null = "plain", locale = "en") {
  const view = renderHook(
    ({ reader }: { reader: PhraseReader | null }) => {
      readers.now = reader;
      const list = usePantryToAdd(locale, BASE_SPELLING_RULES);

      return {
        list,
        listening: useListening(
          list,
          { locale, locales: ["en-US"] },
          true,
          (count, failed) => `${count} heard${failed.length > 0 ? ", a part unread" : ""}`,
          () => {}
        ),
      };
    },
    { initialProps: { reader: first } }
  );
  const nameOf = (row: (typeof view.result.current.list.rows)[number]) =>
    row.status !== "food" ? "" : typeof row.food === "string" ? row.food : row.food.name;

  return {
    ...view,
    step: (step: Step) =>
      act(() => {
        if (!Array.isArray(step)) {
          const { rows, remove } = view.result.current.list;

          return remove(rows.find((row) => nameOf(row) === step.remove)!.key);
        }
        const [isFinal, transcript, times = []] = step;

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
      }),
    rows: () =>
      view.result.current.list.rows.map((row) =>
        `${row.amount ?? ""} ${nameOf(row)}`.trim().toLowerCase()
      ),
    words: () =>
      view.result.current.listening.phrases.map(({ words }) =>
        words.map(({ word }) => word).join(" ")
      ),
    /** The words, those that became a food in brackets. */
    marked: () =>
      view.result.current.listening.phrases
        .flatMap(({ words }) => words.map(({ word, used }) => (used ? `[${word}]` : word)))
        .join(" "),
  };
}

const TALKS: Array<{ name: string; ios: string; said: Step[]; rows: string[]; words?: string[] }> =
  [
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
      words: ["Milk.", "Milk, eggs.", "bread"],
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
      ],
      rows: ["2 apples", "bread", "eggs"],
      words: ["2 apples, bread, eggs"],
    },
    {
      name: "iOS 26: a growth whose times drift",
      ios: "26.1",
      said: [
        [true, "Milk.", [[0, 500]]],
        [false, "Milk, eggs"],
        [
          true,
          "Milk, eggs.",
          [
            [120, 610],
            [2000, 2400],
          ],
        ],
        [
          true,
          "Milk, eggs, bread.",
          [
            [60, 580],
            [1950, 2350],
            [3000, 3400],
          ],
        ],
      ],
      rows: ["milk", "eggs", "bread"],
      words: ["Milk, eggs, bread."],
    },
    {
      name: "iOS 26: an untimed final, then a timed growth",
      ios: "26.1",
      said: [
        [true, "Milk."],
        [false, "Milk, eggs"],
        [
          true,
          "Milk, eggs.",
          [
            [0, 500],
            [2000, 2400],
          ],
        ],
      ],
      rows: ["milk", "eggs"],
      words: ["Milk, eggs."],
    },
    {
      name: 'iOS 26: "milk", then "milk,eggs" as one word',
      ios: "26.1",
      said: [
        [true, "milk", [[0, 400]]],
        [false, "milk,eggs"],
        [true, "milk,eggs.", [[0, 1500]]],
      ],
      rows: ["milk", "eggs"],
      words: ["milk,eggs."],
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
      name: "iOS 26: zero times read as going on, a fresh start by its timed final",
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
      words: ["Milk.", "Milk, eggs.", "Milk"],
    },
    {
      name: "iOS 26: zero times read as fresh after one, a growth by its timed final",
      ios: "26.1",
      said: [
        [true, "Milk.", [[0, 500]]],
        [true, "Bread.", [[2000, 2400]]],
        [false, "Bread, eggs"],
        [
          true,
          "Bread, eggs.",
          [
            [2000, 2400],
            [3000, 3400],
          ],
        ],
      ],
      rows: ["milk", "bread", "eggs"],
      words: ["Milk.", "Bread, eggs."],
    },
    {
      name: "iOS 26: milk said twice afresh",
      ios: "26.1",
      said: [
        [true, "Milk.", [[0, 500]]],
        [false, "Milk"],
        [true, "Milk.", [[2000, 2400]]],
      ],
      rows: ["milk", "milk"],
      words: ["Milk.", "Milk."],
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
    {
      name: "iOS 26: a row removed before the growth stays removed",
      ios: "26.1",
      said: [
        [
          true,
          "Milk, eggs.",
          [
            [0, 500],
            [600, 1000],
          ],
        ],
        { remove: "eggs" },
        [false, "Milk, eggs, bread"],
        [
          true,
          "Milk, eggs, bread.",
          [
            [0, 500],
            [600, 1000],
            [2000, 2400],
          ],
        ],
      ],
      rows: ["milk", "bread"],
    },
  ];

describe("useListening with the speech module and the list", () => {
  afterEach(async () => {
    end();
    await flush();
  });

  it.each(TALKS)("$name", async ({ ios, said, rows, words }) => {
    native.ios = ios;
    const talk = speak();

    await flush();
    await flush();
    for (const step of said) talk.step(step);
    expect(talk.rows()).toEqual(rows);
    if (words) expect(talk.words()).toEqual(words);
    talk.unmount();
  });
});

/** The member opens a row's step over the sheet, as the Add screen does. */
function openStep(talk: ReturnType<typeof speak>, at: number) {
  act(() => {
    const { list, listening } = talk.result.current;

    listening.abort();
    list.edit(list.rows[at]!.key, {});
  });
  screen.focused = false;
  talk.rerender({ reader: "device" });
}

/** The model's answer as the library hands it over: the schema's JSON. */
const answer = (...foods: string[]) => JSON.stringify({ foods });

/** An answer held until the test lets it go. */
function held(text: string) {
  let release!: () => void;
  const given = new Promise<string>((resolve) => {
    release = () => resolve(text);
  });

  return { answer: () => given, release };
}

describe("useListening with the On-device Model", () => {
  const model = () => apple.fake!.state;
  const said = "Two litres of milk best before Friday, a loaf of bread and six eggs.";
  const dated = (talk: ReturnType<typeof speak>) =>
    talk.result.current.list.rows.map((row) =>
      [talk.rows()[talk.result.current.list.rows.indexOf(row)], row.expiryDate ?? "-"].join(" ")
    );

  // Loaded once ahead, as the app's first ask does, so each answer lands within a flush.
  beforeAll(async () => {
    await import("@/lib/on-device-model");
  });
  beforeEach(() => {
    Object.assign(model(), { answers: [], asked: [], told: [] });
    Object.assign(household, { id: "a" });
    screen.focused = true;
    native.ios = "26.1";
  });
  afterEach(async () => {
    vi.useRealTimers();
    end();
    await flush();
  });

  it("reads a phrase as it grows, its rows and green words as each answer left them", async () => {
    // No units here, so litres stay in the name; a loaf is a container.
    const first = held(answer("litres of milk"));
    const second = held(answer("litres of milk"));

    model().answers.push(first.answer, second.answer, answer("litres of milk", "bread", "egg"));
    const talk = speak("device");
    const today = new Date();
    const friday = dateKey(addDays(today, (12 - today.getDay()) % 7));

    await flush();
    talk.step([false, "Two litres of milk best before Friday"]);
    await flush();
    expect(talk.rows()).toEqual([]);
    expect(talk.marked()).toBe("Two litres of milk best before Friday");
    talk.step([false, "Two litres of milk best before Friday, a loaf"]);
    // One at a time: the longer words wait for the answer, which still lands.
    expect(model().asked).toHaveLength(1);
    first.release();
    await flush();
    expect(dated(talk)).toEqual([`2 litres of milk ${friday}`]);
    expect(talk.marked()).toBe("[Two] [litres] [of] [milk] [best] [before] [Friday,] a loaf");
    talk.step([true, said, [[0, 500]]]);
    second.release();
    await flush();
    await flush();
    expect(dated(talk)).toEqual([`2 litres of milk ${friday}`, "1 bread -", "6 eggs -"]);
    // Told the phrase, and nothing of the household or the calendar.
    expect(model().asked.at(-1)).toBe(`They said: ${said}`);
    talk.unmount();
  });

  it("is reading until everything said is answered, a failed part too", async () => {
    const first = held(answer("milk"));

    model().answers.push(first.answer, new Error("Generation failed"));
    const talk = speak("device");
    const spinners = () => talk.result.current.listening.phrases.map(({ busy }) => busy);

    await flush();
    talk.step([false, "Milk"]);
    // Still changing: no spinner.
    expect(spinners()).toEqual([false]);
    talk.step([true, "Milk", [[0, 500]]]);
    talk.step([true, "Bread.", [[2000, 2400]]]);
    announced.length = 0;
    act(() => end());
    await flush();
    expect(spinners()).toEqual([true, true]);
    expect(announced).toEqual([]);
    first.release();
    await flush();
    await flush();
    // The first words were asked once, final or not.
    expect(model().asked).toEqual(["They said: Milk", "They said: Bread."]);
    expect(spinners()).toEqual([false, false]);
    // VoiceOver is told once, after the talk and its readings.
    expect(announced).toEqual(["1 heard, a part unread"]);
    // A Save now stays on the failed part.
    expect(talk.result.current.listening.stopForAdd()).toBe(true);
    talk.unmount();
  });

  it("asks a finished phrase again as it goes on, and reads it plainly once no AI can", async () => {
    const first = held(answer("milk"));

    model().answers.push(first.answer);
    const talk = speak("device");

    await flush();
    talk.step([true, "Milk.", [[0, 500]]]);
    talk.step([false, "Milk, eggs"]);
    expect(talk.rows()).toEqual([]);
    talk.rerender({ reader: "plain" });
    expect(talk.rows()).toEqual(["milk", "eggs"]);
    expect(talk.marked()).toBe("[Milk,] [eggs]");
    first.release();
    await flush();
    expect(talk.rows()).toEqual(["milk", "eggs"]);
    talk.unmount();
  });

  it("is not asked with the switch off", async () => {
    const talk = speak("plain");

    await flush();
    talk.step([true, "Milk.", [[0, 500]]]);
    await flush();
    expect(model().asked).toEqual([]);
    expect(talk.rows()).toEqual(["milk"]);
    talk.unmount();
  });

  it("reads a phrase that ended before the model was known once it is", async () => {
    model().answers.push(answer("milk"));
    const talk = speak(null);

    await flush();
    talk.step([true, "Two milk.", [[0, 500]]]);
    await flush();
    expect(model().asked).toEqual([]);
    talk.rerender({ reader: "device" });
    await flush();
    await flush();
    expect(model().asked).toHaveLength(1);
    expect(talk.rows()).toEqual(["2 milk"]);
    talk.unmount();
  });

  it("reads phrases one at a time and in order, each answer in its own phrase's rows", async () => {
    const first = held(answer("milk"));

    model().answers.push(first.answer, answer("bread"));
    const talk = speak("device");

    await flush();
    talk.step([true, "Milk.", [[0, 500]]]);
    talk.step([true, "A loaf of bread.", [[2000, 2400]]]);
    await flush();
    expect(model().asked).toHaveLength(1);
    first.release();
    await flush();
    await flush();
    expect(model().asked).toHaveLength(2);
    expect(talk.rows()).toEqual(["milk", "1 bread"]);
    talk.unmount();
  });

  it("never puts an older answer over a newer one, nor a failed one over words since grown", async () => {
    const first = held(answer("milk"));

    model().answers.push(first.answer, new Error("Generation failed"), answer("milk", "bread"));
    const talk = speak("device");

    await flush();
    talk.step([false, "Milk"]);
    await flush();
    talk.step([false, "Milk, a loaf"]);
    first.release();
    await flush();
    await flush();
    expect(talk.rows()).toEqual(["milk"]);
    talk.step([false, "Milk, a loaf of bread"]);
    await flush();
    await flush();
    expect(talk.rows()).toEqual(["milk", "1 bread"]);
    expect(model().asked).toHaveLength(3);
    talk.unmount();
  });

  it("reads on around a row the member opened or removed, which stay as they left them", async () => {
    model().answers.push(answer("milk", "cheese"), answer("milk", "cheese", "eggs"));
    const talk = speak("device");

    await flush();
    talk.step([false, "Milk and cheese"]);
    await flush();
    await flush();
    talk.step({ remove: "cheese" });
    act(() => {
      const { rows, edit } = talk.result.current.list;

      edit(rows[0]!.key, { amount: 2 });
    });
    talk.step([true, "Milk and cheese and eggs", [[0, 500]]]);
    await flush();
    await flush();
    expect(talk.rows()).toEqual(["2 milk", "eggs"]);
    talk.unmount();
  });

  it("reads the last words after a row opens, which ends the talk", async () => {
    const last = held(answer("milk", "eggs"));

    model().answers.push(answer("milk"), last.answer);
    const talk = speak("device");

    await flush();
    talk.step([false, "Milk"]);
    await flush();
    await flush();
    talk.step([false, "Milk, eggs"]);
    openStep(talk, 0);
    expect(talk.result.current.listening.phase).toBe("stopped");
    talk.step([true, "Milk, eggs, bread.", [[0, 500]]]);
    talk.step([false, "Butter"]);
    last.release();
    await flush();
    await flush();
    expect(talk.rows()).toEqual(["milk", "eggs"]);
    expect(model().asked).toHaveLength(2);
    talk.unmount();
  });

  it("says at the end how many of the talk's rows are still on the list", async () => {
    const talk = speak("plain");

    await flush();
    act(() => void talk.result.current.list.add("salt"));
    talk.step([true, "Milk, eggs, bread.", [[0, 500]]]);
    talk.step({ remove: "eggs" });
    announced.length = 0;
    act(() => end());
    expect(announced).toEqual(["2 heard"]);
    talk.unmount();
  });

  it("reads a plainly read phrase whole as it goes on with a reader", async () => {
    model().answers.push(answer("milk", "eggs"));
    const talk = speak("plain");

    await flush();
    talk.step([true, "Some milk.", [[0, 500]]]);
    expect(talk.rows()).toEqual(["some milk"]);
    talk.rerender({ reader: "device" });
    talk.step([false, "Some milk, eggs"]);
    await flush();
    await flush();
    expect(talk.rows()).toEqual(["milk", "eggs"]);
    talk.unmount();
  });

  it("never asks a phrase spoken while the switch is off, also once it is on", async () => {
    const talk = speak("plain");

    await flush();
    talk.step([true, "Two milk.", [[0, 500]]]);
    await flush();
    talk.rerender({ reader: "device" });
    await flush();
    await flush();
    expect(model().asked).toEqual([]);
    talk.unmount();
  });

  it("lands an answer being read as the switch goes off", async () => {
    const first = held(answer("bread"));

    model().answers.push(first.answer);
    const talk = speak("device");

    await flush();
    talk.step([true, "A loaf of bread.", [[0, 500]]]);
    await flush();
    talk.rerender({ reader: "plain" });
    first.release();
    await flush();
    await flush();
    expect(talk.rows()).toEqual(["1 bread"]);
    talk.unmount();
  });

  it("asks each finished phrase once, also as the switch goes off and on again", async () => {
    model().answers.push(answer("milk"));
    const talk = speak("device");

    await flush();
    talk.step([true, "Two milk.", [[0, 500]]]);
    await flush();
    await flush();
    talk.rerender({ reader: "plain" });
    talk.rerender({ reader: "device" });
    await flush();
    await flush();
    expect(model().asked).toHaveLength(1);
    talk.unmount();
  });

  it("forgets the phrases waiting for the model as its switch is turned off", async () => {
    const talk = speak(null);

    await flush();
    talk.step([true, "Two milk.", [[0, 500]]]);
    await flush();
    talk.rerender({ reader: "plain" });
    talk.rerender({ reader: "device" });
    await flush();
    await flush();
    expect(model().asked).toEqual([]);
    talk.unmount();
  });

  it("tells the model to copy each food as said, plurals too", async () => {
    model().answers.push(answer("peren"));
    const talk = speak("device", "nl");

    await flush();
    talk.step([true, "Twee peren.", [[0, 500]]]);
    await flush();
    await flush();
    expect(model().told[0]).toContain("exactly as said");
    expect(model().told[0]).not.toContain("singular");
    expect(talk.rows()).toEqual(["2 peren"]);
    talk.unmount();
  });

  it.each([
    ["fails", new Error("Generation failed")],
    ["answers no JSON", "milk"],
    ["answers outside the schema", JSON.stringify({ foods: [{ name: "milk" }] })],
    ["names only foods the phrase doesn't hold", answer("butter")],
    ["joins two foods", answer("milk eggs")],
  ])(
    "guesses nothing where it %s: the words stay, and are read on trying again",
    async (_, given) => {
      model().answers.push(answer("bread"), given, answer("milk", "eggs"));
      const talk = speak("device");
      const unread = () => talk.result.current.listening.phrases.map((phrase) => phrase.unread);

      await flush();
      talk.step([true, "Bread.", [[0, 500]]]);
      talk.step([true, "Some milk and eggs.", [[2000, 2400]]]);
      await flush();
      await flush();
      await flush();
      expect(talk.rows()).toEqual(["bread"]);
      expect(unread()).toEqual([null, "Some milk and eggs."]);
      act(() =>
        talk.result.current.listening.tryAgain(talk.result.current.listening.phrases[1]!.group)
      );
      await flush();
      await flush();
      expect(talk.rows()).toEqual(["bread", "milk", "eggs"]);
      expect(unread()).toEqual([null, null]);
      expect(talk.marked()).toBe("[Bread.] Some [milk] and [eggs.]");
      talk.unmount();
    }
  );

  it("keeps what it read of a phrase whose last words fail, and names only those", async () => {
    model().answers.push(answer("milk"), new Error("Generation failed"));
    const talk = speak("device");

    await flush();
    talk.step([false, "Milk"]);
    await flush();
    await flush();
    talk.step([true, "Milk, and six eggs.", [[0, 500]]]);
    await flush();
    await flush();
    expect(talk.rows()).toEqual(["milk"]);
    expect(talk.result.current.listening.phrases[0]!.unread).toBe("and six eggs.");
    // A new talk keeps what could not be read, and lets go of what was.
    act(() => end());
    await act(() => talk.result.current.listening.start());
    expect(talk.words()).toEqual(["Milk, and six eggs."]);
    talk.unmount();
  });

  it("says no foods were heard where it finds none", async () => {
    model().answers.push(answer());
    const talk = speak("device");

    await flush();
    expect(talk.result.current.listening.noFoods).toBe(false);
    talk.step([true, "Uh, well, let me see.", [[0, 500]]]);
    expect(talk.result.current.listening.noFoods).toBe(false);
    await flush();
    await flush();
    // Not before the talk is over.
    expect(talk.result.current.listening.noFoods).toBe(false);
    act(() => end());
    await flush();
    expect(talk.result.current.listening.noFoods).toBe(true);
    expect(talk.rows()).toEqual([]);
    expect(talk.marked()).toBe("well, let me see.");
    talk.unmount();
  });

  it.each([
    [
      "en",
      "Uh milk um and then bread and also eggs.",
      ["milk", "bread", "eggs"],
      ["milk", "bread", "eggs"],
      "milk and then bread and also eggs.",
    ],
    ["en", "Milk and two, uh, eggs.", ["eggs"], ["2 eggs"], "Milk and two, eggs."],
    [
      "nl",
      "Ik heb nog wat melk en ook twee broden.",
      ["melk", "broden"],
      ["melk", "2 broden"],
      "Ik heb nog wat melk en ook twee broden.",
    ],
    [
      "en",
      "Milk bread eggs cheese and two onions.",
      ["milk", "bread", "eggs", "cheese", "onions"],
      ["milk", "bread", "eggs", "cheese", "2 onions"],
      "Milk bread eggs cheese and two onions.",
    ],
  ])("%s: reads %s into its foods", async (locale, phrase, foods, rows, shown) => {
    model().answers.push(answer(...foods));
    const talk = speak("device", locale);

    await flush();
    talk.step([true, phrase, [[0, 500]]]);
    await flush();
    await flush();
    expect(talk.rows()).toEqual(rows);
    expect(talk.words()).toEqual([shown]);
    talk.unmount();
  });

  it("logs a failure's kind, never the words said", async () => {
    model().answers.push(new Error("Could not read: two litres of milk"));
    logged.length = 0;
    const talk = speak("device");

    await flush();
    talk.step([true, "Two litres of milk.", [[0, 500]]]);
    await flush();
    await flush();
    expect(logged).toEqual([[{ kind: "Error" }, "The on-device model did not read a phrase"]]);
    talk.unmount();
  });

  it("gives a phrase up where it takes longer than its limit, and reads the next", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    model().answers.push(() => new Promise<string>(() => {}));
    const talk = speak("device");

    await vi.advanceTimersByTimeAsync(0);
    talk.step([true, "Milk.", [[0, 500]]]);
    await vi.advanceTimersByTimeAsync(9_999);
    model().answers.push(answer("bread"));
    talk.step([true, "A loaf of bread.", [[2000, 2400]]]);
    await vi.advanceTimersByTimeAsync(1);
    for (let turn = 0; turn < 5; turn++) await vi.advanceTimersByTimeAsync(0);
    expect(model().asked).toHaveLength(2);
    expect(talk.rows()).toEqual(["1 bread"]);
    expect(talk.result.current.listening.phrases[0]!.unread).toBe("Milk.");
    talk.unmount();
  });

  it.each([
    ["the sheet closing", (talk: ReturnType<typeof speak>) => talk.unmount()],
    [
      "a household switch",
      () => {
        household.id = "b";
      },
    ],
  ])("changes nothing with an answer after %s", async (_, after) => {
    const first = held(answer("bread"));

    model().answers.push(first.answer);
    const talk = speak("device");

    await flush();
    talk.step([true, "A loaf of bread.", [[0, 500]]]);
    await flush();
    act(() => void after(talk));
    first.release();
    await flush();
    expect(talk.rows()).not.toContain("1 bread");
    talk.unmount();
  });

  it("forgets the words heard and the answers coming as the household switches after the talk", async () => {
    const first = held(answer("bread"));

    model().answers.push(first.answer);
    const talk = speak("device");

    await flush();
    talk.step([true, "A loaf of bread.", [[0, 500]]]);
    await flush();
    end();
    await flush();
    expect(talk.words()).toEqual(["A loaf of bread."]);
    Object.assign(household, { id: "b" });
    talk.rerender({ reader: "device" });
    // Back in the first one before the answer comes: it still lands nowhere.
    Object.assign(household, { id: "a" });
    talk.rerender({ reader: "device" });
    first.release();
    await flush();
    expect(talk.words()).toEqual([]);
    expect(talk.rows()).not.toContain("1 bread");
    talk.unmount();
  });

  it.each([
    ["lands", ["a"], ["1 bread"]],
    ["is dropped after a switch since", ["a", "b"], []],
  ])("talks on through the household's first read: its answer %s", async (_what, ids, rows) => {
    household.id = null;
    const first = held(answer("bread"));

    model().answers.push(first.answer);
    const talk = speak("device");

    await flush();
    talk.step([true, "A loaf of bread.", [[0, 500]]]);
    await flush();
    for (const id of ids) {
      household.id = id;
      talk.rerender({ reader: "device" });
    }
    first.release();
    await flush();
    expect(talk.rows()).toEqual(rows);
    talk.unmount();
  });

  it("changes nothing with an answer after the sheet closed", async () => {
    const first = held(answer("milk"));
    const replaced = vi.fn();

    model().answers.push(first.answer);
    const talk = speak("device");

    await flush();
    talk.step([true, "Milk.", [[0, 500]]]);
    await flush();
    talk.result.current.list.replaceGroup = replaced;
    talk.unmount();
    first.release();
    await flush();
    expect(replaced).not.toHaveBeenCalled();
  });
});

describe("useListening with the server's AI", () => {
  beforeEach(() => {
    Object.assign(server, { asked: [], answers: [] });
    Object.assign(household, { id: "a" });
    screen.focused = true;
    native.ios = "26.1";
  });
  afterEach(async () => {
    end();
    await flush();
  });

  it("asks a phrase only once it ended, in the language spoken", async () => {
    server.answers.push(["melk", "broden"]);
    const talk = speak("server", "nl");

    await flush();
    talk.step([false, "Ik heb nog wat melk en ook"]);
    await flush();
    expect(server.asked).toEqual([]);
    expect(talk.rows()).toEqual([]);
    talk.step([true, "Ik heb nog wat melk en ook twee broden", [[0, 500]]]);
    await flush();
    expect(server.asked).toEqual([
      { phrase: "Ik heb nog wat melk en ook twee broden", locale: "nl" },
    ]);
    expect(talk.rows()).toEqual(["melk", "2 broden"]);
    expect(talk.marked()).toBe("Ik heb nog wat [melk] en ook [twee] [broden]");
    talk.unmount();
  });

  it("asks a phrase whose final words are those it already had", async () => {
    server.answers.push(["milk"]);
    const talk = speak("server");

    await flush();
    talk.step([false, "Milk"]);
    talk.step([true, "Milk", [[0, 500]]]);
    await flush();
    expect(server.asked).toHaveLength(1);
    expect(talk.rows()).toEqual(["milk"]);
    talk.unmount();
  });

  it("logs the server's failure by its kind, never the words said", async () => {
    server.answers.push(new Error("Could not read: two litres of milk"));
    logged.length = 0;
    const talk = speak("server");

    await flush();
    talk.step([true, "Two litres of milk.", [[0, 500]]]);
    await flush();
    expect(logged).toEqual([
      [{ kind: "Error", code: undefined }, "The server did not read a phrase"],
    ]);
    talk.unmount();
  });

  it("shows the plain rows of what the lost connection failed, and of what waits once it goes", async () => {
    server.answers.push(new TypeError("Failed to fetch"), () => new Promise(() => {}));
    const talk = speak("server");

    await flush();
    talk.step([true, "Milk.", [[0, 500]]]);
    await flush();
    expect(talk.rows()).toEqual(["milk"]);
    expect(talk.result.current.listening.phrases[0]!.unread).toBeNull();
    talk.step([true, "Six eggs.", [[2000, 2400]]]);
    talk.step([true, "Bread.", [[4000, 4400]]]);
    talk.rerender({ reader: "plain" });
    // The eggs are out, and still may be answered.
    expect(talk.rows()).toEqual(["milk", "bread"]);
    expect(talk.result.current.listening.phrases[1]!.busy).toBe(true);
    talk.unmount();
  });
});
