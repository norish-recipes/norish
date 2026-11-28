# 10: Two grocery write races

**What to build:** Fix two races that are older than this spec and were found while reviewing ticket 02. Neither changes what a user sees when nothing races.

**Blocked by:** none

**Status:** ready-for-agent

## A. An add that merges is planned on a stale list (server)

`createGroceriesData` in `packages/trpc/src/routers/groceries/groceries-helpers.ts` reads the open lines and decides which adds merge, and to what amount, before it opens the transaction and takes `lockGroceryList`. Between the read and the write another member can change the line.

- [ ] **Deleted or cleared meanwhile:** the add becomes its own new line instead of vanishing.
- [ ] **Marked done meanwhile:** the add becomes its own open line; a done line is not added to.
- [ ] **Another add merged meanwhile:** both amounts land (no lost update).
- [ ] **Unchanged without a race:** what merges, how repeats inside one batch add up, the `created` / `updated` events and the answer are as now.
- [ ] **Every writer that removes or completes a line** is serialised with the merge, by the list lock or a row lock, and the ticket's comments say which.
- [ ] **Tests:** an integration test per case above that fails on the current code (see `packages/trpc/__tests__/groceries/bulk-removals.integration.test.ts` and the warmed-pool note in the DB concurrency tests).

## B. A late create answer puts a removed row back (client)

In `packages/shared-react/src/groceries/use-groceries-mutations.ts` a create's answer is written to the list when it arrives. If a `deleted` event for that row arrived first, the row comes back until the next read.

- [ ] **A create answer never adds a row a `deleted` event already removed**, for both create mutations and the recurring create. `removeGoneGroceries` already takes gone rows out of every waiting undo; use that one place.
- [ ] **Every other answer that writes server rows** is checked for the same shape, and the comments say what was found.
- [ ] **Tests:** a hook test that fails on the current code (see `packages/shared-react/src/groceries/__tests__/use-groceries-mutations.test.ts`).

## Comments
