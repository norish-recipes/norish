# 07: Add planned meals on the iPhone

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the same panel as a native sheet, opened from Groceries and from the calendar.

**Blocked by:** 01, 06

**Status:** ready-for-agent

- [ ] Uses ticket 06's shared logic; no rule is written again.
- [ ] Native sheets, rows and steppers, as the groceries and calendar screens use. On Groceries, Planned meals and settings share the header's glass group; on the calendar the entry is a cart button in the toolbar.
- [ ] iPhone Duo: folded, the header group sits in the side bar; open, the sheet is one centred column, as frames D.1-D.7 draw it.
- [ ] The same states as the web, and VoiceOver names a meal, its servings and whether it was added.
- [ ] **Tests:** component tests and a Maestro flow: open, change the days, untick a food in By groceries, add, undo.
