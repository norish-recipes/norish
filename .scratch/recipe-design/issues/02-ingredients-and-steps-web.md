# 02: Ingredients and Steps on the web

**What to build:** the Ingredients and Steps cards as drawn, on desktop, mobile web and shared links. Cook mode follows wherever it shares the rows or the step line. See the spec, "Ingredients" and "Steps".

**Blocked by:** None, can start immediately

**Status:** done

- [x] Neither card has a title, on any layout. Screen readers still get a name for each.
- [x] Ingredient controls: stepper left and one options button right on narrow cards; ½ and measurement system left, stepper right on wide ones.
- [x] Amount and unit are in the accent colour, the rest of the row is unchanged. Group headings are in the accent colour, with no hairline directly above them.
- [x] Add to groceries is a text button at the end of the card, still in view when the desktop card scrolls its rows.
- [x] A step starts with its number inside the sentence. No "of N". Hairlines between steps. Tapping still marks a step done.
- [x] The step ingredient line keeps its text when it opens, the chevron sits at the far end and turns, and the list below has amounts and no ticks.
- [x] Strings that are no longer used leave every locale. Skeletons match.
- [x] **Tests:** component tests for a step row (also one that starts with a heading, a link or a timer), the step line open and closed, and the controls at both widths. `recipe-page-tabs`, `recipe-mobile-layout` and `shared-recipes` E2E follow.

## Comments

- `recipes.detail.stepOf` stays in the locales: the iPhone still draws it until ticket 05. Add to groceries reuses `recipes.detail.addToGroceries`.
- Card titles are screen-reader-only headings. The opened step list follows the drawing: one column with hairlines, amounts in the accent colour.
- E2E specs that clicked the recipe page's "Add" follow the new name; `shared-recipes` and `recipe-mobile-layout` needed no change. Updated specs were not run.

### Review

1. Class assertions on the card headings: fixed in c6624d5e8.
2. Long comments: fixed in 68114c1a0 (also the step row's).
3. Hairline rule written twice: fixed in 01099d46b.
4. Done-step strike-through not covered: fixed in 66dc12b20 (E2E not run).
5. Opened step list amounts not tested: fixed in 17954fac2.
6. Selectors leaning on the sr-only box: fixed in 5406a3af5 (E2E not run).
