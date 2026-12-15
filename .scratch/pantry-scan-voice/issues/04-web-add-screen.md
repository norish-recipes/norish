# 04: The new Add screen on web

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks for the Add panel at desktop and phone width.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] "From your recipes" and the catalogue matches in the Pantry's card style, on the Add panel and under the Pantry's grid.
- [ ] A tile's + puts the food on the "to add" list as it is (the tile shows a check); a tap opens the amount, unit and date step, whose Done puts it on the list. A food already kept is offered the same way. Nothing is added until "Add to pantry" in the footer, always shown, greyed while there is nothing to add.
- [ ] The "Add another" switch keeps the panel open.
- [ ] Works offline, keyboard reachable; new strings in every locale.
- [ ] **Tests:** component tests and the Add screen part of the spec's web E2E.

## Comments
