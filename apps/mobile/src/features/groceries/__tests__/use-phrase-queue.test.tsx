// @vitest-environment jsdom
/** Phrases still being read while the language, the reader or the view changes. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PhraseReader } from "@norish/shared-react/groceries";
import { newPhrase } from "@norish/shared-react/groceries";

import { usePhraseQueue } from "../hooks/use-phrase-queue";

type Answer = string[] | "unreachable" | "timeout" | null;

/** What each reader was asked, and the asks still out, answered by the test in turn. */
const asked = vi.hoisted(() => ({
  log: [] as string[],
  out: [] as Array<(foods: Answer) => void>,
}));
const ask = vi.hoisted(
  () => (what: string) =>
    new Promise<Answer>((resolve) => {
      asked.log.push(what);
      asked.out.push(resolve);
    })
);
/** Who reads each language. */
const connection = vi.hoisted(() => ({ offline: false }));
const readers = vi.hoisted(() => ({}) as Record<string, PhraseReader | null>);

vi.mock("@norish/shared-react/offline/react", () => ({
  useConnectivity: () => ({ isOffline: connection.offline }),
}));
vi.mock("@/hooks/use-on-device-model", () => ({
  onDeviceModel: async () => ({ readPhrase: (text: string) => ask(`device: ${text}`) }),
}));
vi.mock("@norish/shared-react/groceries", async () => ({
  // @boundaries-ignore the barrel pulls the whole domain; the queue comes by path
  ...(await import("../../../../../../packages/shared-react/src/groceries/use-talk")),
  // @boundaries-ignore as above
  ...(await import("../../../../../../packages/shared-react/src/groceries/spoken-phrases")),
}));
vi.mock("../../../../../../packages/shared-react/src/groceries/use-read-phrase", () => ({
  useReadPhrase: () => (text: string, locale: string) => ask(`server ${locale}: ${text}`),
}));
vi.mock("../hooks/use-phrase-reader", () => ({
  usePhraseReader: (locale: string, speaking: boolean) => ({
    reader: speaking ? readers[locale] : null,
    modelLine: null,
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ getQueryData: () => undefined }),
}));
// These talks begin without a mark, and in one household.
vi.mock("../../../../../../packages/shared-react/src/offline/optimistic-updates", () => ({
  markHousehold: () => ({}),
  draftHere: () => ({}),
}));
vi.mock("../../../../../../packages/shared-react/src/reader/use-household", () => ({
  useHousehold: () => ({ household: null }),
}));
vi.mock("@norish/shared-react/config", () => ({
  useUnitsQuery: () => ({ units: {} }),
  useRecurrenceConfigQuery: () => ({}),
}));

function queue(locale: string) {
  const rows = new Map<string, string[]>();
  const app = { hearing: false, silence: () => {}, tell: () => {}, onNothingLeft: () => {} };
  const list = {
    latestRows: () => [],
    replaceGroup: (group: string, drafts: ReadonlyArray<{ food: unknown }>) => {
      rows.set(
        group,
        drafts.map(({ food }) => String(food))
      );

      return drafts.map(() => true);
    },
  };
  const view = renderHook(
    (props: { locale: string; open: boolean }) =>
      usePhraseQueue(list, props.locale, props.open, app),
    { initialProps: { locale, open: true } }
  );
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  return {
    say: async (group: string, spoken: string, text: string) => {
      act(() => view.result.current.record({ ...newPhrase(group, spoken, "reading"), text }));
      await settle();
    },
    now: async (props: { locale: string; open: boolean }) => {
      view.rerender(props);
      await settle();
    },
    answer: async (foods: Answer) => {
      asked.out.shift()!(foods);
      await settle();
    },
    again: async (group: string) => {
      act(() => view.result.current.readAgain(group));
      await settle();
    },
    states: () => view.result.current.latest().map(({ state }) => state),
    plain: () => view.result.current.plainGroups,
    rows,
  };
}

