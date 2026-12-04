import { describe, expect, it } from "vitest";

import { lineMeaning, namesNoFood } from "@norish/shared/lib/ingredient-text";

/** The text a line's foods are read from. */
const meaning = (text: string, amount: number | string | null) => lineMeaning({ text, amount });

describe("ingredient text", () => {
  it("names no food in a heading, punctuation alone or an old import's object", () => {
    expect(namesNoFood("# For the sauce")).toBe(true);
    expect(namesNoFood(")")).toBe(true);
    expect(namesNoFood("[object Object]")).toBe(true);
    expect(namesNoFood("null [object Object]")).toBe(true);
    expect(namesNoFood("onions")).toBe(false);
  });

  it("names no food in an amount alone: a number, a weight or a volume", () => {
    expect(namesNoFood("el")).toBe(true);
    expect(namesNoFood("EL")).toBe(true);
    expect(namesNoFood("1 el")).toBe(true);
    expect(namesNoFood("tl.")).toBe(true);
    expect(namesNoFood("200 g")).toBe(true);
    expect(namesNoFood("200g")).toBe(true);
    expect(namesNoFood("½ cup")).toBe(true);
    expect(namesNoFood("2")).toBe(true);
  });

  it("names a food beside an amount, and in a unit that is no weight or volume", () => {
    expect(namesNoFood("el suiker")).toBe(false);
    expect(namesNoFood("2 eieren")).toBe(false);
    expect(namesNoFood("gram flour")).toBe(false);
    expect(namesNoFood("7up")).toBe(false);
    // Liquorice, and "drop" is a unit too, of no weight or volume.
    expect(namesNoFood("drop")).toBe(false);
  });

  it("reads a line's foods from its name as written, nothing from one naming none", () => {
    // What the readers before 0.28 read past a unit in the name is frozen in older-release-lines.json.
    expect(meaning("EL Austernsauce", 1)).toBe("EL Austernsauce");
    expect(meaning("m.-große Knoblauchzehe(n)", 2)).toBe("m.-große Knoblauchzehe(n)");
    expect(meaning("glass noodles", null)).toBe("glass noodles");
    expect(meaning("# Für den Teig", null)).toBe("");
    expect(meaning("Voor de salade:", null)).toBe("");
    expect(meaning("Voor de salade:", 2)).toBe("Voor de salade:");
  });
});
