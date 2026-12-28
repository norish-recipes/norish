# 07: Add planned meals on the iPhone

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the same panel as a native sheet, opened from Groceries and from the calendar.

**Blocked by:** 01, 06

**Status:** done

- [x] Uses ticket 06's shared logic; no rule is written again.
- [x] Native sheets, rows and steppers, as the groceries and calendar screens use. On Groceries, Planned meals and settings share the header's glass group; on the calendar the entry is a cart button in the toolbar.
- [x] iPhone Duo: folded, the header group sits in the side bar; open, the sheet is one centred column, as frames D.1-D.7 draw it.
- [x] The same states as the web, and VoiceOver names a meal, its servings and whether it was added.
- [x] **Tests:** component tests and a Maestro flow: open, change the days, untick a food in By groceries, add, undo.

## Comments

- Implemented (Opus). Everything rendered comes from ticket 06's hooks; the one rule still in the web component, which meals use a food, is now `FoodRow.mealIds`. The grocery line rows moved from the recipes feature to `src/components`, as both sheets use them.
- Add left some 5 s between the press and the request with a long list on Groceries: `groceriesOnTheList` worked out the food's spellings again for every grocery. It now does so once (160 ms to 10 ms for one pass in Node), with the same answers.
- Add submits the line still being written first, as the sheet's Add leaves the field focused.
- Deviations from the canvas: empty and failed open at the sheet's usual 62% height, not a small sheet; "Added" may wrap to a line of its own under a long day.
- The Maestro runner's reset now restores the phone's preferences: the days chosen in one run carried over to the next. Header items expose no id, so the flow taps Planned meals by name.
- Not checked: VoiceOver's speech and speed on a real iPhone. Docs (ticket 13): iPhone screenshots of By meal, By groceries and the calendar's cart; the days setting is per device; the release note.
- Review (at 38f86f613: Standards Neon low; Spec Neon high; Opus high on interaction, read from the code, nothing run on a device). Standards: no violations. Checked and sound: the handover's calling rules, every state the web has, the moved rows' other callers, the Duo and both routes, VoiceOver names, the Maestro flow and its reset, `groceriesOnTheList` giving the same answers. All findings are fixed in one round:
  - fix, one cause for three: a press elsewhere does not blur a field on the phone, and only Add submits the open line first. Retry on a failed add sends the old amount and loses the edit; Keep in Pantry on a line being rewritten leaves it ticked, so Add buys it; opening a line, typing nothing and changing the servings writes the old amount back as a hand edit.
  - fix, web too: an open line is compared with its current text, not the text it opened with, so servings changed elsewhere turn an untouched line into an edit.
  - fix, web too: in By groceries the row is keyed by food and edits the food's first line, so a second meal with that food arriving while writing takes the edit.
  - fix: Add runs through a counter and an effect and does not check `canAdd` again; a rename fires the edit twice on unmount.
  - fix: two more per-row matching costs of the kind already fixed once (`pantry.ts`: a grocery's keys worked out per kept food; an edited line matched four times against every Pantry name), with the same answers.
  - fix: the screen tests mock the pill, icon and on-the-list buttons away, so select all, keep, on the list, Pantry unavailable and all added are not covered.
  - fix (Standards, judgement calls and duplication): `useTokenColor` in the servings popover; the meal's time label, the line draft, By groceries' rows and the unreadable set are written once per app and move to `packages/shared-react`.
  - accepted, for Mike to veto: the implementer's two deviations (empty and failed at the usual sheet height; "Added" may wrap).
- Fix round 1 (39f3f84ad, 2121b14ac, 994355335, the implementer): all eight. Every action that changes or adds the choice submits the open line first, once, to the line it opened on; `add()` checks `canAdd` itself and a failed add's Retry still works after the sheet closed. The line draft, the meal's time label, By groceries' assembly and the unreadable set are in `packages/shared-react/src/groceries` (`use-line-draft.ts`, `planned-meals-view.ts`) for both apps. Spelling keys are held in a bounded cache per rules object (the two passes went from about 95 and 120 ms to 3 and 4 ms in Node; 575 of 575 answers equal to the old file's).
  - On the simulator (18 Pro): Retry sent the amount still in the field; a kept line ended unticked; an untouched open line followed the servings; an edit stayed on its own meal when another joined the row.
  - Gates all exit 0 (tests uncached), `add-planned-meals` E2E 6 of 6, the Maestro flow three times in a row. Not re-run: the Duo and the neighbouring Maestro flows.
- Re-review of fix round 1 (Opus high, at 39f3f84ad, read from the code): its five findings are fixed at the cause, ticket 06's fixes are intact, the web's blur, Enter and Escape behave as before, and the key cache gives the old answers, cannot go stale and is bounded on the server. Two gaps, both fixed in round 2:
  - fix: the servings chip and the days control did not submit the open line first ("200 g butter" rewritten as "unsalted butter", 2 to 4 servings, bought 400 g).
  - fix, web too: Retry with the sheet still open ignored `canAdd` (Add fails, Deselect all, Retry sent an empty add and said "Groceries added").
- Fix round 2 (a9baf5d71, 8ba914496, 1786330e2, the implementer): both, with tests for the servings chip, days and view switch with a line open and for Retry with nothing ticked; the web's "meal it was opened for" test now fails when the bug is put back. Every control of the sheet reaches the submit-first path: the screen's `submitFirst` (servings, days, view), the choice itself (Add, Retry, ticks, select all, add to Pantry), a row unmounting, or blur.
  - On the Duo: folded, the rewritten line stayed 200 g through 2 to 4 servings; open, the layout is right and an edit survived 7 to 8 days. Maestro: `groceries-planned-meals`, `planned-item-servings`, `planned-meal-groceries`, `groceries-usuals` and `groceries-several` all passed. Gates all exit 0, `add-planned-meals` E2E 6 of 6.
  - fix, from the fixer's own note: Deselect all, close, then Retry still sent an empty add. An add with nothing to add is never sent.
- Last fix (a2ce421d7): an add with nothing to add is never sent, on web or phone; such a Retry only dismisses its toast.
- Exit verify (Haiku, at a2ce421d7, together with ticket 05): six gates exit 0 (tests uncached), the planned-meal E2E specs 24 of 24, the grocery and offline specs 31 of 31. Done. Not checked on a device: Retry on the failed-add toast (tests only); VoiceOver's speech.
