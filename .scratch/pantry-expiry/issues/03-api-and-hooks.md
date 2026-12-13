# 03: API, realtime and the shared hooks

**What to build:** both apps can add, edit, use up and remove, online and offline, and a housemate's change shows at once. See the spec, "API".

**Blocked by:** 02

**Status:** done

- [x] `pantry.add` takes an optional amount, unit and expiry date and answers the id of the entry it ended up in. New procedures edit an entry, use one up and remove a food. Another household's entry is refused. No REST endpoint.
- [x] An edit of a stale version is refused and, replayed from the outbox, is parked as a conflict like any other (ADR-0004).
- [x] A realtime update event. Applying any event twice, or an older version after a newer one, changes nothing.
- [x] Hooks in `packages/shared-react/src/groceries`: optimistic by the same folding rule as the server, queued offline. The tentative row settles on the server's id when the add was folded.
- [x] Putting a run-out food on the groceries carries its last amount and unit.
- [x] **Tests:** router and hook tests, with a folded add, two adds in a row and a replayed edit.

## Comments

- Procedures: `pantry.edit`, `pantry.markUsedUp` (the compiler reads a `useUp` property as a hook) and `pantry.remove`, which keeps its `{ id }` input and takes out the whole food that entry belongs to, so queued removes and foods typed offline still work. `deletePantryIngredient` is gone; `removePantryFood` now takes an entry id.
- `markUsedUp` carries the version too, beyond the ticket: a run-out entry is restocked under its id, so a replayed use-up could otherwise finish a housemate's fresh stock. An entry already gone or run out is a no-op.
- `edit` and `markUsedUp` answer `{ success, stale, id }`, the id being the entry left. Where that (or an add's id) isn't the entry the hook showed, the hook reads the Pantry again once no write is pending.
- Amounts are 0.001 to 9999999.999, what the column holds; 0 is refused. A text naming several foods gives each the amount, unit and date.
- An update of an entry the screen doesn't hold is left out, and an add announced after its removal is ignored. Adds still overlap, as groceries' creates do; edits, use-ups and removes go one at a time and join the engine's timed writes.
- Nothing left undone. `pantry.onUpdated` was added to the first-paint E2E's subscription list; that E2E has not been run.
- Gatekeeper, 2026-12-13: implemented by Opus in f76e22316..a7d4684a5; reviewed by Haiku (standards), Neon and Opus (spec). Dispositions:
  - fix (bug): a use-up of an entry that is gone answers success; it answers stale (an entry can vanish by folding). Already run out stays a no-op.
  - fix (bug): `remove` checks no version, so a replayed remove deletes stock a housemate restocked under the same id. It carries the entries it saw; a food that changed since is stale. An id that is gone is a no-op, not `NOT_FOUND` (also unbreaks `maestro-seed.mjs:161`). The old `{ id }` shape stays valid for the released iPhone app.
  - fix (bug): folded amounts can overflow the column (500); year 0 passes zod and fails in Postgres.
  - fix (bug): adds overlap with the versioned writes, so an edit right after an add is refused as stale and wiped, and settling a tentative row can delete the server's row. All Pantry writes go one at a time.
  - fix (bug): an update event for an entry not yet on screen is dropped, leaving the older version; subscriptions write into an unread cache.
  - fix (verify): a rollback's reread doesn't wait for queued Outbox writes; `noteWriteStart` misses under `projectedMutation`, so a write waiting across a household switch is stamped with the new household; `undefined` coalesced to `[]` skips `cancelQueries`.
  - fix: the replay test's fake server answers as the router does, with cases for remove, an add folded elsewhere, a gone entry, and add + edit + use-up on a tentative id.
  - fix: the hook's `entriesOfFood` copies `pantryIngredientFor`'s branch; one applier for the three `plan.action` switches; the router's repeated ownership guard; amount/unit/date as one type passed once; names (`PantryEntryEdit` for adds, two `entryOf`s, `removePantryFood` taking an entry id); the four-line test comment; `as never` casts; the relative import in the zod contract.
  - fix (verify): the hook's `version + 1` and the removed-ids `WeakMap` stay only if groceries' merges do the same or need the same.
  - reject: an offline plain add replayed on a later day folds by the server's date at write time. That is ticket 02's rule; the hook reads the Pantry again when the answer names another entry.
- Fixes, 2026-12-13: `pantry.remove` takes `{ id, seen?: { id, version }[], tentative?: boolean }`; `{ id }` alone works as before. It answers `{ success, stale, id: null }`. `tentative` says an add of the food was unanswered, so an id the server never stored is stale rather than done.
- A queued edit, use-up or removal naming a tentative id the server folded away is stale and parked as Conflicted, never applied to the surviving entry. Online it says "changed elsewhere" and reads the Pantry again.
- Tombstones stay, as one map per cache (`goneEntriesOf`): a removal carries no version and has its own subscription, so a late add or update would bring the entry back. `version + 1` stays too; groceries' edits do the same. This replaces the notes above on updates being left out and adds overlapping.
- Gatekeeper, 2026-12-13, fix round 1 (a9ec0a59d..3c9e891b4) re-reviewed by Neon. The server side, the overflow refusal, the serial writes, the event permutations, household pinning and the refactors hold. Dispositions:
  - fix (bug): local tombstones and the hand-built take-back leak three ways (`unmark` clears other writes' marks; a local mark drops a housemate's update and the rollback restores the old row without rereading; a reread wipes Queued writes). Changed by mechanism, not patched: only the server's removals leave a tombstone, a failed or surprising write reads the Pantry again, and a reread waits for live and Queued writes alike.
  - fix (bug): a live Pantry write can overtake Queued ones (a live restock folds into stock a queued use-up was about to finish). Pantry writes join the gate `outbox-link.ts` already has for `recipes.update`.
  - fix: `pantry.remove` ignores `tentative` when `seen` is left out; the fake server and the router count duplicate `seen` ids differently.
  - ask (Mike): a remove queued offline for a food added offline parks as a conflict forever if a housemate deletes that food between the two replays. The food is gone either way; the conflict can be dismissed. Left as built.
- Fixes, round 2, 2026-12-13 (7bb57257f..c9f9d4e2a). The rule: a write that fails, is stale or ends up in another entry than shown undoes nothing by hand. It reads the Pantry again once no write is live or Queued (`onceWritesSettle`, which every entity's rereads use; Parked writes hold nothing back).
- Only a removal event or an answer saying an entry is gone leaves a tombstone, and nothing takes one away. An event for an entry the screen lacks is merged at once when no write is live or Queued, and otherwise leads to a reread after they settle.
- A Pantry write made while another is Queued joins the queue behind it, through the gate `recipes.update` uses (`orderedWrites`). Until the reread, a failed write's change stays on screen. `pantry.remove` honours `tentative` without `seen` and refuses an entry named twice.
- Gatekeeper, 2026-12-13, fix round 2 (7bb57257f..c9f9d4e2a) re-reviewed by Neon. Sequences A, B and C hold, the gate can't deadlock, tombstones can't hide a live row, `pantry.remove` agrees on router, repository and fake. Dispositions:
  - fix (bug): the shared settle helper drops a reread when a fetch starts while it waits; a failed write whose list is unobserved loses its reread on remount; the helper's Queued check ignores sign-out and household. The "reread only when something went wrong, through a helper every entity shares" design is the cause. Replaced: the Pantry list is invalidated whenever the last live Pantry write settles, and the shared helper goes back to what it was, so other entities are untouched.
  - fix: the test of sequence C never fails its edit; two new `as never` casts in `pantry-convergence.test.ts`.
  - ask (Mike): Recovery's refetch after Replay (`offline-controller.tsx:56`, in 0.28.0 already, every entity) can put an older version on screen while a live write is in flight, so a follow-up edit is refused as "changed elsewhere". Not from this ticket. Left as is.
  - Two fix rounds didn't converge, so this round goes to the next model on the ladder (Neon), reviewed by Opus.
- Gatekeeper, 2026-12-13: Neon's quota ran out mid-round (resets in 66 hours), leaving uncommitted edits in ten `shared-react` files. Opus (high) finishes the round on top of them; Astra 6.3 reviews it in Neon's place.
- Fixes, round 3, 2026-12-13. The rule: whenever a live Pantry write settles, however it ended, and no other is live, `pantry.list` is cancelled and invalidated; nothing is undone by hand or tracked. The cancel covers what the invalidation alone doesn't: a first read, or one still running off screen. The shared reread helper is as it was before round 2.
- Queued writes lead to no reread until Recovery has drained them; it then marks `pantry.list` invalid too, so a Pantry not on screen is read once shown. An event for an entry the screen lacks is left out while a Pantry write is live, and merged otherwise, so a late echo can show an entry Queued as removed until the queue drains.
- Gatekeeper, 2026-12-13, fix round 3 (99e67c5e2, 3030892f4) reviewed by Astra 6.3. The earlier sequences hold, the shared helper is back to its pre-ticket state, the settle invalidation is covered by 11 tests. It reproduced five further sequences, all with writes Queued offline or a housemate changing the same entry in the same moment. Disposition for all five: ask (Mike), written up as ticket 10. No fourth round: three rounds each closed what the last review found, and four of the five sit in the offline engine every entity shares.
- Gatekeeper, 2026-12-13: exit gates green at 3030892f4. Done: f76e22316..3030892f4, with ticket 10's five sequences open for Mike.
