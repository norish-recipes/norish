import { describe, expect, it } from "vitest";

import { recipeTabs } from "../recipe-tabs";

const keys = (...args: Parameters<typeof recipeTabs>) => recipeTabs(...args).map((tab) => tab.key);
const sections = (...args: Parameters<typeof recipeTabs>) =>
  recipeTabs(...args).flatMap((tab) => tab.sections);

describe("recipeTabs", () => {
  it("holds the ingredients, the steps and the rest in Info's order", () => {
    expect(recipeTabs([])).toEqual([
      { key: "ingredients", sections: ["ingredients"] },
      { key: "steps", sections: ["steps"] },
      { key: "info", sections: ["notes", "nutrition", "provenance", "source", "cookbooks"] },
    ]);
  });

  it("leaves out Hidden Items, and never ingredients, steps or source", () => {
    expect(sections(["notes", "nutrition", "ingredients", "steps", "source"])).toEqual([
      "ingredients",
      "steps",
      "provenance",
      "source",
      "cookbooks",
    ]);
  });

  it("draws no tab with nothing to show", () => {
    expect(keys([], { content: { ingredients: true, source: true } })).toEqual([
      "ingredients",
      "info",
    ]);
    expect(keys([], { content: { steps: true } })).toEqual(["steps"]);
    expect(keys(["notes"], { content: { ingredients: true, notes: true } })).toEqual([
      "ingredients",
    ]);
  });

  it("gives a Share Link no cookbooks", () => {
    expect(sections([], { shared: true })).not.toContain("cookbooks");
  });
});
