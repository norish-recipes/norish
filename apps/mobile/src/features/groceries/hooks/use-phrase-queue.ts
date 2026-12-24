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
import { unreadWords, wordsNow } from "../utils/spoken-phrases";
import { usePhraseReader } from "./use-phrase-reader";

const log = createClientLogger("speech");

/** The phrases said, read one at a time, each by the reader its language had as it began and into
 * its own group of the list. A new one is in `locale`, while `speaking`. No answer lands once
 * `sameHousehold` says the list is another one's. */
export function usePhraseQueue(
  list: Pick<ReturnType<typeof usePantryToAdd>, "replaceGroup">,
  locale: string,
  speaking: boolean,
  sameHousehold: () => boolean
) {
  const readOnServer = useReadPhrase();
  const { units } = useUnitsQuery();
  // The phrases of this talk, and those of an earlier one not read yet.
  const [phrases, setPhrases] = useState<readonly Phrase[]>([]);
  const phrasesRef = useRef(phrases);
  const busyRef = useRef(false);
  // Kept past their phrases, as long as a row of theirs can be on the list.
  const [plainGroups, setPlainGroups] = useState<readonly string[]>([]);
  // A phrase begun before its reader was known has it looked up first, whatever is spoken now.
  const waiting = phrases.find((phrase) => phrase.reader === null);
  const wanted = waiting?.locale ?? locale;
  const { reader, modelLine } = usePhraseReader(wanted, speaking || waiting !== undefined);
  const knownRef = useRef({ locale: wanted, reader });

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
    const next = phrasesRef.current.find(
      (one) =>
        one.state === "reading" &&
        !one.asked &&
        (one.reader === "device" || (one.reader === "server" && !one.open))
    );

    if (busyRef.current || !next) return;
    const { group, text } = next;

    busyRef.current = true;
    change(group, { asked: true });
    const foods = await (next.reader === "server"
      ? readOnServer(text, next.locale)
      : onDeviceModel().then(
          (model) => model.readPhrase(text),
          (error) => {
            log.warn({ kind: errorKind(error) }, "Could not load the on-device model");

            return null;
          }
        ));

    busyRef.current = false;
    if (sameHousehold()) answered(group, text, foods);

    return readNext();
  };

  const read = (phrase: Phrase) => {
    if (phrase.reader !== "plain") {
      change(phrase.group, { state: "reading", asked: false });

      return void readNext();
    }
    const rows = readSpokenPhrase(phrase.text, phrase.locale, units);

    replace(phrase.group, rows);
    setPlainGroups((now) => (now.includes(phrase.group) ? now : [...now, phrase.group]));
    change(phrase.group, {
      state: "read",
      read: wordsNow(phrase).map(({ word }) => ({ word, used: rows.length > 0 })),
    });
  };

  /** Takes a phrase as now heard and has it read; with no words left it goes, and its rows too. */
  const record = (heard: Omit<Phrase, "reader">) => {
    const { group, text } = heard;
    const before = find(group);
    const known = knownRef.current;
    const phrase = {
      ...heard,
      reader: before ? before.reader : known.locale === heard.locale ? known.reader : null,
    };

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

  const readerKnown = useEffectEvent(() => {
    knownRef.current = { locale: wanted, reader };
    if (reader === null) return;
    for (const phrase of phrasesRef.current)
      if (phrase.reader === null && phrase.locale === wanted) {
        change(phrase.group, { reader });
        read({ ...phrase, reader });
      }
  });

  useEffect(() => readerKnown(), [wanted, reader]);

  return {
    phrases,
    modelLine,
    /** The groups whose rows the plain reading made. */
    plainGroups,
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
    /** Lets go of what is still to be read: an answer coming finds no phrase. */
    dropUnread: () => commit(phrasesRef.current.filter((one) => one.state === "read")),
    clear: () => commit([]),
  };
}
