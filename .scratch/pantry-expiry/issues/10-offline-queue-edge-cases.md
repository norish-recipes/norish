# 10: Pantry writes queued offline, five sequences that still go wrong

**What to decide:** whether these get fixed, and where. Ticket 03's third review (Astra, 2026-12-13) reproduced them after three fix rounds, each of which closed the earlier holes and opened none of these. Four of the five come from how the offline engine treats every entity, not from the Pantry hooks, so a Pantry-only patch would be a fourth round on the same ground.

**Blocked by:** 03

**Status:** wontfix

All five need a write queued offline or a housemate's change in the same moment. None loses data silently except 3 and 4.

1. **A reread while writes are Queued.** `use-realtime-subscription.ts:157` waits for live mutations only (`isMutating() === 0`). Queue "salt 3" from v1, reconnect, a fresh Cursor Mark arrives before Replay: the reread puts v1 back. Edit salt to 4: Replay stores 3 at v2 and parks 4 as stale. Also `recovery.ts:189` calls `tellConflicts()` before the drain is complete, which invalidates everything (`offline-controller.tsx:74`). The helper is as it was before ticket 03, so groceries behave the same way.
2. **A first read that started before Replay survives Recovery.** No cached list, an add Queued, the first `pantry.list` in flight. Recovery's `refetchQueries({ type: "active" })` (`offline-controller.tsx:63`) joins that read; its empty answer clears the invalidation and the screen stays empty until the next refetch.
3. **A late echo loses a removal.** Queue the removal of milk A; an old echo shows A again; add milk (folds into A on screen), remove A again. Replay deletes A, creates B, and takes the second removal as already done (`repositories/pantry.ts:474`). B stays, with no conflict.
4. **A conflict lets a removal through.** Queue an edit of milk from v1, then its removal, which names the optimistic v2 (`pantry-merge.ts:105`, `version + 1`). A housemate brings milk to v2 meanwhile. Replay parks the edit and accepts the removal, deleting the housemate's change. Groceries bump versions the same way.
5. **A folded add keeps the wrong version.** An add folds into an entry the screen didn't hold; the row settles on the server's id but not its version (`use-pantry-mutations.ts:106`). An edit before the reread lands sends the old version and is refused as "changed elsewhere".

**Options**

- [ ] Leave them: the Pantry is at least as safe offline as groceries are in 0.28.
- [x] One engine-level change for every entity: rereads wait for Queued writes of the same owner and household, and a queued chain stops trusting optimistic versions. Its own spec.
- [ ] Pantry-only: `pantry.add` answers the version too (5), Recovery cancels a running `pantry.list` before it refetches (2).

## Comments

- 2026-12-14: Mike picked the engine-level change, as its own spec. Nothing more is built for it in this spec, so this ticket closes here.

## Added 2026-12-14: two online sequences from the cross-model review

Both end right; each passes a state that never existed.

- A housemate folds two one-litre entries while a local write is pending. The update arrives before the removal, so the list shows 1+1, then 2+1, then 2 (`packages/trpc/src/routers/pantry/pantry.ts` near 106, `use-pantry-subscription.ts` near 50).
- Use up the last milk and restock 3 at once; a housemate adds a differently dated litre before the use-up reaches the server. Their add is held back, the old entry's removal empties the list, and the settle restores both (`use-pantry-subscription.ts` near 51).
