# 05: Ingredients, Steps and the Duo columns on the iPhone

**What to build:** the Ingredients and Steps cards as drawn, and the unfolded page as two independent columns. Cook mode follows wherever it shares the rows or the step line. See the spec, "Ingredients", "Steps" and the Duo lines under "Header".

**Blocked by:** None, can start immediately

**Status:** done

- [x] Neither card has a title; both keep a name for VoiceOver. Stepper left, options button right. Tapping the number still opens the Servings sheet.
- [x] Amount and unit in the accent colour, group headings in the accent colour with no hairline directly above them, Add to groceries as a text button.
- [x] A step starts with its number inside the sentence, without "of N", with a hairline between steps. Tapping still marks a step done, and timers in the sentence stay pressable.
- [x] The step ingredient line keeps its text when it opens, the chevron sits at the far end and turns, and the list has amounts and no ticks. Right in cook mode too.
- [x] Unfolded: photo and Ingredients left, title, facts, switch and tab right, each column starting at the top. Ingredients stay in view while the right column scrolls.
- [x] Folding and unfolding keeps the servings, ticks, done steps, open lines and selected tab.
- [x] Nothing sits under the side bar or the Cook button at the end of the page, in both Duo states.
- [x] The skeleton matches the page, also unfolded, where it is still one column today (carried over from ticket 04's review).
- [x] **Tests:** component tests for step rows, the step line and the controls. `recipe-tabs.yaml`, `recipe-controls.yaml`, `duo-recipe.yaml` and `duo-cook.yaml` follow and pass on the simulator (unfolded Maestro branches unrun, walked by hand).

## Comments

- Decided: the stepper shows the figure only, as the web does; an untitled card keeps its name in a clear 1 px header; a done step also fades to half, since the app's muted ink reads as text; `stepOfTotal` went with `stepOf` (no other reader).
- Duo: the title column is laid absolutely over the right half of the one tree, and the columns view takes its height as `minHeight`. The row hairline rule is now shared with the web (`hasRowHairline`).
- Tests box open: all four flows pass, the Duo ones closed only. Unfolded, Maestro's taps miss and it fails at sign-in, so the unfolded branches are unrun; that state was walked with agent-device.
- Seen, not from this ticket: at the largest text size the timer pill and cook mode's header clip, and the amount column squeezes ingredient names.
- Review:
  1. The unfolded columns are flow layout in one tree, with no measured height: f4156dbfe.
  2. The column top and fold gutter come from `window-layout.ts`: f4156dbfe, 8e55ad43f.
  3. Held: in right to left pages ran under the side bar and the pill sat far from Search. Fixed in `window-layout.ts` for every page: 8e55ad43f.
  4. Style assertions are gone from the step line and fold tests: 8c075bb2a, f4156dbfe.
  5. The step line, card name and timer tests now test what they claim: 8c075bb2a, d75e2fd44.
  6. The servings bar uses `SectionCard`'s header: d75e2fd44.
  7. The row hairline is one helper on the iPhone: 21a17543a.
  8. Not a defect: icons show in the rows and in the step line, closed and opened. Foods without a catalogue icon keep an empty slot.
  - Found on the way: `duo-cook.yaml` could tap a second Cook on the library sliding out underneath: 76880b8a5.
  - Decided, not changed: the stepper shows the figure only; a done step fades as well as being struck through; the hairline rule in `packages/shared-react` stays; the unfolded Maestro branches stay unrun.
- Review, second round:
  1. A card dragged between Duo columns in right to left follows the finger and lands in the column under it: bdb000dba.
  2. Window layout mocks are built from the real rules: f430a7e4d.
  3. Each page declares its own Duo action, so the library no longer shows Cook after leaving a recipe: 34340f080.
  - Open: `calendar-drag.yaml` fails on the closed Duo and passes on the iPhone 18 Pro. The sign-in screen unfolded in landscape is unseen, as the simulator stopped rotating.
- Review, third round: clean apart from an unused import in a test, removed. Rejected: the drag overlay test reads positions from the rendered tree, since where the dragged card sits is what it has to check.
- Open: `calendar-drag.yaml` fails on the closed Duo (passes on the iPhone); a drag by hand there is checked at the start of ticket 06. Sign-in in right to left was not seen unfolded in landscape, because the simulator stopped rotating. In right to left the library heading draws its letters reversed, as before this ticket.
