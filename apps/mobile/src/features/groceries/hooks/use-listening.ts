import type { Listening } from "@/lib/speech";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { useForeground } from "@/hooks/use-foreground";
import { onDeviceModel } from "@/hooks/use-on-device-model";
import { askToListen, listen, mayListen } from "@/lib/speech";
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";

import type { usePantryToAdd } from "@norish/shared-react/groceries";
import type { HouseholdMark } from "@norish/shared-react/offline";
import { useUnitsQuery } from "@norish/shared-react/config";
import { useReadPhrase } from "@norish/shared-react/groceries";
import { markHousehold, mayRestore } from "@norish/shared-react/offline";
import { useHousehold } from "@norish/shared-react/reader";
import { errorKind } from "@norish/shared/lib/error-kind";
import { createClientLogger } from "@norish/shared/lib/logger";
import { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";
import {
  asSpoken,
  readSpokenPhrase,
  withoutHesitations,
  wordOf,
} from "@norish/shared/lib/spoken-pantry";

import type { PhraseReader } from "./use-phrase-reader";

const log = createClientLogger("speech");

type Phase = "asking" | "listening" | "stopping" | "stopped" | "refused" | "turned-down";

/** A word as said, `used` where a row was read from it. */
type SpokenWord = ReturnType<typeof checkSpokenFoods>["words"][number];

/** One phrase, whose rows are the list's group of that name. */
interface Phrase {
  group: string;
  talk: number;
  locale: string;
  text: string;
  /** Still changing; `was` is its last final text where it goes on from one. */
  open: boolean;
  was: string | null;
  /** The words of its newest reading, which the text may have grown past. */
  read: readonly SpokenWord[];
  state: "reading" | "read" | "failed";
  /** This text was handed to the reader, which has not answered. */
  asked: boolean;
}

/** The phrase's words now, each as its newest reading left it. */
const wordsNow = ({ text, read }: Phrase) =>
  asSpoken(text)
    .split(/\s+/)
    .filter(Boolean)
    .map((word, at) => {
      const known = read[at] !== undefined && wordOf(read[at].word) === wordOf(word);

      return { word, known, used: known && read[at]!.used };
    });

/** The words from the first its newest reading didn't have. */
const unreadWords = (phrase: Phrase) => {
  const words = wordsNow(phrase);
  const from = words.findIndex(({ known }) => !known);

  return from < 0
    ? ""
    : words
        .slice(from)
        .map(({ word }) => word)
        .join(" ");
};

/** Speaking into the "to add" list in `locale` while `open`: each phrase is a group whose rows its
 * newer readings replace. `reader` (null: not known yet) reads it, one phrase at a time. */
export function useListening(
  list: Pick<ReturnType<typeof usePantryToAdd>, "startGroup" | "replaceGroup" | "latestRows">,
  { locale, locales }: { locale: string; locales: readonly string[] | null },
  open: boolean,
  /** Said once a talk has ended and been read: how many of its rows are on the list, and whether a
   * part could not be read. */
  heardWords: (count: number, failed: boolean) => string,
  reader: PhraseReader | null
) {
  const queryClient = useQueryClient();
  const readOnServer = useReadPhrase();
  const { units } = useUnitsQuery();
  const focused = useIsFocused();
  const household = useHousehold().household?.id ?? null;
  const [phase, setPhase] = useState<Phase>("asking");
  // The phrases of this talk, and those of an earlier one not read yet.
  const [phrases, setPhrases] = useState<readonly Phrase[]>([]);
  const phrasesRef = useRef(phrases);
  // A talk ended, or a phrase was tried again: said once everything is read.
  const [telling, setTelling] = useState(false);
  const sessionRef = useRef<Listening | null>(null);
  // Each start and abort is a new talk: what an earlier one still hears goes nowhere.
  const talkRef = useRef(0);
  // The household the talk began in, marked before iOS asks.
  const markRef = useRef<HouseholdMark | undefined>(undefined);
  // The answers' turn, which Save, close, a household switch and another reader move on.
  const turnRef = useRef(0);
  const busyRef = useRef(false);
  const readerRef = useRef(reader);
  // Whether the sheet is on top, and whether the app went to the background, while iOS asks.
  const focusedRef = useRef(focused);
  const awayRef = useRef(false);

  const commit = (next: readonly Phrase[]) => {
    phrasesRef.current = next;
    setPhrases(next);
  };
  const change = (group: string, part: Partial<Phrase>) =>
    commit(phrasesRef.current.map((one) => (one.group === group ? { ...one, ...part } : one)));

  const replace = (group: string, rows: ReturnType<typeof readSpokenPhrase>) =>
    list.replaceGroup(
      group,
      rows.map(({ name, ...stock }) => ({ food: name, ...stock }))
    );

  /** A phrase's answer. A failed one of words since grown is let go: the newer words are asked. */
  const answered = (group: string, text: string, foods: string[] | null) => {
    const phrase = phrasesRef.current.find((one) => one.group === group);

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
    if (turn === turnRef.current && mayRestore(queryClient, markRef.current))
      answered(group, text, foods);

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

  /** A phrase's words as now heard; with none left it goes, and its rows with it. */
  const say = (phrase: Phrase) => {
    const { group, text } = phrase;
    const before = phrasesRef.current.find((one) => one.group === group);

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

  /** The words still changing are the phrase's last. */
  const closePhrase = () => {
    for (const phrase of phrasesRef.current) if (phrase.open) say({ ...phrase, open: false });
  };

  /** Stops at once: nothing heard after this reaches the list. Opening a row's step does this. */
  const abort = () => {
    closePhrase();
    talkRef.current += 1;
    sessionRef.current?.abort();
    sessionRef.current = null;
    setTelling(false);
    setPhase((now) => (now === "refused" || now === "turned-down" ? now : "stopped"));
  };
  /** Another language was chosen: ready to talk again, also where the last one couldn't be heard. */
  const languageChosen = () => {
    abort();
    setPhase((now) => (now === "turned-down" ? "stopped" : now));
  };
  /** Stops at once, and no phrase still to be read changes the list. */
  const stopForGood = () => {
    turnRef.current += 1;
    commit(phrasesRef.current.filter((one) => one.state === "read"));
    abort();
  };
  /** A household switch empties the list: the talk and its words go with it. */
  const leaveHousehold = () => {
    stopForGood();
    commit([]);
  };

  const heard = (spoken: string, final: boolean, goesOn: boolean) => {
    if (!mayRestore(queryClient, markRef.current)) return leaveHousehold();
    // Cleaned here once: the readings take it as shown.
    const text = withoutHesitations(spoken, locale);
    const mine = () => phrasesRef.current.filter((one) => one.talk === talkRef.current);
    let phrase = mine().find((one) => one.open);

    // Read before as the other kind: that reading is undone, and its words go on in this one.
    if (phrase && goesOn !== (phrase.was !== null)) {
      say({ ...phrase, text: phrase.was ?? "", open: false });
      phrase = undefined;
    }
    if (!phrase && goesOn) {
      const last = mine().at(-1);

      phrase = last && { ...last, was: last.text };
    }
    if (!phrase && text !== "")
      phrase = {
        group: list.startGroup(),
        talk: talkRef.current,
        locale,
        text: "",
        open: true,
        was: null,
        read: [],
        state: "reading",
        asked: false,
      };
    if (phrase) say({ ...phrase, text, open: !final });
  };

  /** Reads a phrase that could not be read once more. */
  const tryAgain = (group: string) => {
    const phrase = phrasesRef.current.find((one) => one.group === group);

    if (!phrase) return;
    read(phrase);
    setTelling(true);
  };

  const start = async () => {
    const mine = ++talkRef.current;

    if (locales === null) return;
    markRef.current = markHousehold(queryClient);
    awayRef.current = false;
    setPhase("asking");
    let granted: boolean;

    try {
      granted = await askToListen();
    } catch (error) {
      log.error({ error }, "Could not ask for the microphone");
      if (mine === talkRef.current) setPhase("stopped");

      return;
    }
    if (mine !== talkRef.current) return;
    if (!granted) return setPhase("refused");
    // The permission alert only makes the app inactive; leaving it or a step opening stops it.
    const gone = awayRef.current || AppState.currentState === "background";

    if (gone || !focusedRef.current || !mayRestore(queryClient, markRef.current))
      return setPhase("stopped");
    commit(phrasesRef.current.filter((one) => one.state !== "read"));
    setTelling(false);
    sessionRef.current = listen(locales, {
      heard: (text, final, goesOn) => {
        if (mine === talkRef.current) heard(text, final, goesOn);
      },
      ended: (why) => {
        if (mine !== talkRef.current) return;
        sessionRef.current = null;
        closePhrase();
        // Turned down comes before a word, so there is nothing to tell.
        setTelling(why === "done");
        setPhase(why === "done" ? "stopped" : why);
      },
    });
    setPhase("listening");
  };

  const stop = () => {
    if (!sessionRef.current) return;
    sessionRef.current.stop();
    setPhase("stopping");
  };

  const opened = useEffectEvent(() => void start());
  const closed = useEffectEvent(abort);
  const gone = useEffectEvent(stopForGood);
  // Another reader starts over on what is not read yet; a plain one also on what failed.
  const readerKnown = useEffectEvent((now: PhraseReader | null) => {
    readerRef.current = now;
    turnRef.current += 1;
    for (const phrase of phrasesRef.current)
      if (phrase.state === "reading" || (phrase.state === "failed" && now === "plain"))
        read(phrase);
  });
  const left = useEffectEvent(stop);
  // Every switch once a talk began, also after it ended: its words and answers were the last one's.
  const switched = useEffectEvent(() => {
    if (markRef.current && !mayRestore(queryClient, markRef.current)) leaveHousehold();
  });

  // Listening starts as the view opens, and ends with it.
  useEffect(() => {
    if (!open) return;
    opened();

    return () => closed();
  }, [open]);
  // The microphone is the app's only while it is in front and this sheet is on top.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") awayRef.current = true;
      if (state !== "active") left();
    });

    return () => subscription.remove();
  }, []);
  useEffect(() => {
    focusedRef.current = focused;
    if (!focused) left();
  }, [focused]);
  useEffect(() => switched(), [household]);
  useEffect(() => readerKnown(reader), [reader]);
  // A closed sheet takes no answer.
  useEffect(() => () => gone(), []);
  // Permission given or the language added in Settings: the view is ready to listen on coming back.
  useForeground(() => {
    if (phase === "refused") void mayListen().then((granted) => granted && setPhase("stopped"));
    if (phase === "turned-down") setPhase("stopped");
  });

  const reading = phrases.some((phrase) => phrase.state === "reading");
  const tell = useEffectEvent(() => {
    const count = list
      .latestRows()
      .filter((row) => phrases.some((phrase) => phrase.group === row.group)).length;
    const failed = phrases.some((phrase) => phrase.state === "failed");

    setTelling(false);
    AccessibilityInfo.announceForAccessibility(heardWords(count, failed));
  });

  // VoiceOver never talks over the speaker: a talk is told once it ended and all of it is read.
  useEffect(() => {
    if (telling && !reading && phase === "stopped") tell();
  }, [telling, reading, phase]);

  return {
    phase,
    phrases: phrases.map((phrase) => ({
      group: phrase.group,
      words: wordsNow(phrase),
      /** It ended, and its reading is still to come. */
      reading: phrase.state === "reading" && !phrase.open,
      /** The words a failed reading left. */
      unread: phrase.state === "failed" && !phrase.open ? unreadWords(phrase) : null,
    })),
    /** Something said has no reading yet, also words still changing. */
    reading,
    /** Everything said was read, and no food was in it. */
    noFoods:
      phrases.length > 0 &&
      phrases.every(
        ({ state, read: words }) => state === "read" && !words.some(({ used }) => used)
      ),
    start,
    stop,
    abort,
    stopForGood,
    languageChosen,
    tryAgain,
  };
}
