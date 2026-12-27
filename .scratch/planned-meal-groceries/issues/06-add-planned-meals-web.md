# 06: Add planned meals on the web

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the panel, its shared logic, and its two entry points on the web.

**Blocked by:** 00, 01, 04, 05

**Status:** ready-for-agent

- [ ] The logic lives in `packages/shared-react`, for ticket 07 to use: the days, the meals and which were added before, ticks and edited amounts, the two views, and the add. Both views read one choice.
- [ ] It builds on what adding one recipe uses: linked recipes, "and" and "or" lines, the Pantry split and edited lines behave the same.
- [ ] Opens from Groceries and from the calendar. On Groceries, Planned meals sits in the header: its own button beside settings on desktop, one group with settings on a phone. On the calendar it sits in a sticky band at the top, beside the shared-plan switch, a cart icon on a phone; no floating button. The shared-plan switch there becomes the app's usual toggle, ordered own plan, the sharer's, then Both plans. The number of days is a Device Preference, 7 at first.
- [ ] A Pantry food with less at home than needed starts ticked at the full amount; enough at home, or no amount, starts unticked. The views are called **By meal** and **By groceries**; an opened meal shows In your pantry as its own section.
- [ ] One Add puts every ticked line on the list, each with its meal, and shows "Groceries added" with Undo, which takes those lines and their shares back off. Changed servings stay. A second tap adds nothing twice, and a failed add keeps the panel and the choices.
- [ ] The Pantry updating while the panel is open doesn't undo what the member ticked.
- [ ] No meals, everything added before, loading, failed and offline states, as on the canvas. A meal whose recipe can't be read is left out and says so.
- [ ] A week of 14 meals opens and ticks without lag at phone width.
- [ ] New strings in every locale. **Tests:** the shared logic; E2E from both entry points, both views, adding the same week twice, and Undo after Add.
