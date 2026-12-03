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

Review (gatekeeper), commits 04a5b1f3e..f980e1b64:
- fix: save deleted a repeating line's grocery but left its repeat; now deletes the way the list does via shared `useDeleteGrocery` (daef8f344), plain lines in one call (ff1ba3f92), a shared repeat once (bd9166898).
- fix: a groceries choice equal to the live state now follows the list again (daef8f344).
- fix: draft carried across foods; now belongs to one food id and drops on change, A→B→A too (daef8f344, 715d4fd5c).
- fix: setters dropped a choice made in the same batch; functional updaters (f4bcd1778).
- fix: hook read the whole groceries cache; `useLinesOnTheList` select hook beside `useOnTheList` (daef8f344), mark skips the repeat lookup (9243ac96c).
- fix: test gaps and duplicated test helpers/types (daef8f344, 4450e42e9, 988c608fc, f980e1b64).
- reject: `useGroceryEdit` reads `useGroceriesMutations()` twice; hook composition, no observable cost.
