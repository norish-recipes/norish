# 02: Entries in the database, and the folding rule

**What to build:** a food can be in the Pantry several times, and nothing that moves foods or households loses an entry. See the spec, "One table", "One folding rule" and "Moves must not lose entries".

**Blocked by:** none

**Status:** done

- [x] The schema and a generated migration: amount, unit, expiry date, run out; the one-row-per-food constraint goes. Existing rows are untouched otherwise. The table's comment says what it now holds.
- [x] The folding rule as pure functions in `@norish/shared/lib/pantry`.
- [x] The repository adds, edits, uses up and removes by that rule, each in one transaction under `lockPantryFood`. Query builder only.
- [x] Merging foods, moving a spelling, splitting a food, merging households and the pre-0.25 upgrade fold instead of dropping rows. Where one side has run out and the other hasn't, the side that hasn't wins.
- [x] Both apps behave as before: a plain add of a kept food still makes no second row.
- [x] **Tests:** units for the rule; repository tests for two adds at once and for each move, with dated and run-out entries on both sides.

## Comments

- Column names: `amount` (`numeric(10,3)`), `unit` (`text`), `expiry_date` (`date`), and `run_out` (`boolean`, default `false`); replaced `uq_pantry_ingredients_household_ingredient` with non-unique index `idx_pantry_ingredients_household_ingredient` to keep household lookups indexed.
- Using up a food's last entry clears `expiryDate` to `null` while keeping `amount` and `unit`; restocking replaces the remembered fields under the existing id; moving/folding two run-out foods keeps the target's single run-out row.
- Units are compared via `foldUnitWord` (case/punctuation-insensitive, blank collapsed to `null`) and summed amounts round to 3 decimal places to match `numeric(10,3)`.
- Kept `deletePantryIngredient` (now under `lockPantryFood`) alongside the new `removePantryFood` so the current router and apps keep working until ticket 03 switches them; `PantryAdded` gained `updated: boolean` so ticket 03 can emit update vs add events cleanly.
- Nothing left undone.
- Gatekeeper, 2026-12-13: run started at 6bd4575dd (gates green). Implemented by Neon in 64878c596..c853851b1; reviewed by Neon (standards) and Opus (spec). Dispositions:
  - fix: comments over two lines (schema, zod contract); the repeated `.set` payload, the twice-built insert row, the inlined move-rows query and the move/copy twins in `repositories/pantry.ts`; `toNumeric` renamed; `findPantryIngredientInHousehold` deleted (no caller).
  - fix (bug): an add with a unit but no amount and no date made a second row; the spec's plain add is "no amount and no date".
  - fix (bug): moves deadlock against adds (merge vs add of the source food, household join vs a two-food add, `lockPantryEntryFoodTx`'s second lock). One lock order for every path.
  - fix (bug): two run-out sides dropped the known amount (ADR-0036: none loses an amount or a date).
  - fix: "expired" used the server's date; `today` becomes required so the reader's date is passed.
  - fix: tests for both sides run out on a spelling move, a split and the upgrade, and for a move racing an add.
  - ask (Mike): splitting a food copies the whole amount to every part. The spec is silent. Left as built.
- Lock order: the ingredient-tree lock is the first lock of any transaction that takes it. Moves of foods or households (and any `FOR UPDATE` on ingredient rows, account deletion and the pre-0.25 upgrade) hold it exclusively; Pantry writes share it, then take `pantry:<food>` in one sorted call; nothing goes from shared to exclusive.
- Rule for `today`: `addPantryIngredients` / `addToPantry` / `addPickedToPantry` require `today` from the reader's `norish-tz` cookie (`dateInTimeZone` via `@norish/shared/lib/reader-today`); readerless moves (`foldPantryEntries`) do not take `today` because they fold strictly by `(expiryDate, unit)` and `runOut` without judging expiry (ADR-0036).
- Gatekeeper, 2026-12-13, fix round 1 (5dc03fd4e..8bbbf8718) re-reviewed by Opus. Plain add, two run-out sides, the deduplication and the removed finder hold. Dispositions:
  - fix (bug): the lock order is not global. Reproduced `40P01` on: undoing an AI change (`ai-changes.ts:670-725`, a second `lockIngredients` after pantry locks), moving a spelling to the food named for it (`catalogue.ts:703`, `lockIngredientNamed` after `lockFoods`; `splitByAI` shares it), a split's pantry insert taking the household key share last (`repositories/pantry.ts:638`) against `joinHousehold`; read only: `removeVariants` (`first-start-cleanup.ts:240`). All older than this ticket. Fixed by mechanism, not per path: catalogue moves hold the tree lock exclusively, Pantry writes hold it shared.
  - fix (bug): the iPhone sends no time zone, so its adds judged "expired" by the server's date.
- Gatekeeper, 2026-12-13, fix round 2 by Opus (f0355fcdd, f2e215e39; Neon's quota ran out before it wrote anything) re-reviewed by Neon. The lock rule holds on every path, no shared-to-exclusive upgrade, the removals were safe, the mobile time zone is right. Dispositions:
  - fix: four of the five races in `pantry-races.test.ts` overlap by timer sleeps and can pass one after the other; they get a database barrier.
  - ask (Mike): the nightly catalogue refresh (`applyIngredientSeed`) holds the tree lock for its whole transaction, so on a night the upstream taxonomy changes every household's Pantry writes wait some seconds. They wait, they don't fail. Left as built.
- Gatekeeper, 2026-12-13: race tests moved behind a database barrier (42340a603, b428aefef) after the `db` suite timed out in 2 of 15 runs; 15 of 15 since. Exit gates green at b428aefef. Done: 64878c596..b428aefef.
