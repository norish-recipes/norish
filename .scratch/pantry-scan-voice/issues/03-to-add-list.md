# 03: The "to add" list

**What to build:** one shared hook in `packages/shared-react` that holds the rows the Add screen, continuous scanning and speaking produce, until Save adds them. See the spec, "The 'to add' list".

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] Rows of food, amount, unit and date; a scanned row keeps its code and shows when it is still looking up or needs a food.
- [ ] A second scan of a code adds a pack to its row.
- [ ] A row can be edited or removed; nothing is added before Save.
- [ ] Save adds every row through the existing optimistic add, a scanned row with its code.
- [ ] Rows from a spoken phrase can be replaced as one group, for ticket 09.
- [ ] **Tests:** units for each of the above.

## Comments
