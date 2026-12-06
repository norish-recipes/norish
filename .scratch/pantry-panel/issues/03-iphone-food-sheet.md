# 03: The food sheet on iPhone

**What to build:** today's food sheet with Remove/Add instead of the switch, and a groceries row that does something. See the spec and the canvas board "E · iPhone, food open".

**Blocked by:** 02

**Status:** done

- [x] `apps/mobile/src/features/groceries/screens/food-screen.tsx`: the card reads **In your pantry · Remove**, or **Not in your pantry · Add** once Remove is tapped.
- [x] A second row, always shown: **In groceries · Remove** or **Not in groceries · Add**.
- [x] Remove is the danger `PillButton` and Add the plain one, both the same size.
- [x] Save stays the written header action, disabled until something changes. It applies the draft and closes the sheet; Close throws it away.
- [x] The sheet still closes when a housemate takes the food out, and Save doesn't close it twice.
- [x] **Tests:** `apps/mobile/maestro/pantry-filter-remove.yaml` removes a food with Remove + Save and sees it gone. A flow (or a step) takes a food off groceries and sees its lines gone. Run on the simulator before closing.

## Comments

- Added `groceries.pantry.notInYourPantry` and `notInGroceries` in all 18 locales; the sheet renders `usePantryFoodDraft` through one local `StateRow` (label + centred PillButton).
- New flow `pantry-remove-from-groceries.yaml` takes a food off groceries; both flows pass on the iPhone 18 Pro simulator (Release build).
- `maestro.mjs` still read the version from `apps/mobile/package.json`; fixed to the root one (6243bd4ab).
- Pills differ in width (Remove vs Add), same height and style; no min width forced.

Review (gatekeeper), commits aa0688ae0..a6c2c8d40:
- fix: Save set `savingRef` after `draft.save()` and allowed a double tap; guarded first (fa5637a36).
- fix: Remove and Add pills differed in width; shared min width via PillButton `className` (3902c3550, fa5637a36, a1a9ebb11).
- fix: hand-made formatter → `useText()`; hand-built sheet → `FitSheet` (fa5637a36).
- fix: no Close-discards test (fa5637a36).
- fix: groceries flow seeded one line (tahini/Tahini merge) and waited on text the row already shows; now two lines kept apart by unit, asserted before Save, waits on the sheet id (6d7949bcb, a6c2c8d40).
- fix: three pantry flows repeated setup → subflows/pantry.yaml; filter flow waits for its row again (6d7949bcb, a6c2c8d40).
- reject: maestro.mjs version fix as scope creep; needed to run the flows, own commit.
