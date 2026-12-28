# 06: Add planned meals on the web

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** the panel, its shared logic, and its two entry points on the web.

**Blocked by:** 00, 01, 04, 05

**Status:** done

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

**Review (gatekeeper), 2026-12-28, at 8aa162c24.** Standards (Neon low), Spec for server and screens (Neon high), Spec for client state (Opus high, five findings reproduced against the real hooks).
- fix: `undoAdd` shares the grocery-writes scope but is missing from the list of writes that are timed out, so an Undo with no answer stalls every later grocery write on the device.
- fix: Undo removes nothing until the server answers, and offline it is Queued in silence; the lines go at once and come back if the undo fails.
- fix: editing an amount can untick that line and another meal's (300 g butter at home, two meals of 200 g, both ticked, one edited to 100 g: both untick and Add is disabled). An edit never changes a tick.
- fix: Deselect all misses meals whose recipe is still loading and meals planned on another device afterwards; they arrive ticked.
- fix: reopening the panel during a slow add shows the meals as not added and lets Add run again, and the first add's answer closes the new panel. An add that is pending or Queued counts as added.
- fix: a failed read of which meals were added trusts an older cached answer and shows no failed state.
- fix (both Spec reviews): By groceries drops a meal's line when it is unticked (meal B off with only its leek ticked; untick and tick leek again: 5 leeks become 2).
- fix: a servings change in the panel is saved only by Add, so with every meal added before it is dropped on close. Decided, for Mike to veto: it is saved when it is made, as the calendar's servings chip does, since the spec says it changes the Planned Meal.
- fix: on a phone the calendar entry is a cart icon with or without a shared plan (`plan-band.tsx:35` hides the label only beside the switch).
- fix: the calendar band is 136 px on desktop, 96 px of it blank once the navbar hides, and covers a row a member drags to at 1280 by 800; the drag test's taller window hid it. The band takes no more room than its controls, and the test goes back to its old window.
- verify, then fix: `undoMealAdd` answers 200 for another household's share ids where the other grocery writes refuse them; a second Undo of one's own stays a no-op.
- fix (Standards and Opus): rules the iPhone needs are still in the web component: an amount typed alone carrying a renamed food's name, the "8 of 8" counts and when Deselect all shows, the order of failed, empty and loading, and Add's disabled condition. `add-planned-meals.tsx` (560 lines) splits into the panel and its two views.
- nothing found: the Pantry rules, "added before" after a hand delete, a clear, an Undo and the same recipe planned twice, the undo's arithmetic under the list lock, input validation and the repository boundary, the one-recipe add after its refactor, the days preference, all six states, the locales, and 1 to 4 ms of work per tick with 14 meals.
- reject: the 30 s on the generated servings test (a fixed sweep of 200,000 cases, not a flaky test).
- Fix round 1 (187f3f734..f5da03767, fifteen commits, Opus): all twelve findings. The fixer's gates all exit 0 (tests uncached), and `add-planned-meals` 3 of 3, `calendar-planning` 3 of 3 at its old 1280 by 900 window, and the neighbouring specs pass.
  - Servings: one `calendar.editItem` as the servings popover closes or as the panel goes; Add waits for it, and a Queued edit keeps the add Queued behind it.
  - The band is 48 px on desktop, under the navbar or at the top once that hides; 60 px on a phone as before. Another household's undo answers `NOT_FOUND`. A new test fails when a write the hooks put in a scope is not timed out.
  - Left by the fixer: an add that is itself Queued offers no Undo (the server has not named its shares yet); after a failed add, Retry on the old toast can still add twice if the member has since added from a reopened panel.
- Exit verify at 631d6b29c (Haiku): the six gates exit 0 (tests uncached); `add-planned-meals` 10 of 10 over five repeats, `calendar-planning` 15 of 15, the groceries specs 4 of 4, `shared-meal-plan`, `first-paint` and `offline` 62 of 62.
- Re-review (Opus high, the client-state reviewer, at f5da03767): all nine findings fixed, its reproductions re-run; nothing a member hits in ordinary use. Four that need an unusual sequence, all to fix:
  - an old toast's Retry adds twice (an add fails, the panel is closed and reopened, Add, then the old Retry: three creates sent);
  - during Replay a Queued add's meal loses "Added before" and shows ticked with Add enabled until the refetch (`use-added-meals.ts:36`);
  - after Select all, a meal added before that comes into range later (the days raised) arrives ticked, so Add buys it twice; only Deselect all should reach late meals;
  - a servings change refused as stale (another device changed the meal first) is dropped in silence and "Groceries added" shows for the other device's servings.
  - also to move: "text left unchanged is not an edit" is still in the web rows (`grocery-lines.tsx`, `planned-meals-by-groceries.tsx`).
  - reject: a reload with the servings popover open loses that change (as on the calendar's chip); a refused Undo restores the whole earlier list until the next reread (as every other grocery write).
- Fix round 2 (7e2c6c7b7..2dfbbd05c, seven commits): all five. A stale refusal of servings shows "Not saved: it changed elsewhere first" (also for servings changed from the calendar's planned toast) and the add does not go. A trailing space alone no longer counts as an edit in the one-recipe add. The fixer's gates all exit 0 (tests uncached); `add-planned-meals` 6 of 6 over three repeats, `planned-meal-groceries` 1 of 1, `offline` 23 of 23. No independent verify after this round; ticket 07's exit verify and the final pass run on top of it.
- For ticket 07: render from `usePlannedMeals(days)`, `useMealFoods(meals)` and `useMealGroceries(meals, { locale, plan, onAdded })`, passing the whole `usePlannedMeals` result as `plan`; days from `useDevicePreference("plannedMealsDays")`. Call `setServings` on each step and `saveServings()` as the servings control closes; `add()` and unmounting save what is left. Mount the content fresh per opening; `onAdded` closes the sheet; bind Add to `canAdd` and `add()`. On submitting a row call `edit(line, text)` (or `editAmount` for an amount alone) only if `isLineEdited(draft, startText)` from `@norish/shared/lib/grocery-lines`. Do not write again: ticks, Select all, "Added before", the add, Undo and Retry toasts, the double-add guard, the refusal message.
- Docs items for ticket 13: the panel and its two entry points, the days setting (1 to 14, per device), the calendar band and plan toggle, the release note.
