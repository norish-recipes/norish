# 03: Web ingredient rows, steps and rating as drawn

**What to build:** the look of the web rows, steps, rating and the drawn details. See the spec, "Ingredients", "Steps", "Rating" and "Drawn details". Cook mode follows wherever it shares a component.

**Blocked by:** 02

**Status:** done

- [x] Ingredient rows read `<amount> <unit> <name>`. The amount and unit columns are as wide as the recipe's widest value, the unit is in the unit colour, and Unit Style is respected. Size words lead the name as today.
- [x] `nameAndNote` also splits at the first comma outside brackets, with the guard (one word before, more after: no split). Both apps get this through `section-display.ts`.
- [x] Web draws a hairline above an ingredient group. The desktop card header stays on one line.
- [x] Steps get a large accent numeral and a muted "of N" on their own line, with no drop cap. A done step greys and strikes through, and the numeral stays.
- [x] The step ingredient line shows as many whole names as fit, then "+N". `STEP_INGREDIENT_NAMES_SHOWN` is removed.
- [x] Rating under the title: only your stars are filled, with the average and `ratingCount` beside them, and tapping rates.
- [x] Drawn details: Prep at the left and Cook at the right of the time bar, "1 portion" with labels under the segments in Nutrition, and a plain Manage pill.
- [x] Not drawn on purpose: no link icon after the title, no author chip.
- [x] **Tests:** `nameAndNote` unit cases from real dev-library lines (`garlic, minced`, `boneless, skinless chicken breasts`, `Broccoli, bloemkool`, `Fresh parsley, chopped, for garnish`, a parenthetical). Component tests for aligned columns, a done step without a tick and the fitted-names count. The E2E rates from the header.

## Comments

Decided: "longer" in the comma guard counts characters (only that keeps `Broccoli, bloemkool` and splits `garlic, minced`); a digit,digit comma never splits. Fitting is `fittedNameCount` (shared-react); web measures, one name always stays. Between 768 and ~1000px the card's controls move under the title (they cannot fit one line); `StarRating`'s empty outline is now muted.
Ticket 05: native step line still names three (`NAMES_SHOWN` in `apps/mobile/.../step-ingredients-line.tsx`); replace it with its own fit.
Dev library, 3031 distinct names, 523 with a comma: 299 split there, 79 at a parenthetical, 145 whole. Wrong splits are lists or alternatives ("peper, zout", "organic plain, nonfat Greek yogurt", "lbs boneless, skinless chicken breast"); the guard keeps notes such as "lime, juiced" and "avocado, thinly sliced". No rules added.

Review (range `8f9007372..909f31c88`; Standards Neon low, Spec Neon medium with its own comma-split run over the dev library).
Fix:
1. Spec: the desktop card header wraps between 768 and ~1000 px; the spec says it stays on one line. Use the phone header's compact controls when the card is too narrow.
2. Spec, bug: Nutrition's labelled `SplitBar` lets a label widen its segment, so shares are distorted and a narrow card can overflow; the share assertion was dropped from `nutrition-body.test.tsx`.
3. Spec + Standards: `useFittedCount`'s layout effect has no dependency array (observer rebuilt every render); icons that load late are not re-measured; hidden names lack `aria-hidden`.
4. Spec: `nameAndNote` on a line with both a comma and a trailing parenthetical ("garlic, minced (optional)") keeps "garlic, minced" as the name.
5. Spec: the Arabic comma `،` does not split, and the decimal guard misses the full-width comma.
6. Standards: `ingredient-ranges.e2e.ts:317` selects by utility class; `recipe-page-tabs.e2e.ts:193,208` use a test id where a role or `data-slot` exists; `step-ingredients-line.tsx:228` carries both `data-slot` and `data-testid`.
7. Standards: `split-bar.tsx:70` hard-codes the `"cook"` segment key in a generic bar; its `labels === "under"` branch is a second layout in one component.
8. Standards: `kept` in `section-display.ts:157` renamed to say "keep whole".
Reject: splitting at the CJK `、`: it is the enumeration comma, so splitting there cuts lists.
Ask (Mike, not blocking): (a) the comma guard as specified keeps the commonest shape whole ("basil, roughly chopped", "carrots, cut into large pieces", "lime, juiced": one word, longer note), 145 of 523 comma lines, and 19 of 287 splits cut a list or a name ("peper, zout", "organic plain, nonfat Greek yogurt"); sample in the session scratchpad `t03-review/comma-split-sample.md`. (b) long written-out units ("tablespoons", "milliliters") make the unit column wide enough to wrap names to two words a line at 390 and 768 px; the spec's rule is built as written.
Fix round 1 (`f8631395d..d10cf76c2`): 1 `1f7cfa020` + `d10cf76c2`, 2 `6d71e232f`, 3 `2795ce3e9`, 4 `df7f65212` + `e4375359a`, 5 `3a2609c8b`, 6 `cdd983702` + `1c0d2a790` + `9fdaa90b0`, 7 `9ac102e68`, 8 `f8631395d`. Gates exit 0; E2E under CI settings 28/28.
Gatekeeper, after looking at the 390 px shot: finding 2's fix cut a tiny share's label off completely ("Carbs 1 g" gone). Decided without Mike: every label and value stays readable, under its segment when there is room, wrapping to a second line before overflowing or truncating. Fix round 2.
Re-review of round 1 (Neon medium, own old-vs-new run over 3,156 dev-library names: 14 changed, 2 intended, 12 regressions). All fix, round 2:
9. Bug: a line whose whole after-comma part is one parenthetical ("garlic, (peeled and minced)") now splits at the comma and keeps the brackets on the note.
10. `SplitBarSegment` is exported and imported nowhere.
11. `nutrition-body.test.tsx:339-341` asserts utility classes.
Clean: the compact header, the step-line effect, the time bar.
Fix round 2 (`c5969a222..c2d83441f`): nutrition labels `c5969a222` + `3a08dde66` (labels placed by a small measuring function), 9 `de9a0ba8e`, 10 `88feffa00`, 11 `c5969a222`. Gates exit 0; E2E `recipe-page-tabs` + `ingredient-nutrition` 11/11. Round 2 is not re-reviewed on its own; the final pass is briefed to attack the label measuring.
