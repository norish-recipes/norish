# Ingredient lines: the recipe's language decides

Status: ready-for-human

Follows `.scratch/ingredient-lines/` (#768). Target Version: the release after 0.28.0, unless Mike wants it in 0.28. The tickets are in `issues/`.

## Problem Statement

The parse in `@norish/shared/lib/ingredient-line.ts` gets a line and the units map. It doesn't know what language the line is in, so the same text has one reading for everyone:

- "1,125 g" is 1125 g in English and 1.125 g in German. Today it reads as 1125 g.
- "1.000 g" is a thousand in German and a decimal in English. Today it reads as 1 g.
- "c." is a cup in English and a spoon in French and Portuguese. "1 c. de café" reads as a cup.
- "lt" is litre in Italian recipes and "light" in English ones. It isn't a spelling at all.
- "2 a 3" is a range in Spanish and Italian. Every language's range words apply to every line.

Each of these was found by a review, argued, and settled with a rule that is wrong for one language. The ingredient-lines run did this three times in one day.

That run also showed how these bugs get found. Three times an author reported no wrong results, and an independent comparison over generated lines then found hundreds. The comparison scripts lived in a scratch folder and are gone.

## Solution

**The lines of a recipe vote for a language.** `parseIngredientLines` already gets a recipe's lines together. Before parsing, it counts which languages the lines' words belong to:

- unit names the units map lists for a language ("EL", "eetlepels", "cuillères à soupe");
- range words (`range-words.ts`) and the size and "approximately" words in `ingredient-words.default.json`;
- the parser library's own English unit words ("cup", "c.").

A word that several languages share ("g", "ml") counts for each of them, so it decides nothing. A language wins when it leads every other language by at least two lines. Nothing is stored: the vote is taken again whenever lines are parsed.

**A hint covers text with no evidence.** Callers may pass a language: the user's app language for the editor and for groceries, the page's language for a web import. The vote beats the hint. With neither, a line reads exactly as it does today.

**The language decides three things, and nothing else:**

1. **Separators.** The language's decimal mark comes from `Intl.NumberFormat`. German "1.000 g" is 1000 and "1,125 g" is 1.125; English "1,125 g" is 1125, for every unit. Without a language, today's rule stays (a comma thousand for gram, millilitre and milligram only).
2. **Abbreviations that mean different things.** A small shipped table, beside `range-words.ts`, lists spellings that hold in one language only: "c. de café" is a teaspoon in French and Portuguese, "c." is never a cup there, "lt" is a litre in Italian. Without that language they read as today.
3. **Range words.** Only the winning language's words make a range. Without a language, every language's words apply, as today.

**The comparison becomes a test.** A generator of ingredient lines and a set of rules that must always hold are committed and run with the unit tests.

## User Stories

- A German recipe with "1.000 g Mehl" and "2 EL Öl" imports with 1000 g.
- A French recipe with "1 c. de café de sel" imports with a teaspoon of salt.
- An English recipe with "1 c. flour" still reads as a cup.
- A Dutch user types "1,5 kg aardappelen" as a grocery and gets 1.5 kg; an English user types "1,500 g potatoes" and gets 1500 g.

## Implementation Decisions

- **No stored language.** No column, no migration, nothing in the recipe's data. (My assumption from "there is no language but we can do that". Say so if you want a language saved on the recipe.)
- **Signatures.** `parseIngredientLines(lines, units, language?)` votes and uses the argument as the hint. The single-line entries (`parseIngredientLine`, `parseGroceryLine`, `parseEditedGroceryLine`) take the language and do no vote.
- **The editor** takes the vote over all of the recipe's rows and passes it to each row's parse. Rows the user didn't touch are still never parsed again. The per-row cache is keyed by language too.
- **The upgrade is untouched.** `fromOlderRelease` and the Norish archive import never get a language. Stored lines are not read again; this changes new parses only.
- **The table of one-language spellings is shipped data,** like the range words. Admins don't edit it. The units map's format doesn't change.
- **The two-line lead** is a starting value. Ticket 03 measures it on real data before it is final.
- **No winner means no change.** With no vote and no hint, every entry returns what it returns at the start of this work. The committed comparison proves it.

## Testing Decisions

- **Rules that always hold,** checked over generated lines in all 18 languages:
  - text the two editors write back parses to the same amounts;
  - no parse differs from the previous reading by a factor of 1000 unless the language's separator says so;
  - a name never starts with a unit word of the line's language;
  - `fromOlderRelease` never changes a stored amount.
- **Old against new.** The generator compares the parse at the start of the work with the new one. With no language, nothing differs. With a language, every difference is one of the three decisions above.
- **Golden lines** per language for the three decisions.
- **A measurement on the production copy,** as in ingredient-lines ticket 05: how many recipes get a language, which, and every stored line that would read differently if it were typed today. It is a report; nothing is written.
- **Review:** the reviewer writes its own generator, as in the ingredient-lines run.

## Out of Scope

- Saving or showing a recipe's language.
- Reading stored lines again, or changing what the 0.28 upgrade does.
- Replacing the `parse-ingredient` library with our own reader. Decide after this ships.
- Showing amounts with the reader's decimal mark ("1,5" for a German reader).

## Further Notes

Open for Mike:

- **Target Version.** I'd ship 0.28 without it.
- **Hint from the user's app language.** Two housemates with different app languages can get different readings of the same typed line when the recipe itself gives no evidence. I'd accept that.
- **Page language for web imports.** The import doesn't read it today. Ticket 02 adds it only if the page gives one (`inLanguage`, `<html lang>`).
