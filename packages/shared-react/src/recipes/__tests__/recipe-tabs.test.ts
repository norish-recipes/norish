import { describe, expect, it } from "vitest";

import { recipeTabs } from "../recipe-tabs";
import { recipeSectionContent } from "../use-page-section-content";

type Options = Parameters<typeof recipeTabs>[1];

const info = (hidden: string[] = [], options?: Options) =>
  Object.fromEntries(
    recipeTabs(hidden, options)
      .filter((tab) => tab.key === "info")
      .flatMap((tab) => tab.sections.map(({ name, fields }) => [name, fields]))
  );

const FULL = {
  notes: ["notes", "rating"],
  nutrition: ["nutrition"],
  classification: ["categories", "cuisines", "tags"],
  origin: ["country", "region", "provenanceNote"],
  credits: ["author", "cookbooks", "source"],
};

const empty = {
  recipeIngredients: [],
  steps: [],
  notes: null,
  categories: [],
  tags: [],
  url: null,
};

describe("recipeTabs", () => {
  it("holds the ingredients, the steps and Info's five groups", () => {
    expect(recipeTabs([]).map((tab) => tab.key)).toEqual(["ingredients", "steps", "info"]);
    expect(Object.keys(info())).toEqual(Object.keys(FULL));
    expect(info()).toEqual(FULL);
  });

  it.each([
    ["notes", { ...FULL, notes: ["rating"] }],
    ["rating", { ...FULL, notes: ["notes"] }],
    ["nutrition", { ...FULL, nutrition: undefined }],
    ["provenance", { ...FULL, classification: ["categories", "tags"], origin: undefined }],
    ["cookbooks", { ...FULL, credits: ["author", "source"] }],
    ["favorites", FULL],
    ["ingredients", FULL],
  ])("hides only its own part for the Hidden Item %s", (item, expected) => {
    expect(info([item])).toEqual(JSON.parse(JSON.stringify(expected)));
  });

  it("gives a Share Link no rating, cookbooks, provenance or author", () => {
    expect(info([], { shared: true })).toEqual({
      notes: ["notes"],
      nutrition: ["nutrition"],
      classification: ["categories", "tags"],
      credits: ["source"],
    });
  });

  it("draws only what a sparse recipe has", () => {
    const content = recipeSectionContent({
      ...empty,
      originRegion: "Lazio",
      url: "https://x.test",
    });

    expect(info([], { content })).toEqual({ origin: ["region"], credits: ["source"] });
  });

  it("has an Info tab for a recipe with only tags", () => {
    const content = recipeSectionContent({ ...empty, tags: [{ name: "Quick" }] });

    expect(recipeTabs([], { content })).toEqual([
      { key: "info", sections: [{ name: "classification", fields: ["tags"] }] },
    ]);
  });

  it("doesn't repeat a category among the tags", () => {
    const content = recipeSectionContent({
      ...empty,
      categories: ["Dinner"],
      tags: [{ name: "dinner" }],
    });

    expect(info([], { content })).toEqual({ classification: ["categories"] });
  });

  it("draws nothing for an empty recipe", () => {
    expect(recipeTabs([], { content: recipeSectionContent(empty) })).toEqual([]);
  });
});
