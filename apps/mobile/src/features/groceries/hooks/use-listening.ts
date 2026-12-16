import type { Listening } from "@/lib/speech";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, AppState } from "react-native";
import { useForeground } from "@/hooks/use-foreground";
import { askToListen, listen, listenPermission } from "@/lib/speech";
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { create } from "zustand";

import type { usePantryToAdd } from "@norish/shared-react/groceries";
import { useUnitsQuery } from "@norish/shared-react/config";
import { markHousehold } from "@norish/shared-react/offline";
import { readSpokenPhrase } from "@norish/shared/lib/spoken-pantry";

type Phase = "asking" | "listening" | "stopping" | "stopped" | "refused";

/** The input level while listening, read by the level bars alone so the sheet doesn't redraw. */
export const useSpeechLevel = create<{ level: number }>()(() => ({ level: -2 }));

/** Speaking into the "to add" list: each phrase, from one pause to the next, is a group of the
 * list that each newer reading of it replaces. It listens in `locale` as `open` turns true, and
 * stops for good as it turns false. */
export function useListening(
  list: ReturnType<typeof usePantryToAdd>,
  locale: string | null,
  appLocale: string,
  open: boolean,
  /** Said once as a talk ends, with the number of foods heard. */
  heardWords: (count: number) => string,
  onTurnedDown: () => void
) {
  const queryClient = useQueryClient();
  const { units } = useUnitsQuery();
  const focused = useIsFocused();
  const [phase, setPhase] = useState<Phase>("asking");
  // The finished phrases of this talk, and the one still changing.
  const [words, setWords] = useState({ said: [] as string[], now: "" });
  const sessionRef = useRef<(Listening & { household: string | null }) | null>(null);
  // Each start and abort is a new talk: what an earlier one still hears or asks goes nowhere.
  const talkRef = useRef(0);
  const groupRef = useRef<string | null>(null);
  const foodsRef = useRef(new Map<string, number>());

  const heard = (text: string, final: boolean) => {
    if (text !== "") {
      if (groupRef.current === null) groupRef.current = list.startGroup();
      const drafts = readSpokenPhrase(text, appLocale, units).map(({ name, ...stock }) => ({
        food: name,
        ...stock,
      }));

      list.replaceGroup(groupRef.current, drafts);
      foodsRef.current.set(groupRef.current, drafts.length);
    }
    setWords(({ said }) => ({
      said: final && text ? [...said, text] : said,
      now: final ? "" : text,
    }));
    // A phrase ends here: the next words start a group of their own.
    if (final) groupRef.current = null;
  };

  const start = async () => {
    const mine = ++talkRef.current;

    if (locale === null) return;

    setPhase("asking");
    const granted = await askToListen();

    if (mine !== talkRef.current) return;
    if (!granted) return setPhase("refused");
    setWords({ said: [], now: "" });
    groupRef.current = null;
    foodsRef.current.clear();
    sessionRef.current = {
      ...markHousehold(queryClient),
      ...listen(locale, {
        heard: (text, final) => {
          if (mine === talkRef.current) heard(text, final);
        },
        level: (level) => useSpeechLevel.setState({ level }),
        ended: (turnedDown) => {
          if (mine !== talkRef.current) return;
          sessionRef.current = null;
          groupRef.current = null;
          useSpeechLevel.setState({ level: -2 });
          setPhase("stopped");
          const count = [...foodsRef.current.values()].reduce((sum, one) => sum + one, 0);

          AccessibilityInfo.announceForAccessibility(heardWords(count));
          if (turnedDown) onTurnedDown();
        },
      }),
    };
    setPhase("listening");
  };

  const stop = () => {
    if (!sessionRef.current) return;
    sessionRef.current.stop();
    setPhase("stopping");
  };
  /** Stops at once: nothing heard after this reaches the list. */
  const abort = () => {
    talkRef.current += 1;
    sessionRef.current?.abort();
    sessionRef.current = null;
    groupRef.current = null;
    useSpeechLevel.setState({ level: -2 });
    setPhase((now) => (now === "refused" ? now : "stopped"));
  };

  const opened = useEffectEvent(() => void start());
  const closed = useEffectEvent(abort);
  const left = useEffectEvent(stop);
  const switched = useEffectEvent(() => {
    if (sessionRef.current && markHousehold(queryClient).household !== sessionRef.current.household)
      abort();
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
      if (state !== "active") left();
    });

    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!focused) left();
  }, [focused]);
  // A household switch empties the list: the words go nowhere.
  useEffect(() => switched());
  // Permission given in Settings: the view is ready to listen on coming back.
  useForeground(() => {
    if (phase === "refused")
      void listenPermission().then((now) => now === "granted" && setPhase("stopped"));
  });

  return { phase, words, start, stop, abort };
}
