# 01: Generated lines as a test

**What to build:** the comparison the ingredient-lines reviewers ran by hand, committed. See the spec, "Testing Decisions".

**Blocked by:** nothing

**Status:** ready-for-agent

- [ ] **Generator:** a seeded generator of ingredient lines in `packages/shared/__tests__/lib/`, covering all 18 languages of the units map: amounts (whole, decimal with comma and dot, fractions, mixed numbers, vulgar fractions, "1,000"-shaped), ranges with every separator and range word, multiplier signs, every unit spelling, multi-word units, headings, and stored-line shapes for `fromOlderRelease`.
- [ ] **Rules that always hold,** each a test over the generated lines:
  - text written by `seedIngredientRows` and `formatEditableIngredient` parses to the same amounts;
  - a name never starts with a unit word the units map knows;
  - `fromOlderRelease` never changes a stored amount;
  - a grocery line never becomes a heading.
- [ ] **Snapshot of today's readings:** the generated lines with their current parse, committed as a fixture, so a later change shows every line it moves.
- [ ] The test runs in `pnpm test:run` in a few seconds. The seed is fixed; a failure prints the line.

## Comments
