# 02: The recipe menu's groceries start at the wrong servings

**What to build:** on the web, "Add to groceries" in a recipe's actions menu starts at the servings the recipe page shows.

**Blocked by:** none

**Status:** done

- [x] Reproduce first: this was found by reading, not by running. `apps/web/features/recipes/components/page/actions-menu.tsx:273` passes no servings, so the panel says 1 beside the full recipe's amounts, and choosing 4 for a 4-serving recipe would buy four times too much.
- [x] The menu and the page's own button pass the same servings.
- [x] `MiniGroceries` no longer has a default of 1 for either servings prop, so a caller that forgets them fails to compile.
- [x] **Tests:** the menu on a 4-serving recipe, unchanged and after the page's servings are changed.

## Comments

- Reproduced in a component test: the menu passed no servings, so the panel fell back to 1. It now passes the same page servings and recipe servings as the page's button.
- No E2E or Maestro added: the ticket is web only and the component test covers it. Not checked in a browser.

**Review (gatekeeper), 2026-12-27.** Standards (Neon low), Spec (Neon medium).
- fix: the 25 repeated `<MiniGroceries … initialServings={1} originalServings={1}>` renders in the panel tests go through one helper.
- reject: release note missing, ticket 13 writes it; "the reproduction mocks the panel": the bug was the menu not passing servings, which the test reproduces, and the panel's scaling at given servings is covered in `mini-groceries-pantry.test.tsx`.
