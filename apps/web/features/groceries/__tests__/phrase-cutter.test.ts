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
    expect(cuts([1, QUIET], [15, LOUD], [0.2, QUIET], [1, LOUD]).found).toEqual(["clip 16.15"]);
  });

  it("cuts talk without a breath before the server's limit", () => {
    expect(cuts([1, QUIET], [54, LOUD]).found).toEqual(["clip 25", "clip 50"]);
  });

  it("starts a silent clip over, also after a single click, and never hands it on", () => {
    expect(cuts([5, QUIET], [0.05, LOUD], [6, QUIET])).toEqual({
      found: ["drop 5", "drop 10"],
      spoken: false,
    });
    expect(cuts([30, 0.01]).found).not.toContainEqual(expect.stringContaining("clip"));
  });

  it("hands on a single short word", () => {
    expect(cuts([1, QUIET], [0.1, LOUD], [1, QUIET]).found).toEqual(["clip 1.8"]);
  });

  it.each([
    ["a soft voice in a room with a hum", 0.01, 0.015],
    ["a softer one in a still room", 0.004, 0.006],
  ])("hands on all of %s, also without a pause", (_, room, voice) => {
    const { found, spoken } = cuts([1, room], [34, voice]);

    expect(found).toEqual(["clip 25"]);
    expect(spoken).toBe(true);
    expect(cuts([1, room], [2, voice], [1, room], [1, voice], [1, room]).found).toEqual([
      "clip 3.7",
      "clip 5.7",
    ]);
  });

  it("finds the pauses in a loud room", () => {
    expect(cuts([1, 0.035], [2, LOUD], [1, 0.035], [2, LOUD], [1, 0.035]).found).toEqual([
      "clip 3.7",
      "clip 6.7",
    ]);
  });

  it("hands on what was said before the room was ever heard", () => {
    expect(cuts([4, LOUD], [1, 0.035]).found).toEqual(["clip 4.7"]);
  });
});
