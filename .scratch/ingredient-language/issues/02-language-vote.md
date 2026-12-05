# 02: The language vote

**What to build:** a recipe's lines vote for a language, and the language decides separators, one-language abbreviations and range words. See the spec, "Solution" and "Implementation Decisions".

**Blocked by:** 01

**Status:** ready-for-agent

- [x] **Vote:** `parseIngredientLines(lines, units, language?)` counts each line's evidence (unit names the map lists for a language, range words, size and "approximately" words, the library's English unit words). A language wins with a lead of two lines over every other. The argument is the hint when nothing wins.
- [x] **Single lines:** `parseIngredientLine`, `parseGroceryLine` and `parseEditedGroceryLine` take a language and do no vote.
- [x] **Separators:** with a language, its decimal mark from `Intl.NumberFormat` reads the leading amount and both ends of a range, for every unit. Without one, today's comma rule stays.
- [x] **One-language spellings:** a shipped table beside `range-words.ts`. Start with "c. de café" (teaspoon in French and Portuguese), "c." not a cup in French, Portuguese and Spanish, "lt" and "lt." (litre in Italian). Add only spellings with a source; check each of these three before adding it.
- [x] **Range words:** with a language, only its words make a range.
- [x] **Callers:**
  - the editor votes over all rows and passes the result to each row's parse; the row cache is keyed by language;
  - groceries (typed, edited, recurring) pass the user's app language, on the client and on the server;
  - the web import passes the page's language when the page gives one;
  - paste import and the archive imports from other apps vote and pass no hint.
- [x] **Untouched:** `fromOlderRelease`, the 0.28 upgrade and the Norish archive import take no language. A test fails if they do.
- [ ] **Tests:** golden lines per language for the three decisions; the snapshot from ticket 01 shows no change with no language; web E2E for a German import with "1.000 g" and a typed grocery in two app languages; the iPhone grocery flow is run on the simulator.

## Comments

- A dot is a thousands mark only where the language groups with one (nl, de, es, it, pt, da) and the three digits end in 0 ("1.000", "1.250"): the editors write `String(amount)`, which never ends a decimal in 0, so a stored 236.588 ml edited in German stays 236.588. "1.125 g" in German keeps today's 1.125. Comma-grouping languages (en, ko, ar) read "1,125" as 1125 for every unit; the rest read the comma as a decimal. The 18 marks ship as data (`line-languages.ts`; Hermes's Apple `formatToParts` couldn't be confirmed), and a test checks them against Node's `Intl`.
- Spellings: added "c." (no unit) for fr, es and pt, and "lt"/"lt." (litre) for it. Left out "c. de café": French writes "c. à café" (already mapped), and Portuguese "colher de café" is about half a teaspoon. Range words and the multiplier rule keep every language's words where they only block a reading (the sign stays, no thousand before a range word).
- Groceries use the user's *saved* profile language on the client (`useSavedLocale`) and the server (`getUserPreferences`), not the app language. The server can't know a language that isn't saved (cookie, device language), and the client's optimistic row has to match the server's. With no saved language, groceries read as today.
- Web import: JSON-LD `inLanguage`, and recipe-scrapers' `language` (from `<html lang>`). The E2E covers the vote through a paste import. A URL import with `inLanguage` is covered by unit tests.
- Differential over 61,612 lines against 47820af9a: 0 differences without a language. With a language, every difference is one of the three decisions. Round trips: 806 generated lines × 18 languages, 0 failures. The committed test runs the 329 lines with a marked amount in every language. Left for the final pass: the iPhone grocery flow.
