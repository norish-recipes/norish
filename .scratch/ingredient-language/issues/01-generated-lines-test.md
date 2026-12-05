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

- 993 snapshot lines (788 texts, the rest stored lines): a parse costs ~2 ms, so unit spellings are chosen by a hash of the spelling (lowest 3 per unit, 8 per language, a tenth of the multi-word/dotted ones); adding one spelling moves 0-1 lines.
- Generation is pure: each call builds its own state, each shape family draws from its own seeded stream.
- The `seedIngredientRows` rule is `packages/shared-react/__tests__/recipes/generated-lines.test.ts`, through shared's `./__tests__/*` export; both round trips run on every line.
- One exemption: a text with three amounts joined by range words ("1 or 2 or 3 EL Öl") skips the round trips; its third amount reads as a range written back.
- `fromOlderRelease` rules: amount kept, a recovered upper amount is the remnant's decimal and above the amount, a set unit is a map id, a second run changes nothing.
- Update the fixture with `pnpm --filter @norish/shared exec vitest run -u __tests__/lib/generated-lines.test.ts`.
