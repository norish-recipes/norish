import { useEffect, useEffectEvent, useRef, useState } from "react";
import { openMicrophone } from "@/features/groceries/lib/microphone";
import { useQueryClient } from "@tanstack/react-query";

import type { Phrase, usePantryToAdd } from "@norish/shared-react/groceries";
import type { HouseholdMark } from "@norish/shared-react/offline";
import {
  newPhrase,
  unreadWords,
  useHearClip,
  usePhraseQueue,
  useTalkTold,
  wordsNow,
} from "@norish/shared-react/groceries";
import { markHousehold, mayRestore } from "@norish/shared-react/offline";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { useHousehold, usePermissions } from "@norish/shared-react/reader";
import { withoutHesitations } from "@norish/shared/lib/spoken-pantry";

type Phase = "asking" | "listening" | "stopped" | "refused" | "unavailable";

/** Speaking into a "to add" list in `locale` while its view is open (`speaking`): each clip is a
 * phrase, whose words the server hears and whose foods are then read, one at a time and in order.
 * Everything said is still heard and read once the view closes. */
export function useListening(
  list: Pick<ReturnType<typeof usePantryToAdd>, "startGroup" | "replaceGroup" | "latestRows">,
  locale: string,
  speaking: boolean,
  /** Said once a talk has ended and been read: how many of its rows are on the list, and whether a
   * part could not be read. */
  tell: (count: number, failed: boolean) => void,
  /** The list was saved with something still out, and the rest brought nothing. */
  onNothingLeft: () => void
) {
  const queryClient = useQueryClient();
  const household = useHousehold().household?.id ?? null;
  const { isOffline } = useConnectivity();
  const canReadPhrases = usePermissions((permissions) => permissions.canReadPhrases);
  const hear = useHearClip();
  const [phase, setPhase] = useState<Phase>("stopped");
  // Whether the microphone was on since the last start, so that nothing heard can be told.
  const [listened, setListened] = useState(false);
  const microphoneRef = useRef<ReturnType<typeof openMicrophone>>(null);
  // The household the talk began in.
  const markRef = useRef<HouseholdMark | undefined>(undefined);
  /** Holds the bars, whose height follows `--level`: set on the element, as it changes every tick. */
  const levelRef = useRef<HTMLDivElement>(null);
  // The clips not heard yet, kept for Try again, and the last one asked, which the next waits for.
  const clipsRef = useRef(new Map<string, Promise<Blob>>());
  const hearingRef = useRef(Promise.resolve());

  const sameHousehold = () => mayRestore(queryClient, markRef.current);
  const queue = usePhraseQueue(list, locale, speaking, sameHousehold);
  const { phrases, reading, plainGroups, wanted } = queue;
  const reader = canReadPhrases && !isOffline ? "server" : "plain";
  /** The microphone is on, or about to be. */
  const hearing = phase === "asking" || phase === "listening";
  const setNext = useTalkTold(list, phrases, !hearing && !reading, tell, onNothingLeft);

  /** Has the server hear a phrase's clip once those before it are, and the words then read. */
  const hearPhrase = (phrase: Phrase) => {
    const { group } = phrase;
    // Let go of meanwhile, or another household's.
    const gone = () => !sameHousehold() || !queue.latest().some((one) => one.group === group);

    queue.hold({ ...phrase, state: "hearing" });
    hearingRef.current = hearingRef.current.then(async () => {
      const clip = await clipsRef.current.get(group);

      if (!clip || gone()) return;
      const text = await hear(clip, phrase.locale);

      if (gone()) return;
      if (text === null) return queue.hold({ ...phrase, state: "failed" });
      clipsRef.current.delete(group);
      queue.record({
        ...phrase,
        state: "reading",
        text: withoutHesitations(text, phrase.locale),
      });
    });
  };

  /** Turns the microphone off; what was being said is still heard. True where something said is
   * still to be read. */
  const stop = () => {
    microphoneRef.current?.stop();

    return queue.latest().some(({ state }) => state === "hearing" || state === "reading");
  };
  /** The view closed: its talk is not told of any more. */
  const leave = () => {
    stop();
    setNext(null);
  };
  /** The list closed: nothing still out is heard or read. */
  const discard = () => {
    leave();
    queue.dropUnread();
    clipsRef.current.clear();
  };
  /** A household switch empties the list: the talk and its words go with it. */
  const leaveHousehold = () => {
    leave();
    queue.clear();
    clipsRef.current.clear();
    setListened(false);
  };
  /** Another language was chosen: ready to talk again. */
  const languageChosen = () => {
    leave();
    setListened(false);
  };

  const start = () => {
    if (microphoneRef.current) return;
    markRef.current = markHousehold(queryClient);
    queue.dropRead();
    setNext(null);
    setListened(false);
    setPhase("asking");
    microphoneRef.current = openMicrophone({
      started: () => {
        setListened(true);
        setPhase("listening");
        setNext("tell");
      },
      level: (level) => levelRef.current?.style.setProperty("--level", String(level)),
      clip: (clip) => {
        if (!sameHousehold()) return;
        const group = list.startGroup();

        clipsRef.current.set(group, clip);
        hearPhrase(newPhrase(group, locale, "hearing"));
      },
      ended: (why) => {
        microphoneRef.current = null;
        setPhase(why);
      },
    });
  };

  const readerKnown = useEffectEvent(() => queue.readBy(wanted, reader));
  const closed = useEffectEvent(leave);
  const gone = useEffectEvent(discard);
  const stopped = useEffectEvent(stop);
  const switched = useEffectEvent(() => {
    if (markRef.current && !sameHousehold()) leaveHousehold();
  });

  useEffect(() => readerKnown(), [wanted, reader]);
  useEffect(() => {
    if (!speaking) closed();
  }, [speaking]);
  // The microphone is on only while the page is in sight and its clips can be sent.
  useEffect(() => {
    const changed = () => {
      if (document.hidden) stopped();
    };

    document.addEventListener("visibilitychange", changed);

    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  useEffect(() => {
    if (isOffline) stopped();
  }, [isOffline]);
  useEffect(() => switched(), [household]);
  useEffect(() => () => gone(), []);

  return {
    phase,
    levelRef,
    phrases: phrases.map((phrase) => ({
      group: phrase.group,
      words: wordsNow(phrase),
      /** Its words are still to come. */
      hearing: phrase.state === "hearing",
      /** It is heard or read now, or waits for that. */
      busy: phrase.state === "hearing" || phrase.state === "reading",
      /** The words a failed reading left, none where the clip itself was not heard. */
      unread: phrase.state === "failed" ? unreadWords(phrase) : null,
    })),
    plainGroups,
    /** The talk is over and read, and no food was in it. */
    noFoods:
      phase === "stopped" &&
      listened &&
      phrases.every(
        ({ state, read: words }) => state === "read" && !words.some(({ used }) => used)
      ),
    start,
    stop,
    discard,
    /** What was read is saved: the rest is still to come, and may be nothing. */
    saved: () => setNext("saved"),
    languageChosen,
    /** Hears or reads a phrase that could not be once more. */
    tryAgain: (group: string) => {
      const phrase = queue.latest().find((one) => one.group === group);

      if (phrase?.text === "") hearPhrase(phrase);
      else queue.readAgain(group);
      setNext("tell");
    },
  };
}
