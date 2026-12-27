# 00: Design canvas

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries").

**What to build:** a design canvas, made with Mike, that settles the screens before they are built.

**Blocked by:** none

**Status:** done

**Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order. Put this on the canvas as a note too.

- [x] Starts from today's screens: web desktop and phone from the web panel, iPhone boards from the native sheets.
- [x] **Add planned meals:** where it sits on Groceries and in the calendar; the number of days; the meals with their servings; **By meal** and **All groceries** in two layouts for switching between them; a food several meals use, opened to its lines; needed beside at home; a meal already added; no meals planned; everything already added; offline.
- [x] **Servings:** set while planning, changed on a Planned Meal, and shown on the calendar where they differ from the recipe's.
- [x] **Your usuals:** Add with an empty field, before and after a tap, and for a household with no history yet.
- [x] **Several at once:** a pasted list in the "to add" list, reusing the picked speaking design. Only if that design needs a change.
- [x] **Clearing:** the message with Undo.
- [x] Mike's picks are written into Comments with the canvas link, and the tickets below are updated to them.

## Comments

**2026-12-27, round 1.** Canvas: doop "Norish", https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (design A, picked to refine). Design B, not picked: https://doop.vanes.dev/c/q0LXcPIx6g?page=Y-4P2j2Yum. Both drawn blind and cross-reviewed (A by Opus 5.6, reviewed by Astra; B by Astra, reviewed by Opus 5.6).

Mike picked A and asked for:
- The Groceries header's buttons in one group, as iOS groups toolbar buttons.
- No floating "Add to Groceries" pill on the web calendar.
- Food icons (Ingredient Icons) in Your usuals, and the same usuals on web and iPhone.

Drawn in round 1, then reviewed by Astra and fixed:
- Groceries header: Planned meals and settings share one group, a glass capsule on iPhone and one bordered group on web. Today's List/Pantry switch stays beside it.
- Web calendar: no floating pill. The entry sits in a sticky band at the top of the calendar, beside the shared-plan switch when there is one. On phone it is a cart icon.
- Your usuals: one scrolling row of chips (Ingredient Icon + name) under the field, the same on web and iPhone. The panel's height stays the same: on web the row takes the recurrence button's place while the field is empty.

**2026-12-27, round 2.** Same page. Design B's page was deleted on Mike's word. Mike asked for:
- The web shared-plan selector redrawn in the app's usual toggle, in the calendar's sticky band.
- On web desktop only, Planned meals and settings as separate buttons. Web phone and iPhone keep the group.
- "All groceries" renamed **By groceries**.
- The toast after adding says only "Groceries added", with Undo. The new toast design became components "Web Toast · new" and "iOS Toast · new". Mike may want a separate canvas that replaces all of Norish's toasts.
- In an opened meal, In your pantry as its own section (a card with a header and count).
- A way to open all usuals as a list. The usuals row ends in a list button, and the list replaces the panel's content at the same height.
- iPhone Duo boards, drawn from screenshots of the real app on the Duo simulator.

These change the spec and tickets: Undo after adding planned meals is new (tickets 06/07), the full usuals list goes past ticket 09's eight, and the view's name changes in the spec.

Drawn in round 2, then reviewed by Astra and fixed: the D.5b sheet keeps its height, usuals offer only foods not already on the list, the plan selector reads "Home / Family / Both plans" in the app's order, and the iOS toast's Undo and the chips have 44 pt hit areas. Duo (D.1-D.7): folded, the header group sits in the side bar as a vertical capsule; open, Groceries shows two Store columns, the calendar two day columns, and sheets stay one column, centred. Left as is: "Added" and "6 servings" on iPhone frames still use the web chip.

**2026-12-27, closed.** Mike: "the designs are done". The page is renamed "Planned meal groceries". His answers, now in the spec and tickets:
- Toasts: this canvas is enough, no separate toast canvas. The new toast is its own ticket, **01**, and comes first; the other tickets moved up one number (02-13).
- Usuals: up to 20 (ticket 09).
- Clearing: no confirmation any more, Undo replaces it (ticket 11).
- Pantry short of what is needed (500 g rice at home, 850 g needed): ticked at the full amount. Enough at home stays unticked (spec, ticket 06).
- Duo: the side-bar header group is reachable enough; no extra button beside Add items.
- Not answered, so the design stands: Undo after "Groceries added" doesn't revert changed servings.
