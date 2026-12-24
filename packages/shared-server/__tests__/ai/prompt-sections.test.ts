import { describe, expect, it } from "vitest";

import { SpokenLocaleSchema } from "@norish/shared/contracts/zod";

import { languageSection } from "../../src/ai/prompts/sections";

describe("languageSection", () => {
  it.each([
    ["pt-BR", "Brazilian Portuguese"],
    // Tags a spoken phrase may come with that name no language as they are.
    ["en-a", "English"],
    ["nl-u-nu-latn", "Dutch"],
  ])("names %s %s", (tag, name) => {
    expect(SpokenLocaleSchema.safeParse(tag).success).toBe(true);
    expect(languageSection(tag)).toBe(`LANGUAGE: ${name}`);
  });
});
