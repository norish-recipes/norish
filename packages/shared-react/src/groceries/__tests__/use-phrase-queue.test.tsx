// @vitest-environment jsdom
/** Answers that come late, and what a closing view leaves unread. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PhraseReader } from "../use-phrase-queue";
import { newPhrase } from "../spoken-phrases";
import { usePhraseQueue } from "../use-phrase-queue";

type Answer = string[] | "unreachable" | "timeout" | null;

/** The texts the server was asked, and the asks still out, answered by the test in turn. */
const asked = vi.hoisted(() => ({
  log: [] as string[],
  out: [] as Array<(answer: Answer) => void>,
}));

vi.mock("../use-read-phrase", () => ({
  useReadPhrase: () => (text: string) =>
    new Promise<Answer>((resolve) => {
      asked.log.push(text);
      asked.out.push(resolve);
    }),
}));
vi.mock("../../config", () => ({ useUnitsQuery: () => ({ units: {} }) }));
vi.mock("../../offline/react", () => ({ useConnectivity: () => ({ isOffline: false }) }));

function queue() {
  const rows = new Map<string, string[]>();
  const list = {
    replaceGroup: (group: string, drafts: ReadonlyArray<{ food: unknown }>) =>
      void rows.set(
        group,
        drafts.map(({ food }) => String(food))
      ),
  };
  const view = renderHook(
    ({ speaking }: { speaking: boolean }) => usePhraseQueue(list, "en", speaking, () => true),
    { initialProps: { speaking: true } }
  );
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

  return {
    say: (text: string) =>
      act(() => view.result.current.record({ ...newPhrase("a", "en", "reading"), text })),
    readBy: (reader: PhraseReader) => act(() => view.result.current.readBy("en", reader)),
    answer: async (answer: Answer) => {
      asked.out.shift()!(answer);
      await settle();
    },
    unheard: () =>
      act(() => view.result.current.hold({ ...newPhrase("b", "en", "hearing"), state: "failed" })),
    close: () => view.rerender({ speaking: false }),
    states: () => view.result.current.phrases.map(({ state }) => state),
    rows,
  };
}

describe("usePhraseQueue", () => {
  beforeEach(() => void Object.assign(asked, { log: [], out: [] }));

  it("drops an answer to words since grown, also over newer plain rows, and reads the words now", async () => {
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

  it("reads a failed part plainly as the view closes, and drops one never heard", async () => {
    const talk = queue();

    talk.readBy("server");
    talk.say("milk and eggs");
    await talk.answer(null);
    talk.unheard();
    expect(talk.states()).toEqual(["failed", "failed"]);
    expect(talk.rows.size).toBe(0);
    talk.close();
    expect(talk.states()).toEqual(["read"]);
    expect(talk.rows.get("a")).toEqual(["milk", "eggs"]);
  });
});
