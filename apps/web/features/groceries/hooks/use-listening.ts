import { useEffect, useEffectEvent, useRef, useState } from "react";
import { openMicrophone } from "@/features/groceries/lib/microphone";

import type { FailedPart, Phrase, TalkList } from "@norish/shared-react/groceries";
import { newPhrase, useHearClip, useTalk, useTalkReader } from "@norish/shared-react/groceries";
import { useConnectivity } from "@norish/shared-react/offline/react";
import { usePermissions } from "@norish/shared-react/reader";
import { withoutHesitations } from "@norish/shared/lib/spoken-pantry";

type Phase = "asking" | "listening" | "stopped" | "refused" | "unavailable";

/** Speaking into a "to add" list in `locale` while its view is open (`speaking`): each clip is a
 * phrase, heard by the server and then read, one at a time, also once the view closes. */
export function useListening(
  list: TalkList,
  locale: string,
  speaking: boolean,
  /** Said once a talk has ended and been read: how many of its rows are on the list, and what its
   * failed parts say of themselves, each once. */
  tell: (count: number, failed: FailedPart[]) => void,
  /** The list was saved with something still out, and the rest brought nothing. */
  onNothingLeft: () => void
) {
  const { isOffline } = useConnectivity();
  const canReadPhrases = usePermissions((permissions) => permissions.canReadPhrases);
  const hear = useHearClip();
  const [phase, setPhase] = useState<Phase>("stopped");
  const microphoneRef = useRef<ReturnType<typeof openMicrophone>>(null);
  /** Holds the bars, whose height follows `--level`: set on the element, as it changes every tick. */
  const levelRef = useRef<HTMLDivElement>(null);
  // The last clip asked, which the next waits for.
  const hearingRef = useRef(Promise.resolve());

  const queue = useTalk(list, locale, speaking, {
    hearing: phase === "asking" || phase === "listening",
    silence: () => microphoneRef.current?.stop(),
    tell,
    onNothingLeft,
  });
  const { phrases, parts, plainGroups, sameHousehold, setNext, leave, discard } = queue;

  useTalkReader(queue, canReadPhrases && !isOffline ? "server" : "plain");

  /** Has the server hear a phrase's clip once those before it are, and the words then read. */
  const hearPhrase = (phrase: Phrase) => {
    const { group, clip } = phrase;
    // Let go of meanwhile, or another household's.
    const gone = () => !sameHousehold() || !queue.latest().some((one) => one.group === group);

    queue.hold({ ...phrase, state: "hearing" });
    hearingRef.current = hearingRef.current.then(async () => {
      const recorded = await clip;

      if (!recorded || gone()) return;
      const text = await hear(recorded, phrase.locale);

      if (gone()) return;
      if (text === null) return queue.hold({ ...phrase, state: "failed" });
      queue.record({
        ...phrase,
        state: "reading",
        clip: null,
        text: withoutHesitations(text, phrase.locale),
      });
    });
  };

  /** Turns the microphone off; what was being said is still heard. True where the talk then has to
   * stay open for a part of it. */
  const stop = () => {
    microphoneRef.current?.stop();

    return queue.unfinished();
  };

  const start = () => {
    if (microphoneRef.current) return;
    queue.begin();
    queue.dropRead();
    setNext(null);
    setPhase("asking");
    microphoneRef.current = openMicrophone({
      started: () => {
        queue.listened();
        setPhase("listening");
      },
      level: (level) => levelRef.current?.style.setProperty("--level", String(level)),
      clip: (clip) => {
        if (!sameHousehold()) return;
        hearPhrase({ ...newPhrase(list.startGroup(), locale, "hearing"), clip });
      },
      ended: (why) => {
        microphoneRef.current = null;
        setPhase(why);
      },
    });
  };

  const closed = useEffectEvent(leave);
  const stopped = useEffectEvent(stop);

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

  return {
    phase,
    levelRef,
    phrases,
    parts,
    plainGroups,
    /** The talk is over and read, and no food was in it. */
    noFoods: phase === "stopped" && queue.noFoods,
    start,
    stop,
    discard,
    saved: queue.saved,
    languageChosen: queue.languageChosen,
    /** Hears or reads a phrase that could not be once more. */
    tryAgain: (group: string) => {
      const phrase = queue.latest().find((one) => one.group === group);

      if (!phrase?.clip) return queue.tryAgain(group);
      hearPhrase(phrase);
      setNext("tell");
    },
  };
}
