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
      found: ["clip 3.1", "clip 6.1"],
      spoken: false,
    });
  });

  it("keeps the last words, said right up to a stop, as spoken", () => {
    expect(cuts([1, LOUD], [1, QUIET], [0.3, LOUD])).toEqual({ found: ["clip 1.7"], spoken: true });
  });

  it("takes a short breath once a clip is long", () => {
    expect(cuts([16, LOUD], [0.2, QUIET], [1, LOUD]).found).toEqual(["clip 16.15"]);
  });

  it("cuts talk without a breath before the server's limit", () => {
    expect(cuts([55, LOUD]).found).toEqual(["clip 25", "clip 50"]);
  });

  it("starts a silent clip over, also after a single click, and never hands it on", () => {
    expect(cuts([5, QUIET], [0.05, LOUD], [6, QUIET])).toEqual({
      found: ["drop 5", "drop 10"],
      spoken: false,
    });
  });

  it("hears soft speech in a quiet room, and no speech in a steady hum", () => {
    expect(cuts([1, 0.0005], [1, 0.01], [1, 0.0005]).found).toEqual(["clip 2.7"]);
    expect(cuts([1, QUIET], [4, 0.0055]).spoken).toBe(false);
  });
});
