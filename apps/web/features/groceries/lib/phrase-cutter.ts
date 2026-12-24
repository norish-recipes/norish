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
/** Loud measurements that make a clip worth hearing: one alone is a click. */
const MIN_LOUD_COUNT = 2;

/** Loud is this much above the room: soft talk is only half as loud again as a humming one. */
const LOUD_FACTOR = 1.4;
/** Below this nothing is loud: in a silent room the microphone's own hiss would be. */
const MIN_LOUD = 0.005;

/** Decides from the loudness (RMS, 0 to 1) where a talk is cut into clips of a phrase each. */
export function phraseCutter(start: number) {
  // The quietest since the microphone opened: talk never raises it, as it only goes down.
  let room = Infinity;
  let began = start;
  let clip: Array<{ at: number; level: number }> = [];

  // Told against the room as known by now, so talk before its first pause counts too.
  const loud = () => clip.filter(({ level }) => level > Math.max(room * LOUD_FACTOR, MIN_LOUD));
  const isSpoken = (loudCount: number) => loudCount >= MIN_LOUD_COUNT;

  return {
    /** Something was said since the last cut. */
    spoken: () => isSpoken(loud().length),
    /** What a loudness means: `clip` ends one with a phrase, `drop` one with nothing said. */
    next(level: number, now: number): "clip" | "drop" | null {
      room = Math.min(room, level);
      clip.push({ at: now, level });
      const heard = loud();
      const quiet = now - (heard.at(-1)?.at ?? began);
      const age = now - began;
      const cut = isSpoken(heard.length)
        ? (quiet >= PAUSE_MS || (age >= LONG_MS && quiet >= BREATH_MS) || age >= MAX_MS) && "clip"
        : age >= SILENT_MS && quiet >= BREATH_MS && "drop";

      if (!cut) return null;
      began = now;
      clip = [];

      return cut;
    },
  };
}
