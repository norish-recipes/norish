# 11: Undo after clearing groceries

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** a message with Undo after Delete done, Clear all and clearing the list, on both apps.

**Blocked by:** 00, 01, 05

**Status:** ready-for-agent

- [x] Undo brings the lines back under the same ids, with their Store, amounts, Purchase Amount, tick, recipe line, repeat and order. Because the ids are the same, their meals' shares work again.
- [x] It also takes back the Archived Groceries that clearing made, so a name isn't counted twice in Completions and usuals.
- [x] Only lines of the member's own household come back. A Store, recipe line or repeat that has gone since is left empty instead of failing the undo.
- [x] Undo offline follows the queued clear in the Outbox, in order. Undo twice restores once.
- [x] Other devices see the lines return through the existing events. Deleting a single line offers no Undo.
- [ ] Clearing asks for no confirmation any more: the Undo replaces it. `shopping.md` no longer says clearing can't be undone.
- [x] New strings in every locale. **Tests:** API, offline replay, and E2E and Maestro for clear and undo.

- From ticket 05's round 4 review (2026-12-28), for whoever builds this: setting `ended_by` back to null and following the meals again is not enough to undo a clear.
  - A clear marks surviving shared lines `mixed`, and nothing sets that back: meal A (a line shared with meal B, and a line of its own) clears its own line, undoes, then both meals are deleted, and B's 500 g stays on the shared line for good. Expected: 0 g.
  - A surviving open line deleted or renamed between the clear and the undo is skipped by `settleRemovedLines` and `endRenamedShares` (both read only shares with `ended_by` null), so the undo brings back following for a food the member has since deleted, or scales a renamed line with the old food's meal.
  - Simplest that holds: the undo puts the cleared lines and their shares back exactly as they were, and gives up (restores the lines without following) for a food whose other lines changed in between.
- Since then (ticket 05 rounds 6 to 8, 2026-12-28) the share model is: each share has `held` and its own `cut`; a ticked line that is cleared leaves a share that counts as bought, with `ended_by` naming the cleared line; unticking a line settles its meals at once (`holdMealsOn` before the write, `followUnticked` after). For an undo of a clear: set `ended_by` back to null where it names a restored line (`held` and `cut` are still on the row), then bring those meals to their current servings with `followMealTx`. Lines come back ticked as they were, so no untick settling runs. `mixed` is still not reset: the first case above stands.

## Comments

- Built (1393a6c34 server, 4d51ed879 apps, 09d483b1f browser and Maestro tests, 2026-12-28). A clear carries an id the app mints; the server keeps what it took (lines, shares, archived names, `mixed` marks) in a new table, `grocery_clears`, until the Undo (`groceries.undoClear`) or the nightly cleanup of old groceries.
- Decided: restored lines come back one version on, so writes queued behind the Undo still match. The message counts the lines ("2 groceries cleared").
- Decided: a food follows its meal again only when its other lines and shares are as the clear left them; otherwise its lines return without following. Lines of a meal deleted since return too, unfollowed. `mixed` is set back where the clear set it.
- Deviation: deleting a Store with its groceries still offers no Undo; the ticket names only the three clears.
- Left: the `shopping.md` half of the confirmation box, for ticket 13. The confirmation itself is gone on both apps.
