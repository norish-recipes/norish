import { describe, expect, it } from "vitest";

import { spokenChoice, spokenLanguages } from "../../src/lib/spoken-languages";

describe("the languages spoken", () => {
  it("lists each of Norish's languages once, by its own name", () => {
    const languages = spokenLanguages();

    expect(languages).toHaveLength(19);
    expect(languages).toContainEqual({ code: "de", name: "Deutsch" });
    expect(languages).toContainEqual({ code: "pt", name: "Português" });
    expect(spokenLanguages(new Set(["nb", "en"])).map(({ code }) => code)).toEqual(["en", "no"]);
  });

  it.each([
    ["the last choice", "nl", "en", { language: "nl", locale: "nl" }],
    ["the app's, with its region", null, "pt-BR", { language: "pt", locale: "pt-BR" }],
    [
      "the app's for one no longer listed",
      "xx",
      "de-formal",
      { language: "de", locale: "de-formal" },
    ],
    ["the first for an app language not listed", null, "xx", { language: "en", locale: "en" }],
  ])("speaks %s", (_, chosen, app, spoken) => {
    expect(spokenChoice(spokenLanguages(), chosen, app)).toEqual(spoken);
  });
});
