# 08: Units of one kind add up

**What to build:** in the grouped list, one food's volumes add up, and so do its weights, on both apps.

**Blocked by:** none

**Status:** done

- [x] `groupGroceriesByIngredient` (`packages/shared/src/lib/grocery-grouping.ts`) groups by unit family for mass and volume, from the table in `units.ts`. Counts, packs, words the table doesn't know and lines without a unit group as now.
- [x] The total's unit follows the spec's rule. 1 tbsp + 3 tsp is 2 tbsp; 1 kg + 500 g is 1.5 kg; 1 cup + 1 tsp is 1.02 cups; 200 g + 1 tbsp stays two groups.
- [x] The lines under a group keep their own amounts and units, and prices per line don't change.
- [x] Everything keyed by a group still works: ticking, dragging, opening, and the Store's total.
- [x] **Tests:** the cases above, a custom unit from the units map, and both apps' grouped rows.
- [x] Before starting, check GitHub #667 for a contributor's PR; one was invited there.

## Comments

- #667 checked 2026-12-27: no PR yet. nickuhlig asked to make one and got a go-ahead.
- Decided by the gatekeeper, for Mike to veto: a number within 0.025 of a whole, half or quarter (not zero) counts as one.
- Totals of several lines show up to two decimals (1.02 cups, 1.25 kg); single lines keep one. Fraction display is not involved.
- Heaping and scant spoons add up as plain spoons, as the table reads them. `T` + `t` now totals 4 t.

**Review (gatekeeper), 2026-12-27.** Standards (Neon low), Spec (Neon medium), 79dec0376.
- fix: a total's unit followed the unrounded amount ("1 kilograms" for 1.004 kg; now the number as shown, so a single 1.04 cups reads "1.0 cup"); small totals showed three decimals; a heaping or scant spoon kept its qualifier in a total and depended on line order, also for a unit written with a space before the units map has loaded; the decimals rule written three times is `totalDecimals` in shared (641cfb37b, 59fe88756, 284f86ae7, ce80843fe, bf4d1c12e).
- reject: a type for the group key (a private key inside one function).
- left as it was before this ticket: a line with a unit and no amount counts as 1 ("g" + 500 g is 501 g).
- Re-review (Neon medium): the formatter's other callers show what they showed before. Gates green on an independent run at ce80843fe. Not run: E2E, a browser, a phone.
