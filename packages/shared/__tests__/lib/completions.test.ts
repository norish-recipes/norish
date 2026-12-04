import { describe, expect, it } from "vitest";

import { completionsFor, rankCompletions } from "@norish/shared/lib/completions";

const texts = (typed: string, candidates: string[]) =>
  completionsFor(typed, candidates).offered.map((completion) => completion.text);

describe("completionsFor", () => {
  it.each([
    ["tikka m", "Chicken tikka masala"],
    ["masala", "Chicken tikka masala"],
    ["chikcen", "Chicken soup"],
    ["ikka", "Chicken tikka masala"],
  ])("%s finds %s", (typed, candidate) => {
    expect(texts(typed, ["Pasta", candidate])).toEqual([candidate]);
  });

  it("puts a word start before an inside match: olive oil before broccoli", () => {
    expect(texts("oli", ["Broccoli", "Olive oil"])).toEqual(["Olive oil", "Broccoli"]);
  });

  it("orders tiers, keeps candidate order within one, and offers three", () => {
    expect(texts("chick", ["Rice chick", "Chickpeas", "Chicken", "Chicks", "Chick"])).toEqual([
      "Rice chick",
      "Chickpeas",
      "Chicken",
    ]);
    expect(texts("chicken", ["Spicy chicken", "Chickn", "Chiken", "Chickens"])).toEqual([
      "Spicy chicken",
      "Chickens",
      "Chickn",
    ]);
  });

  it("offers nothing under the letter minimums", () => {
    expect(texts("ik", ["Tikka"])).toEqual([]);
    expect(texts("chik", ["Chicken"])).toEqual([]);
    expect(texts("t", ["Tikka"])).toEqual(["Tikka"]);
  });

  it("counts letters and digits, not spaces or punctuation, against the minimums", () => {
    expect(texts("a m", ["Tikka masala"])).toEqual([]);
    expect(texts("a-m", ["Tikka masala"])).toEqual([]);
    expect(texts("c h i k", ["Chicken"])).toEqual([]);
    expect(texts("a ma", ["Tikka masala"])).toEqual(["Tikka masala"]);
  });

  it("never takes a slip in the first letter", () => {
    expect(texts("rwaps", ["Wraps"])).toEqual([]);
  });

  it("fills the typed characters' casing, then the candidate from the matched word", () => {
    const [first] = completionsFor("TiK", ["Chicken tikka masala"]).offered;

    expect(first).toEqual({ text: "Chicken tikka masala", fill: "TiKka masala" });
    expect(completionsFor("tikka M", ["Chicken tikka masala"]).offered[0]!.fill).toBe(
      "tikka Masala"
    );
  });

  it("fills the whole candidate where the matched word would add nothing, never as ghost text", () => {
    const masala = ["Chicken tikka masala", "Paneer masala", "Veg masala", "Masala dosa"];

    expect(completionsFor("masala", masala).offered.map((c) => c.fill)).toEqual([
      "Chicken tikka masala",
      "Paneer masala",
      "Veg masala",
    ]);
    expect(completionsFor("masala", masala).ghost).toBeNull();
    expect(completionsFor("oil", ["Olive oil"]).offered[0]!.fill).toBe("Olive oil");
    expect(completionsFor("oil", ["Olive oil"]).ghost).toBeNull();
  });

  it("offers Completions whose fills fold the same once, the first", () => {
    expect(texts("tik", ["Chicken tikka", "Tikka", "Tikka masala"])).toEqual([
      "Chicken tikka",
      "Tikka masala",
    ]);
  });

  it("fills a slip or inside match with the candidate from the matched word on", () => {
    expect(completionsFor("chikcen", ["Roast Chicken thigh"]).offered[0]!.fill).toBe(
      "Chicken thigh"
    );
    expect(completionsFor("ikka", ["Chicken Tikka masala"]).offered[0]!.fill).toBe("Tikka masala");
  });

  it("offers candidates with the same folded text once, the first", () => {
    expect(texts("tik", ["Tikka", "tikka!", "TIKKA", "Tikka masala"])).toEqual([
      "Tikka",
      "Tikka masala",
    ]);
  });

  it("ghosts the best word start, the shorter where one continues another", () => {
    const { offered, ghost } = completionsFor("tik", ["Tikka masala", "Tikka"]);

    expect(offered.map((c) => c.text)).toEqual(["Tikka masala", "Tikka"]);
    expect(ghost?.text).toBe("Tikka");
    expect(completionsFor("tik", ["Tikka", "Tikka masala"]).ghost?.text).toBe("Tikka");
    expect(completionsFor("tik", ["Tikki", "Tikka"]).ghost?.text).toBe("Tikki");
  });

  it("has no ghost text for a slip or inside match", () => {
    expect(completionsFor("ikka", ["Tikka"]).ghost).toBeNull();
    expect(completionsFor("chikcen", ["Chicken"]).ghost).toBeNull();
  });

  it("offers nothing for empty or blank text", () => {
    expect(completionsFor("", ["Tikka"])).toEqual({ offered: [], ghost: null });
    expect(completionsFor("  ", ["Tikka"])).toEqual({ offered: [], ghost: null });
  });

  it("leaves out a candidate equal to the typed text", () => {
    expect(texts("Tikka", ["tikka", "Tikka masala"])).toEqual(["Tikka masala"]);
  });

  it("treats a trailing space as a finished word and keeps the typed text in the fill", () => {
    expect(texts("tik ", ["Tikka"])).toEqual([]);
    expect(texts("tikka ", ["Tikka masala", "Tikkas"])).toEqual(["Tikka masala"]);
    expect(completionsFor("tikka ", ["Tikka masala"]).offered[0]!.fill).toBe("tikka masala");
    expect(completionsFor("tikka m ", ["Tikka masala"]).offered).toEqual([]);
    expect(completionsFor("tikka ", ["Tikka-masala"]).offered[0]).toEqual({
      text: "Tikka-masala",
      fill: "tikka masala",
    });
  });

  it("keeps double spaces as typed and takes a typed space for a hyphen", () => {
    expect(completionsFor("tikka  ", ["Tikka masala"]).offered[0]!.fill).toBe("tikka  masala");
    expect(completionsFor("tikka  m", ["Tikka masala"]).offered[0]!.fill).toBe("tikka  masala");
    expect(completionsFor("tikka m", ["Tikka-masala"]).offered[0]!.fill).toBe("tikka masala");
  });

  it("does not depend on how the keyboard encodes an accent", () => {
    for (const typed of ["caf\u00e9", "cafe\u0301"]) {
      const { offered, ghost } = completionsFor(typed, ["Caf\u00e9teria"]);

      expect(offered[0]!.fill).toBe(`${typed}teria`);
      expect(ghost?.fill).toBe(`${typed}teria`);
    }
  });

  it("keeps every candidate character after a trailing or inner separator", () => {
    expect(completionsFor("tikka ", ["Tikka (masala)"]).offered[0]!.fill).toBe("tikka (masala)");
    expect(completionsFor("tikka ", ["Tikka (masala)"]).ghost?.fill).toBe("tikka (masala)");
    expect(completionsFor("tikka ", ["Tikka-masala"]).offered[0]!.fill).toBe("tikka masala");
    expect(completionsFor("tikka m", ["Tikka-masala"]).offered[0]!.fill).toBe("tikka masala");
    expect(completionsFor("tikka m", ["Tikka (masala)"]).ghost).toBeNull();
    expect(completionsFor("tikka m", ["Tikka (masala)"]).offered[0]!.fill).toBe("Tikka (masala)");
  });

  it("matches Greek case-insensitively, final sigma included", () => {
    expect(
      completionsFor("\u03bf\u03c3", ["\u039f\u03a3\u03a4\u03a1\u0391\u039a\u039f"]).ghost?.fill
    ).toBe("\u03bf\u03c3\u03a4\u03a1\u0391\u039a\u039f");
  });

  it("counts code points against the letter minimums", () => {
    expect(texts("\u{20bb7}\u91ce", ["\u65b0\u{20bb7}\u91ce\u5bb6"])).toEqual([]);
    expect(texts("\u{20bb7}\u91ce\u5c4bx", ["\u{20bb7}\u91ce\u5c4b\u53f0"])).toEqual([]);
  });

  it("only ever ghosts the typed text plus a suffix", () => {
    const candidates = [
      "Tikka masala",
      "Tikka-masala",
      "Tikkas",
      "Crème fraîche",
      "Masala dosa",
      "Tikka (masala)",
      "Caf\u00e9teria",
      "\u039f\u03a3\u03a4\u03a1\u0391\u039a\u039f",
    ];

    for (const typed of [
      "tik",
      "TiK",
      "tikka ",
      "tikka  ",
      "tikka m",
      "cre",
      "crème ",
      "masala",
      "cafe\u0301",
      "\u03bf\u03c3",
    ]) {
      const { ghost } = completionsFor(typed, candidates);

      if (ghost) expect(ghost.fill.startsWith(typed)).toBe(true);
    }
  });

  it("ignores diacritics and punctuation", () => {
    expect(texts("creme", ["Crème fraîche"])).toEqual(["Crème fraîche"]);
    expect(completionsFor("cre", ["Crème fraîche"]).offered[0]!.fill).toBe("creme fraîche");
    expect(texts("fraiche", ["Crème fraîche"])).toEqual(["Crème fraîche"]);
    expect(texts("huile", ["L'huile d'olive"])).toEqual(["L'huile d'olive"]);
  });

  it("ranks every match with its position, uncapped and without merging same names", () => {
    const rows = ["Basil", "Pasta", "basil", "Basil oil", "Basilica", "Rice basil"];
    const ranked = rankCompletions("bas", rows);

    expect(ranked.map((r) => [r.text, r.position])).toEqual([
      ["Basil", 0],
      ["basil", 2],
      ["Basil oil", 3],
      ["Basilica", 4],
      ["Rice basil", 5],
    ]);
    expect(completionsFor("bas", rows).offered.map((c) => c.text)).toEqual([
      "Basil",
      "Basil oil",
      "Basilica",
    ]);
    expect(rankCompletions("", rows)).toEqual([]);
  });
});
