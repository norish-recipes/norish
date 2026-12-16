// @vitest-environment jsdom
/** Speaking into the "to add" list: the recogniser's results through the real speech module, the
 * listening hook and the list, read off as the rows and the words on screen. */
import type { ExpoSpeechRecognitionNativeEventMap as Events } from "expo-speech-recognition";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePantryToAdd } from "@norish/shared-react/groceries";
import { BASE_SPELLING_RULES } from "@norish/shared/lib/spelling-keys";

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

vi.mock("react-native", () => ({
  Settings: { get: () => ["en-US"] },
  Platform: {
    get Version() {
      return native.ios;
    },
  },
  AppState: { currentState: "active", addEventListener: () => ({ remove: () => {} }) },
  AccessibilityInfo: { announceForAccessibility: () => {} },
}));
vi.mock("expo-speech-recognition", () => ({ ExpoSpeechRecognitionModule: native.module }));
vi.mock("expo-router", () => ({ useIsFocused: () => true }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({}) }));
vi.mock("@norish/shared-react/config", () => ({ useUnitsQuery: () => ({ units: {} }) }));
vi.mock("@norish/shared-react/reader", () => ({ useHousehold: () => ({ household: null }) }));
vi.mock("@norish/shared-react/offline", () => ({
  markHousehold: () => ({}),
  mayRestore: () => true,
}));
// The list's own imports by path, with what reaches the server or the household stubbed.
vi.mock("../../../../../../packages/shared-react/src/offline/optimistic-updates", () => ({
  markHousehold: () => ({}),
  mayRestore: () => true,
}));
vi.mock("../../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => ({ household: null }),
}));
vi.mock("../../../../../../packages/shared-react/src/trpc", () => ({ useTRPCClient: () => ({}) }));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-pantry-mutations", () => ({
  usePantryMutations: () => ({}),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel pulls the whole domain; the list and the store come by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-pantry-to-add")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/speech-level-store")),
}));

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));
const end = () => native.emit("end", null);

type Said = [final: boolean, transcript: string, times?: Array<[number, number]>];
/** A result the recogniser sends, or a row the member removes by its food. */
type Step = Said | { remove: string };

function speak() {
  const view = renderHook(() => {
    const list = usePantryToAdd("en", BASE_SPELLING_RULES);

    return {
      list,
      listening: useListening(
        list,
        ["en-US"],
        "en",
        true,
        () => "",
        () => {}
      ),
    };
  });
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
    words: () => {
      const { said, now } = view.result.current.listening.words;

      return [...said, now].map((text) => text.trim()).filter(Boolean);
    },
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
