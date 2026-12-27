# 02: The recipe menu's groceries start at the wrong servings

**What to build:** on the web, "Add to groceries" in a recipe's actions menu starts at the servings the recipe page shows.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Reproduce first: this was found by reading, not by running. `apps/web/features/recipes/components/page/actions-menu.tsx:273` passes no servings, so the panel says 1 beside the full recipe's amounts, and choosing 4 for a 4-serving recipe would buy four times too much.
- [ ] The menu and the page's own button pass the same servings.
- [ ] `MiniGroceries` no longer has a default of 1 for either servings prop, so a caller that forgets them fails to compile.
- [ ] **Tests:** the menu on a 4-serving recipe, unchanged and after the page's servings are changed.
