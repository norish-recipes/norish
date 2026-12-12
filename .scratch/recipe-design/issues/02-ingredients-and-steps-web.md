# 02: Ingredients and Steps on the web

**What to build:** the Ingredients and Steps cards as drawn, on desktop, mobile web and shared links. Cook mode follows wherever it shares the rows or the step line. See the spec, "Ingredients" and "Steps".

**Blocked by:** None, can start immediately

**Status:** ready-for-agent

- [ ] Neither card has a title, on any layout. Screen readers still get a name for each.
- [ ] Ingredient controls: stepper left and one options button right on narrow cards; ½ and measurement system left, stepper right on wide ones.
- [ ] Amount and unit are in the accent colour, the rest of the row is unchanged. Group headings are in the accent colour, with no hairline directly above them.
- [ ] Add to groceries is a text button at the end of the card, still in view when the desktop card scrolls its rows.
- [ ] A step starts with its number inside the sentence. No "of N". Hairlines between steps. Tapping still marks a step done.
- [ ] The step ingredient line keeps its text when it opens, the chevron sits at the far end and turns, and the list below has amounts and no ticks.
- [ ] Strings that are no longer used leave every locale. Skeletons match.
- [ ] **Tests:** component tests for a step row (also one that starts with a heading, a link or a timer), the step line open and closed, and the controls at both widths. `recipe-page-tabs`, `recipe-mobile-layout` and `shared-recipes` E2E follow.

## Comments
