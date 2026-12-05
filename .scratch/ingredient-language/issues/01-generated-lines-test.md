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

- ~1000 snapshot lines; unit spellings chosen by hash (3 per unit, 8 per language), so one more spelling moves 0-1 lines. Update with `pnpm --filter @norish/shared exec vitest run -u __tests__/lib/generated-lines.test.ts`.
- Round trips (`seedIngredientRows` both modes in shared-react, `formatEditableIngredient` here) compare amount, upper amount, unit and name; only a typed zero ("0 EL Öl") is left out.
- The multiplier sign stays before a digit, before a range ("2 x à 200 g") and after a zero amount; three amounts joined by range words keep every word.
- Open: a stored line with no amount and a non-vague unit (57 of 70 ids, e.g. "g Salz") reads back without its unit; the test is uncommitted in `shared-react/__tests__/recipes/unit-only-lines.test.ts`.
- Open: the round trip cannot catch "drop the sign before a digit": that reading is self-consistent, so only the snapshot shows it.
- Fixed in ba05c7dec: an edited editor row keeps its stored unit while its amount-less text opens with that unit (`keptUnit` in `ingredient-line.ts`, shared with `parseEditedGroceryLine`); all 70 ids x 19 locales x 2 styles pass in `unit-only-lines.test.ts`.
