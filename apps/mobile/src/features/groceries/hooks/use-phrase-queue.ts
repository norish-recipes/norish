import { useEffect, useEffectEvent, useRef, useState } from "react";
import { onDeviceModel } from "@/hooks/use-on-device-model";

import type { usePantryToAdd } from "@norish/shared-react/groceries";
import { useUnitsQuery } from "@norish/shared-react/config";
import { useReadPhrase } from "@norish/shared-react/groceries";
import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";
import { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";
import { readSpokenPhrase } from "@norish/shared/lib/spoken-pantry";

import type { Phrase } from "../utils/spoken-phrases";
import type { PhraseReader } from "./use-phrase-reader";
import { unreadWords, wordsNow } from "../utils/spoken-phrases";

const log = createClientLogger("speech");

/** The phrases said, read one at a time by `reader` (null: not known yet), each into its own group
 * of the list. No answer lands once `sameHousehold` says the list is another one's. */
export function usePhraseQueue(
  list: Pick<ReturnType<typeof usePantryToAdd>, "replaceGroup">,
  reader: PhraseReader | null,
  sameHousehold: () => boolean
) {
  const readOnServer = useReadPhrase();
  const { units } = useUnitsQuery();
  // The phrases of this talk, and those of an earlier one not read yet.
  const [phrases, setPhrases] = useState<readonly Phrase[]>([]);
  const phrasesRef = useRef(phrases);
  // The answers' turn, which Save, close, a household switch and another reader move on.
  const turnRef = useRef(0);
  const busyRef = useRef(false);
  const readerRef = useRef(reader);

  const commit = (next: readonly Phrase[]) => {
    phrasesRef.current = next;
    setPhrases(next);
  };
  const find = (group: string) => phrasesRef.current.find((one) => one.group === group);
  const change = (group: string, part: Partial<Phrase>) =>
    commit(phrasesRef.current.map((one) => (one.group === group ? { ...one, ...part } : one)));

  const replace = (group: string, rows: ReturnType<typeof readSpokenPhrase>) =>
    list.replaceGroup(
      group,
      rows.map(({ name, ...stock }) => ({ food: name, ...stock }))
    );

  /** A phrase's answer. A failed one of words since grown is let go: the newer words are asked. */
  const answered = (group: string, text: string, foods: string[] | null) => {
    const phrase = find(group);

    if (!phrase) return;
    const newest = phrase.text === text;
    const found = foods && checkSpokenFoods(foods, text, phrase.locale, units);

    // Foods named of which none was said are no reading.
    if (found && (found.rows.length > 0 || foods.length === 0)) {
      replace(group, found.rows);
      change(group, { read: found.words, state: newest ? "read" : "reading" });
    } else if (newest) {
      change(group, { state: unreadWords(phrase) ? "failed" : "read" });
    }
  };

  /** Hands the next phrase to the reader, once it has answered the last: the On-device Model also
   * one still changing, always in its newest words. */
  const readNext = async (): Promise<void> => {
    const by = readerRef.current;
    const next = phrasesRef.current.find(
      (one) => one.state === "reading" && !one.asked && (by === "device" || !one.open)
    );

    if (busyRef.current || by === null || by === "plain" || !next) return;
    const { group, text } = next;
    const turn = turnRef.current;

    busyRef.current = true;
    change(group, { asked: true });
    const foods = await (by === "server"
      ? readOnServer(text, next.locale)
      : onDeviceModel().then(
          (model) => model.readPhrase(text),
          (error) => {
            log.warn({ kind: errorKind(error) }, "Could not load the on-device model");

            return null;
          }
        ));

    busyRef.current = false;
    if (turn === turnRef.current && sameHousehold()) answered(group, text, foods);

    return readNext();
  };

  const read = (phrase: Phrase) => {
    if (readerRef.current !== "plain") {
      change(phrase.group, { state: "reading", asked: false });

      return void readNext();
    }
    const rows = readSpokenPhrase(phrase.text, phrase.locale, units);

    replace(phrase.group, rows);
    change(phrase.group, {
      state: "read",
      read: wordsNow(phrase).map(({ word }) => ({ word, used: rows.length > 0 })),
    });
  };

  /** Takes a phrase as now heard and has it read; with no words left it goes, and its rows too. */
  const record = (phrase: Phrase) => {
    const { group, text } = phrase;
    const before = find(group);

    if (text === "") {
      replace(group, []);

      return commit(phrasesRef.current.filter((one) => one.group !== group));
    }
    if (before) change(group, phrase);
    else commit([...phrasesRef.current, phrase]);
    // The same words again, now final: only a server or a failed reading still has to answer.
    if (before?.text !== text || phrase.state === "failed") read(phrase);
    else void readNext();
  };

  // Another reader starts over on what is not read yet; a plain one also on what failed.
  const readerKnown = useEffectEvent((now: PhraseReader | null) => {
    readerRef.current = now;
    turnRef.current += 1;
    for (const phrase of phrasesRef.current)
      if (phrase.state === "reading" || (phrase.state === "failed" && now === "plain"))
        read(phrase);
  });

  useEffect(() => readerKnown(reader), [reader]);

  return {
    phrases,
    /** Something said has no reading yet, also words still changing. */
    reading: phrases.some((phrase) => phrase.state === "reading"),
    /** The phrases as of now, also between two renders. */
    latest: () => phrasesRef.current,
    record,
    /** The words still changing are their phrase's last. */
    close: () => {
      for (const phrase of phrasesRef.current) if (phrase.open) record({ ...phrase, open: false });
    },
    /** Reads a phrase that could not be read once more. */
    readAgain: (group: string) => {
      const phrase = find(group);

      if (phrase) read(phrase);
    },
    /** Lets go of what was read, for a new talk. */
    dropRead: () => commit(phrasesRef.current.filter((one) => one.state !== "read")),
    /** Lets go of what is still to be read, and of the answers coming. */
    dropUnread: () => {
      turnRef.current += 1;
      commit(phrasesRef.current.filter((one) => one.state === "read"));
    },
    clear: () => {
      turnRef.current += 1;
      commit([]);
    },
  };
}
