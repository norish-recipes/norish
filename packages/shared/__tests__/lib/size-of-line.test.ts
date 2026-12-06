import { describe, expect, it } from "vitest";

import defaultWords from "@norish/config/ingredient-words.default.json" with { type: "json" };
import { sizeOfLine, spellingRules } from "@norish/shared/lib/spelling-keys";

const rules = spellingRules(null);
const sizes = Object.values(defaultWords).flatMap(
  (language) => (language as { sizes?: string[] }).sizes ?? []
);
const cased = (word: string) => [word, word.charAt(0).toUpperCase() + word.slice(1)];
const counted = (name: string | null, over = {}) => ({ amount: 2, unit: null, name, ...over });

describe("sizeOfLine", () => {
  it("has size words to read", () => {
    expect(sizes.length).toBeGreaterThan(100);
  });

  it.each(sizes.flatMap(cased))("reads %s at the front of a counted line", (word) => {
    expect(sizeOfLine(counted(`${word} eggs`), rules)).toEqual({ size: word, rest: "eggs" });
  });

  it.each(sizes)("reads %s alone as a name", (word) => {
    expect(sizeOfLine(counted(word), rules)).toEqual({ size: word, rest: "" });
  });

  it("is null without an amount, with a unit, for a heading or no rules", () => {
    expect(sizeOfLine(counted("large eggs", { amount: null }), rules)).toBeNull();
    expect(sizeOfLine(counted("large shrimp", { unit: "cup" }), rules)).toBeNull();
    expect(sizeOfLine(counted("# large eggs"), rules)).toBeNull();
    expect(sizeOfLine(counted("large eggs"), null)).toBeNull();
  });

  it("is null for a size word elsewhere, a longer word and an empty name", () => {
    expect(sizeOfLine(counted("eggs large"), rules)).toBeNull();
    expect(sizeOfLine(counted("largest eggs"), rules)).toBeNull();
    expect(sizeOfLine(counted("kleiner Apfel"), rules)).toBeNull();
    expect(sizeOfLine(counted(""), rules)).toBeNull();
  });

  it("matches only a first token that is a size word alone", () => {
    for (const name of [
      "large, eggs",
      "large-ish eggs",
      "large/medium eggs",
      "large.",
      "(large) eggs",
    ]) {
      expect(sizeOfLine(counted(name), rules)).toBeNull();
    }

    expect(sizeOfLine(counted("  large   eggs, free range "), rules)).toEqual({
      size: "large",
      rest: "eggs, free range",
    });
    expect(sizeOfLine(counted(null), rules)).toBeNull();
  });

  it("follows an administrator's words", () => {
    const own = spellingRules(null, { en: { sizes: ["jumbo"] } });

    expect(sizeOfLine(counted("jumbo eggs"), own)).toEqual({ size: "jumbo", rest: "eggs" });
    expect(sizeOfLine(counted("large eggs"), own)).toBeNull();
    expect(sizeOfLine(counted("jumbo eggs"), spellingRules(null, { en: {} }))).toBeNull();
  });
});
