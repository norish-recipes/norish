# 02: Bulk removals archive groceries

**What to build:** every action that removes more than one grocery at once deletes the groceries and remembers each as an Archived Grocery, open or done. Archived Groceries live in their own table, so the list, pricing and realtime behave as for any delete. They are kept until the nightly cleanup ages them out. Deleting one grocery remembers nothing. See the spec, "Archived Groceries".

**Blocked by:** `.scratch/household-boundary/issues/02-household-things-belong-to-the-household.md`

**Status:** done

- [x] **Table:** `archived_groceries` (`packages/db-schema/src/schema/archived-groceries.ts`, migration 0099) holds the household, the name and the grocery's `createdAt` and `updatedAt`. It cascades with the household and moves with it on a join.
- [x] **Clear:** `groceries.clear` takes every bulk removal: Delete done, Clear all, clearing the list. Delete done names its Store, and the server removes a line only while it is done and in that Store. Deleting a Store with its groceries remembers them too. Labels stay as they are.
- [x] **One path:** `deleteGroceriesAt` deletes at the given versions under a condition and remembers what it deleted, in the same transaction. `deleteGroceryByIds(..., { remember: true })` and both branches of `deleteStore` use it. A Store delete without a snapshot, or with an empty one, deletes every grocery now in the Store, as at 5861b6307.
- [x] **Deleting one deletes:** `groceries.delete` remembers nothing. It deletes one grocery from its delete action. The undo of a Pantry add also calls it, for every row that add made.
- [x] **Offline:** a clear queued by this version replays as `groceries.clear`, with Delete done's Store condition. A `groceries.deleteDone` queued before the upgrade has no procedure any more, so it is parked and its groceries stay on the list until the user clears again (open with the maintainer; no shim).
- [x] **Cleanup:** done, non-recurring groceries older than `SCHEDULER_CLEANUP_MONTHS` by `updatedAt`, as before, and Archived Groceries older than the same cutoff.
- [x] **Tests:** each bulk action removes the groceries for every member and from pricing, and writes Archived Groceries with the right name and dates; single delete writes none; offline replay; the cleanup; another household; household deletion and joins; the migration on a database at 0098. Each bulk action and a single delete through its own entry point on web and mobile. E2E: Delete done and Clear all on web.

## Comments

### Current state (2026-11-28)

- Built as above. Bulk removals hard-delete exactly as a delete did (same version and stale handling, same `deleted` event) and write one Archived Grocery per deleted grocery with a name.
- Bulk actions: web store and recipe-section Clear all, the header's Clear list, Delete done; mobile section Clear all (store and recipe), Clear list, Delete done; deleting a Store with its groceries on both. Neither app has a selection mode.
- `groceries.deleteDone` is replaced by `groceries.clear`. The action is named "clear" in the router, the mutations and both apps, because the Offline Status modal shows the procedure name. "Archived Grocery" stays the name of what is remembered.
- Removed in review round 3: the lost-merge recovery (an add whose merge line was deleted meanwhile became its own line). It was written for the flag design, changed how repeats in one batch add up and still had races. Adds merge exactly as before the ticket. That race is older than this ticket and goes to the maintainer as its own item.
- Kept from review: a rollback, including a failed Store delete's, never restores rows a `deleted` event removed.
- Removed earlier: the `is_archived` column and its contract field, `grocery-on-list.ts` and its guards, the extra `ownRowIds` condition, the Store lookup filter and the retention special case.
- Open: older installed clients calling the removed `deleteDone` are a question for the maintainer; no shim.

### Review round 3

1. Delete done checks on the server again that each line is done and in its Store, online and on replay.
2. No change: the list shows `groceries.name` (`grocery.name || t("unnamedItem")`, and groups use `getDisplayName(firstItem.name)`), and `readerColumns` reads that column as is. So the remembered name is the shown name.
3. The lost-merge recovery is gone; the add and merge path is as at 5861b6307.
4. The procedure is `groceries.clear`, and the action is named "clear" throughout.
5. `deleteGroceriesAt` is the one delete-and-remember loop, for clears and Store deletes.
6. Tests for each bulk action and a single delete through their entry points, web and mobile. The pricing test goes through Delete done.
7. Docs: the Pantry undo, and how a name is remembered and counted.

### Review round 4

1. `deleteStore` without a snapshot deletes through `deleteGroceriesAt` too. An empty snapshot still means "every grocery in the Store", as at the base, so it stays.
2. The entry-point tests press the real section menus, confirm modal, edit panel or sheet and Store delete modal. Stubbed only where native: mobile's iOS menu view, drag list, navigation bar and sheet header.
3. Offline wording: a clear queued by this version replays as `groceries.clear`; a pre-upgrade `groceries.deleteDone` is parked.

### History

- The first version kept Archived Groceries as `groceries` rows behind an `is_archived` flag. Three review rounds kept finding reads and writes that missed the flag, so on 2026-11-28 they moved to their own table and the flag went.

### Gatekeeper

- Decided by Mike on 2026-11-27: every bulk removal remembers, deleting one grocery is the only hard delete. Neither app has a selection mode for groceries.
- Decided by the gatekeeper after three review passes on the flag design: Archived Groceries live in their own table; the groceries table holds only what is on the list.
- Rejected: restricting `groceries.delete` to one id (Pantry undo deletes the rows one add made); renaming the `deleted` event and `deletedGroceryIds`; the `as User` / `as never` casts in the trpc tests (no shoehorn there).
- Open for Mike: older installed clients and a `groceries.deleteDone` queued before the upgrade (parked, no shim); the race older than this ticket where an add merges into a line another member deletes at that moment and is lost (wants its own ticket: plan the merge inside the transaction); a delayed create response re-inserting a row after its removal event.
- Exit gate green at 275a69b1a, the four realtime E2E tests included.