describe("usePhraseQueue", () => {
  beforeEach(() => {
    connection.offline = false;
    Object.assign(asked, { log: [], out: [] });
    Object.assign(readers, { pl: "server", en: "device", xx: "plain" });
  });

  it.each([
    ["pl", "mleko i jajka", ["mleko", "jajka"], "en", "server pl: mleko i jajka"],
    ["en", "milk bread and eggs", ["milk bread", "eggs"], "pl", "device: milk bread and eggs"],
    ["en", "milk bread and eggs", ["milk", "bread", "eggs"], "xx", "device: milk bread and eggs"],
  ])(
    "%s: %s is read once, by its own reader, after a switch",
    async (from, said, foods, to, by) => {
      const talk = queue(from);

      await talk.say("a", from, said);
      await talk.now({ locale: to, open: true });
      expect(talk.rows.size).toBe(0);
      await talk.answer(foods);
      expect(asked.log).toEqual([by]);
      expect(talk.rows.get("a")).toEqual(foods);
    }
  );

  it("asks a phrase that waited, and one tried again, of its own language's reader", async () => {
    const talk = queue("pl");

    await talk.say("a", "pl", "mleko");
    await talk.say("b", "pl", "jajka");
    await talk.now({ locale: "en", open: true });
    await talk.say("c", "en", "milk");
    await talk.answer(null);
    await talk.answer(["jajka"]);
    await talk.answer(["milk"]);
    expect(talk.states()).toEqual(["failed", "read", "read"]);
    await talk.again("a");
    await talk.answer(["mleko"]);
    expect(asked.log).toEqual([
      "server pl: mleko",
      "server pl: jajka",
      "device: milk",
      "server pl: mleko",
    ]);
    expect(Object.fromEntries(talk.rows)).toEqual({ a: ["mleko"], b: ["jajka"], c: ["milk"] });
  });

  it("lands a reading that is out, and those behind it, once the view closed", async () => {
    const talk = queue("en");

    await talk.say("a", "en", "milk and eggs");
    await talk.say("b", "en", "bread");
    await talk.now({ locale: "en", open: false });
    await talk.answer(["milk", "eggs"]);
    await talk.answer(["bread"]);
    expect(Object.fromEntries(talk.rows)).toEqual({ a: ["milk", "eggs"], b: ["bread"] });
    expect(talk.states()).toEqual(["read", "read"]);
  });

  it.each([
    ["another language is chosen", { locale: "en", open: true }],
    ["the view closed", { locale: "pl", open: false }],
  ])(
    "looks up the reader of a phrase begun before it was known, also once %s",
    async (_, props) => {
      readers.pl = null;
      const talk = queue("pl");

      await talk.say("a", "pl", "mleko");
      await talk.now(props);
      expect(asked.log).toEqual([]);
      readers.pl = "server";
      await talk.now(props);
      await talk.answer(["mleko"]);
      expect(asked.log).toEqual(["server pl: mleko"]);
      expect(talk.rows.get("a")).toEqual(["mleko"]);
    }
  );

  it("reads a phrase plainly where the connection dropped under its reading", async () => {
    const talk = queue("pl");

    await talk.say("a", "pl", "mleko");
    readers.pl = "plain";
    await talk.now({ locale: "pl", open: true });
    expect(talk.rows.size).toBe(0);
    await talk.answer("unreachable");
    expect(talk.states()).toEqual(["read"]);
    expect(talk.rows.get("a")).toEqual(["mleko"]);
    expect(talk.plain()).toEqual(["a"]);
  });

  it.each([
    [true, ["read"]],
    [false, ["failed"]],
  ])("reads a phrase that took too long plainly only offline: %s", async (offline, states) => {
    const talk = queue("pl");

    await talk.say("a", "pl", "mleko");
    connection.offline = offline;
    await talk.now({ locale: "pl", open: true });
    await talk.answer("timeout");
    expect(talk.states()).toEqual(states);
  });

  it("tries a refused phrase again with who reads its language by then", async () => {
    const talk = queue("pl");

    await talk.say("a", "pl", "mleko");
    await talk.answer(null);
    expect(talk.states()).toEqual(["failed"]);
    readers.pl = "plain";
    await talk.now({ locale: "en", open: true });
    expect(talk.states()).toEqual(["failed"]);
    await talk.again("a");
    expect(asked.log).toEqual(["server pl: mleko"]);
    expect(talk.rows.get("a")).toEqual(["mleko"]);
  });

  it("no longer calls a group plain once an AI has read it", async () => {
    readers.pl = "plain";
    const talk = queue("pl");

    await talk.say("a", "pl", "mleko");
    expect(talk.plain()).toEqual(["a"]);
    readers.pl = "server";
    await talk.now({ locale: "pl", open: true });
    await talk.say("a", "pl", "mleko i jajka");
    await talk.answer(["mleko", "jajka"]);
    expect(talk.rows.get("a")).toEqual(["mleko", "jajka"]);
    expect(talk.plain()).toEqual([]);
  });

  it.each([
    ["pl", "mleko"],
    ["en", "milk"],
  ])("reads a phrase plainly that fails once the view closed: %s", async (locale, text) => {
    const talk = queue(locale);

    await talk.say("a", locale, text);
    await talk.now({ locale, open: false });
    await talk.answer(null);
    expect(talk.states()).toEqual(["read"]);
    expect(talk.rows.get("a")).toEqual([text]);
  });
});
