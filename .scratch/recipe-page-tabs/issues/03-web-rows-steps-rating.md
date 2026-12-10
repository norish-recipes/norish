# 03: Web ingredient rows, steps and rating as drawn

**What to build:** the look of the web rows, steps, rating and the drawn details. See the spec, "Ingredients", "Steps", "Rating" and "Drawn details". Cook mode follows wherever it shares a component.

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Ingredient rows read `<amount> <unit> <name>`. The amount and unit columns are as wide as the recipe's widest value, the unit is in the unit colour, and Unit Style is respected. Size words lead the name as today.
- [ ] `nameAndNote` also splits at the first comma outside brackets, with the guard (one word before, more after: no split). Both apps get this through `section-display.ts`.
- [ ] Web draws a hairline above an ingredient group. The desktop card header stays on one line.
- [ ] Steps get a large accent numeral and a muted "of N" on their own line, with no drop cap. A done step greys and strikes through, and the numeral stays.
- [ ] The step ingredient line shows as many whole names as fit, then "+N". `STEP_INGREDIENT_NAMES_SHOWN` is removed.
- [ ] Rating under the title: only your stars are filled, with the average and `ratingCount` beside them, and tapping rates.
- [ ] Drawn details: Prep at the left and Cook at the right of the time bar, "1 portion" with labels under the segments in Nutrition, and a plain Manage pill.
- [ ] Not drawn on purpose: no link icon after the title, no author chip.
- [ ] **Tests:** `nameAndNote` unit cases from real dev-library lines (`garlic, minced`, `boneless, skinless chicken breasts`, `Broccoli, bloemkool`, `Fresh parsley, chopped, for garnish`, a parenthetical). Component tests for aligned columns, a done step without a tick and the fitted-names count. The E2E rates from the header.

## Comments
