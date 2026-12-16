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
import { markHousehold, mayRestore } from "@norish/shared-react/offline";
import { useHousehold } from "@norish/shared-react/reader";
import { createClientLogger } from "@norish/shared/lib/logger";
import {
  checkSpokenFoods,
  readSpokenPhrase,
  spokenCalendar,
} from "@norish/shared/lib/spoken-pantry";

const log = createClientLogger("speech");

type Phase = "asking" | "listening" | "stopping" | "stopped" | "refused";

const NO_WORDS = { said: [] as string[], now: "" };

/** Speaking into the "to add" list: each phrase, from one pause to the next, is a group of the
 * list that each newer reading of it replaces, also once it grows on after its pause. It listens
 * in `locales` as `open` turns true, and stops for good as it turns false. With `withModel` each
 * finished phrase is read again by the On-device Model, one at a time, its rows replacing the
 * plain ones where the phrase is still as it was asked. */
export function useListening(
  list: ReturnType<typeof usePantryToAdd>,
  locales: readonly string[] | null,
  appLocale: string,
  open: boolean,
  /** Said once as a talk ends, with the number of foods heard. */
  heardWords: (count: number) => string,
  onTurnedDown: () => void,
  withModel = false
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
  // The finished phrases of this talk, and the group of the one still changing: `was` is its
  // final words where it is the last finished one going on.
  const doneRef = useRef<Array<{ group: string; text: string }>>([]);
  const openRef = useRef<{ group: string; was: string | null } | null>(null);
  const foodsRef = useRef(new Map<string, number>());
  // Each group's newest reading, which alone a model answer may replace; the answers' turn, which
  // Save, close and a household switch move on; the phrases waiting for the model, in order.
  const readingsRef = useRef(new Map<string, string>());
  const answersRef = useRef(0);
  const modelRef = useRef(Promise.resolve());
  const withModelRef = useRef(withModel);
  // The finished phrases, so those that ended before the model was known are asked once it is.
  const finalsRef = useRef(new Map<string, string>());
  // Whether the sheet is on top, and whether the app went to the background, while iOS asks.
  const focusedRef = useRef(focused);
  const awayRef = useRef(false);

  /** Stops at once: nothing heard after this reaches the list. */
  const abort = () => {
    talkRef.current += 1;
    sessionRef.current?.abort();
    sessionRef.current = null;
    openRef.current = null;
    setPhase((now) => (now === "refused" ? now : "stopped"));
  };
  /** Stops at once, and no model answer still to come changes the list. */
  const finish = () => {
    answersRef.current += 1;
    abort();
  };
  /** A household switch empties the list: the talk and its words go with it. */
  const leaveHousehold = () => {
    finish();
    readingsRef.current.clear();
    finalsRef.current.clear();
    setWords(NO_WORDS);
  };

  const replace = (group: string, rows: ReturnType<typeof readSpokenPhrase>) => {
    list.replaceGroup(
      group,
      rows.map(({ name, ...stock }) => ({ food: name, ...stock }))
    );
    foodsRef.current.set(group, rows.length);
  };

  /** Queues a finished phrase for the model, after those before it. */
  const ask = (group: string, text: string) => {
    if (!withModelRef.current) return;
    const turn = answersRef.current;
    const mark = markRef.current;
    const current = () =>
      turn === answersRef.current &&
      withModelRef.current &&
      readingsRef.current.get(group) === text &&
      mayRestore(queryClient, mark);

    modelRef.current = modelRef.current.then(async () => {
      if (!current()) return;
      const { days, calendar } = spokenCalendar(new Date(), appLocale);
      const foods = await (await onDeviceModel()).readPhrase(text, calendar);
      const rows = foods && checkSpokenFoods(foods, text, days, units, appLocale);

      if (rows && current()) replace(group, rows);
    });
  };

  const read = (group: string, text: string, final = false) => {
    replace(group, readSpokenPhrase(text, appLocale, units));
    readingsRef.current.set(group, text);
    if (final && text !== "") {
      finalsRef.current.set(group, text);
      ask(group, text);
    }
  };

  const heard = (text: string, final: boolean, goesOn: boolean) => {
    if (!mayRestore(queryClient, markRef.current)) return leaveHousehold();
    const done = doneRef.current;
    let open = openRef.current;

    // Read before as the other kind: that reading is undone.
    if (open && goesOn !== (open.was !== null)) {
      read(open.group, open.was ?? "", open.was !== null);
      if (open.was !== null) done.push({ group: open.group, text: open.was });
      open = null;
    }
    if (!open && goesOn && done.length > 0) {
      const last = done.pop()!;

      open = { group: last.group, was: last.text };
    }
    if (!open && text !== "") open = { group: list.startGroup(), was: null };
    // A phrase still changing that empties takes its rows away.
    if (open) read(open.group, text, final);
    if (final && open && text !== "") done.push({ group: open.group, text });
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
    foodsRef.current.clear();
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
        const count = [...foodsRef.current.values()].reduce((sum, one) => sum + one, 0);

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
  const gone = useEffectEvent(finish);
  const modelKnown = useEffectEvent((on: boolean) => {
    withModelRef.current = on;
    if (!on) return;
    for (const [group, text] of finalsRef.current)
      if (readingsRef.current.get(group) === text) ask(group, text);
  });
  const left = useEffectEvent(stop);
  const switched = useEffectEvent(() => {
    if (sessionRef.current && !mayRestore(queryClient, markRef.current)) leaveHousehold();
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

  return { phase, words, start, stop, abort: finish };
}
