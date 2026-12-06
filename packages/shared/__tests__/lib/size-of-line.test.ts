import { describe, expect, it } from "vitest";

import defaultWords from "@norish/config/ingredient-words.default.json" with { type: "json" };
import { foodKey, sizeOfLine, spellingRules } from "@norish/shared/lib/spelling-keys";

const rules = spellingRules(null);
const sizes = Object.values(defaultWords).flatMap(
  (language) => (language as { sizes?: string[] }).sizes ?? []
);
const cased = (word: string) => [word, word.charAt(0).toUpperCase() + word.slice(1)];

/** The name as a screen shows it: the size, a space only where the rule says, then the rest. */
const shown = (name: string) => {
  const found = sizeOfLine(name, rules);

  return found && `${found.size}${found.joined || !found.rest ? "" : " "}${found.rest}`;
};

describe("sizeOfLine", () => {
  it("has size words to read", () => {
    expect(sizes.length).toBeGreaterThan(100);
  });

  it.each(["grosse", "mittelgross", "mittelgrosse", "GROSSE", "Mittelgrosse"])(
    "reads the German ss spelling %s",
    (word) => {
      expect(sizeOfLine(`${word} Eier`, rules)).toEqual({
        size: word,
        rest: "Eier",
        joined: false,
      });
    }
  );

  it.each(sizes.flatMap(cased))("reads %s at the front of a name", (word) => {
    expect(sizeOfLine(`${word} eggs`, rules)).toEqual({ size: word, rest: "eggs", joined: false });
  });

  it.each(sizes)("reads %s alone as a name", (word) => {
    expect(sizeOfLine(word, rules)).toEqual({ size: word, rest: "", joined: false });
  });

  it("leaves the English word gross alone, so food matching keeps it", () => {
    expect(sizeOfLine("gross eggs", rules)).toBeNull();
    expect(foodKey("gross eggs", rules)).toContain("gross");
  });

  it("reads a name whatever the line's amount or unit, since only the name is read", () => {
    // "1 cup large shrimp" is amount 1, unit cup, name "large shrimp"; "large eggs" has no amount.
    expect(sizeOfLine("large shrimp", rules)).toEqual({
      size: "large",
      rest: "shrimp",
      joined: false,
    });
    expect(sizeOfLine("large eggs", rules)?.size).toBe("large");
  });

  it.each([
    ["large, eggs", ", eggs"],
    ["large. eggs", ". eggs"],
    ["large; eggs", "; eggs"],
    ["large: eggs", ": eggs"],
    ["large) eggs", ") eggs"],
    ["large.", "."],
    ["large,eggs", ",eggs"],
  ])("joins the punctuation after a size: %s", (name, rest) => {
    expect(sizeOfLine(name, rules)).toEqual({ size: "large", rest, joined: true });
    expect(shown(name)).toBe(name);
  });

  it.each(["large eggs", "large  eggs", "  large eggs ", "large", "große Eier", "large . eggs"])(
    "reassembles %s as it was written, with single spaces",
    (name) => {
      expect(shown(name)).toBe(name.trim().replace(/\s+/g, " "));
    }
  );

  it.each([
    "large-ish eggs",
    "large/medium eggs",
    "large's eggs",
    "large’s eggs",
    "largest eggs",
    "large2 eggs",
    "kleiner Apfel",
    "large(ish) eggs",
    "largeé eggs",
  ])("is null when the word goes on: %s", (name) => {
    expect(sizeOfLine(name, rules)).toBeNull();
  });

  it("is null for a heading, a size elsewhere, an empty or null name or no rules", () => {
    expect(sizeOfLine("# large eggs", rules)).toBeNull();
    expect(sizeOfLine("eggs large", rules)).toBeNull();
    expect(sizeOfLine("", rules)).toBeNull();
    expect(sizeOfLine("   ", rules)).toBeNull();
    expect(sizeOfLine(null, rules)).toBeNull();
    expect(sizeOfLine("large eggs", null)).toBeNull();
  });

  it("follows an administrator's words", () => {
    const own = spellingRules(null, { en: { sizes: ["jumbo"] } });

    expect(sizeOfLine("jumbo eggs", own)).toEqual({ size: "jumbo", rest: "eggs", joined: false });
    expect(sizeOfLine("large eggs", own)).toBeNull();
    expect(sizeOfLine("jumbo eggs", spellingRules(null, { en: {} }))).toBeNull();
  });
});
