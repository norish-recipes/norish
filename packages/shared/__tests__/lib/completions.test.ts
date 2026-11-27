import { describe, expect, it } from "vitest";

import { completionsFor } from "@norish/shared/lib/completions";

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

  it("never takes a slip in the first letter", () => {
    expect(texts("rwaps", ["Wraps"])).toEqual([]);
  });

  it("fills the typed characters' casing, then the candidate from the matched word", () => {
    const [first] = completionsFor("TiK", ["Chicken tikka masala"]).offered;

    expect(first).toEqual({ text: "Chicken tikka masala", fill: "TiKka masala" });
    expect(completionsFor("tikka M", ["Chicken tikka masala"]).offered[0]!.fill).toBe(
      "tikka Masala"
    );
    expect(completionsFor("masala", ["Chicken tikka masala"]).offered[0]!.fill).toBe("masala");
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

  it("ignores a trailing space but fills without it doubled", () => {
    const [first] = completionsFor("tikka ", ["Tikka masala"]).offered;

    expect(first!.fill).toBe("tikka masala");
  });

  it("ignores diacritics and punctuation", () => {
    expect(texts("creme", ["Crème fraîche"])).toEqual(["Crème fraîche"]);
    expect(completionsFor("cre", ["Crème fraîche"]).offered[0]!.fill).toBe("creme fraîche");
    expect(texts("fraiche", ["Crème fraîche"])).toEqual(["Crème fraîche"]);
    expect(texts("huile", ["L'huile d'olive"])).toEqual(["L'huile d'olive"]);
  });
});
