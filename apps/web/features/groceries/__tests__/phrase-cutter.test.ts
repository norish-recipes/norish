import { phraseCutter } from "@/features/groceries/lib/phrase-cutter";
import { describe, expect, it } from "vitest";

const TICK_MS = 50;

/** Plays stretches of one loudness each, and says when it cut and what was in the clip. */
function cuts(...talk: Array<[seconds: number, level: number]>) {
  const cutter = phraseCutter(0);
  const found: string[] = [];
  let now = 0;

  for (const [seconds, level] of talk)
    for (let left = seconds * 1000; left > 0; left -= TICK_MS) {
      now += TICK_MS;
      const cut = cutter.next(level, now);

      if (cut) found.push(`${cut} ${now / 1000}`);
    }

  return { found, spoken: cutter.spoken() };
}

const LOUD = 0.1;
const QUIET = 0.001;

describe("phraseCutter", () => {
  it("cuts at each pause, not at the gaps between words", () => {
    expect(cuts([1, LOUD], [0.4, QUIET], [1, LOUD], [2, QUIET], [1, LOUD], [1, QUIET])).toEqual({
      found: ["clip 3.15", "clip 6.15"],
      spoken: false,
    });
  });

  it("keeps the last words, said right up to a stop, as spoken", () => {
    expect(cuts([1, LOUD], [1, QUIET], [0.3, LOUD])).toEqual({
      found: ["clip 1.75"],
      spoken: true,
    });
  });

  it("starts a silent clip over, also after a single click, and never hands it on", () => {
    expect(cuts([5, QUIET], [0.05, LOUD], [6, QUIET])).toEqual({
      found: ["drop 5", "drop 10"],
      spoken: false,
    });
    expect(cuts([30, 0.01]).found).not.toContainEqual(expect.stringContaining("clip"));
  });

  it("hands on a single short word", () => {
    expect(cuts([1, QUIET], [0.1, LOUD], [1, QUIET]).found).toEqual(["clip 1.85"]);
  });

  it("finds the pauses in a loud room", () => {
    expect(cuts([1, 0.035], [2, LOUD], [1, 0.035], [2, LOUD], [1, 0.035]).found).toEqual([
      "clip 3.75",
      "clip 6.75",
    ]);
  });

  it("hands on what was said before the room was ever heard", () => {
    expect(cuts([4, LOUD], [1, 0.035]).found).toEqual(["clip 4.75"]);
  });
});

/** Pseudo-random numbers from 0 to 1, the same for a seed each time. */
function randoms(seed: number) {
  let state = seed;

  return () => {
    state = (state * 48_271) % 2_147_483_647;

    return state / 2_147_483_647;
  };
}

interface Stretch {
  seconds: number;
  room: number;
  /** Talk over the room: syllables this loud, with short dips to the room between them. */
  voice?: number;
  /** The standard deviation of every level, in dB. */
  wobble?: number;
}

/** Plays talk and rooms that wobble as measured ones do, up to a stop. */
function listen(seed: number, stretches: Stretch[]) {
  const random = randoms(seed);
  const cutter = phraseCutter(0);
  const clips: number[] = [];
  let now = 0;
  let began = 0;
  let talk = 0;
  let lost = 0;
  let silent = 0;
  const end = (sent: boolean) => {
    if (!sent) lost += talk;
    else if (talk === 0) silent++;
    if (sent) clips.push((now - began) / 1000);
    began = now;
    talk = 0;
  };

  for (const { seconds, room, voice, wobble = 1 } of stretches) {
    let syllable = false;
    let left = 0;

    for (let ticks = (seconds * 1000) / TICK_MS; ticks > 0; ticks--) {
      if (left-- <= 0) {
        syllable = !syllable;
        // Syllables of 100 to 300 ms, dips of 50 to 100.
        left = syllable ? 1 + Math.round(random() * 4) : Math.round(random());
      }
      const normal = Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random());

      now += TICK_MS;
      if (voice) talk += TICK_MS;
      const level = voice && syllable ? voice : room;
      const cut = cutter.next(level * 10 ** ((wobble * normal) / 20), now);

      if (cut) end(cut === "clip");
    }
  }
  if (cutter.spoken()) end(true);
  else end(false);

  return { clips, lost, silent, median: clips.sort((a, b) => a - b)[clips.length >> 1] };
}

