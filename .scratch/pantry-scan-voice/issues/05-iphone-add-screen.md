# 05: The new Add screen on iPhone

**Design:** ticket 01. **Not pixel perfect:** radii, sizes, spacing, type and colour follow Norish's own components and tokens, not the canvas. The canvas decides layout, grouping and order.

**What to build:** Mike's picks for the Add sheet.

**Blocked by:** 01

**Status:** done

- [x] "From your recipes" and the catalogue matches in the Pantry's card style, on the Add sheet and under the Pantry's grid.
- [x] A tile's + puts the food on the "to add" list as it is (the tile shows a check); a tap opens the amount, unit and date step, whose Done puts it on the list. A food already kept is offered the same way. Nothing is added until Add.
- [x] The header always shows its written primary action: Add, greyed while the field is empty (today the sheet hides it until something is typed), as on the Add groceries sheet.
- [x] Light and dark, VoiceOver and large text; new strings in every locale.
- [x] **Tests:** Maestro flow for the new sheet; a look on the simulator.

## Comments
- Implementer (2026-12-16): the sheet mounts `usePantryAddScreen`; the entry step is a fit-sheet route (`groceries/pantry-entry`) over it, its step handed over in `utils/pantry-add-requests.ts`, which also carries the food a tile under the Pantry's grid opens the sheet with.
- A to-add row is removed from its long-press menu (as Settings rows are) or by its tile's check; no remove button on the row.
- `usePantryField.keepPlain` had no caller left on either app and is removed, as is `groceries.pantry.alreadyKept` in every locale.
- The step's header has Close, as the board draws it, also when it corrects a row. No scan or mic room is reserved yet: the field takes the full width until 07/08 put buttons beside it.
- Not run: VoiceOver itself (labels checked in the accessibility tree, through Maestro), the Duo (same `Sheet` and `FoldColumns` paths; tile rows unit tested unfolded) and offline on the simulator. For ticket 11.
- Gatekeeper, from the simulator shots: V1 the field's top edge is clipped under the header when the sheet opens. V2 "Add another" is always shown, as on the web: it decides between scanning one pack and many, so it has to be reachable before anything is on the list (the blank board leaves it out).
- Review of 59df3296f..00d5fd5f7 (Spec: Astra 6.3 medium; Standards: Haiku). To fix: V1, V2; F1 Done after a household switch; F2 Done twice; F3 two steps opened at once; F4 removing a row with VoiceOver; F5 to F7 the offers, the row's words and the row chunks built twice; F8 the behaviour tests lost with pantry-add-rows.
- Rejected: the two-line "stay open or close" choice and the one-line stock spread in both apps (each is its own platform's screen).
- Fixed in 9a2dab5e1..3c73db0c3 (V1 3c73db0c3, V2 fc836a048, F1 fc2eba1df, F2 3c583025e, F3 002dabbbd, F4 b75570777, F5 0c3d758be, F6 c6e75e571, F7 9a2dab5e1, F8 2930ba992). Exit gates all 0 at 3c73db0c3.
- Re-review (Astra 6.3 medium): three findings, all to fix. K1 a start food requested before a household switch reaches the new household's list; K2 a request whose sheet never mounts refuses every later tap; K3 the web panel reopened before it finished closing keeps the first food's step.
- Not changed: typed text is taller than the field at the largest text size, as in every sheet's search field.
- K1 fixed in 48215e124 and b591d2d3f, K2 in 5c2471403, K3 in 5801de4e5 (and 76a8001d6, a test stub). All gates 0 at 76a8001d6 (run by the fixer), with the pantry E2E (19) and Maestro pantry-add-from-sheet.
