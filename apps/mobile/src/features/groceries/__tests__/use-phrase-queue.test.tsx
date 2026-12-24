// @vitest-environment jsdom
/** Phrases still being read while the language, the reader or the view changes. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PhraseReader } from "../hooks/use-phrase-reader";
import type { Phrase } from "../utils/spoken-phrases";
import { usePhraseQueue } from "../hooks/use-phrase-queue";

/** What each reader was asked, and the asks still out, answered by the test in turn. */
const asked = vi.hoisted(() => ({
  log: [] as string[],
  out: [] as Array<(foods: string[] | null) => void>,
}));
const ask = vi.hoisted(
  () => (what: string) =>
    new Promise<string[] | null>((resolve) => {
      asked.log.push(what);
      asked.out.push(resolve);
    })
);
/** Who reads each language. */
const readers = vi.hoisted(() => ({}) as Record<string, PhraseReader | null>);

vi.mock("@/hooks/use-on-device-model", () => ({
  onDeviceModel: async () => ({ readPhrase: (text: string) => ask(`device: ${text}`) }),
}));
vi.mock("@norish/shared-react/groceries", () => ({
  useReadPhrase: () => (text: string, locale: string) => ask(`server ${locale}: ${text}`),
}));
vi.mock("../hooks/use-phrase-reader", () => ({
  usePhraseReader: (locale: string, speaking: boolean) => ({
    reader: speaking ? readers[locale] : null,
    modelLine: null,
  }),
}));
vi.mock("@norish/shared-react/config", () => ({ useUnitsQuery: () => ({ units: {} }) }));

function queue(locale: string) {
  const rows = new Map<string, string[]>();
  const list = {
    replaceGroup: (group: string, drafts: ReadonlyArray<{ food: unknown }>) =>
      void rows.set(
        group,
        drafts.map(({ food }) => String(food))
      ),
  };
  const view = renderHook(
    (props: { locale: string; open: boolean }) =>
      usePhraseQueue(list, props.locale, props.open, () => true),
    { initialProps: { locale, open: true } }
  );
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  return {
    say: async (group: string, spoken: string, text: string) => {
      const phrase: Omit<Phrase, "reader"> = {
        group,
        talk: 1,
        locale: spoken,
        text,
        open: false,
        was: null,
        read: [],
        state: "reading",
        asked: false,
      };

      act(() => view.result.current.record(phrase));
      await settle();
    },
    now: async (props: { locale: string; open: boolean }) => {
      view.rerender(props);
      await settle();
    },
    answer: async (foods: string[] | null) => {
      asked.out.shift()!(foods);
      await settle();
    },
    again: async (group: string) => {
      act(() => view.result.current.readAgain(group));
      await settle();
    },
    states: () => view.result.current.phrases.map(({ state }) => state),
    rows,
  };
}

describe("usePhraseQueue", () => {
  beforeEach(() => {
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

  it("asks a phrase that waited, and one tried again, of the reader it began with", async () => {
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

  it("keeps the reader a phrase began with as the connection goes, and gives the next the new one", async () => {
    const talk = queue("pl");

    await talk.say("a", "pl", "mleko");
    readers.pl = "plain";
    await talk.now({ locale: "pl", open: true });
    await talk.say("b", "pl", "jajka");
    expect(talk.rows.get("b")).toEqual(["jajka"]);
    await talk.answer(null);
    expect(talk.states()).toEqual(["failed", "read"]);
    readers.pl = "server";
    await talk.now({ locale: "pl", open: true });
    await talk.again("a");
    await talk.answer(["mleko"]);
    expect(talk.rows.get("a")).toEqual(["mleko"]);
  });
});
