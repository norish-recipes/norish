import { SPOKEN_CLIP_MAX_SECONDS } from "@norish/shared/contracts/uploads";

/** A silence this long ends a phrase. */
const PAUSE_MS = 700;
/** A clip this long is cut at the first short breath instead. */
const LONG_MS = 15_000;
const BREATH_MS = 150;
/** Room for the wait until the next recorder runs, and for the container's own rounding. */
const MARGIN_SECONDS = 5;
// shortcut: talk without one breath for this long can be cut inside a word, overlap the clips if so.
const MAX_MS = (SPOKEN_CLIP_MAX_SECONDS - MARGIN_SECONDS) * 1000;
/** A clip with nothing said is started over, so the next word has room. */
const SILENT_MS = 5_000;

/** The room is the quietest tenth of this long, or of the whole clip: talk dips to the room
 * between syllables, and a room that got louder is only known as such for this long. */
const ROOM_MS = 10_000;
const TENTH = 0.1;
/** Loud is this much above the room: soft talk is half as loud again as a humming one, and a room
 * that wobbles by 2 dB still has its pauses under it. */
const LOUD_FACTOR = 1.5;
/** Below this nothing is loud: in a silent room the microphone's own hiss would be. */
const MIN_LOUD = 0.005;
/** Loud measurements, and a tenth of the clip, that tell soft talk from a room's own wobble. */
const TALK_COUNT = 10;
/** At a stop nothing follows to tell by, so the end of a word is enough. */
const LAST_COUNT = 2;
/** A word too short for that is this much above the room, and more than a single click. */
const WORD_FACTOR = 1.8;
const WORD_COUNT = 2;

/** Decides from the loudness (RMS, 0 to 1) where a talk is cut into clips of a phrase each. */
export function phraseCutter(start: number) {
  let began = start;
  /** `steady` is the middle one of three levels, which neither a click nor a short dip moves. */
  let heard: Array<{ at: number; level: number; steady: number }> = [];

  const loudFrom = (factor: number) => {
    const levels = heard.map(({ level }) => level).sort((a, b) => a - b);

    return Math.max((levels[Math.floor(levels.length * TENTH)] ?? 0) * factor, MIN_LOUD);
  };
  const isSpoken = (count: number) => {
    const clip = heard.filter(({ at }) => at > began);
    const loud = loudFrom(LOUD_FACTOR);
    const word = loudFrom(WORD_FACTOR);

    return (
      clip.filter(({ level }) => level >= loud).length >= Math.max(count, clip.length * TENTH) ||
      clip.filter(({ steady }) => steady >= word).length >= WORD_COUNT
    );
  };

  return {
    /** A new clip holds what is said from here on. */
    begin: (now: number) => {
      began = now;
    },
    /** Something was said since the last cut. */
    spoken: () => isSpoken(LAST_COUNT),
    /** What a loudness means: `clip` ends one with a phrase, `drop` one with nothing said. */
    next(level: number, now: number): "clip" | "drop" | null {
      const [, steady = level] = [level, ...heard.slice(-2).map((one) => one.level)].sort(
        (a, b) => a - b
      );

      heard = heard.filter(({ at }) => at > Math.min(began, now - ROOM_MS));
      heard.push({ at: now, level, steady });
      const loud = loudFrom(LOUD_FACTOR);
      const last = heard.filter((one) => one.steady >= loud).at(-1);
      const quiet = now - Math.max(last?.at ?? began, began);
      const age = now - began;
      const cut = isSpoken(TALK_COUNT)
        ? (quiet >= PAUSE_MS || (age >= LONG_MS && quiet >= BREATH_MS) || age >= MAX_MS) && "clip"
        : age >= SILENT_MS && quiet >= BREATH_MS && "drop";

      if (!cut) return null;
      began = now;

      return cut;
    },
  };
}
