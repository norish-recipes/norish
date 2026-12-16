import type { Listening } from "@/lib/speech";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { useForeground } from "@/hooks/use-foreground";
import { onDeviceModel } from "@/hooks/use-on-device-model";
import { serialQueue } from "@/lib/serial-queue";
import { askToListen, listen, mayListen } from "@/lib/speech";
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";

import type { usePantryToAdd } from "@norish/shared-react/groceries";
import type { HouseholdMark } from "@norish/shared-react/offline";
import { useUnitsQuery } from "@norish/shared-react/config";
import { markHousehold, mayRestore } from "@norish/shared-react/offline";
import { useHousehold } from "@norish/shared-react/reader";
import { createClientLogger } from "@norish/shared/lib/logger";
import { checkSpokenFoods } from "@norish/shared/lib/spoken-foods";
import { readSpokenPhrase } from "@norish/shared/lib/spoken-pantry";

const log = createClientLogger("speech");

type Phase = "asking" | "listening" | "stopping" | "stopped" | "refused";

const NO_WORDS = { said: [] as string[], now: "" };

/** Speaking into the "to add" list: each phrase, from one pause to the next, is a group of the
 * list that each newer reading of it replaces, also once it grows on after its pause. It listens
 * in `locales` as `open` turns true, and stops for good as it turns false. With `withModel` each
 * finished phrase is read again by the On-device Model, once and one at a time, its rows replacing
 * the plain ones where the phrase is still as it was asked; null while that isn't known yet. */
