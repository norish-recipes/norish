# 10: Two grocery write races

**What to build:** Fix two races that are older than this spec and were found while reviewing ticket 02. Neither changes what a user sees when nothing races.

**Blocked by:** none

**Status:** done

## A. An add that merges is planned on a stale list (server)

`createGroceriesData` in `packages/trpc/src/routers/groceries/groceries-helpers.ts` reads the open lines and decides which adds merge, and to what amount, before it opens the transaction and takes `lockGroceryList`. Between the read and the write another member can change the line.

- [x] **Deleted or cleared meanwhile:** the add becomes its own new line instead of vanishing.
- [x] **Marked done meanwhile:** the add becomes its own open line; a done line is not added to.
- [x] **Another add merged meanwhile:** both amounts land (no lost update).
- [x] **Unchanged without a race:** what merges, the `created` / `updated` events and the answer are as now.
- [x] **A repeat inside one batch:** a food the batch adds new and names again gets both amounts on the one new line (the repeat used to be lost); a done new line is not added to.
- [x] **Every writer that removes or completes a line** is serialised with the merge, by the list lock or a row lock, and the ticket's comments say which.
- [x] **Tests:** an integration test per case above that fails on the current code (see `packages/trpc/__tests__/groceries/bulk-removals.integration.test.ts` and the warmed-pool note in the DB concurrency tests).

## B. A late create answer puts a removed row back (client)

In `packages/shared-react/src/groceries/use-groceries-mutations.ts` a create's answer is written to the list when it arrives. If a `deleted` event for that row arrived first, the row comes back until the next read.

- [x] **A create answer never adds a row a `deleted` event already removed**, for both create mutations and the recurring create. `removeGoneGroceries` already takes gone rows out of every waiting undo; use that one place.
- [x] **Every other answer that writes server rows** is checked for the same shape, and the comments say what was found.
- [x] **Tests:** a hook test that fails on the current code (see `packages/shared-react/src/groceries/__tests__/use-groceries-mutations.test.ts`).

## Comments

### A, server

- An add plans its merges inside the transaction, after `lockGroceryList`, from lines read there (`planAdds`). Every part's name is resolved before the transaction, so an add that merges now resolves its name too.
- Serialised by the list lock, not row locks (a row lock would deadlock the add against a Store delete). Delete, clear, toggle, mark all done and reorder already took it; Store delete, the recurring check and delete, and moving a line to a Store take it now. The list lock is always taken first.
- Left unlocked on purpose: the nightly cleanup (done lines only), the recurring uncheck (only reopens a line), and the writers that re-point a line's food or household (columns a merge does not write).
- Nothing inside a list-locked transaction reads through the global `db`: the Store-preference lookup for a new line takes `tx`. Twelve adds at once used to exhaust the pool.

### B, client

- One registry in `use-groceries-mutations.ts` (`markGone`, `awaitAnswer`, `stopAwaiting`): a `deleted` event marks its ids on every write still waiting, and a create's answer skips them. Grocery rows, recurring definitions and Stores use it.
- Answers checked: only the creates insert server rows. Update, toggle, reorder and Store-delete answers merge rows the cache already holds or only reread.
- A server row never replaces a cached row with a higher `version` (`mergeServerRows`, using `olderThanHeld`), for answers and grocery events alike. Store events still replace without a version check.

### Gatekeeper

- Fixed from review: the Store and recurring-definition siblings of race B; the lost in-batch repeat; the unlocked Store move; the pool stall; a done new line absorbing a repeat; a late answer overwriting a newer row; the duplicated version check.
- Rejected: scoping the gone registry by kind or household. Ids are client-minted UUIDs, so a grocery and a Store do not share one.
- Not fixed, older and outside groceries: text typed into a tag field while a Create is saving is wiped when the answer lands (`use-entry-picker.ts`). `1dd6afe20` only makes three TagPicker tests wait for the field's deferred clear.
- Exit: gates green, whole E2E 316 of 316 at `1dd6afe20`.
- Final review: a failed write's rollback no longer brings back a recurring definition (or a line's link to it) that a `recurringDeleted` event removed: `removeGoneGroceries` became `removeGone`, which strips gone groceries and recurring definitions from every waiting undo.
