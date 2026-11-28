# 04: The household's grocery names

**What to build:** A read of the names the household has added and still keeps, ordered for Completions, available offline. See the spec, "Candidates and order".

**Blocked by:** 02

**Status:** ready-for-agent

- [x] **Read:** a `groceries.names` query through the groceries repository: every grocery the household still has, across the list (done and open, however it was added) and its Archived Groceries, one entry per folded name with its newest spelling, ordered by how many of the household's kept groceries carry the name, then by the newest of them.
- [x] **Open names:** names still open on the list are left out on the client, from the list it already holds, so the read is not refetched on every tick.
- [x] **Fresh and offline:** the read is invalidated when groceries are added or removed, including by another member, and is in the offline warm set (`packages/shared-react/src/offline/warm-set.ts`).
- [x] **Hook:** a `packages/shared-react` hook both apps use, feeding the match rule (ticket 03) from the name `useParsedGroceryName` returns.
- [x] **Tests:** order by count then recency, newest spelling wins, a second household's names never appear, an open name is skipped.

## Comments

- `groceries.names` answers just the ordered names. One repository read (`listGroceryNames`) groups by written name over the list and Archived Groceries; `mergeGroceryNames` in `packages/shared/src/lib/grocery-names.ts` folds, sums and orders (ties by name).
- Freshness is realtime only: created, deleted, recurring created and a rename invalidate the names, for the acting member too, and a reconnect rereads them with the list. A member's own writes invalidate nothing, as the event reaches them as well. A rename is spotted by a name the names do not hold, since the member's own edit is already in the list when its event arrives. A tick or reorder invalidates nothing.
- `useGroceryCompletions(raw)` returns `Completions` whose fills are the whole field text, amount kept. A name the parser moved off the end of the text ("milk 2") offers nothing rather than a fill that would drop the amount, and so does a field holding only an amount ("2"). The parser reads "2x mi" as the name "x mi", so nothing is offered; the parser is left alone.
- The open-name filter folds both sides with `foldName`. Nothing was left undone.

### Review round 1

1. Own-write invalidation removed; realtime events are the one source. Every write that changes names publishes an event the acting member handles; a rename needed the handler fixed. Test: one add reads once, an amount edit none, a rename once.
2. The names invalidation is written once, in the subscription.
3. `listGroceryNames` reads both tables through one helper; the archived copy is gone.
4. The hook folds with `foldName` only.
5. The order test uses a tie where the newer name sorts later; it fails without the recency comparison.
6. Tests for "2 Mi", "2 l mi", "2x mi" and "2"; an amount-only field offers nothing.
7. One import path and a debug log in the `names` procedure; the arrow in the JSDoc is words. The five test files repeat the `["groceries", "names"]` key by hand: the package has no shared query-key mock, so they stay.
8. Ticket 08 notes the offline add-then-clear case.