const talks = (count: number, pause: Stretch, talk: Stretch) =>
  Array.from({ length: count }, () => [pause, talk]).flat();

describe.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])("phraseCutter in a wobbling room (%i)", (seed) => {
  it.each([
    [0.01, 0.015],
    [0.004, 0.006],
  ])("hands on all of a voice without a pause in a room at %d", (room, voice) => {
    const { lost, clips } = listen(seed, [
      { seconds: 1, room },
      { seconds: 30, room, voice },
    ]);

    // A stop within three measurements of a cut leaves too little to tell by.
    expect(lost).toBeLessThanOrEqual(3 * TICK_MS);
    expect(Math.max(...clips)).toBeLessThanOrEqual(25);
  });

  it("finds the pauses in an uneven room", () => {
    const pause = { seconds: 1.5, room: 0.008, wobble: 2 };
    const { median, lost } = listen(
      seed,
      talks(12, pause, { ...pause, seconds: 2.5, voice: 0.03 })
    );

    expect(median).toBeLessThan(6);
    expect(lost).toBe(0);
  });

  it("sends nothing of a silent minute", () => {
    expect(listen(seed, [{ seconds: 60, room: 0.005 }]).clips).toEqual([]);
  });

  it("sends at most one silent clip of a room that got louder", () => {
    const { silent } = listen(seed, [
      { seconds: 20, room: 0.004 },
      { seconds: 120, room: 0.0065 },
    ]);

    expect(silent).toBeLessThanOrEqual(1);
  });

  it("finds the pauses in a loud room", () => {
    const pause = { seconds: 1.5, room: 0.035 };
    const { median, lost } = listen(seed, talks(8, pause, { ...pause, seconds: 2.5, voice: 0.1 }));

    expect(median).toBeLessThan(6);
    expect(lost).toBe(0);
  });

  it("hands on a single short word, and talk from before the first measurement", () => {
    const room = 0.01;
    const word = listen(seed, [
      { seconds: 3, room },
      { seconds: 0.15, room: 0.05, voice: 0.05 },
      { seconds: 2, room },
    ]);

    expect(word.lost).toBe(0);
    const early = listen(seed, [
      { seconds: 3, room, voice: 0.05 },
      { seconds: 2, room },
    ]);

    expect(early.lost).toBe(0);
  });

  it("loses no talk where the room falls quiet after the microphone opened", () => {
    const { lost } = listen(seed, [
      { seconds: 3, room: 0.02 },
      { seconds: 4, room: 0.02, voice: 0.06 },
      { seconds: 20, room: 0.005, voice: 0.03 },
      { seconds: 2, room: 0.005 },
      { seconds: 3, room: 0.005, voice: 0.015 },
    ]);

    expect(lost).toBe(0);
  });

  it("takes a short breath once a clip is long", () => {
    const talk = { seconds: 15, room: 0.001, voice: 0.1 };
    const { clips } = listen(seed, [
      { seconds: 1, room: 0.001 },
      talk,
      { seconds: 0.3, room: 0.001 },
      { ...talk, seconds: 1 },
    ]);

    expect(clips).toHaveLength(2);
    expect(clips[1]).toBeGreaterThan(16);
    expect(clips[1]).toBeLessThan(16.3);
  });

  it("cuts talk without a breath before the server's limit", () => {
    const { clips, lost } = listen(seed, [{ seconds: 54, room: 0.001, voice: 0.1 }]);

    expect(clips).toEqual([4, 25, 25]);
    expect(lost).toBe(0);
  });
});
