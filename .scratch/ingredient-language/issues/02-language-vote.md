# 02: The language vote

**What to build:** a recipe's lines vote for a language, and the language decides separators, one-language abbreviations and range words. See the spec, "Solution" and "Implementation Decisions".

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] **Vote:** `parseIngredientLines(lines, units, language?)` counts each line's evidence (unit names the map lists for a language, range words, size and "approximately" words, the library's English unit words). A language wins with a lead of two lines over every other. The argument is the hint when nothing wins.
- [ ] **Single lines:** `parseIngredientLine`, `parseGroceryLine` and `parseEditedGroceryLine` take a language and do no vote.
- [ ] **Separators:** with a language, its decimal mark from `Intl.NumberFormat` reads the leading amount and both ends of a range, for every unit. Without one, today's comma rule stays.
- [ ] **One-language spellings:** a shipped table beside `range-words.ts`. Start with "c. de café" (teaspoon in French and Portuguese), "c." not a cup in French, Portuguese and Spanish, "lt" and "lt." (litre in Italian). Add only spellings with a source; check each of these three before adding it.
- [ ] **Range words:** with a language, only its words make a range.
- [ ] **Callers:**
  - the editor votes over all rows and passes the result to each row's parse; the row cache is keyed by language;
  - groceries (typed, edited, recurring) pass the user's app language, on the client and on the server;
  - the web import passes the page's language when the page gives one;
  - paste import and the archive imports from other apps vote and pass no hint.
- [ ] **Untouched:** `fromOlderRelease`, the 0.28 upgrade and the Norish archive import take no language. A test fails if they do.
- [ ] **Tests:** golden lines per language for the three decisions; the snapshot from ticket 01 shows no change with no language; web E2E for a German import with "1.000 g" and a typed grocery in two app languages; the iPhone grocery flow is run on the simulator.

## Comments
