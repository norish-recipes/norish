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
import { readSpokenPhrase, withoutHesitations } from "@norish/shared/lib/spoken-pantry";

const log = createClientLogger("speech");

type Phase = "asking" | "listening" | "stopping" | "stopped" | "refused" | "turned-down";

const NO_WORDS = { said: [] as string[], now: "" };
const NONE_ASKED: ReadonlySet<string> = new Set();

/** Speaking into the "to add" list in `locales` while `open`: each phrase is a group its newer
 * readings replace, and with `withModel` (null: not known yet) the On-device Model's reading too. */
export function useListening(
  list: ReturnType<typeof usePantryToAdd>,
  locales: readonly string[] | null,
  appLocale: string,
  open: boolean,
  /** Said once as a talk ends, with the number of its rows still on the list. */
  heardWords: (count: number) => string,
  withModel: boolean | null = false
) {
  const queryClient = useQueryClient();
  const { units } = useUnitsQuery();
  const focused = useIsFocused();
  const household = useHousehold().household?.id ?? null;
  const [phase, setPhase] = useState<Phase>("asking");
  // The finished phrases of this talk, and the one still changing.
  const [words, setWords] = useState(NO_WORDS);
  // The groups whose newest reading the model still has to answer.
  const [asked, setAsked] = useState(NONE_ASKED);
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
    setPhase((now) => (now === "refused" || now === "turned-down" ? now : "stopped"));
  };
  /** From here no answer of a phrase asked earlier changes the list. */
  const dropAnswers = () => {
    answersRef.current += 1;
    setAsked(NONE_ASKED);
  };
  /** Stops at once, and no phrase still waiting for the model or with it changes the list. */
  const stopForGood = () => {
    dropAnswers();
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

  const unask = (group: string) =>
    setAsked((now) => (now.has(group) ? new Set([...now].filter((one) => one !== group)) : now));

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

    setAsked((now) => new Set(now).add(group));
    const answered = model.run(async () => {
      if (!current()) return;
      const foods = await (await onDeviceModel()).readPhrase(text);
      const rows = foods ? checkSpokenFoods(foods, text, appLocale, units).rows : [];

      // No food of the phrase: the plain rows stand.
      if (rows.length && current()) replace(group, rows, true);
    });

    void answered.then(() => {
      if (current()) unask(group);
    });
  };

  const read = (phrase: { group: string; off: boolean }, text: string, final = false) => {
    replace(phrase.group, readSpokenPhrase(text, appLocale, units));
    readingsRef.current.set(phrase.group, text);
    unask(phrase.group);
    if (final && text !== "" && !phrase.off) ask(phrase.group, text);
  };

  const heard = (spoken: string, final: boolean, goesOn: boolean) => {
    if (!mayRestore(queryClient, markRef.current)) return leaveHousehold();
    // Cleaned here once: the readings and the model take it as shown.
    const text = withoutHesitations(spoken, appLocale);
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
        // Turned down comes before a word, so there is nothing to tell.
        if (why !== "done") return setPhase(why);
        setPhase("stopped");
        const count = list
          .latestRows()
          .filter((row) => row.group !== null && groupsRef.current.has(row.group)).length;

        AccessibilityInfo.announceForAccessibility(heardWords(count));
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
    else dropAnswers();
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
  // Permission given or the language added in Settings: the view is ready to listen on coming back.
  useForeground(() => {
    if (phase === "refused") void mayListen().then((granted) => granted && setPhase("stopped"));
    if (phase === "turned-down") setPhase("stopped");
  });

  return { phase, words, checking: asked.size > 0, start, stop, abort, stopForGood };
}
