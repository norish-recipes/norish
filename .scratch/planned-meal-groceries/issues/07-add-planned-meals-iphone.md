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
