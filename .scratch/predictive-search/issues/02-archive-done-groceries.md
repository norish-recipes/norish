# 02: Clearing done groceries archives them

**What to build:** "Delete done" archives the done groceries it clears instead of deleting them. Archived Groceries leave the list for every member and are kept until the nightly cleanup ages them out. See the spec, "Archived Groceries".

**Blocked by:** `.scratch/household-boundary/issues/02-household-things-belong-to-the-household.md`

**Status:** done

- [x] **Archive:** `deleteDoneInStore` (`packages/db/src/repositories/groceries.ts`) and its router (`packages/trpc/src/routers/groceries/groceries.ts`) mark rows archived instead of deleting them. Labels stay as they are.
- [x] **Off the list everywhere:** the list read, pricing (`packages/trpc/src/routers/stores/pricing.ts`) and every other grocery read leave archived rows out. Realtime tells other members the rows left, as for a delete.
- [x] **Deletes stay deletes:** single delete and selection-mode Delete still hard-delete.
- [x] **Cleanup:** `deleteDoneGroceriesBefore` still deletes done, non-recurring rows older than `SCHEDULER_CLEANUP_MONTHS`, archived or not.
- [x] **Tests:** clearing keeps the rows and hides them from the list, pricing and a second member; single delete removes the row; the cleanup removes an old archived row and keeps a recent one. E2E: clear done on web, the list empties for both members.

## Comments

- Archiving is an `is_archived` flag (migration 0099); the repository function is now `archiveDoneInStore`, and it bumps the version, so a write queued against the old row answers stale. The procedure and every client label stay `deleteDone`; realtime publishes `deleted` with the archived ids.
- `ownGroceryIds` (via a new optional `kept` condition on `ownRowIds`) treats an archived row as gone, so every grocery write skips it as it would a deleted one.
- Reads that leave archived rows out: the list (and with it pricing and the create-merge candidates), `getGroceriesByIds`, the store grocery count and store delete (archived rows stay, losing their Store), inherited aisle links, an Ingredient's uses list and count, and the recurring due check (so it never revives an archived recurring row, as with today's deleted one). Kept as before: food re-pointing, merges, AI changes, upgrades, household moves, `ingredientIsNamed` (an archived row keeps its food alive), `findNewestGroceryNamed` (E2E-only), and lookups by id after the guard. No exports, recipe or plan reads touch groceries; mobile and offline go through the same procedures and the `deleted` event.
- Web has no per-recipe-section "Delete done" (recipe sections only offer Clear all, a hard delete); nothing changed there. An archived recurring row is not aged out by the cleanup, which still skips recurring rows as the ticket says.
