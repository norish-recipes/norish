# 04: Fix old lines, and delete the readers that worked around them

**What to build:** `fromOlderRelease`, the boot upgrade and the old-archive import that call it, and the deletion of `leadingUnitOf` and `lineFoodText`'s unit-free branch. See the spec, "Old rows are fixed once, at boot" and "Implementation Decisions".

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [ ] **`fromOlderRelease`:** `fromOlderRelease(line, units)` in `ingredient-line.ts` follows the spec's rules, so a line's food text and unit are what `lineFoodText` and `leadingUnitOf` read today.
  - For a line with an amount and no unit, it tries the shared parse first, which must find a unit id of the map, then `resolveUnit`'s mass or volume word.
  - The stored name is the line's own words after the unit, so "EL Öl (0,5 l)" keeps its comma. A unit the map doesn't know ("m.-große") leaves the line alone.
  - It keeps the stored amount, and takes back a range's upper amount once ticket 03 is in.
- [ ] **Old ids:** recipe, grocery and recurring-grocery units that aren't an id of the instance's map get the id `normalizeUnit` gives (`el` → `tablespoon`). A unit the map can't place keeps its value.
- [ ] **Where:** `packages/api/src/startup/upgrades/before-0-28-recipe-lines.ts`, behind `UPGRADES_VERSION` 3, calls it.
  - `upgradeHouseholdNames` is gated on `from < 2`, and `changed` counts the new pass.
  - It runs after the seed corrections and the junk pile are seeded, and before the first-start catalogue cleanup (`apps/web/server/index.ts`).
- [ ] **Reading:** by cursor, 500 lines per batch, one transaction per batch. Queries go in `repositories/upgrades.ts` with the query builder.
- [ ] **Recipe writes:** a line write changes `name` and `unit` (and `amount_max` when ticket 03 is in), bumps `recipes.version`, and leaves `updated_at` alone.
  - Rewritten lines are resolved again with `resolveAgain(…, { refine: true })`, asking no AI.
  - After that, each line's nutrition share moves from its old `lineKey` to its new one.
- [ ] **Grocery writes:** grocery and recurring-grocery units change without a version bump.
- [ ] **Archive import:** the Norish archive import (`norish-parser.ts`) runs every line through `fromOlderRelease`, so an export from an old release comes in fixed.
- [ ] **Deleted:**
  - `leadingUnitOf`, whose nutrition reads `line.unit` only;
  - `lineFoodText`'s unit-free branch, so it is the line's name.

  `recipe-lines.ts`, `line-readings.ts` and `resolve-again.ts` follow.
- [ ] **Dry run:** `{ dryRun, onLine }` reports each text change and the foods the new text resolves to via `knownLineFoods`, and writes nothing.
- [ ] The boot log says how many lines were rewritten.
- [ ] **Tests:** the spec's upgrade cases (Testing Decisions 4), including the old-archive import; the `UPGRADES_VERSION` tests in `upgrades-household-lists.test.ts` follow.

## Comments
