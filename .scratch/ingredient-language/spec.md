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

**A recipe's own amounts show which mark is its decimal mark.** `parseIngredientLines` gets a recipe's lines together. Before parsing, it looks at their leading amounts:

- a comma followed by one or two digits ("1,5 kg", "0,25 l"), or a zero before a comma ("0,125 l"), shows a comma decimal;
- a dot followed by one or two digits ("1.5 kg"), or a zero before a dot ("0.125 l"), shows a dot decimal.

One such amount is enough. A list that shows both, or neither, has no known mark and every line reads exactly as it does today. Nothing is stored.

**With a known mark, the other mark before three digits is a thousands mark:**

- In a comma-decimal list, "1.000 g" is 1000 and "1.250 ml" is 1250, for every unit. "1,125 g" is 1.125.
- In a dot-decimal list, "1,125 kg" is 1125, for every unit. "1.125 g" stays 1.125.
- A dot is a thousands mark only when its three digits end in 0. The editors write stored amounts with a dot and never end a decimal in 0, so "236.588 ml" written by the editor is never a thousand.

**A range reads both ends the same way.** Read both ends plainly, and read them with the thousands marks. If only one of the two readings is an ascending range, that is the range. If both are, the thousands reading counts only when every end has a thousands mark. So "500-1,000 g" is 500 to 1000, "1,000-1,500 g" is 1000 to 1500, and "0,500-1,000 g" stays 0.5 to 1.

**The editor** takes the mark from the rows the user typed or pasted, never from rows it wrote itself, and passes it to each row's parse.

## User Stories

- A German recipe with "1.000 g Mehl" and "0,5 l Milch" imports with 1000 g.
- A German recipe with "1,125 kg Mehl" and "0,5 l Milch" imports with 1.125 kg.
- An English recipe with "1,250 kg potatoes" and "1.5 tsp salt" imports with 1250 kg.
- A recipe of "1.000 g Mehl" and "2 EL Öl" alone reads as it does today, because nothing shows its decimal mark.

## Implementation Decisions

- **No stored language or mark.** No column, no migration.
- **Signatures.** `parseIngredientLines(lines, units)` is unchanged and finds the mark itself. `parseIngredientLine` takes an optional decimal mark for the editor. `parseGroceryLine` and `parseEditedGroceryLine` don't change: a grocery is one line.
- **The editor's rows.** The mark comes from the text of rows the user has typed or pasted in this session. Rows the user didn't touch are never parsed again. The per-row cache is keyed by the mark.
- **The upgrade is untouched.** `fromOlderRelease` and the Norish archive import never get a mark.
- **No known mark means no change.** Every entry returns what it returns at the start of this work. The ticket-01 snapshot proves it.
- **A multiplier sign that stays in a line no longer breaks its range.** "2-3× M Eier" is 2 to 3, name "× M Eier".

## Testing Decisions

- **Generated lists,** added to the ticket-01 generator: lists with a comma decimal, a dot decimal, both, and neither. Rules over them:
  - with neither or both, every line equals its single-line reading today;
  - a list's reading doesn't depend on the order of its lines;
  - the text the two editors write for a stored line parses back to the same line, with either mark passed;
  - `fromOlderRelease` never changes.
- **Golden lines** for the user stories and the range rule.
- **Review:** the reviewer writes its own generator and comparison.
- **Web E2E:** a pasted German list with "1.000 g" and "0,5 l" is stored as 1000 g.

## Out of Scope

- A language vote, a language hint, per-language abbreviations and per-language range words. See below.
- Reading stored lines again, or changing what the 0.28 upgrade does.
- Replacing the `parse-ingredient` library.
- Showing amounts with the reader's decimal mark.
- Thousands written with a space or an apostrophe ("1 000 g", "1'000 g").

## What was tried

A vote over the lines' words for one of the 18 languages, with the app language as a hint, deciding separators, per-language abbreviations and range words. Two reviews with their own comparisons (2026-12-05) found it gives wrong results on ordinary recipes:

- **The units map can't say what language a word is.** It holds one display name per language and an unlabelled list of spellings. French "c. à s." voted English, Dutch "g" voted German, German "Pkt." voted Finnish, "Un oignon" voted Portuguese. A wrong winner then misread amounts by a factor of 1000.
- **The app language is not the recipe's language.** Dutch and German users running the app in English got "1,250 kg aardappelen" as 1250 kg.
- **Restricting range words to one language only lost ranges.** Range words apply between two numbers only, so there was no wrong reading to fix.

A language vote needs a word list per language that the app doesn't have. The amounts themselves are evidence about the one thing that was ambiguous, and they don't need one.
