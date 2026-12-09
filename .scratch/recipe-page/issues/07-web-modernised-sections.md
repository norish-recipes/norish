# 07: Modernised sections on web

**What to build:** the web desktop and phone sections and the pinned top, as picked in ticket 01. Nutrition comes first.

**Blocked by:** 01, 03

**Status:** ready-for-agent

- [x] Each section matches its picked direction on desktop and phone. The look changes and the content stays the same.
- [x] Cook mode follows: `cooking-ingredients-view.tsx` uses the picked ingredient rows, and `cooking-step-view.tsx` lists each step's Step Ingredients as the page does.
- [x] The canvas is indicative: sizes, spacing, type and colours come from the app's own components and tokens wherever they differ.
- [x] The skeletons follow the new shapes.
- [x] **Tests:** the existing card tests (`nutrition-card.test.tsx`, `provenance-card.test.tsx` and the others) follow.

## Comments

- 2026-12-09, implementer. Each section, with where it departs from the canvas:
  - Pinned top A: desktop and phone share one `RecipeHeader` (read-only/recipe-header.tsx) on the page ground. `ReadonlyRecipeSummary` is gone. Prep, cook and Other Time are a split bar (`SplitBar`, also drawn by Nutrition). Every label sits on the left; the canvas puts Cook on the right.
  - Nutrition D: kcal, the split bar, then Details (reference intake, left-out lines, credit). The portion stepper still shows only the number, not "1 portion".
  - Ingredients D: name first, amount and unit at the end, a closing parenthetical as a muted second line. Steps D: drop-cap numerals with hairlines.
  - Step Ingredients line: icon stack, three names and "+N". It always opens, even with three or fewer, so the amounts stay reachable; the canvas draws no chevron there.
  - Rating C, Cookbooks C, Notes C and Source C sit on one `SectionFrame`. Provenance C clamps the note to three lines (`ClampedText`); the cuisines chips are kept. Cards are plain: `--surface` is no longer dish-tinted.
- For ticket 08, `@norish/shared-react/recipes` exports `nutritionBarSegments`, `collapsedStepIngredients` and `nameAndNote`. On the web, `StepIngredientsLine` is shared by the page and cook mode.
- Cook mode: the ingredients view already uses `ReadonlyIngredientsList`, so it follows. `cooking-step-view` uses `StepIngredientsLine`. The E2E spec opens it with `dispatchEvent`, because Playwright's scroll-into-view shifts the overflow-hidden step track.
- Left undone:
  - ADR-0023 still says the cards are tinted (for ticket 09's docs).
  - An ingredient's comma note ("green onions, divided") is not a parenthetical, so it stays on the name line; the canvas splits it.
  - Recipes created twice with the same source URL return an id that `recipes.get` does not find. Seen while seeding the screenshots; not investigated.

