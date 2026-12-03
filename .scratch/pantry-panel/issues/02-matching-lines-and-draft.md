# 02: Every matching line, and the panel's draft

**What to build:** the shared pieces both panels render. See the spec, "Implementation Decisions".

**Blocked by:** none

**Status:** ready-for-agent

- [ ] Beside `groceryOnTheList` in `@norish/shared/lib/pantry`, a helper returns every unchecked Grocery that matches a kept food under the same rule, not just the first.
- [ ] A hook in `packages/shared-react/src/groceries` holds one kept food's draft: whether it stays in the Pantry, whether it's in groceries, whether anything changed, and a `save`.
- [ ] `save` takes the food out with `removePantryIngredient`, deletes every matching unchecked grocery with `deleteGroceries` (a repeating one too), or adds one grocery the way `usePutOnTheList` does. It doesn't add new mutations. A save with no change does nothing.
- [ ] Both save optimistically and queue offline, as those mutations already do.
- [ ] **Tests:** the helper's unit tests: the same food, a typed line with no food, a checked line never counts, two lines of one food both returned. The hook's test: Remove then Add again leaves it unchanged; save calls the right mutation with every matching id.
