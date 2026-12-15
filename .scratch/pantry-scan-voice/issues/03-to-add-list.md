# 03: The "to add" list

**What to build:** one shared hook in `packages/shared-react` that holds the rows the Add screen, continuous scanning and speaking produce, until Save adds them. See the spec, "The 'to add' list".

**Blocked by:** 02

**Status:** done

- [x] Rows of food, amount, unit and date; a scanned row keeps its code and shows when it is still looking up or needs a food.
- [x] A second scan of a code adds a pack to its row.
- [x] A row can be edited or removed; nothing is added before Save.
- [x] Save adds every row through the existing optimistic add, a scanned row with its code.
- [x] Rows from a spoken phrase can be replaced as one group, for ticket 09.
- [x] **Tests:** units for each of the above.

## Comments
- Implementer (2026-12-15): `usePantryToAdd(locale, rules)` in `packages/shared-react/src/groceries/use-pantry-to-add.ts`; `addPantryIngredient` takes `barcode: { code, size? }` in its options. Rows are a union on `status` (`food` | `looking` | `asking`); a scanned row's `scans` stays after a hand edit, `packs` is null once the amount is set by hand.
- Decided: the hook keeps its list in a ref as well as state, so two scans in one frame and a late lookup answer see the same rows. A removed row of a group leaves a tombstone (`group:slot`), an edited one is marked `edited`; groups replace by slot index, so keys are `group`-stable only per slot.
- Decided: `add` and `edit` refuse a name that names no food or is over the length limit, as the field does; a further scan on a hand-set amount of another unit counts the pack but leaves the amount. `keyOf(food)` tells a tile whether its food is on the list.
- Undone: the typed text's catalogue matches (`catalogue` option) are not kept per row, so a typed row's optimistic name is the plain one.
- Review of 55c04329e (Spec: Astra 6.3 medium; Standards: Haiku). To fix: F1 the list empties on a household switch; F2 a member's typed size is the pack's size, so a further scan adds it and Save teaches it; F3 an answer that comes after a food was chosen still gives the size; F4 a phrase's rows are matched by the food heard first, then by place; F5 a saved spoken row does not come back; F6 one scan held off the list for "Add another" off; F7 a tile finds its food typed by name; F8 types, duplicate sums, casts, names.
- Rejected: correcting the typed amount before Save (500 g to 300 g) teaches 300 g. Nothing is taught before Save, so what is saved is the code's first answer.
- Gatekeeper's decision: with "Add another" off, a Done on a code already on the list makes its own row, as the packs may have different dates.
- Fixer (2026-12-15), final interface: `usePantryToAdd(locale, rules)` gives `{ rows, held, canSave, scan(text, { hold? }), add(food, stock?, { hold? }), put(), drop(), edit(key, change), remove(key), startGroup(), replaceGroup(group, drafts), save(), rowOf(food) }`. `hold` keeps one scan or food off the list for the entry step (`held`); `put` makes it a row of its own, `drop` forgets it, and `edit`/`remove` take its key too. A row carries `scans` (packs scanned), `size` (one pack's, `typed` where the member gave it), `counted` (amount follows scans × size) and `waiting` (answer not in yet). The list keeps its household's mark: a switch empties it. `rowOf` returns the row of a food, picked or typed. `addPantryIngredient`'s `barcode` is `PantryBarcodeInput` from the contract.
- Fixer (2026-12-15), H1-H4: every read of the list checks its household, Save included. `startGroup()` hands out a group id the list records; `replaceGroup` of a group it does not know (another household's, or after a switch) changes nothing. A food heard twice in one phrase is matched at its own slot first. A row still waiting for its code's answer, its amount not set by hand, is not ready: Save leaves it (`left` true) and `canSave` ignores it until the answer, a failure included.
- Re-review (Astra 6.3 medium, 5,000 random steps) found H1 to H4 (saving or replacing across a household switch, one food twice in a phrase, saving before a code's answer), all fixed in 4f7cd6ac8..af1c2d3b5. Exit gates all 0 at af1c2d3b5.
