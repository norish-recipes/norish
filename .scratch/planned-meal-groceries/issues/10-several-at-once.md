# 10: Several groceries at once

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** typed or pasted foods, by comma or line break, fill the "to add" list.

**Blocked by:** 00

**Status:** ready-for-agent

- [ ] The Pantry's comma reading (`readTypedFoods`) decides what is a list, so "onions, diced" is one grocery where it is one in the Pantry. Line breaks always separate; blank lines, bullets and checkbox marks from a pasted list are dropped.
- [ ] Pasting several lines into the one-line field keeps the line breaks, on web and iPhone.
- [ ] Several foods go to the list speaking uses (`useGroceriesToAdd`), each with its amount, unit and Store. One food adds straight away, as now.
- [ ] Typed amounts are read by `ingredient-line.ts`. A decimal comma ("1,5 l milk") separates nothing.
- [ ] The Store, aisle and repeat fields act as they do beside spoken rows. Offline works, on the web too.
- [ ] New strings in every locale. **Tests:** "milk, eggs, bin bags", a pasted list with bullets, "onions, diced", "1,5 l melk, 2 uien"; E2E and Maestro.
