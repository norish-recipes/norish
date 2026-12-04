import { describe, expect, it } from "vitest";

import { foldName, nameWords, wordSpans } from "@norish/shared/lib/fold-name";

describe("foldName", () => {
  it("folds case", () => {
    expect(foldName("Oude Kaas")).toBe("oude kaas");
  });

  it("folds diacritics", () => {
    expect(foldName("Crème fraîche")).toBe("creme fraiche");
    expect(foldName("Käse")).toBe("kase");
  });

  it("folds punctuation and collapses whitespace", () => {
    expect(foldName("  oude   kaas!  ")).toBe("oude kaas");
    expect(foldName("half-volle melk (1L)")).toBe("half volle melk 1l");
  });

  it("keeps letters of every script", () => {
    expect(foldName("Сыр")).toBe("сыр");
    expect(foldName("치즈")).toBe("치즈");
  });

  it("folds nothing out of nothing", () => {
    expect(foldName(null)).toBe("");
    expect(foldName("   ")).toBe("");
  });
});

describe("nameWords", () => {
  it("counts the words the auto-link rule looks for", () => {
    expect(nameWords("Oude  Kaas!")).toEqual(["oude", "kaas"]);
    expect(nameWords("")).toEqual([]);
  });
});

describe("wordSpans", () => {
  it("gives each word with where it starts", () => {
    expect(wordSpans("L'huile  d'olive")).toEqual([
      { start: 0, word: "L" },
      { start: 2, word: "huile" },
      { start: 9, word: "d" },
      { start: 11, word: "olive" },
    ]);
  });
});
