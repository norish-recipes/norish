# 04: Fix old lines, and delete the readers that worked around them

**What to build:** `fromOlderRelease`, the boot upgrade and the old-archive import that call it, and the deletion of `leadingUnitOf` and `lineFoodText`'s unit-free branch. See the spec, "Old rows are fixed once, at boot" and "Implementation Decisions".

**Blocked by:** 01, 02

**Status:** ready-for-agent

- [x] **`fromOlderRelease`:** `fromOlderRelease(line, units)` in `ingredient-line.ts` follows the spec's rules, so a line's food text and unit are what `lineFoodText` and `leadingUnitOf` read today.
  - For a line with an amount and no unit, it tries the shared parse first, which must find a unit id of the map, then `resolveUnit`'s mass or volume word.
  - The stored name is the line's own words after the unit, so "EL Öl (0,5 l)" keeps its comma. A unit the map doesn't know ("m.-große") leaves the line alone.
  - It keeps the stored amount, and takes back a range's upper amount once ticket 03 is in.
- [x] **Old ids:** recipe, grocery and recurring-grocery units that aren't an id of the instance's map get the id `normalizeUnit` gives (`el` → `tablespoon`). A unit the map can't place keeps its value.
- [x] **Where:** `packages/api/src/startup/upgrades/before-0-28-recipe-lines.ts`, behind `UPGRADES_VERSION` 3, calls it.
  - `upgradeHouseholdNames` is gated on `from < 2`, and `changed` counts the new pass.
  - It runs after the seed corrections and the junk pile are seeded, and before the first-start catalogue cleanup (`apps/web/server/index.ts`).
- [x] **Reading:** by cursor, 500 lines per batch, one transaction per batch. Queries go in `repositories/upgrades.ts` with the query builder.
- [x] **Recipe writes:** a line write changes `name` and `unit` (and `amount_max` when ticket 03 is in), bumps `recipes.version`, and leaves `updated_at` alone.
  - Rewritten lines are resolved again with `resolveAgain(…, { refine: true })`, asking no AI.
  - After that, each line's nutrition share moves from its old `lineKey` to its new one.
- [x] **Grocery writes:** grocery and recurring-grocery units change without a version bump.
- [x] **Archive import:** the Norish archive import (`norish-parser.ts`) runs every line through `fromOlderRelease`, so an export from an old release comes in fixed.
- [x] **Deleted:**
  - `leadingUnitOf`, whose nutrition reads `line.unit` only;
  - `lineFoodText`'s unit-free branch, so it is the line's name.

  `recipe-lines.ts`, `line-readings.ts` and `resolve-again.ts` follow.
- [x] **Dry run:** `{ dryRun, onLine }` reports each text change and the foods the new text resolves to via `knownLineFoods`, and writes nothing.
- [x] The boot log says how many lines were rewritten.
- [x] **Tests:** the spec's upgrade cases (Testing Decisions 4), including the old-archive import; the `UPGRADES_VERSION` tests in `upgrades-household-lists.test.ts` follow.

## Comments

- 2026-12-04 (implementer): decided — `fromOlderRelease` takes the parse's unit only when it is a map id, the name is the line's own words after the unit/range only where they fold to the parse's food (else the parse's food: "1 | – | can of chickpeas" → can "chickpeas"), the `resolveUnit`-only word ("ltr", "lt", "mg") is stored as written, the vague rule takes any `VAGUE_UNITS` unit ("snufje zout" → pinch), an old id maps only when `resolveUnit` measures it the same (`unitFromOlderRelease`), and a line that already has `amountMax` (only this release stores one) is left alone; the pass also skips a rewrite that would flip `lineNamesNoFood`. Frozen record: `packages/shared/__tests__/lib/older-release-lines.json` (346 stored shapes, readers run at aea5fe211). Readers' food text kept for every parse-path rewrite; the readers themselves read "1 | – | -3 cups milk" (from "1-2-3 cups milk") as 1–3 cup milk and "1 | – | glass noodles" as glass "noodles", so the upgrade does too.
- Deviations: the line pass is a second `oncePerVersion("upgradesVersion", 3)` call (`upgradeLinesFromOlderReleases`) placed between the junk pile and the cleanup in `apps/web/server/index.ts`; the existing call records 2 and runs before the seed corrections as before, the line pass waits while the instance is below 2, and `changed` counts its rewrites. Archives: the writer now adds `lineFormat: 2` to the manifest and only an archive without it goes through `fromOlderRelease`, so this release's exports and shared copies come back unchanged (round-trip test). Version bump: a batch holds whole recipes (500 lines, the last recipe held back; a recipe over 500 lines is read whole), so each recipe's version goes up once; `version + 1` is read under `FOR UPDATE` and written as a value, no `sql`.
- Rule 4, covered: `recipe_ingredients` (name, unit, amount_max), `groceries.unit`, `recurring_groceries.unit`, `recipe_nutrition_estimates` keys. Not covered, by design: `archived_groceries` (name only, untouched); `store_products.pack_unit` (`resolveUnit` table ids, ADR-0029, another vocabulary); `saved_copies`, `share_links`, `planned_items`, `pantry_ingredients`, `parked_name_keyed_links` (ids or names, no line copy); `ingredient_ai_changes.undo` (alias ids per row: Undo skips a row whose foods the re-resolve moved, stale but harmless); clients' offline caches (stale until refetch; a queued edit meets the version bump as a conflict).
- Rule 5: foods are re-resolved first (`resolveAgain(…, "upgrade", { refine: true })`, no AI, flagged mints), then one transaction writes the text, bumps the version and moves each line's share from its old `lineKey`s to its new ones (computed with `nutritionLinesOf`, so multi-food lines too). `step_ingredients` and `groceries.recipe_ingredient_id` key on the line id and the amount is never changed, so they still point at the line; no cost or AI cache keys on line text. A stop between the re-resolve and the write loses only the share of a line whose food changed (it no longer matches the old key on the rerun).
- Rule 6: `apps/web/server/index.ts` runs every boot upgrade before `startWorkers` and `server.listen`, so no request or worker runs meanwhile; a second instance on the same database could, and the write is guarded on the old name, unit, amount and amount_max, so an edited line is never overwritten (its foods may have been re-pointed for the text it lost; the next save re-reads them).
- Dry run (ticket 05), from `apps/web`: `DATABASE_URL=<copy> SKIP_ENV_VALIDATION=1 ./node_modules/.bin/tsx -e 'import("node:fs").then(async ({ appendFileSync }) => { const { upgradeRecipeLines } = await import("@norish/api/startup/upgrades/before-0-28-recipe-lines"); const outcome = await upgradeRecipeLines({ dryRun: true, onLine: (line) => appendFileSync("planned.jsonl", JSON.stringify(line) + "\n") }); appendFileSync("planned.jsonl", JSON.stringify({ outcome }) + "\n"); process.exit(0); })'` (the import was checked to resolve; it reads only, and logs nothing per line).
- Left: the spec's "boot log" is `oncePerVersion`'s line with the six counts (read/rewritten per kind), never text. Doc items for ticket 06: the Upgrade note (back up first; lines rewritten once), ADR-0037's paragraph on `lineFoodText` (gone: a line's foods are read from its name), the archive manifest's `lineFormat`, and that a new "150 ltr Milch" still stores no unit (the map lacks "ltr"/"lt"; adding them to the units map would close it, for Mike).

