import { useEffect, useEffectEvent, useReducer, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { HouseholdMark } from "../offline/optimistic-updates";
import type { TalkList } from "./use-pantry-to-add";
import { markHousehold, mayRestore } from "../offline/optimistic-updates";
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
    tell: Parameters<typeof useTalkTold>[3];
    onNothingLeft: () => void;
  },
  readOnDevice?: Parameters<typeof usePhraseQueue>[4]
) {
  const queryClient = useQueryClient();
  const household = useHousehold().household?.id ?? null;
  // The household the talk began in.
  const markRef = useRef<HouseholdMark | undefined>(undefined);
  const sameHousehold = () => mayRestore(queryClient, markRef.current);
  const queue = usePhraseQueue(list, locale, speaking, sameHousehold, readOnDevice);
  const settled = !app.hearing && !queue.reading;
  const [, render] = useReducer((renders: number) => renders + 1, 0);
  const setNext = useTalkTold(list, queue.phrases, settled, app.tell, app.onNothingLeft);

  /** The view closed: its talk is not told of any more. */
  const leave = () => {
    queue.close();
    app.silence();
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
    if (markRef.current && !sameHousehold()) leaveHousehold();
  });
  const gone = useEffectEvent(discard);

  useEffect(() => switched(), [household]);
  useEffect(() => () => gone(), []);

  return {
    ...queue,
    phrases: queue.phrases.map(shownPhrase),
    /** All that was said is read, and no food was in it. */
    noFoods: queue.phrases.every(
      ({ state, read }) => state === "read" && !read.some(({ used }) => used)
    ),
    /** Marks the household a talk begins in. */
    begin: () => {
      markRef.current = markHousehold(queryClient);
    },
    sameHousehold,
    setNext,
    leave,
    discard,
    leaveHousehold,
    /** What was read is saved: the rest is still to come, and may be nothing. */
    saved: () => {
      setNext("saved");
      // The last reading may have come before the save did.
      render();
    },
    /** Reads a phrase that could not be read once more. */
    tryAgain: (group: string) => {
      queue.readAgain(group);
      setNext("tell");
    },
  };
}
