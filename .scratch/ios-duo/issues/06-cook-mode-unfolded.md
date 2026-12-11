# 06: Cook mode unfolded

**What to build:** boards "Cook mode · unfolded", "Cook mode · timers open" and "Cook mode · closed".

**Blocked by:** 02, and `.scratch/recipe-page-tabs/` ticket 05

**Status:** ready-for-agent

- [x] Unfolded, the left side shows the header and only the current step's ingredients (from `step.stepIngredients`), with the servings stepper and options. A step with none shows no ingredient card.
- [x] The right side shows the step and the cook bar: previous, keep-awake and Next step, with no Ingredients button.
- [x] Close and the timer badge are in the side bar. The badge opens cook mode's glass timer list across the bottom (`timer-pill.tsx` rows).
- [x] Closed, today's Steps ↔ Ingredients toggle and the step's one ingredient line stay.
- [ ] **Tests:** a Maestro flow on the Duo steps through a recipe and checks that the left side follows the step. Open the timer list unfolded.

## Comments

- 06 (9ae4948fa, 4bf1f8f65, 831a0c92c, 667469ccb): unfolded, the left pane is the header over the step's own lines (list order, no headings; a step with none draws nothing under the header, stepper included); the right column is the pager and bar, the step top-aligned under its peek as the boards draw, and the step ingredient line is left to the left pane. Ticks are shared with closed's Ingredients view.
- Beside a side bar (closed too) the bar has no timer pill: the badge opens `GlassTimerList` (left 20, 847 wide unfolded, over a scrim), which closes with its last timer. Off the Duo the pill is unchanged.
- Closed pager after the merge: drag pages one step per drag, a long step (Stuffed Peppers step 6) scrolls to its end before paging, its timer chip starts a timer. Fold mid-cook keeps the step both ways.
- Tests box open: `maestro/duo-cook.yaml` passes closed 3 of 3; its unfolded half can't run (Maestro's taps miss in unfolded landscape), so unfolded is the agent-device walk in scratchpad `device/t06/`. `cook-mode.yaml` taps the pill, which the Duo no longer has; it stays an iPhone flow for the final pass. The seed's `uses` links step ingredients.

