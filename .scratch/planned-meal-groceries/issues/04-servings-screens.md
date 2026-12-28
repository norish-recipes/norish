# 04: Servings in the calendar

**Design:** https://doop.vanes.dev/c/q0LXcPIx6g?page=gPUEPxeJTh (doop canvas "Norish", page "Planned meal groceries"; picks in ticket 00 Comments). **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** setting a Planned Meal's servings while planning and later, on web and iPhone.

**Blocked by:** 00, 01, 03

**Status:** done

- [x] Servings are set wherever a recipe is planned, starting at the recipe's, or at the servings the recipe page shows when planned from there.
- [x] A random recipe planned at once shows "<recipe> planned" with its servings as the toast's action, which opens a − n + popover (frame 3.1b).
- [x] They are changed on the Planned Meal: the web's edit panel and the iPhone's planned item screen.
- [x] Opening the recipe from the calendar or from today's meals shows it at the meal's servings. The recipe is never written.
- [x] The groceries panel after planning, "Add at once", and Groceries on the iPhone's planned item all start at the meal's servings. The web's edit panel gets the same Groceries action the iPhone has.
- [x] New strings in every locale. **Tests:** E2E for planning at other servings, changing them and opening the recipe; a Maestro flow.

## Comments

- New plans always store their servings; null only for meals planned before 0.29. Meal servings are whole (a page's 2.5 plans as 3). Recipe opens with `?servings=` (iPhone route param) only when they differ.
- After a random plan, the toast's servings chip opens the − n + popover (no second toast); rows use a popover (iPhone: SwiftUI). `getRandomRecipe` now answers `servings`. The calendar chip of frame 3.3 is in.
- Left: shared-plan entries (no numbers) and the iPhone's Home Screen widgets open a recipe at its own servings. E2E and `planned-item-servings.yaml` written, not run; nothing checked in a browser or simulator.
- A just-planned meal's servings: the toast holds the meal planning gave it and saves once, as its popover closes, at that meal's version; the answer is what the next save starts from. No cached range has to hold the day.

**Review (gatekeeper), 2026-12-27.** Standards (Neon low), Spec (Neon medium).
- fix: new plans always store their servings, null only for meals planned before 0.29 (else a recipe edit silently changes the meal); one shared asked-vs-recipe servings helper; one positive-whole servings param parse on both apps; page store seeded at creation, not from a layout effect; iPhone chip from structured fields; web edit panel on `usePlannedItemDraft`; the random toast's servings action opens a − n + popover (frame 3.1b), not a second toast; a servings change on a just-planned meal outside the cached range was dropped; web MiniGroceries kept one meal's scaler for another meal of the same recipe.
- reject: E2E and Maestro not run (they run once in the final pass); the calendar chip as scope creep (ticket 00 puts servings on the calendar where they differ); groceries panel opened right after a random plan showing the servings of that moment (ticket 05 makes added groceries follow later changes); web vs iPhone Calendar + sheet slot picker and Random (pre-existing difference).
- Re-review 1 (fix: 6639d8bc1, 023e5b3fb, bb034c362, c206969a3): page store ignored the servings seed when the same recipe opened again; dismissed web toast re-added by `toast.update`; iPhone toast hid mid-edit; synthetic one-day cache range reported partial data as read.
- Re-review 2 found three defects in the remembered-created-items map (stale echo downgrade, failed edit poisoning the version, surviving sign-out). Two rounds on one mechanism kept leaking, so the mechanism changes (Opus): the caller holds the just-planned item, no global map. Accepted limit: the same recipe stacked twice on iPhone shows the newer opening's servings on going back.
- Fix 4 (6097206): the toast's save uses the newer of the cached and held versions. Accepted risk: a discarded queued offline save leaves the toast's held version too high for that toast's later saves.

**Review of tickets 01-04 together (gatekeeper), 2026-12-27.** Spec (Opus high) and cross-ticket (Neon high), range 154018721..2a7f61314. Fixed after ticket 05's fix round, which holds the same files.
- fix: a Share Link to a Planned Meal shows the recipe's servings on web and iPhone (the API gives the meal's, no screen reads it); the iPhone's Home Screen widgets open the recipe at its own servings; Groceries from the edit panel and the planned item screen opens at the saved servings and loses an unsaved change; a meal whose recipe is out of view shows 1 and Save writes over its servings; the iPhone planning sheet shows 1 until the recipe loads and + sends 2; the web edit panel edits the item as it was when opened, not the live one; servings forwarding untested in "Add at once", the plan exit, the plan screen and the panel after planning.
- verify, then fix: the random toast's E2E test waits for a save that now happens when the popover closes; with "Add at once" on, "Ingredients added" covers the "<recipe> planned" toast and its servings; a servings change sent while the meal's creation is still Queued is answered as stale and lost.
- decided, for Mike to veto: Groceries on a Planned Meal saves a changed servings first, as Save does; moving a meal in the web's edit panel puts it last in its slot, as the iPhone and the note panel do (it was first); after a random plan with "Add at once" the planned toast is the one shown.
- ask (Mike), open since ticket 03: shared-plan entries carry no servings, so their recipe opens at its own.
- Fix round for that review (2bb1f6350..d21e2f261, Opus; 44c9f2d81, 361e790b8): all ten findings. Also found by running the E2E spec: Escape in a popover closed the panel under it; now Escape belongs to any open overlay on a panel (popover, combo box, modal). The web's planning panel showed 1 before the recipe was read, like the iPhone's. The web's note edit panel follows the live note too. A meal's edits, moves and deletes are Queued behind its creation. Re-review (Neon high): every listed fix present on both apps.

### Simulator pass (2026-12-28, at 9bf1d0a8e)

- Seen: the plan sheet, the edit sheet, the calendar chip and a recipe opened at the meal's servings all work.
- Bug, to fix: on the plan sheet a row is one accessible Pressable, so VoiceOver (and Maestro) can't reach its servings chip or its +. `planned-item-servings.yaml` stays red on this.
- Maestro: `planned-meal-groceries.yaml` passed three times in a row as written; `planned-item-servings.yaml` had its toast steps fixed in `75c33ccc6`.
- Fixed (`812ef2cff`): VoiceOver gets three buttons per plan row (plan on the day, servings, add). Re-review found nothing. `planned-item-servings.yaml` taps the chip and its + by id and passed three times in a row. Read from the accessibility tree; VoiceOver itself was not run.
- Exit verify at `05107d4a1` (Haiku): cycles, format, lint, typecheck, tests (uncached) and build all exit 0.
