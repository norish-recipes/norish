import { SPOKEN_CLIP_MAX_SECONDS } from "@norish/shared/contracts/uploads";

/** A silence this long ends a phrase. */
const PAUSE_MS = 700;
/** A clip this long is cut at the first short breath instead. */
const LONG_MS = 15_000;
const BREATH_MS = 150;
/** Cut wherever it is, well before the server's limit. */
const MAX_MS = (SPOKEN_CLIP_MAX_SECONDS - 5) * 1000;
/** A clip with nothing said is started over, so the next word has room. */
const SILENT_MS = 5_000;
/** Loud measurements that make a clip worth hearing: one alone is a click. */
const SPOKEN = 2;

/** The room's own noise is the quietest of the last seconds; three times that is still quiet. */
const ROOM_MS = 3_000;
const NOISE_FACTOR = 3;
const MIN_QUIET = 0.006;
const MAX_QUIET = 0.03;

/** Decides from the loudness (RMS, 0 to 1) where a talk is cut into clips of a phrase each. */
export function phraseCutter(start: number) {
  let room: Array<{ at: number; level: number }> = [];
  let began = start;
  let loudAt = start;
  let loud = 0;

  return {
    /** Something was said since the last cut. */
    spoken: () => loud >= SPOKEN,
    /** What a loudness means: `clip` ends one with a phrase, `drop` one with nothing said. */
    next(level: number, now: number): "clip" | "drop" | null {
      room = [...room.filter(({ at }) => now - at < ROOM_MS), { at: now, level }];
      const noise = Math.min(...room.map((one) => one.level)) * NOISE_FACTOR;

      if (level > Math.min(Math.max(noise, MIN_QUIET), MAX_QUIET)) {
        loudAt = now;
        loud += 1;
      }
      const quiet = now - loudAt;
      const age = now - began;
      const cut =
        loud >= SPOKEN
          ? (quiet >= PAUSE_MS || (age >= LONG_MS && quiet >= BREATH_MS) || age >= MAX_MS) && "clip"
          : age >= SILENT_MS && quiet >= BREATH_MS && "drop";

      if (!cut) return null;
      began = now;
      loud = 0;

      return cut;
    },
  };
}
