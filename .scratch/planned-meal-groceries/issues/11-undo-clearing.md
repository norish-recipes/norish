# 11: Undo after clearing groceries

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** a message with Undo after Delete done, Clear all and clearing the list, on both apps.

**Blocked by:** 00, 01, 05

**Status:** done

- [x] Undo brings the lines back under the same ids, with their Store, amounts, Purchase Amount, tick, recipe line, repeat and order. Because the ids are the same, their meals' shares work again.
- [x] It also takes back the Archived Groceries that clearing made, so a name isn't counted twice in Completions and usuals.
- [x] Only lines of the member's own household come back. A Store, recipe line or repeat that has gone since is left empty instead of failing the undo.
- [x] Undo offline follows the queued clear in the Outbox, in order. Undo twice restores once.
- [x] Other devices see the lines return through the existing events. Deleting a single line offers no Undo.
- [x] Clearing asks for no confirmation any more: the Undo replaces it. `shopping.md` no longer says clearing can't be undone.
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
- Review (at 249cb68ca: Standards Neon low; Spec Neon high on the checkboxes, shares and locks; Opus high on the client, offline and realtime, read from the code). Standards: no violations, no duplication, no leftovers of the confirmation, the new table covered wherever tables are listed. Sound: every checkbox but the docs one, the lock order, versions and events, the Outbox order, double Undo, the changed realtime test. All findings below are fixed in one round:
  - fix: an Undo of a second clear brings following back on a line that was not on the list when that clear ran and was renamed since (`restoreEndedShares` compares only the versions of lines present at the clear).
  - fix: a share deleted between the clear and the Undo (an add taken back) is not seen as a change, so the food follows again on the restored line only.
  - fix: clears are kept as long as old groceries (three to four months) for an Undo of 8 seconds. Decided: a clear is kept one day.
  - fix: a write to a restored line can overtake a queued Undo (clear online, Undo offline, then delete, tick or clear a restored line as the signal returns): the line or the whole list comes back afterwards, unannounced.
  - fix: an Undo that fails on a server error cannot be tried again; the failure message gets Retry.
  - fix: another toast covers the first Undo while its time runs out. No Undo is lost to another toast.
  - fix: an Undo that restores nothing (cleared elsewhere first, or already cleaned up) says nothing.
  - fix: VoiceOver is not told Undo exists and gets the same 8 seconds.
  - fix, decided by the gatekeeper, for Mike to veto: on the iPhone a tap on the text of a toast dismisses it; with an action on it, a near miss loses the Undo. A toast that carries an action is not dismissed by a tap on its text.
  - fix: the Maestro flow checks only that two lines are back, not their ids or that the open one is open; three comments run past two lines; a test helper sits between another helper and its comment.
  - accepted: any member of the household holding the clear's id can undo it; no endpoint gives the id out, so only the device that cleared has it.
  - not a finding here: `shopping.md` still says clearing cannot be undone; that is ticket 13's.
- Fix round 1 (the implementer): all eleven. Another toast covering an Undo: a covered toast's time stops and goes on with what it had left, on both apps (the newer clear's Undo taking back the older one would not have helped under any other toast). Only toasts with an action do this; the rest still run out under another.
  - With VoiceOver on, a toast with an action stays; the escape gesture (two-finger Z) dismisses it, as its text no longer does. The web cannot tell whether a screen reader is on: its alert reads the action too, and its time stops only while it has focus or the pointer.
  - An Undo that restores nothing is told only when it was sent live, not when Replay sent it.
  - Giving up following is strict: two clears of one food undone oldest first leave it unfollowed; newest first, as the toasts come back, follows again.
  - Not fixed, found on the way: deleting a Store with its groceries does not wait behind a queued Undo, so a restored line of that Store comes back unsorted.
- Fix round 2: deleting a Store waits behind a queued Undo of a clear, so the restored lines go with their Store (or move, where the member keeps them).
- Fix round 2: "No groceries came back" also shows when Replay sent the Undo, unless the clear itself was refused as stale: those lines never left, and the member hears "changed elsewhere". Two clears of one food undone oldest first staying unfollowed is accepted.
- Re-review of the fix rounds (at 07359db62: Neon high on the server, Opus high on the client, read from the code). Fixed at the cause: both share cases, the one-day retention, Retry on a failed Undo, no Undo lost to another toast, the VoiceOver announcement, the tap on a toast's text. Writes held behind an Undo are released when it is refused or parks. Found, all fixed in round 3:
  - fix: a third route where following returns: a line an earlier Undo restored, then unticked and deleted, is absent again at the second Undo and reads as unchanged.
  - fix: "No groceries came back" shows when they did, if the first answer was lost and Replay or Retry sends the Undo again.
  - fix: deleting a Planned Meal can still overtake a queued Undo, which then restores that meal's lines for a meal that is gone.
  - fix: pausing every covered action toast makes import toasts come back one after another (ten imports, some 50 s of old toasts; with VoiceOver each stays). Decided: only a toast whose action cannot be reached another way (Undo, Retry) pauses while covered and stays for a screen reader.
  - fix: the two-clears E2E test and the offline delete and clear replay cases pass on the old code too.
- The exit verify started at 07359db62 was cancelled for round 3; a fresh one follows it.
- Fix round 3, server: deleting or editing a line ends its ended shares for good (`ended_by` becomes the share's own id), so no Undo revives them; a clear stays after its Undo, marked undone, and an Undo sent again answers with its lines that are on the list, for Retry and Replay alike.
- Fix round 3, apps: a meal delete and a Store delete wait behind a queued Undo, and behind one still in flight (that gap was real for both); a write notes what it waits for as it is made, so two never wait for each other. Only a toast marked `onlyHere` (Undo, Retry) pauses while covered and stays for a screen reader.
- Fix round 3, tests: the two-clears E2E and the delete and clear cases, now in `meal-before-groceries.test.ts` and replayed to the end, fail with their bug put back. They could not in `offline-edit-replay.test.ts`, whose sends always queue.
- Re-review of round 3 (Neon medium, at ec02ec1da): nothing found in its five changes. The toasts that pause while covered and stay for a screen reader are the four with Undo or Retry (clear, failed undo, meal groceries added, failed add).
- Exit verify (Haiku, at ec02ec1da): six gates exit 0 (tests uncached); E2E: undo, add planned meals, planned-meal groceries and calendar planning 27 of 27 (three repeats), the offline folder 68 of 68 (two repeats), realtime 66 of 66 (three repeats), four grocery specs 15 of 15. Done. The one open box is the `shopping.md` line, which ticket 13 writes.
- Not checked: VoiceOver by hand; toasts on the unfolded Duo.
