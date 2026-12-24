// @vitest-environment jsdom
/** Answers that come late, and what a closing view leaves unread. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import recurrence from "@norish/config/recurrence-config.default.json";

import type { PhraseReader } from "../use-phrase-queue";
import { newPhrase } from "../spoken-phrases";
import { usePhraseQueue } from "../use-phrase-queue";

type Answer = string[] | "unreachable" | "timeout" | null;

/** The texts a reader was asked, and the asks still out, answered by the test in turn. */
const asked = vi.hoisted(() => ({
  log: [] as string[],
  out: [] as Array<(answer: Answer) => void>,
}));

const ask = vi.hoisted(
  () => (text: string) =>
    new Promise<Answer>((resolve) => {
      asked.log.push(text);
      asked.out.push(resolve);
    })
);

vi.mock("../use-read-phrase", () => ({
  useReadPhrase: () => ask,
}));
vi.mock("../../config", () => ({
  useUnitsQuery: () => ({ units: {} }),
  useRecurrenceConfigQuery: () => ({ recurrenceConfig: recurrence }),
}));
vi.mock("../../offline/react", () => ({ useConnectivity: () => ({ isOffline: false }) }));

function queue({ undated = false } = {}) {
  const rows = new Map<string, string[]>();
  const list = {
    undated,
    replaceGroup: (group: string, drafts: ReadonlyArray<{ food: unknown }>) =>
      void rows.set(
        group,
        drafts.map(({ food }) => String(food))
      ),
  };
  const view = renderHook(
    ({ speaking }: { speaking: boolean }) =>
      usePhraseQueue(
        list,
        "en",
        speaking,
        () => true,
        (text) => ask(text) as Promise<string[] | null>
      ),
    { initialProps: { speaking: true } }
  );
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  return {
    say: (text: string, open = false) =>
      act(() => {
        const { latest, record } = view.result.current;

        // As the apps do it: the phrase as it is, in its new words.
        record({ ...(latest()[0] ?? newPhrase("a", "en", "reading")), text, open });
      }),
    readBy: (reader: PhraseReader) => act(() => view.result.current.readBy("en", reader)),
    answer: async (answer: Answer) => {
      asked.out.shift()!(answer);
      await settle();
    },
    unheard: () =>
      act(() => view.result.current.hold({ ...newPhrase("b", "en", "hearing"), state: "failed" })),
    close: () => view.rerender({ speaking: false }),
    plain: () => view.result.current.plainGroups,
    unused: () =>
      view.result.current.phrases.flatMap(({ read }) =>
        read.filter(({ used }) => !used).map(({ word }) => word)
      ),
    states: () => view.result.current.phrases.map(({ state }) => state),
    rows,
  };
}

describe("usePhraseQueue", () => {
  beforeEach(() => void Object.assign(asked, { log: [], out: [] }));

  it("shows rows while the talk goes on, each answer to newer words than the last", async () => {
    const talk = queue();

    talk.readBy("device");
    talk.say("milk", true);
    talk.say("milk and eggs", true);
    talk.say("milk and eggs and bread", true);
    // One at a time, and each answer finds the words grown on.
    await talk.answer(["milk"]);
    expect(talk.rows.get("a")).toEqual(["milk"]);
    talk.say("milk and eggs and bread and rice", true);
    await talk.answer(["milk", "eggs", "bread"]);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs", "bread"]);
    talk.say("milk and eggs and bread and rice and butter", true);
    // A failed one of older words changes nothing.
    await talk.answer(null);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs", "bread"]);
    expect(talk.states()).toEqual(["reading"]);
    await talk.answer(["milk", "eggs", "bread", "rice", "butter"]);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs", "bread", "rice", "butter"]);
    expect(talk.states()).toEqual(["read"]);
    expect(asked.log).toEqual([
      "milk",
      "milk and eggs and bread",
      "milk and eggs and bread and rice",
      "milk and eggs and bread and rice and butter",
    ]);
  });

  it("never puts an old answer over newer plain rows, and reads the words now", async () => {
    const talk = queue();

    talk.readBy("server");
    talk.say("milk");
    talk.readBy("plain");
    talk.say("milk and eggs");
    expect(talk.rows.get("a")).toEqual(["milk", "eggs"]);
    talk.readBy("server");
    talk.say("milk and eggs and bread");
    await talk.answer(["milk"]);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs"]);
    expect(asked.log).toEqual(["milk", "milk and eggs and bread"]);
    await talk.answer(["milk", "eggs", "bread"]);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs", "bread"]);
  });

  it('goes by when words were said, not by what they are: back to "milk" is newer', async () => {
    const talk = queue();

    talk.readBy("server");
    talk.say("milk");
    talk.readBy("plain");
    talk.say("milk and eggs");
    talk.readBy("server");
    talk.say("milk");
    // The first "milk", older than the rows shown.
    await talk.answer(["milk"]);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs"]);
    await talk.answer(["milk"]);
    expect(talk.rows.get("a")).toEqual(["milk"]);
    expect(asked.log).toEqual(["milk", "milk"]);
  });

  it("reads a failed part plainly as the view closes, and keeps one never heard", async () => {
    const talk = queue();

    talk.readBy("server");
    talk.say("milk and eggs");
    await talk.answer(null);
    talk.unheard();
    expect(talk.states()).toEqual(["failed", "failed"]);
    expect(talk.rows.size).toBe(0);
    talk.close();
    expect(talk.states()).toEqual(["read", "failed"]);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs"]);
  });

  it("reads shortened words plainly where their reading fails, and leaves words only final now", async () => {
    const talk = queue();

    talk.readBy("server");
    talk.say("milk and eggs");
    await talk.answer(["milk", "eggs"]);
    talk.say("Milk and eggs.");
    await talk.answer(null);
    expect(talk.plain()).toEqual([]);
    talk.say("milk");
    await talk.answer(null);
    expect(talk.rows.get("a")).toEqual(["milk"]);
    expect(talk.states()).toEqual(["read"]);
  });

  it("greys the repeat and the day it takes off a grocery, and none of the Pantry's words", () => {
    const said = "milk every 2 weeks and bread until Friday";
    const read = (undated: boolean) => {
      const talk = queue({ undated });

      talk.readBy("plain");
      talk.say(said);

      return { rows: talk.rows.get("a"), unused: talk.unused().join(" ") };
    };

    expect(read(true)).toEqual({ rows: ["milk", "bread"], unused: "every 2 weeks until Friday" });
    expect(read(false).unused).toBe("");
  });
});
