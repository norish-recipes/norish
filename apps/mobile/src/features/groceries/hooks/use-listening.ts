import type { Listening } from "@/lib/speech";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { useForeground } from "@/hooks/use-foreground";
import { askToListen, listen, mayListen } from "@/lib/speech";
import { useIsFocused } from "expo-router";

import type { Phrase, usePantryToAdd } from "@norish/shared-react/groceries";
import { newPhrase } from "@norish/shared-react/groceries";
import { createClientLogger } from "@norish/shared/lib/logger";
import { withoutHesitations } from "@norish/shared/lib/spoken-pantry";

import { usePhraseQueue } from "./use-phrase-queue";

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
  const focused = useIsFocused();
  const [phase, setPhase] = useState<Phase>("asking");
  const sessionRef = useRef<Listening | null>(null);
  // Each start and abort is a new talk: what an earlier one still hears goes nowhere.
  const talkRef = useRef(0);
  // Whether the sheet is on top, and whether the app went to the background, while iOS asks.
  const focusedRef = useRef(focused);
  const awayRef = useRef(false);

  /** The microphone is on, or about to be. */
  const hearing = phase === "asking" || phase === "listening" || phase === "stopping";
  const queue = usePhraseQueue(list, locale, open, {
    hearing,
    silence: () => {
      talkRef.current += 1;
      sessionRef.current?.abort();
      sessionRef.current = null;
      setPhase((now) => (now === "refused" || now === "turned-down" ? now : "stopped"));
    },
    tell: (count, failed) => AccessibilityInfo.announceForAccessibility(heardWords(count, failed)),
    onNothingLeft,
  });
  const { phrases, reading, modelLine, plainGroups, sameHousehold, setNext } = queue;

  /** Stops at once: nothing heard after this reaches the list. Opening a row's step does this. */
  const abort = queue.leave;
  /** Another language was chosen: ready to talk again, also where the last one couldn't be heard. */
  const languageChosen = () => {
    abort();
    setPhase((now) => (now === "turned-down" ? "stopped" : now));
  };

  const heard = (spoken: string, final: boolean, goesOn: boolean) => {
    if (!sameHousehold()) return queue.leaveHousehold();
    // Cleaned here once: the readings take it as shown.
    const text = withoutHesitations(spoken, locale);
    const mine = () => queue.latest().filter((one) => one.talk === talkRef.current);
    let phrase: Phrase | undefined = mine().find((one) => one.open);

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
        ...newPhrase(list.startGroup(), locale, "reading"),
        talk: talkRef.current,
        open: true,
      };
    if (phrase) queue.record({ ...phrase, text, open: !final });
  };

  const start = async () => {
    const mine = ++talkRef.current;

    if (locales === null) return;
    // Before iOS asks.
    queue.begin();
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
  const left = useEffectEvent(stop);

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
  // Permission given or the language added in Settings: the view is ready to listen on coming back.
  useForeground(() => {
    if (phase === "refused") void mayListen().then((granted) => granted && setPhase("stopped"));
    if (phase === "turned-down") setPhase("stopped");
  });

  return {
    phase,
    hearing,
    phrases,
    modelLine,
    plainGroups,
    /** Something said has no reading yet, also words still changing. */
    reading,
    /** Everything said was read, and no food was in it. */
    noFoods: phrases.length > 0 && queue.noFoods,
    start,
    stop,
    abort,
    /** Stops at once, and no phrase still to be read changes the list. */
    stopForGood: queue.discard,
    saved: queue.saved,
    languageChosen,
    tryAgain: queue.tryAgain,
  };
}
