import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { TalkList } from "./use-pantry-to-add";
import type { PhraseReader } from "./use-phrase-queue";
import { currentHousehold } from "../offline/household";
import { draftHere, markHousehold } from "../offline/optimistic-updates";
import { useHousehold } from "../reader/use-household";
import { shownPhrase } from "./spoken-phrases";
import { usePhraseQueue } from "./use-phrase-queue";
import { useTalkTold } from "./use-talk-told";

/** A talk into a "to add" list, whatever hears it: its phrases read into rows, what follows once it
 * ended, and its end with the screen or the household it began in. */
export function useTalk(
  list: Omit<TalkList, "startGroup">,
  locale: string,
  speaking: boolean,
  app: {
    /** The microphone is on, or about to be. */
    hearing: boolean;
    /** Turns it off at once. */
    silence: () => void;
    /** Another language may be heard where the last one could not. */
    canTalkAgain?: () => void;
    tell: Parameters<typeof useTalkTold>[3];
    onNothingLeft: () => void;
  },
  readOnDevice?: Parameters<typeof usePhraseQueue>[4]
) {
  const queryClient = useQueryClient();
  const household = useHousehold().household?.id ?? null;
  // The household the talk began in.
  const markRef = useRef<HouseholdMark | undefined>(undefined);
  const markHere = () => draftHere(currentHousehold(queryClient), markRef.current);
  const sameHousehold = () => markHere() !== null;
  const queue = usePhraseQueue(list, locale, speaking, sameHousehold, readOnDevice);
  // Whether the microphone was on since the last start, so that nothing heard can be told.
  const [listened, setListened] = useState(false);
  const settled = !app.hearing && !queue.reading;
  const [, render] = useReducer((renders: number) => renders + 1, 0);
  const setNext = useTalkTold(list, queue.phrases, settled, app.tell, app.onNothingLeft);

  /** The view closed: its talk is not told of any more. */
  const leave = () => {
    queue.close();
    app.silence();
    setListened(false);
    setNext(null);
  };
  /** Nothing still out changes the list: before the microphone is off, and what it then hands over. */
  const discard = () => {
    queue.dropUnread();
    leave();
    queue.dropUnread();
  };
  /** A household switch empties the list: the talk and its words go with it. */
  const leaveHousehold = () => {
    queue.clear();
    leave();
  };

  // Every switch once a talk began, also after it ended: its words and answers were the last one's.
  const switched = useEffectEvent(() => {
    if (!markRef.current) return;
    const here = markHere();

    if (here) markRef.current = here;
    else leaveHousehold();
  });
  const gone = useEffectEvent(discard);

  useEffect(() => switched(), [household]);
  useEffect(() => () => gone(), []);

  const phrases = queue.phrases.map(shownPhrase);

  return {
    ...queue,
    phrases,
    /** The parts without rows, for the list's last ones: failed, or still out where the view, which
     * shows those among its words, is closed. */
    parts: phrases.filter(({ unread, busy }) => unread !== null || (busy && !speaking)),
    /** The microphone was on and all that was said is read, but no food was in it. */
    noFoods:
      listened &&
      queue.phrases.every(({ state, read }) => state === "read" && !read.some(({ used }) => used)),
    /** Marks the household a talk begins in. */
    begin: () => {
      markRef.current = markHousehold(queryClient);
      setListened(false);
    },
    /** The microphone was on: what comes of the talk is told, also nothing. */
    listened: () => {
      setListened(true);
      setNext((now) => now ?? "tell");
    },
    /** Whether an Add has to leave the talk open: a part is still out, or failed with its Try again
     * in view. */
    unfinished: () =>
      queue.latest().some(({ state }) => (state === "failed" ? speaking : state !== "read")),
    sameHousehold,
    setNext,
    leave,
    /** Another language was chosen: ready to talk again. */
    languageChosen: () => {
      leave();
      app.canTalkAgain?.();
    },
    discard,
    leaveHousehold,
    /** What was read is saved: the rest is still to come, and may be nothing. */
    saved: () => {
      setNext("saved");
      // Nothing else may be about to render.
      render();
    },
    /** Reads a phrase that could not be read once more. */
    tryAgain: (group: string) => {
      queue.readAgain(group);
      setNext("tell");
    },
  };
}

/** Has a talk's phrases read by who reads the language it needs next, null while not known. */
export function useTalkReader(
  { wanted, readBy }: Pick<ReturnType<typeof useTalk>, "wanted" | "readBy">,
  reader: PhraseReader | null
) {
  const known = useEffectEvent(() => readBy(wanted, reader));

  useEffect(() => known(), [wanted, reader]);
}
