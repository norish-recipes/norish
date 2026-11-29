# 04: The household's grocery names

**What to build:** A read of the names the household has added and still keeps, ordered for Completions, available offline. See the spec, "Candidates and order".

**Blocked by:** 02

**Status:** done

- [x] **Read:** a `groceries.names` query through the groceries repository: every grocery the household still has, across the list (done and open, however it was added) and its Archived Groceries, one entry per folded name with its newest spelling, ordered by how many of the household's kept groceries carry the name, then by the newest of them.
- [x] **Open names:** names still open on the list are left out on the client, from the list it already holds, so the read is not refetched on every tick.
- [x] **Fresh and offline:** the read runs again each time the user starts typing a name, and is in the offline warm set (`packages/shared-react/src/offline/warm-set.ts`), so offline the field answers from the last read.
- [x] **Hook:** a `packages/shared-react` hook both apps use, feeding the match rule (ticket 03) from the name `useParsedGroceryName` returns.
- [x] **Tests:** order by count then recency, newest spelling wins, a second household's names never appear, an open name is skipped.

## Comments

- `groceries.names` answers just the ordered names. One repository read (`listGroceryNames`) groups by written name over the list and Archived Groceries; `mergeGroceryNames` in `packages/shared/src/lib/grocery-names.ts` folds, sums and orders (ties by name).
- Freshness is on use: the names are read again each time the user starts typing a name, not per letter and not while the field holds none. Offline they come from the warm set and the persisted cache. No realtime event touches them.
- `useGroceryCompletions(raw)` returns `Completions` whose fills are the typed text exactly as typed, amount kept. A name the parser moved off the end of the text ("milk 2") offers nothing rather than a fill that would drop the amount, and so does a field holding only an amount ("2"). The parser reads "2x mi" as the name "x mi", so nothing is offered; the parser is left alone.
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

### Review round 2

1. The names are read when needed, not kept fresh by events. The names invalidations, the rename rule and the names key in the live lists are gone. Tests: one read when a name is started, none per letter, one more after clearing, none for list changes with no name typed, cached names offline, the names in the warm set.
2. The hook no longer rewrites typed text. The name must be the literal end of the field text; one the parser normalised ("2,5% mi") offers nothing. Test: "2 2,5% mi", and every fill starts with the text as typed.

### Gatekeeper

- Decided by the gatekeeper after two review passes on event-driven freshness: the names are read each time the user starts typing a name, with no realtime wiring. The checkbox was reworded to match.
- Rejected: reading both tables in one snapshot (a clear landing between the two reads skews one response and the next read corrects it); "2 l" offering "2 lemon" (the user may be typing "2 lemons"); names staying offered after the nightly cleanup; the `as User` / `as never` casts in the trpc test.
- Round 2 had no third review; the whole-branch review reads it again. Exit gate green at e31d7197e.
- Final review: a Warm Set read keeps the warm lifetime however it was first made: `withWarmGcTime` raises an existing query's `gcTime`, since a fresh one answers unfetched (the names read first made by typing was collected and dropped from disk).
- Final review: a household change already drops the cached names, held and stored: `createCacheManager`'s household watch (`resetHouseholdCopy`) removes every inactive read outside `ACCOUNT_OWN` (user, household, site tokens, CalDAV) and clears the stored copy, so no inactive read keeps the former household's answer. The household-change test now covers `groceries.names`.
- Final review round 2: `setOptions` keeps a removal timer already set, so `withWarmGcTime` raising `gcTime` did not save the names; every Warm Set read now gets the warm lifetime from `setQueryDefaults` when the query is built, and that change is reverted.
