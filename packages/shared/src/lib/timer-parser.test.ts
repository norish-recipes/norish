import { describe, expect, it } from "vitest";

import defaultTimerKeywords from "@norish/config/timer-keywords.default.json";

import { markTimers, parseTimerDurations } from "./timer-parser";

describe("parseTimerDurations", () => {
  describe("default keywords", () => {
    it.each([
      ["Låt jäsa i 1 timme", "1 timme", 3600],
      ["Tillaga i 2 timmar", "2 timmar", 7200],
      ["Vila i 1 tim", "1 tim", 3600],
      ["Sjud i 15 minuter", "15 minuter", 900],
      ["Rör i 30 sekunder", "30 sekunder", 30],
    ])("detects Swedish timers in %s", (text, originalText, durationSeconds) => {
      expect(parseTimerDurations(text, defaultTimerKeywords)).toEqual([
        expect.objectContaining({ originalText, durationSeconds }),
      ]);
    });

    it.each([
      ["Pečte 1 hodinu", 3600],
      ["Vařte 5 minut", 300],
      ["Míchejte 30 vteřin", 30],
      ["Hornear 1 hora", 3600],
      ["Cozinhe por 20 minutos", 1200],
      ["Mexa por 30 segundos", 30],
      ["Laat 45 seconden rusten", 45],
      ["Piecz 2 godziny", 7200],
      ["Gotuj 5 minuty", 300],
      ["Варите 2 часа", 7200],
      ["Тушите 15 минут", 900],
      ["Печете 10 минути", 600],
      ["Мешайте 30 секунды", 30],
    ])("detects the shipped languages' own words in %s", (text, durationSeconds) => {
      expect(parseTimerDurations(text, defaultTimerKeywords)[0]?.durationSeconds).toBe(
        durationSeconds
      );
    });

    it("detects simple minutes", () => {
      const matches = parseTimerDurations("Bake for 20 minutes");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(20 * 60);
      expect(matches[0].originalText).toBe("20 minutes");
    });

    it("detects simple hours", () => {
      const matches = parseTimerDurations("Cook for 2 hours");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(2 * 3600);
    });

    it("detects simple seconds", () => {
      const matches = parseTimerDurations("Wait for 30 seconds");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(30);
    });

    it("detects ranges like '5-10 minutes'", () => {
      const matches = parseTimerDurations("Simmer for 5-10 minutes");

      expect(matches).toHaveLength(1);
      // Strategy: Use maximum value from ranges for safer cooking times
      expect(matches[0].durationSeconds).toBe(10 * 60); // Uses upper bound
      expect(matches[0].originalText).toBe("5-10 minutes");
    });

    it("detects ranges like '5 to 10 minutes'", () => {
      const matches = parseTimerDurations("Rest for 5 to 10 minutes");

      expect(matches).toHaveLength(1);
      // Strategy: Use maximum value from ranges for safer cooking times
      expect(matches[0].durationSeconds).toBe(10 * 60); // Uses upper bound
      expect(matches[0].originalText).toBe("5 to 10 minutes");
    });

    it("detects multiple timers in one string", () => {
      const matches = parseTimerDurations("Bake for 20 minutes then let cool for 1 hour");

      expect(matches).toHaveLength(2);
      expect(matches[0].durationSeconds).toBe(20 * 60);
      expect(matches[1].durationSeconds).toBe(3600);
    });

    it("handles abbreviations", () => {
      const matches = parseTimerDurations("10 mins, 5 hrs");

      expect(matches).toHaveLength(2);
      expect(matches[0].durationSeconds).toBe(600);
      expect(matches[1].durationSeconds).toBe(5 * 3600);
    });

    it("detects Korean minute keyword from timer config", () => {
      const matches = parseTimerDurations("5분 끓이기", defaultTimerKeywords);

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(5 * 60);
      expect(matches[0].originalText).toBe("5분");
    });

    it("detects Korean hour keyword from timer config", () => {
      const matches = parseTimerDurations("1시간 숙성", defaultTimerKeywords);

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(3600);
      expect(matches[0].originalText).toBe("1시간");
    });

    it("detects Korean second keyword from timer config", () => {
      const matches = parseTimerDurations("30초 저어주세요", defaultTimerKeywords);

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(30);
      expect(matches[0].originalText).toBe("30초");
    });

    it("detects Ukrainian keywords in their declined and short forms", () => {
      expect(
        parseTimerDurations("Варіть 15 хвилин", defaultTimerKeywords)[0]?.durationSeconds
      ).toBe(15 * 60);
      expect(
        parseTimerDurations("Запікайте 1 годину", defaultTimerKeywords)[0]?.durationSeconds
      ).toBe(3600);
      expect(
        parseTimerDurations("Перемішуйте 30 сек", defaultTimerKeywords)[0]?.durationSeconds
      ).toBe(30);
      expect(parseTimerDurations("Тушкуйте 5 хв", defaultTimerKeywords)[0]?.durationSeconds).toBe(
        5 * 60
      );
    });

    it("detects Arabic keywords in their plural and short forms, and a range", () => {
      expect(
        parseTimerDurations("اطبخ لمدة 10 دقائق", defaultTimerKeywords)[0]?.durationSeconds
      ).toBe(10 * 60);
      expect(
        parseTimerDurations("اخبز 1 ساعة ثم أخرجها", defaultTimerKeywords)[0]?.durationSeconds
      ).toBe(3600);
      expect(
        parseTimerDurations("حرّك 30 ثانية ثم أطفئ النار", defaultTimerKeywords)[0]?.durationSeconds
      ).toBe(30);
      expect(parseTimerDurations("اسلق 5 د", defaultTimerKeywords)[0]?.durationSeconds).toBe(
        5 * 60
      );
      expect(
        parseTimerDurations("اخبز من 20 إلى 25 دقيقة", defaultTimerKeywords)[0]?.durationSeconds
      ).toBe(25 * 60);
    });

    it("detects Hebrew keywords in their plural and short forms, and a range", () => {
      const seconds = (text: string) =>
        parseTimerDurations(text, defaultTimerKeywords).map((match) => match.durationSeconds);

      expect(seconds("לאפות 25 דקות")).toEqual([25 * 60]);
      expect(seconds("לבשל 2 שעות.")).toEqual([2 * 3600]);
      expect(seconds("לבשל 1 שעה ו-15 דקות")).toEqual([3600, 15 * 60]);
      expect(seconds("להשרות 30 שניות")).toEqual([30]);
      expect(seconds("לאפות 20-25 דקות בתנור")).toEqual([25 * 60]);
      expect(seconds("לאפות כ-40 דק׳")).toEqual([40 * 60]);
    });
  });

  describe("custom keywords", () => {
    it("uses custom hour keywords", () => {
      const matches = parseTimerDurations("Kook voor 2 uur", {
        hours: ["uur", "uren"],
        minutes: ["minuut", "minuten"],
        seconds: ["seconde", "seconden"],
      });

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(2 * 3600);
    });

    it("uses custom minute keywords", () => {
      const matches = parseTimerDurations("Backen für 30 Minuten", {
        hours: ["stunde", "stunden"],
        minutes: ["minuten"],
        seconds: ["sekunde", "sekunden"],
      });

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(30 * 60);
    });

    it("uses custom second keywords", () => {
      const matches = parseTimerDurations("Attendre 45 secondes", {
        hours: ["heure", "heures"],
        minutes: ["minute", "minutes"],
        seconds: ["seconde", "secondes"],
      });

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(45);
    });

    describe("in Arabic", () => {
      const arabic = {
        hours: ["ساعة", "ساعات"],
        minutes: ["دقيقة", "دقائق"],
        seconds: ["ثانية", "ثوان"],
      };

      it("ends a keyword at Arabic punctuation as at Latin", () => {
        expect(parseTimerDurations("اخبز 1 ساعة، ثم أخرجها", arabic)[0]?.durationSeconds).toBe(
          3600
        );
        expect(parseTimerDurations("حرّك 30 ثانية؛ ثم أطفئ النار", arabic)[0]?.durationSeconds).toBe(
          30
        );
        expect(parseTimerDurations("هل تكفي 10 دقائق؟", arabic)[0]?.durationSeconds).toBe(600);
      });

      it("never reads a range across an Arabic comma", () => {
        const matches = parseTimerDurations("انقع 10 دقائق، 5 ساعات", arabic);

        expect(matches.map((match) => match.durationSeconds)).toEqual([10 * 60, 5 * 3600]);
      });

      it("reads the unit after a clock time", () => {
        const matches = parseTimerDurations("اخبز 1:30 ساعة", arabic);

        expect(matches[0]?.durationSeconds).toBe(90 * 60);
        expect(matches[0]?.originalText).toBe("1:30 ساعة");
      });
    });

    it("correctly maps keywords to multipliers", () => {
      const keywords = {
        hours: ["h", "hr"],
        minutes: ["m", "min"],
        seconds: ["s", "sec"],
      };

      const text = "Set timer for 2 h, 30 min, and 15 s";
      const matches = parseTimerDurations(text, keywords);

      expect(matches).toHaveLength(3);
      expect(matches[0].durationSeconds).toBe(2 * 3600); // 2 hours
      expect(matches[1].durationSeconds).toBe(30 * 60); // 30 minutes
      expect(matches[2].durationSeconds).toBe(15); // 15 seconds
    });

    it("handles mixed language keywords", () => {
      const matches = parseTimerDurations("Bake for 20 minuten then 1 uur", {
        hours: ["hour", "hours", "uur", "uren"],
        minutes: ["minute", "minutes", "minuten"],
        seconds: ["second", "seconds"],
      });

      expect(matches).toHaveLength(2);
      expect(matches[0].durationSeconds).toBe(20 * 60);
      expect(matches[1].durationSeconds).toBe(3600);
    });

    it("uses default multiplier for unrecognized keywords", () => {
      const matches = parseTimerDurations("Wait 10 xyz", {
        hours: ["h"],
        minutes: ["m"],
        seconds: ["s"],
      });

      // Should default to minutes (60 seconds) for unrecognized unit
      expect(matches).toHaveLength(0); // xyz is not in any category, so no match
    });
  });

  describe("colon time formats", () => {
    it("detects HH:MM with hour keyword as hours:minutes", () => {
      const matches = parseTimerDurations("Bake for 1:30 hours");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(1 * 3600 + 30 * 60); // 90 min
      expect(matches[0].originalText).toMatch(/1:30 hours/i);
    });

    it("detects M:SS with minute keyword as minutes:seconds", () => {
      const matches = parseTimerDurations("Simmer for 1:30 minutes");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(1 * 60 + 30); // 90 sec
      expect(matches[0].originalText).toMatch(/1:30 minutes/i);
    });

    it("detects HH:MM without unit as hours:minutes (default)", () => {
      const matches = parseTimerDurations("Bake for 1:30");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(1 * 3600 + 30 * 60); // 90 min
    });

    it("detects large HH:MM without unit as hours:minutes", () => {
      const matches = parseTimerDurations("Roast for 10:30");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(10 * 3600 + 30 * 60); // 630 min
    });

    it("detects HH:MM:SS format as hours:minutes:seconds", () => {
      const matches = parseTimerDurations("Cook for 2:45:30");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(2 * 3600 + 45 * 60 + 30); // 9930 sec
    });

    it("uses minute keywords from config", () => {
      const matches = parseTimerDurations("Wait 5:30 mins");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(5 * 60 + 30); // 330 sec (minutes:seconds)
    });
  });

  describe("edge cases", () => {
    it("handles decimal values", () => {
      const matches = parseTimerDurations("Simmer for 1.5 hours");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(1.5 * 3600);
    });

    it.each([
      ["Anna hautua 1,5 tuntia", "1,5 tuntia"],
      ["1,5 Stunden köcheln lassen", "1,5 Stunden"],
      ["Laat 1,5 uur rijzen", "1,5 uur"],
      ["Cuire 1,5 heures", "1,5 heures"],
    ])("reads a decimal comma in %s", (text, originalText) => {
      const matches = parseTimerDurations(text, defaultTimerKeywords);

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(1.5 * 3600);
      expect(matches[0].originalText).toBe(originalText);
    });

    it("reads a decimal comma in a range", () => {
      const matches = parseTimerDurations("Laat 1,5-2,5 uur rijzen", defaultTimerKeywords);

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(2.5 * 3600);
      expect(matches[0].originalText).toBe("1,5-2,5 uur");
    });

    it("keeps a comma followed by a space as a list separator", () => {
      const matches = parseTimerDurations("Wait 10, 15 minutes");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(15 * 60);
      expect(matches[0].originalText).toBe("15 minutes");
    });

    it("ends a keyword at a bold or italic marker, as the editor stores it", () => {
      const durations = (text: string) =>
        parseTimerDurations(text).map((match) => [match.originalText, match.durationSeconds]);

      expect(durations("Bake **20 minutes** until golden")).toEqual([["20 minutes", 1200]]);
      expect(durations("Simmer **20–25 minutes**")).toEqual([["20–25 minutes", 1500]]);
      expect(durations("Rest _5 min_ and *1 hour*")).toEqual([
        ["5 min", 300],
        ["1 hour", 3600],
      ]);
      expect(markTimers("Bake **20 minutes**", parseTimerDurations("Bake **20 minutes**"))).toBe(
        "Bake **[20 minutes](norish-timer:0)**"
      );
    });

    describe("emphasis around a time", () => {
      const marked = (text: string) => markTimers(text, parseTimerDurations(text));

      it("never reaches back across a bold marker for a range's first number", () => {
        expect(marked("Simmer **10**–15 minutes")).toBe(
          "Simmer **10**–[15 minutes](norish-timer:0)"
        );
        expect(marked("Simmer 10–**15 minutes**")).toBe(
          "Simmer 10–**[15 minutes](norish-timer:0)**"
        );
      });

      it("takes no number outside the emphasis as the start of a range", () => {
        expect(marked("Add 2 **10 minutes**")).toBe("Add 2 **[10 minutes](norish-timer:0)**");
        expect(parseTimerDurations("Add 2 **10 minutes**")[0]?.durationSeconds).toBe(600);
      });

      it("takes a time whose number alone is bold or italic whole, its markers gone", () => {
        expect(marked("Bake **20** minutes")).toBe("Bake [20 minutes](norish-timer:0)");
        expect(marked("Rest *20* min, then __2__ hours")).toBe(
          "Rest [20 min](norish-timer:0), then [2 hours](norish-timer:1)"
        );
        expect(parseTimerDurations("Bake **20** minutes")).toEqual([
          expect.objectContaining({
            originalText: "20 minutes",
            label: "20 minutes",
            durationSeconds: 1200,
          }),
        ]);
      });

      it("takes a number before an emphasised one as a range's start only when a connector joins them", () => {
        expect(marked("Add 2 **10** minutes")).toBe("Add 2 [10 minutes](norish-timer:0)");
        expect(marked("Simmer 5–_10_ min")).toBe("Simmer [5–10 min](norish-timer:0)");
        expect(marked("Simmer _5_–_10_ min")).toBe("Simmer _5_–[10 min](norish-timer:0)");
      });

      it("reads underscores inside a word as text, as the renderers do, not as emphasis", () => {
        expect(marked("step_20_min")).toBe("step_20_min");
        expect(marked("foo_20_ minutes")).toBe("foo_20_ minutes");
        expect(marked("Rest _20_min")).toBe("Rest _20_min");
        expect(marked("Rest _20_ minutes")).toBe("Rest [20 minutes](norish-timer:0)");
      });

      it("leaves a closing marker without its opening one as text", () => {
        expect(marked("**Bake 20** minutes")).toBe("**Bake 20** minutes");
      });
    });

    describe("links in a step", () => {
      const marked = (text: string) => markTimers(text, parseTimerDurations(text));
      const pesto = "[Pesto](id:0b9c7d1e-1f2a-4b3c-9d8e-7f6a5b4c3d21)";

      it("never reaches into a recipe link for a range's first number", () => {
        expect(marked(`Stir in ${pesto} 10 minutes`)).toBe(
          `Stir in ${pesto} [10 minutes](norish-timer:0)`
        );
        expect(marked("[sauce](id:recipe-2) 10 minutes")).toBe(
          "[sauce](id:recipe-2) [10 minutes](norish-timer:0)"
        );
      });

      it("never reads a time inside a link's label or target", () => {
        expect(marked("[bake 10 minutes](https://x.y/a)")).toBe("[bake 10 minutes](https://x.y/a)");
        expect(marked("Open [x](https://x.y/10:30) then 5 min")).toBe(
          "Open [x](https://x.y/10:30) then [5 min](norish-timer:0)"
        );
      });
    });

    it("handles case insensitivity", () => {
      const matches = parseTimerDurations("Bake for 20 MINUTES");

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(20 * 60);
    });

    it("handles keywords with special regex characters", () => {
      const matches = parseTimerDurations("Wait 5 m+n", {
        hours: ["h+r"],
        minutes: ["m+n"],
        seconds: ["s+c"],
      });

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(5 * 60);
    });

    it("does not false-match double suffixes like 'minutess'", () => {
      const matches = parseTimerDurations("Wait 5 minutess");

      expect(matches).toHaveLength(0);
    });

    it("does not false-match 'minuteen' when keyword is 'minute'", () => {
      const matches = parseTimerDurations("Wait 5 minuteen");

      expect(matches).toHaveLength(0);
    });

    it("does not match 'ms' when keyword is 'm'", () => {
      const matches = parseTimerDurations("Latency is 200 ms", {
        hours: ["h"],
        minutes: ["m"],
        seconds: ["s"],
      });

      // 'ms' should not match 'm' followed by an 's' suffix
      expect(matches).toHaveLength(0);
    });

    it("matches keywords that already include plural forms", () => {
      const matches = parseTimerDurations("Bake for 20 minuten", {
        hours: ["uur", "uren"],
        minutes: ["minuut", "minuten"],
        seconds: ["seconde", "seconden"],
      });

      expect(matches).toHaveLength(1);
      expect(matches[0].durationSeconds).toBe(20 * 60);
    });
  });
});
describe("parseTimerDurations order", () => {
  it("returns durations in reading order, so a timer link's index is its place in the list", () => {
    const matches = parseTimerDurations("Rest 5 minutes, then bake 1:30");

    expect(matches.map((match) => match.originalText)).toEqual(["5 minutes", "1:30"]);
  });
});
describe("markTimers", () => {
  it("links each duration by its place and escapes brackets in its label", () => {
    const text = "Rest [covered] 5 minutes, then bake 1 hour";
    const matches = parseTimerDurations(text);

    expect(markTimers(text, matches)).toBe(
      "Rest [covered] [5 minutes](norish-timer:0), then bake [1 hour](norish-timer:1)"
    );
    expect(
      markTimers("[2] min", [
        { originalText: "[2] min", durationSeconds: 120, startIndex: 0, endIndex: 7, label: "" },
      ])
    ).toBe("[\\[2\\] min](norish-timer:0)");
  });
});
