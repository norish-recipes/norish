# 08: Units of one kind add up

**What to build:** in the grouped list, one food's volumes add up, and so do its weights, on both apps.

**Blocked by:** none

**Status:** ready-for-agent

- [ ] `groupGroceriesByIngredient` (`packages/shared/src/lib/grocery-grouping.ts`) groups by unit family for mass and volume, from the table in `units.ts`. Counts, packs, words the table doesn't know and lines without a unit group as now.
- [ ] The total's unit follows the spec's rule. 1 tbsp + 3 tsp is 2 tbsp; 1 kg + 500 g is 1.5 kg; 1 cup + 1 tsp is 1.02 cups; 200 g + 1 tbsp stays two groups.
- [ ] The lines under a group keep their own amounts and units, and prices per line don't change.
- [ ] Everything keyed by a group still works: ticking, dragging, opening, and the Store's total.
- [ ] **Tests:** the cases above, a custom unit from the units map, and both apps' grouped rows.
- [ ] Before starting, check GitHub #667 for a contributor's PR; one was invited there.
