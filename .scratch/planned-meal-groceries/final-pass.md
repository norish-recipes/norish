# Groceries that follow the planned meals: final pass

Run of 2026-12-28 on `rc/0.29.0`, `154018721..74a18b6c0`, unpushed.

## State

- Done: tickets 00 to 13. Ticket 13 keeps one unticked box, which is Mike's: closing #753, #833, #820 and #667 and answering D#577 once 0.29.0 is out.
- Gates on `74a18b6c0`: `deps:cycles`, `format:check`, `lint`, `typecheck`, `turbo run test --force` and `build` all exit 0; docs format and docs build exit 0.
- E2E under `CI=1 TZ=UTC` on `74a18b6c0`, as CI shards it: 134, 101, 120 and 89 passed (444), none failed, flaky or skipped; base path 12 passed.
- Maestro, by the fixers, not as one suite run: `groceries-planned-meals`, `planned-item-servings`, `planned-meal-groceries`, `groceries-usuals`, `groceries-several`, `groceries-tick-clear`.
- Migrations 0109 to 0115. The local dev database has run up to 0110.

## Final review findings

Three whole-branch reviewers on `f42495e03` (Standards Neon low, Spec Opus high, cross-model Neon high), then one fix round. The fix round was not re-reviewed.

Fixed:

- A meal whose added lines were all renamed showed as not added, and Add bought it again (`70a9ae76e`).
- One Add of planned meals turned recipe foods into usuals. Archived Groceries now record whether a line was written by hand, and only those count (`74a18b6c0`, migration 0115).
- By groceries rounded combined totals differently from the list (`3b7a9a2ed`).
- Store preferences were read and indexed once per line under the list lock (`bd14533fc`); a removed line's shares end in one statement (`e96fff8e1`).
- No index on the column every clear and undo filters by (`db78e7bdb`, migration 0114).
- A second Undo of a clear could overtake a queued one (`0103ce7ee`).
- "0×" read as a food named "0×" (`26912c279`). The reported "3×" case did not reproduce and has regression tests now.
- A hand-written `useCallback` this branch added (`ee3bd5530`); the planned toast's time written twice (`28338061b`); `plannedRecipePath` renamed to the glossary's term (`e4eb2d40f`); the clear's undo of shares moved out of `meal-shares.ts` (`3ff351101`).

Rejected:

- The `sql` version increment in `recurring-groceries.ts` and the `useMemo` in the mini calendar: both older than the branch.
- Splitting `use-meal-groceries.ts`: one hook is one interface for both apps.
- Squashing migrations 0109 to 0113, of which two drop columns 0109 created: the dev database has run some of them.

## For Mike to veto

Ticket 05, the shares:

- Unticking a line settles its meals at once, so an untick can change a line's amount, or remove it when other ticked lines cover the meal.
- Typing the old number back does not undo a hand cut; the raise counts as the member's own amount.
- A hand cut takes the member's own part of a line first, so deleting the meal can remove that line.
- A line that was only for one meal goes with that meal even when its number was raised by hand.
- Bought too much, the meal added again, then a raise: the new line can drop (6 of 10,000 generated runs); the total ends right.
- Which of two lines in different Stores holds an amount can differ by route; totals are equal.
- A recurring line the scheduler reopens keeps its own amount and follows no meal.
- The list lock shares the ingredient-tree lock, so grocery writes wait while the catalogue refresh, the nightly sweep or a household move commits. Not measured.

Tickets 06 and 07, the panel:

- Servings changed in the panel are saved when made; a refused change stops the add with "Not saved: it changed elsewhere first".
- On the iPhone the empty and failed states open at the usual sheet height, and "Added" may wrap under a long day.

Ticket 11, Undo and the toast:

- A tap on the text of a toast that carries an action no longer dismisses it on the iPhone.
- Only Undo and Retry toasts pause while another toast covers them and stay for a screen reader.
- A clear is kept one day on the server; the apps offer Undo for 8 seconds.
- Two clears of one food undone oldest first leave it not following its meal.

Final pass:

- Usuals count only lines written by hand. Lines archived before the column count as written.

Docs:

- The recipe photos in the iPhone screenshots come from the local prod copy's imported recipes.

