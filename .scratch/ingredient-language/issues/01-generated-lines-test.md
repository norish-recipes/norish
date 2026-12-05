# 01: Generated lines as a test

**What to build:** the comparison the ingredient-lines reviewers ran by hand, committed. See the spec, "Testing Decisions".

**Blocked by:** nothing

**Status:** ready-for-agent

- [x] **Generator:** a seeded generator of ingredient lines in `packages/shared/__tests__/lib/`, covering all 18 languages of the units map: amounts (whole, decimal with comma and dot, fractions, mixed numbers, vulgar fractions, "1,000"-shaped), ranges with every separator and range word, multiplier signs, every unit spelling, multi-word units, headings, and stored-line shapes for `fromOlderRelease`.
- [x] **Rules that always hold,** each a test over the generated lines:
  - text written by `seedIngredientRows` and `formatEditableIngredient` parses to the same amounts;
  - a name never starts with a unit word the units map knows;
  - `fromOlderRelease` never changes a stored amount;
  - a grocery line never becomes a heading.
- [x] **Snapshot of today's readings:** the generated lines with their current parse, committed as a fixture, so a later change shows every line it moves.
- [x] The test runs in `pnpm test:run` in a few seconds. The seed is fixed; a failure prints the line.

## Comments

- Decided: ~1,050 lines, not 3,000: a parse costs ~2 ms and the map has ~3,100 spellings, so the units are sampled by seed (3 per unit, 8 per language, a tenth of the multi-word/dotted ones).
- The `seedIngredientRows` rule is `packages/shared-react/__tests__/recipes/generated-lines.test.ts`, which imports the generator through shared's `./__tests__/*` export (the precedent in shared-server's tests).
- Rule changes after d5e85abdf and 8c6f1225e: round trip skips names that open with a range word and a number; the unit-word rule skips names starting with "("; a grocery's "#" must come from the typed text after its list marker. "x"/"×" followed by a unit ("2 x EL Öl") is exempt from the unit-word rule, the text puts it there.
- Grocery round trip runs on every third line for speed. Update the fixture with `pnpm --filter @norish/shared exec vitest run -u __tests__/lib/generated-lines.test.ts`.
