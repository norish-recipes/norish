# 02: Bulk removals archive groceries

**What to build:** every action that removes more than one grocery at once deletes the groceries and remembers each as an Archived Grocery, open or done. Archived Groceries live in their own table, so the list, pricing and realtime behave as for any delete. They are kept until the nightly cleanup ages them out. Deleting one grocery remembers nothing. See the spec, "Archived Groceries".

**Blocked by:** `.scratch/household-boundary/issues/02-household-things-belong-to-the-household.md`

**Status:** done

- [x] **Table:** `archived_groceries` (`packages/db-schema/src/schema/archived-groceries.ts`, migration 0099) holds the household, the name and the grocery's `createdAt` and `updatedAt`. It cascades with the household and moves with it on a join.
- [x] **Archive:** `groceries.archive` takes every bulk removal: Delete done, Clear all, clearing the list. Deleting a Store with its groceries remembers them too. Labels stay as they are.
- [x] **One path:** `deleteGroceryByIds(..., { archive: true })` and `deleteStore` delete as before and call `rememberArchivedGroceries` in the same transaction.
- [x] **Deleting one deletes:** `groceries.delete` is only called for one grocery (its delete action, and the undo of a Pantry add) and remembers nothing.
- [x] **Offline:** a queued bulk removal replays as `groceries.archive`.
- [x] **Cleanup:** done, non-recurring groceries older than `SCHEDULER_CLEANUP_MONTHS` by `updatedAt`, as before, and Archived Groceries older than the same cutoff.
- [x] **Tests:** each bulk action removes the groceries for every member and from pricing, and writes Archived Groceries with the right name and dates; single delete writes none; offline replay; the cleanup; another household; household deletion and joins; the migration on a database at 0098. E2E: Delete done and Clear all on web.

## Comments

### Current state (2026-11-28)

- Built as above. Bulk removals hard-delete exactly as a delete did (same version and stale handling, same `deleted` event) and write one Archived Grocery per deleted grocery with a name.
- Bulk actions: web store and recipe-section Clear all, the header's Clear list, Delete done; mobile section Clear all (store and recipe), Clear list, Delete done; deleting a Store with its groceries on both. Neither app has a selection mode.
- `groceries.deleteDone` is replaced by `groceries.archive` (no store or done filter; versions guard it).
- Kept from review: an add whose planned merge line is deleted meanwhile becomes its own line, without a Store if that was deleted too; a rollback, including a failed Store delete's, never restores rows a `deleted` event removed.
- Removed: the `is_archived` column and its contract field, `grocery-on-list.ts` and its guards, the extra `ownRowIds` condition, the Store lookup filter and the retention special case.
- Open: older installed clients calling the removed `deleteDone` are a question for the maintainer; no shim.

### History

- The first version kept Archived Groceries as `groceries` rows behind an `is_archived` flag. Three review rounds kept finding reads and writes that missed the flag, so on 2026-11-28 they moved to their own table and the flag went.
