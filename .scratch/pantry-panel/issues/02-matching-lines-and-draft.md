# 02: Every matching line, and the panel's draft

**What to build:** the shared pieces both panels render. See the spec, "Implementation Decisions".

**Blocked by:** none

**Status:** done

- [x] Beside `groceryOnTheList` in `@norish/shared/lib/pantry`, a helper returns every unchecked Grocery that matches a kept food under the same rule, not just the first.
- [x] A hook in `packages/shared-react/src/groceries` holds one kept food's draft: whether it stays in the Pantry, whether it's in groceries, whether anything changed, and a `save`.
- [x] `save` takes the food out with `removePantryIngredient`, deletes every matching unchecked grocery with `deleteGroceries` (a repeating one too), or adds one grocery the way `usePutOnTheList` does. It doesn't add new mutations. A save with no change does nothing.
- [x] Both save optimistically and queue offline, as those mutations already do.
- [x] **Tests:** the helper's unit tests: the same food, a typed line with no food, a checked line never counts, two lines of one food both returned. The hook's test: Remove then Add again leaves it unchanged; save calls the right mutation with every matching id.

## Comments

- Helper is `groceriesOnTheList`; `groceryOnTheList` now returns its first, so the mark and Remove can't disagree.
- Hook is `usePantryFoodDraft(food, locale)` returning `keep`, `inGroceries`, `dirty`, `setKeep`, `setInGroceries`, `save`. `inGroceries` follows the live list until the member picks, so a housemate's change shows.
- `save` puts via `usePutOnTheList().put` (no toast), as ticket 01 suggested. No deviations; nothing left undone.
