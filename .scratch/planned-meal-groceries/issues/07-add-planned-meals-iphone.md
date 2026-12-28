# 07: Add planned meals on the iPhone

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the same panel as a native sheet, opened from Groceries and from the calendar.

**Blocked by:** 01, 06

**Status:** ready-for-agent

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
