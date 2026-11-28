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

- `groceries.names` answers just the ordered names. The database groups by written name per table (`listGroceryNames`, `listArchivedGroceryNames`); `mergeGroceryNames` in `packages/shared/src/lib/grocery-names.ts` folds, sums and orders (ties by name).
- Freshness is two paths: this member's writes invalidate on settle (create, update, recurring, delete, clear, Store delete with groceries), and realtime events do for others (create, delete, recurring create, rename). A tick or reorder invalidates nothing.
- `useGroceryCompletions(raw)` returns `Completions` whose fills are the whole field text, amount kept. A name the parser moved off the end of the text ("milk 2") offers nothing rather than a fill that would drop the amount.
- The open-name filter folds both sides with `foldName`. Nothing was left undone.