## Not checked

- VoiceOver's speech on a real iPhone, and real dimming for Keep screen on.
- Toasts on the unfolded Duo; Retry on the failed-add toast on a device.
- The whole Maestro suite in one run.
- The migrations on a copy of a 0.28 database with data (read by two reviewers, not run).

## Follow-ups, not from this run

- Three deadlocks between a recipe edit or the delete of an unplanned recipe and a clear, a tick, a rename that splits a line or an alias removal. Older than the branch.
- Realtime's repeating-grocery E2E test cannot run alone; it needs the file's first test.
- GitHub #667 (a contributor's PR) overlaps ticket 08.
- Shared-plan entries show servings since ticket 03.
- The iPhone sheet's title "Edit Planned Recipe" is neither sentence case nor the glossary's term. Older than the branch.

## Device round 1 (build 19, 2026-12-29)

Pushed 2026-12-28 at `2e7c31034` (CI green, `v0.29.0-rc.13`, iOS 0.28.0 build 19 uploaded). Mike's findings on build 19, fixed in `d56f636b1..6f4918922` (35 commits, not pushed when written):

- **iPhone header.** In Dutch the title "Boodschappen" left no room, so iOS moved the gear and the avatar into its own "…" menu. A tab root's title now shrinks to fit (`d56f636b1`); checked in all 20 languages on the iPhone 17e. Every device check of the run had been in English.
- **Adding planned meals offline.** The panel blocked Add offline ("Adding needs a connection"), by the canvas's offline board. Add and the servings stepper now work offline; the add is Queued and sent on reconnect.

Seven fix rounds and six reviews followed, because the change reached the Outbox:

- While Offline, a write built for the Outbox is stored at once instead of after a failed send. Single grocery adds share the grocery scope and are timed, so a later delete, tick or rename of a line is sent after its add.
- "Groceries added" shows only once the add is stored or answered.
- A late add of a meal another device already added leaves out the foods that device added, by recipe line and name.
- A recipe line that is gone no longer refuses an add: its food lands with a share that is already ended.
- A read that has not answered in 5 seconds gives way to what the device holds. What a read did not deliver by then stays as first shown until the panel is opened again.
- Text typed before the household is first read is kept (an older bug, seen as a flaky `pantry-expiry` test).

Final verify (Haiku) at `6f4918922`: six gates exit 0 (18,334 tests, uncached); E2E shards 138 + 101 + 121 + 89 = 449 passed, 0 failed, 0 flaky; base path 12 passed.

### For Mike to veto

- A long tab title gets smaller instead of being cut off ("Boodschappen" 34 to about 26 px on the 18 Pro).
- Quick grocery adds are sent one at a time. On a slow connection, closing the app can lose adds still waiting. Sending them together again needs a new ordering rule in the Outbox (about 30 lines); not built.
- The foods of a recipe line that is gone land as lines that do not follow a meal, for every add. Undo does not take them back, and the meal counts as added.
- Two devices adding one meal around a recipe edit: when the gone line's device replays first, the replaced line's food is bought twice. Chosen over the fix that could leave a second line of the same food off the list.
- An add Queued while the app thinks it is Offline has no Undo, even if the server had just come back.
- When another device added everything first, the toast still says "Groceries added", without Undo.
- A panel opened in a short offline moment must be reopened to get the Pantry and recipes it could not read.
- A meal with an unread linked recipe cannot be added at all.
- After a reconnect, Add works before the added-meals read has answered; the server leaves out what was already added.
- Retry on the failed panel opens it anew; a panel that was ready no longer turns "failed".

### Not checked

- A real iPhone, VoiceOver and right-to-left layout for the header.
- The late-answer and reconnect cases in a real browser; a real household switch with the panel open (unit tests only).
- Real devices on slow networks.

### Follow-ups, not from this round

- With the server down, Kick and other writes whose callers show a failure are still stored and run on reconnect (households, uploads, archive import, API keys, share links). Older than the branch.
- `freePort()` in `apps/mobile/scripts/maestro.mjs` can lose its port to another process (`EADDRINUSE`, seen once).
- If the server saves a write and dies before keeping its answer, a Replay can run it twice. Older than the branch.
