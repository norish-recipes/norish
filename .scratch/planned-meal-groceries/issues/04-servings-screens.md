# 04: Servings in the calendar

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** setting a Planned Meal's servings while planning and later, on web and iPhone.

**Blocked by:** 00, 01, 03

**Status:** ready-for-agent

- [ ] Servings are set wherever a recipe is planned, starting at the recipe's, or at the servings the recipe page shows when planned from there.
- [ ] A random recipe planned at once shows "<recipe> planned" with its servings as the toast's action, which opens a − n + popover (frame 3.1b).
- [ ] They are changed on the Planned Meal: the web's edit panel and the iPhone's planned item screen.
- [ ] Opening the recipe from the calendar or from today's meals shows it at the meal's servings. The recipe is never written.
- [ ] The groceries panel after planning, "Add at once", and Groceries on the iPhone's planned item all start at the meal's servings. The web's edit panel gets the same Groceries action the iPhone has.
- [ ] New strings in every locale. **Tests:** E2E for planning at other servings, changing them and opening the recipe; a Maestro flow.
