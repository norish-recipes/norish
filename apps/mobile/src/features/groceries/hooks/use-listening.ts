import type { Listening } from "@/lib/speech";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AppState } from "react-native";
import { useForeground } from "@/hooks/use-foreground";
import { askToListen, listen, mayListen } from "@/lib/speech";
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";

import type { usePantryToAdd } from "@norish/shared-react/groceries";
import type { HouseholdMark } from "@norish/shared-react/offline";
import { markHousehold, mayRestore } from "@norish/shared-react/offline";
import { useHousehold } from "@norish/shared-react/reader";
import { createClientLogger } from "@norish/shared/lib/logger";
import { withoutHesitations } from "@norish/shared/lib/spoken-pantry";

import type { Phrase } from "../utils/spoken-phrases";
import { unreadWords, wordsNow } from "../utils/spoken-phrases";
import { usePhraseQueue } from "./use-phrase-queue";
import { useTalkTold } from "./use-talk-told";

const log = createClientLogger("speech");

type Phase = "asking" | "listening" | "stopping" | "stopped" | "refused" | "turned-down";

/** Speaking into the "to add" list in `locale` while `open`: each phrase is a group whose rows its
 * newer readings replace, read one phrase at a time. */
export function useListening(
  list: Pick<ReturnType<typeof usePantryToAdd>, "startGroup" | "replaceGroup" | "latestRows">,
  { locale, locales }: { locale: string; locales: readonly string[] | null },
  open: boolean,
  /** Said once a talk has ended and been read: how many of its rows are on the list, and whether a
   * part could not be read. */
  heardWords: (count: number, failed: boolean) => string,
  /** The sheet was saved with a reading out, and the rest brought nothing. */
  onNothingLeft: () => void
) {
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const household = useHousehold().household?.id ?? null;
  const [phase, setPhase] = useState<Phase>("asking");
  const sessionRef = useRef<Listening | null>(null);
  // Each start and abort is a new talk: what an earlier one still hears goes nowhere.
  const talkRef = useRef(0);
  // The household the talk began in, marked before iOS asks.
  const markRef = useRef<HouseholdMark | undefined>(undefined);
  // Whether the sheet is on top, and whether the app went to the background, while iOS asks.
  const focusedRef = useRef(focused);
  const awayRef = useRef(false);

  const sameHousehold = () => mayRestore(queryClient, markRef.current);
  const queue = usePhraseQueue(list, locale, open, sameHousehold);
  const { phrases, reading, modelLine, plainGroups } = queue;
  /** The microphone is on, or about to be. */
  const hearing = phase === "asking" || phase === "listening" || phase === "stopping";
  const setNext = useTalkTold(list, phrases, !hearing && !reading, heardWords, onNothingLeft);

  /** Stops at once: nothing heard after this reaches the list. Opening a row's step does this. */
  const abort = () => {
    queue.close();
    talkRef.current += 1;
    sessionRef.current?.abort();
    sessionRef.current = null;
    setNext(null);
    setPhase((now) => (now === "refused" || now === "turned-down" ? now : "stopped"));
  };
  /** Another language was chosen: ready to talk again, also where the last one couldn't be heard. */
  const languageChosen = () => {
    abort();
    setPhase((now) => (now === "turned-down" ? "stopped" : now));
  };
  /** Stops at once, and no phrase still to be read changes the list. */
  const stopForGood = () => {
    queue.dropUnread();
    abort();
  };
  /** A household switch empties the list: the talk and its words go with it. */
  const leaveHousehold = () => {
    queue.clear();
    abort();
  };

  const heard = (spoken: string, final: boolean, goesOn: boolean) => {
    if (!sameHousehold()) return leaveHousehold();
    // Cleaned here once: the readings take it as shown.
    const text = withoutHesitations(spoken, locale);
    const mine = () => queue.latest().filter((one) => one.talk === talkRef.current);
    let phrase: Omit<Phrase, "reader"> | undefined = mine().find((one) => one.open);

    // Read before as the other kind: that reading is undone, and its words go on in this one.
    if (phrase && goesOn !== (phrase.was !== null)) {
      queue.record({ ...phrase, text: phrase.was ?? "", open: false });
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
    if (phrase) queue.record({ ...phrase, text, open: !final });
  };

  /** Reads a phrase that could not be read once more. */
  const tryAgain = (group: string) => {
    queue.readAgain(group);
    setNext("tell");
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
    const wentAway = awayRef.current || AppState.currentState === "background";

    if (wentAway || !focusedRef.current || !sameHousehold()) return setPhase("stopped");
    queue.dropRead();
    setNext(null);
    sessionRef.current = listen(locales, {
      heard: (text, final, goesOn) => {
        if (mine === talkRef.current) heard(text, final, goesOn);
      },
      ended: (why) => {
        if (mine !== talkRef.current) return;
        sessionRef.current = null;
        queue.close();
        // Turned down comes before a word, so there is nothing to tell.
        setNext((now) => (now === "saved" ? now : why === "done" ? "tell" : null));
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
  const left = useEffectEvent(stop);
  // Every switch once a talk began, also after it ended: its words and answers were the last one's.
  const switched = useEffectEvent(() => {
    if (markRef.current && !sameHousehold()) leaveHousehold();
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
  // A closed sheet takes no answer.
  useEffect(() => () => gone(), []);
  // Permission given or the language added in Settings: the view is ready to listen on coming back.
  useForeground(() => {
    if (phase === "refused") void mayListen().then((granted) => granted && setPhase("stopped"));
    if (phase === "turned-down") setPhase("stopped");
  });

  return {
    phase,
    hearing,
    phrases: phrases.map((phrase) => ({
      group: phrase.group,
      words: wordsNow(phrase),
      /** It ended, and its reading is still to come. */
      reading: phrase.state === "reading" && !phrase.open,
      /** The words a failed reading left. */
      unread: phrase.state === "failed" && !phrase.open ? unreadWords(phrase) : null,
    })),
    modelLine,
    plainGroups,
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
    /** What was read is saved: the rest is still to come, and may be nothing. */
    saved: () => setNext("saved"),
    languageChosen,
    tryAgain,
  };
}