export function useListening(
  list: ReturnType<typeof usePantryToAdd>,
  locales: readonly string[] | null,
  appLocale: string,
  open: boolean,
  /** Said once as a talk ends, with the number of its rows still on the list. */
  heardWords: (count: number) => string,
  onTurnedDown: () => void,
  withModel: boolean | null = false
) {
  const queryClient = useQueryClient();
  const { units } = useUnitsQuery();
  const focused = useIsFocused();
  const household = useHousehold().household?.id ?? null;
  const [phase, setPhase] = useState<Phase>("asking");
  // The finished phrases of this talk, and the one still changing.
  const [words, setWords] = useState(NO_WORDS);
  const sessionRef = useRef<Listening | null>(null);
  // Each start and abort is a new talk: what an earlier one still hears or asks goes nowhere.
  const talkRef = useRef(0);
  // The household the talk began in, marked before iOS asks.
  const markRef = useRef<HouseholdMark | undefined>(undefined);
  // The finished phrases of this talk, and the one still changing: `was` is its final words where
  // it is the last finished one going on. A phrase heard while the switch was off is never asked.
  const doneRef = useRef<Array<{ group: string; text: string; off: boolean }>>([]);
  const openRef = useRef<{ group: string; was: string | null; off: boolean } | null>(null);
  // The phrases' groups of this talk, whose rows still on the list are said as it ends.
  const groupsRef = useRef(new Set<string>());
  // Each group's newest reading, which alone a model answer may replace; the answers' turn, which
  // Save, close, a household switch and the switch off move on; the model's phrases, one at a time.
  const readingsRef = useRef(new Map<string, string>());
  const answersRef = useRef(0);
  const [model] = useState(() =>
    serialQueue((error) => log.warn({ error }, "Could not read a phrase again"))
  );
  const withModelRef = useRef(withModel);
  // Finished phrases that ended before the model was known, each asked once it is.
  const waitingRef = useRef(new Map<string, string>());
  // Whether the sheet is on top, and whether the app went to the background, while iOS asks.
  const focusedRef = useRef(focused);
  const awayRef = useRef(false);

  /** Stops at once: nothing heard after this reaches the list. Opening a row's step does this. */
  const abort = () => {
    talkRef.current += 1;
    sessionRef.current?.abort();
    sessionRef.current = null;
    openRef.current = null;
    setPhase((now) => (now === "refused" ? now : "stopped"));
  };
  /** Stops at once, and no phrase still waiting for the model or with it changes the list. */
  const stopForGood = () => {
    answersRef.current += 1;
    waitingRef.current.clear();
    abort();
  };
  /** A household switch empties the list: the talk and its words go with it. */
  const leaveHousehold = () => {
    stopForGood();
    readingsRef.current.clear();
    setWords(NO_WORDS);
  };

  /** A phrase's rows in place of its earlier ones; a model's answer only where the member has
   * touched none of them. */
  const replace = (group: string, rows: ReturnType<typeof readSpokenPhrase>, answer = false) =>
    list.replaceGroup(
      group,
      rows.map(({ name, ...stock }) => ({ food: name, ...stock })),
      answer
    );

  /** Hands a finished phrase to the model once, after those before it, or keeps it waiting while
   * the preference is unknown. */
  const ask = (group: string, text: string) => {
    if (withModelRef.current === null) return void waitingRef.current.set(group, text);
    if (!withModelRef.current) return;
    waitingRef.current.delete(group);
    const turn = answersRef.current;
    const mark = markRef.current;
    const current = () =>
      turn === answersRef.current &&
      readingsRef.current.get(group) === text &&
      mayRestore(queryClient, mark);

    void model.run(async () => {
      if (!current()) return;
      const foods = await (await onDeviceModel()).readPhrase(text);
      const rows = foods && checkSpokenFoods(foods, text, appLocale, units);

      if (rows && current()) replace(group, rows, true);
    });
  };

  const read = (phrase: { group: string; off: boolean }, text: string, final = false) => {
    replace(phrase.group, readSpokenPhrase(text, appLocale, units));
    readingsRef.current.set(phrase.group, text);
    if (final && text !== "" && !phrase.off) ask(phrase.group, text);
  };

  const heard = (text: string, final: boolean, goesOn: boolean) => {
    if (!mayRestore(queryClient, markRef.current)) return leaveHousehold();
    const done = doneRef.current;
    let off = withModelRef.current === false;
    let open = openRef.current;

    // Read before as the other kind: that reading is undone, and its words go on in this one.
    if (open && goesOn !== (open.was !== null)) {
      read(open, open.was ?? "", open.was !== null);
      if (open.was !== null) done.push({ group: open.group, text: open.was, off: open.off });
      off = off || open.off;
      open = null;
    }
    if (!open && goesOn && done.length > 0) {
      const last = done.pop()!;

      open = { group: last.group, was: last.text, off: last.off };
    }
    if (!open && text !== "") {
      open = { group: list.startGroup(), was: null, off };
      groupsRef.current.add(open.group);
    }
    if (open) open = { ...open, off: open.off || off };
    // A phrase still changing that empties takes its rows away.
    if (open) read(open, text, final);
    if (final && open && text !== "") done.push({ group: open.group, text, off: open.off });
    openRef.current = final ? null : open;
    setWords({ said: done.map((phrase) => phrase.text), now: final ? "" : text });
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
    setWords(NO_WORDS);
    doneRef.current = [];
    openRef.current = null;
    groupsRef.current.clear();
    sessionRef.current = listen(locales, {
      heard: (text, final, goesOn) => {
        if (mine === talkRef.current) heard(text, final, goesOn);
      },
      ended: (why) => {
        if (mine !== talkRef.current) return;
        sessionRef.current = null;
        openRef.current = null;
        if (why === "refused") return setPhase("refused");
        setPhase("stopped");
        const count = list
          .latestRows()
          .filter((row) => row.group !== null && groupsRef.current.has(row.group)).length;

        AccessibilityInfo.announceForAccessibility(heardWords(count));
        if (why === "turned-down") onTurnedDown();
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
  // Turned off, what waits or is being read goes: turned on again, nothing of it comes back.
  const modelKnown = useEffectEvent((on: boolean | null) => {
    const waiting = [...waitingRef.current];

    withModelRef.current = on;
    if (on === null) return;
    waitingRef.current.clear();
    if (on) for (const [group, text] of waiting) ask(group, text);
    else answersRef.current += 1;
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
  useEffect(() => modelKnown(withModel), [withModel]);
  // A closed sheet takes no answer.
  useEffect(() => () => gone(), []);
  // Permission given in Settings: the view is ready to listen on coming back.
  useForeground(() => {
    if (phase === "refused") void mayListen().then((granted) => granted && setPhase("stopped"));
  });

  return { phase, words, start, stop, abort, stopForGood };
}
