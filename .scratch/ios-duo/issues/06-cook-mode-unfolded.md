# 06: Cook mode unfolded

**What to build:** boards "Cook mode · unfolded", "Cook mode · timers open" and "Cook mode · closed".

**Blocked by:** 02, and `.scratch/recipe-page-tabs/` ticket 05

**Status:** ready-for-agent

- [ ] Unfolded, the left side shows the header and only the current step's ingredients (from `step.stepIngredients`), with the servings stepper and options. A step with none shows no ingredient card.
- [ ] The right side shows the step and the cook bar: previous, keep-awake and Next step, with no Ingredients button.
- [ ] Close and the timer badge are in the side bar. The badge opens cook mode's glass timer list across the bottom (`timer-pill.tsx` rows).
- [ ] Closed, today's Steps ↔ Ingredients toggle and the step's one ingredient line stay.
- [ ] **Tests:** a Maestro flow on the Duo steps through a recipe and checks that the left side follows the step. Open the timer list unfolded.

## Comments
