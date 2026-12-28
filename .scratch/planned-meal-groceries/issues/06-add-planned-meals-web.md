# 06: Add planned meals on the web

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the panel, its shared logic, and its two entry points on the web.

**Blocked by:** 00, 01, 04, 05

**Status:** ready-for-agent

- [x] The logic lives in `packages/shared-react`, for ticket 07 to use: the days, the meals and which were added before, ticks and edited amounts, the two views, and the add. Both views read one choice.
- [x] It builds on what adding one recipe uses: linked recipes, "and" and "or" lines, the Pantry split and edited lines behave the same.
- [x] Opens from Groceries and from the calendar. On Groceries, Planned meals sits in the header: its own button beside settings on desktop, one group with settings on a phone. On the calendar it sits in a sticky band at the top, beside the shared-plan switch, a cart icon on a phone; no floating button. The shared-plan switch there becomes the app's usual toggle, ordered own plan, the sharer's, then Both plans. The number of days is a Device Preference, 7 at first.
- [x] A Pantry food with less at home than needed starts ticked at the full amount; enough at home, or no amount, starts unticked. The views are called **By meal** and **By groceries**; an opened meal shows In your pantry as its own section.
- [x] One Add puts every ticked line on the list, each with its meal, and shows "Groceries added" with Undo, which takes those lines and their shares back off. Changed servings stay. A second tap adds nothing twice, and a failed add keeps the panel and the choices.
- [x] The Pantry updating while the panel is open doesn't undo what the member ticked.
- [x] No meals, everything added before, loading, failed and offline states, as on the canvas. A meal whose recipe can't be read is left out and says so.
- [x] A week of 14 meals opens and ticks without lag at phone width.
- [x] New strings in every locale. **Tests:** the shared logic; E2E from both entry points, both views, adding the same week twice, and Undo after Add.

## Comments

- Undo goes by the share ids `create` now answers. A line ticked since the add is bought and stays, and a meal whose lines were deleted by hand still counts as added until Undo. `recordMealShares` and `landMealAdds` return the new share ids; nothing else in ticket 05's repositories changed, and the new reads and the undo live in `meal-adds.ts`.
- A meal or line ticked by hand keeps its tick when the Pantry changes; the rest follow the Pantry. What is short is told over all ticked meals together. By groceries lists the meals taken along: the ticked ones, and any with a line ticked by itself.
- "8 of 8 selected" counts a partly ticked meal, as on the canvas, so Deselect all shows once every meal has something ticked.
- Each meal's food goes on the list as a line of its own, so it can follow its meal; the list groups them by food as it did.
- When the server can't be reached mid-add, the add waits in the offline queue like any other grocery, and its toast says "Groceries added" without Undo. A refused add shows "Failed to add groceries" with Retry and keeps the panel.
- The calendar's band now always shows, so the drag test in `calendar-planning.e2e.ts` uses a taller window: the card it grabbed lay under the band. `planned-meal-groceries.e2e.ts` could click "Add Note" before its recipe was found; it now waits for the recipe.
