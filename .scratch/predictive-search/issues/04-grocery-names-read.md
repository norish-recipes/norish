# 04: The household's grocery names

**What to build:** A read of the names the household has added and still keeps, ordered for Completions, available offline. See the spec, "Candidates and order".

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] **Read:** a `groceries.names` query through the groceries repository: every grocery the household still has, across the list (done and open, however it was added) and its Archived Groceries, one entry per folded name with its newest spelling, ordered by how many of the household's kept groceries carry the name, then by the newest of them.
- [ ] **Open names:** names still open on the list are left out on the client, from the list it already holds, so the read is not refetched on every tick.
- [ ] **Fresh and offline:** the read is invalidated when groceries are added or removed, including by another member, and is in the offline warm set (`packages/shared-react/src/offline/warm-set.ts`).
- [ ] **Hook:** a `packages/shared-react` hook both apps use, feeding the match rule (ticket 03) from the name `useParsedGroceryName` returns.
- [ ] **Tests:** order by count then recency, newest spelling wins, a second household's names never appear, an open name is skipped.
