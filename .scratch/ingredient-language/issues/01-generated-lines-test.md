# 01: Generated lines as a test

**What to build:** the comparison the ingredient-lines reviewers ran by hand, committed. See the spec, "Testing Decisions".

**Blocked by:** nothing

**Status:** done

- [x] **Generator:** a seeded generator of ingredient lines in `packages/shared/__tests__/lib/`, covering all 18 languages of the units map: amounts (whole, decimal with comma and dot, fractions, mixed numbers, vulgar fractions, "1,000"-shaped), ranges with every separator and range word, multiplier signs, every unit spelling, multi-word units, headings, and stored-line shapes for `fromOlderRelease`.
- [x] **Rules that always hold,** each a test over the generated lines:
  - text written by `seedIngredientRows` and `formatEditableIngredient` parses to the same amounts;
  - a name never starts with a unit word the units map knows;
  - `fromOlderRelease` never changes a stored amount;
  - a grocery line never becomes a heading.
- [x] **Snapshot of today's readings:** the generated lines with their current parse, committed as a fixture, so a later change shows every line it moves.
- [x] The test runs in `pnpm test:run` in a few seconds. The seed is fixed; a failure prints the line.

## Comments

- ~1000 snapshot lines; unit spellings chosen by hash (3 per unit, 8 per language). Update with `pnpm --filter @norish/shared exec vitest run -u __tests__/lib/generated-lines.test.ts`.
- Round trips (`seedIngredientRows` both modes, `formatEditableIngredient`) compare amount, upper amount, unit and name; only a typed zero ("0 EL Öl") is left out.
- The multiplier sign rule was cut back in ticket 02: it is dropped only when the rest of the line has the same amounts and no unit; three amounts joined by range words keep every word.
- An edited row stored with a unit and no amount keeps that unit while its amount-less text opens with it (`keptUnit`); a row stored with an amount reads through the ordinary parse. Pinned in `unit-only-lines.test.ts`.
- Open: the round trip cannot catch "drop the sign before a digit": that reading is self-consistent, so only the snapshot shows it.
- Gatekeeper, 2026-12-05: commits d5e85abdf..be5985e85. Reviews: Neon standards (7 findings, all fixed), Neon spec and two re-reviews. Fixed: generator state per call, vacuous upgrade rule, round trip compares the whole line; parse bugs the generator found ("# Teig 2" read as an amount, a unit behind a multiplier sign, "2 x à 200 g" read as a range, three amounts losing the middle one, an edited row losing its unit when it has no amount). Rejected: a rule for "sign dropped before a digit" (that reading is self-consistent; the snapshot and a pinned test catch it). Logged, not fixed: "#10 can tomatoes" at a line's start is a heading; "2 L eggs" reads as 2 litres.
