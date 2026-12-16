import "@/lib/i18n/relative-time-format";

import { describe, expect, it } from "vitest";

import { getBundledLocales } from "@norish/i18n/locales";

describe("relative time format polyfill", () => {
  it("has data for every bundled locale's language", () => {
    const languages = [...new Set(getBundledLocales().map(({ code }) => code.split("-")[0]))];

    // Node has its own RelativeTimeFormat; the polyfill's only knows the languages loaded for it.
    expect(Intl.RelativeTimeFormat).toHaveProperty("polyfilled", true);
    expect(Intl.RelativeTimeFormat.supportedLocalesOf(languages)).toEqual(languages);
  });

  it("names tomorrow the way the language does", () => {
    const say = (locale: string) =>
      new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(1, "day");

    expect([say("en"), say("nl"), say("de"), say("fr")]).toEqual([
      "tomorrow",
      "morgen",
      "morgen",
      "demain",
    ]);
  });
});
