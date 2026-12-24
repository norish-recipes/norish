import { useEffect, useEffectEvent, useRef, useState } from "react";

import { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";
import { readSpokenGroceries, readSpokenPhrase } from "@norish/shared/lib/spoken-pantry";

import type { Phrase } from "./spoken-phrases";
import type { TalkList } from "./use-pantry-to-add";
import { useRecurrenceConfigQuery, useUnitsQuery } from "../config";
import { useConnectivity } from "../offline/react";
import { unreadWords, wordsNow } from "./spoken-phrases";
import { useReadPhrase } from "./use-read-phrase";
import { detectRecurrence } from "./use-recurrence-detection";

/** Who reads what is said: the On-device Model as it grows, the server's AI once a phrase ends, or
 * `plain`, the code's own word for word reading, where no AI can. */
export type PhraseReader = "device" | "server" | "plain";

type Answer = Awaited<ReturnType<ReturnType<typeof useReadPhrase>>>;

/** The phrases said, read one at a time into their own groups of the list, each by who reads its
 * language by then: `readBy` says who. `locale` is spoken now, while `speaking`, the view open. */
export function usePhraseQueue(
  list: Pick<TalkList, "replaceGroup" | "undated">,
  locale: string,
  speaking: boolean,
  /** False once the list is another household's: no answer lands then. */
  sameHousehold: () => boolean,
  /** The `device` reader, where the app has one. */
  readOnDevice: (text: string) => Promise<string[] | null> = async () => null
) {
  const readOnServer = useReadPhrase();
  const { units } = useUnitsQuery();
  const { recurrenceConfig } = useRecurrenceConfigQuery();
  const { isOffline } = useConnectivity();
  const offlineRef = useRef(isOffline);
  // The phrases of this talk, and those of an earlier one not read yet.
  const [phrases, setPhrases] = useState<readonly Phrase[]>([]);
  const phrasesRef = useRef(phrases);
  const busyRef = useRef(false);
  // Kept past their phrases, as long as a row of theirs can be on the list.
  const [plainGroups, setPlainGroups] = useState<readonly string[]>([]);
  // The next phrase to read has its reader looked up first, whatever is spoken now.
  const waiting = phrases.find((phrase) => phrase.state === "reading" && !phrase.asked);
  const wanted = waiting?.locale ?? locale;
  const knownRef = useRef<{ locale: string; reader: PhraseReader | null }>({
    locale: wanted,
    reader: null,
  });
  const speakingRef = useRef(speaking);

  const commit = (next: readonly Phrase[]) => {
    phrasesRef.current = next;
    setPhrases(next);
  };
  const find = (group: string) => phrasesRef.current.find((one) => one.group === group);
  const change = (group: string, part: Partial<Phrase>) =>
    commit(phrasesRef.current.map((one) => (one.group === group ? { ...one, ...part } : one)));

  /** Puts a reading's rows on the list. Its words, `used` where the list took their row. */
  const replace = (group: string, { rows, words }: ReturnType<typeof readSpokenPhrase>) => {
    const taken = list.replaceGroup(
      group,
      rows.map(({ name, ...stock }) => ({ food: name, ...stock }))
    );

    return words.map(({ word, row }) => ({ word, used: row !== null && taken[row] === true }));
  };

  /** A phrase as the code reads it: groceries hold no date, and a repeat is taken off them. */
  const plainly = ({ text, locale: spoken }: Phrase) =>
    list.undated
      ? readSpokenGroceries(
          text,
          spoken,
          units,
          (part) =>
            (recurrenceConfig && detectRecurrence(part, recurrenceConfig)?.cleanText) ?? part
        )
      : readSpokenPhrase(text, spoken, units);

  const readPlainly = (phrase: Phrase) => {
    const { group } = phrase;
    const words = replace(group, plainly(phrase));

    setPlainGroups((now) => (now.includes(group) ? now : [...now, group]));
    change(group, {
      state: "read",
      rowsOf: phrase.version,
      read: words,
    });
  };

  /** The answer to a phrase as it was when asked. It lands where it read newer words than the rows
   * did; a failed one of words since changed is let go, as the newer words are asked. */
  const answered = ({ group, text, version }: Phrase, answer: Answer) => {
    const phrase = find(group);

    if (!phrase || version <= phrase.rowsOf) return;
    const newest = version === phrase.version;
    const foods = Array.isArray(answer) ? answer : null;
    const found =
      foods &&
      checkSpokenFoods(foods, text, phrase.locale, units, new Date(), list.undated !== true);
    const offline = answer === "unreachable" || (answer === "timeout" && offlineRef.current);

    // Foods named of which none was said are no reading.
    if (found && (found.rows.length > 0 || foods.length === 0)) {
      const words = replace(group, found);

      setPlainGroups((now) => now.filter((one) => one !== group));
      change(group, { read: words, rowsOf: version, state: newest ? "read" : "reading" });
    } else if (!newest) {
      return;
    } else if (!unreadWords(phrase)) {
      // Words taken back leave rows of foods no longer said.
      if (wordsNow(phrase).length < phrase.read.length) readPlainly(phrase);
      else change(group, { state: "read" });
    } else if (offline || !speakingRef.current) {
      // With the view closed nobody sees a failed part to try it again.
      readPlainly(phrase);
    } else {
      change(group, { state: "failed" });
    }
  };

  /** Hands the next phrase to its language's reader, once that is known and the last is answered:
   * the On-device Model also one still changing, always in its newest words. */
  const readNext = async (): Promise<void> => {
    const { locale: known, reader: by } = knownRef.current;
    const ready = phrasesRef.current.filter(
      (one) => one.state === "reading" && !one.asked && one.locale === known
    );

    // The plain reading takes no time, so it waits for no answer.
    if (by === "plain") return ready.forEach(readPlainly);
    const next = by && ready.find((one) => by === "device" || !one.open);

    if (busyRef.current || !next) return;

    busyRef.current = true;
    change(next.group, { asked: true });
    const answer: Answer = await (by === "server"
      ? readOnServer(next.text, next.locale)
      : readOnDevice(next.text));

    busyRef.current = false;
    if (sameHousehold()) answered(next, answer);

    return readNext();
  };

  const read = (group: string) => {
    change(group, { state: "reading", asked: false });
    void readNext();
  };

  const put = (phrase: Phrase) =>
    find(phrase.group) ? change(phrase.group, phrase) : commit([...phrasesRef.current, phrase]);

  /** Takes a phrase as now heard and has it read; with no words left it goes, and its rows too. */
  const record = (phrase: Phrase) => {
    const { group, text } = phrase;
    const before = find(group);

    if (text === "") {
      list.replaceGroup(group, []);

      return commit(phrasesRef.current.filter((one) => one.group !== group));
    }
    put(before?.text === text ? phrase : { ...phrase, version: phrase.version + 1 });
    // The same words again, now final: only a server or a failed reading still has to answer.
    if (before?.text !== text || phrase.state === "failed") read(group);
    else void readNext();
  };

  // What failed before the view closed is read plainly too; a part never heard has no words to read.
  const closed = useEffectEvent(() =>
    phrasesRef.current
      .filter(({ state, text }) => state === "failed" && text !== "")
      .forEach(readPlainly)
  );

  useEffect(() => {
    speakingRef.current = speaking;
    if (!speaking) closed();
  }, [speaking]);
  useEffect(() => {
    offlineRef.current = isOffline;
  }, [isOffline]);

  return {
    phrases,
    /** The language whose reader is needed next, `waiting` where a phrase waits for it. */
    wanted,
    waiting: waiting !== undefined,
    /** Says who reads `wanted`, null while not known yet, and has it read what waits. */
    readBy: (known: string, reader: PhraseReader | null) => {
      knownRef.current = { locale: known, reader };
      void readNext();
    },
    /** The groups whose rows the plain reading made. */
    plainGroups,
    /** Something said has no reading yet, also words still changing. */
    reading: phrases.some(({ state }) => state === "reading" || state === "hearing"),
    /** The phrases as of now, also between two renders. */
    latest: () => phrasesRef.current,
    record,
    /** Keeps a phrase's place while its words are still to come, or did not. */
    hold: put,
    /** The words still changing are their phrase's last. */
    close: () => {
      for (const phrase of phrasesRef.current) if (phrase.open) record({ ...phrase, open: false });
    },
    /** Reads a phrase that could not be read once more. */
    readAgain: (group: string) => {
      if (find(group)) read(group);
    },
    /** Lets go of what was read, for a new talk. */
    dropRead: () => commit(phrasesRef.current.filter((one) => one.state !== "read")),
    /** Lets go of what is still to be read: an answer coming finds no phrase. */
    dropUnread: () => commit(phrasesRef.current.filter((one) => one.state === "read")),
    clear: () => commit([]),
  };
}
