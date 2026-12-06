# Ingredient lines: a recipe's own numbers decide

Status: ready-for-agent

Follows `.scratch/ingredient-lines/` (#768). Target Version: 0.28.0-beta (Mike, 2026-12-05: "let's do this now"). The tickets are in `issues/`.

This spec first proposed a language vote. It was built and reviewed on 2026-12-05 and did not hold; see "What was tried". What is left is the part that can be right by construction.

## Problem Statement

The parse in `@norish/shared/lib/ingredient-line.ts` reads every line on its own, so "1,125 g" and "1.000 g" have one reading for everyone:

- "1,125 g" is 1125 g in an English recipe and 1.125 g in a German one. Today it reads as 1125 g.
- "1.000 g" is a thousand in a German recipe and a decimal in an English one. Today it reads as 1 g.

Each was settled with a rule that is wrong for one group of users.

The ingredient-lines run also showed how these bugs get found. Three times an author reported no wrong results, and an independent comparison over generated lines then found hundreds. Ticket 01 committed that comparison as a test.

## Solution

**A recipe's own amounts show whether it writes decimals with a comma.** `parseIngredientLines` gets a recipe's lines together. Before parsing, it looks at their leading amounts:

- a comma followed by one or two digits ("1,5 kg", "0,25 l"), or a lone zero before a comma ("0,125 l"), shows a comma decimal;
- a dot used the same way ("1.5 kg", "0.125 l") shows a dot decimal.

A list that shows a comma decimal and no dot decimal is a comma-decimal list. One such amount is enough. Every other list reads exactly as it does today. Nothing is stored.

Only the comma counts. A comma between digits is a decimal mark and little else, while a dot is also a time ("1.30 h"), a date and a percentage, and it is what the app itself writes. A dot decimal therefore only cancels: with both in one list, nothing changes.

**In a comma-decimal list:**

- a dot before three digits is a thousands mark: "1.000 g" is 1000 and "1.250 ml" is 1250, for every unit. It counts only when the three digits end in 0, so "1.125 g" stays 1.125;
- a comma before three digits is a decimal: "1,125 g" is 1.125, where today's rule reads 1125.

**A range reads both ends the same way,** in every list. Read both ends plainly, and read them with the thousands marks. If only one of the two readings is an ascending range, that is the range. If both are, the thousands reading counts only when every end has a thousands mark. So "500-1,000 g" is 500 to 1000, "1,000-1,500 g" is 1000 to 1500, and "0,500-1,000 g" stays 0.5 to 1. A falling or equal range ("2-1 cups", "2-2 eggs") stays one amount, as ingredient-lines ticket 03 decided.

## User Stories

- A German recipe with "1.000 g Mehl" and "0,5 l Milch" imports with 1000 g.
- A German recipe with "1,125 kg Mehl" and "0,5 l Milch" imports with 1.125 kg.
- A recipe of "1.000 g Mehl" and "2 EL Öl" alone reads as it does today, because nothing shows its decimal mark.
- A recipe with "0,5 l Milch" and "1.5 TL Salz" reads as it does today, because it shows both.

## Implementation Decisions

- **No stored language or mark.** No column, no migration.
- **Signatures don't change.** `parseIngredientLines(lines, units)` finds the mark itself. The single-line entries (`parseIngredientLine`, `parseGroceryLine`, `parseEditedGroceryLine`) never get one.
- **Where it applies:** wherever a whole recipe's lines are parsed in one call: the web import, AI extraction, the paste import, and the Mela, Paprika and Recipe Keeper archives.
- **The editor is unchanged.** It reads one row at a time. A first version took the mark from the rows the user typed; review showed an edited row still carries the dot the editor wrote, and that the mark flipped while typing ("1,1" on the way to "1,125") and re-read other rows without showing it.
- **The upgrade is untouched.** `fromOlderRelease` and the Norish archive import never get a mark.
- **No comma-decimal list means no change.** Every entry returns what it returns at the start of this work, apart from the range rule's "500-1,000 g". The ticket-01 snapshot proves it.
- **A multiplier sign that stays in a line no longer breaks its range.** "2-3× M Eier" is 2 to 3, name "× M Eier". The sign stays only before a digit, a range, or a lone capital letter ("M", "L"); before "g", "l" or "c." it comes out and the unit is read.

## Testing Decisions

- **Generated lists,** added to the ticket-01 generator: lists with a comma decimal, a dot decimal, both, and neither. Rules over them:
  - without a comma decimal, or with both, every line equals its single-line reading;
  - in a comma-decimal list, every line reads the same as in the two-line list of one comma-decimal line and itself;
  - a list's reading doesn't depend on the order of its lines;
  - a number inside a name, a heading or parentheses never shows a mark;
  - `fromOlderRelease` never changes.
- **Golden lines** for the user stories and the range rule.
- **Review:** the reviewer writes its own generator and comparison.
- **An import test** through the paste import: a German recipe with "1.000 g" and "0,5 l" is stored with 1000 g.

## Out of Scope

- A language vote, a language hint, per-language abbreviations and per-language range words. See below.
- Reading stored lines again, or changing what the 0.28 upgrade does.
- Replacing the `parse-ingredient` library.
- Showing amounts with the reader's decimal mark.
- Thousands written with a space or an apostrophe ("1 000 g", "1'000 g").
- A dot-decimal list reading "1,250 kg" as 1250 kg. Gram, millilitre and milligram already do; other units gain little and a stray dot would misread a whole list.
- The recipe editor and groceries, which read one line at a time.

## What was tried

A vote over the lines' words for one of the 18 languages, with the app language as a hint, deciding separators, per-language abbreviations and range words. Two reviews with their own comparisons (2026-12-05) found it gives wrong results on ordinary recipes:

- **The units map can't say what language a word is.** It holds one display name per language and an unlabelled list of spellings. French "c. à s." voted English, Dutch "g" voted German, German "Pkt." voted Finnish, "Un oignon" voted Portuguese. A wrong winner then misread amounts by a factor of 1000.
- **The app language is not the recipe's language.** Dutch and German users running the app in English got "1,250 kg aardappelen" as 1250 kg.
- **Restricting range words to one language only lost ranges.** Range words apply between two numbers only, so there was no wrong reading to fix.

A language vote needs a word list per language that the app doesn't have. The amounts themselves are evidence about the one thing that was ambiguous, and they don't need one.
