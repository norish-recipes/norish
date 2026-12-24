import { describe, expect, it } from "vitest";

import { unreadWords, wordsNow } from "../utils/spoken-phrases";

/** A reading's words, those that became a food in brackets. */
const read = (words: string) =>
  words
    .split(" ")
    .filter(Boolean)
    .map((word) => ({ word: word.replace(/[[\]]/g, ""), used: word.startsWith("[") }));

describe("a phrase's words against its newest reading", () => {
  it.each([
    ["nothing read yet", "Milk and eggs", "", "Milk and eggs", "Milk and eggs"],
    ["all of it read", "Milk and eggs", "[Milk] and [eggs]", "[Milk] and [eggs]", ""],
    ["grown since", "Milk and eggs", "[Milk]", "[Milk] and eggs", "and eggs"],
    ["only case and punctuation changed", "milk, eggs", "[Milk]", "[milk,] eggs", "eggs"],
    ["a word rewritten", "Silk and eggs", "[Milk] and", "Silk and eggs", "Silk and eggs"],
    ["shorter than what was read", "Milk", "[Milk] and [eggs]", "[Milk]", ""],
  ])("%s", (_, text, reading, marked, unread) => {
    const phrase = { text, read: read(reading) };

    expect(
      wordsNow(phrase)
        .map(({ word, used }) => (used ? `[${word}]` : word))
        .join(" ")
    ).toBe(marked);
    expect(unreadWords(phrase)).toBe(unread);
  });
});
