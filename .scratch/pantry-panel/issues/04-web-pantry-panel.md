# 04: The pantry panel on web

**What to build:** a small panel that pantry rows open instead of the full Ingredient panel, and the Ingredient panel without its Pantry section. See the spec and the canvas board "E · Web, food open".

**Blocked by:** 02

**Status:** done

- [x] A new `Panel` beside `apps/web/features/groceries/pantry-screen.tsx`, titled with the food's name. It has no section headings: **In your pantry · Remove** / **Not in your pantry · Add**, then **In groceries · Remove** / **Not in groceries · Add**, and Save in `Panel.Footer` on the right.
- [x] Remove is `ActionButton` `remove` and Add is `add` in its tertiary look; Remove, Add and Save are the same size. Save is disabled until something changes, applies the draft and closes the panel; closing throws it away.
- [x] Pantry rows open this panel. They open offline too: the panel needs only the cached Pantry and groceries. `groceries.pantry.offlineDetails` and its note go. A row added offline that hasn't synced yet opens nothing.
- [x] `IngredientPanel` (`apps/web/components/ingredients/ingredient-panel.tsx`) loses `PantryRow`, its `keeps` draft and the pantry part of `save`. It still opens from Settings and from a recipe's nutrition.
- [x] **Tests:** `pantry.e2e.ts`: Remove + Save takes a food out; Remove on groceries + Save clears every unchecked line of it, including a typed one and a recipe one; Close after Remove changes nothing. `offline.e2e.ts` follows the offline open.

## Comments

- The panel is `pantry-food-panel.tsx` beside `pantry-screen.tsx`; rows open it by Pantry item id, and it holds the last food so it slides away after Save removes it. It reuses mobile's i18n keys.
- `IngredientPanel` now subscribes only to `useIngredientsSubscription` (it no longer draws groceries or the Pantry); `panels-read-while-open.test.tsx` follows. `groceries.pantry.offlineDetails` is gone in all 18 locales.
- A row with no `ingredientId` (typed offline, unsynced) still opens nothing.
- E2E: the groceries test removes a recipe line and a typed line of chicken breast, then removes that food again so the later "adding a recipe" test still starts from it unkept.
- Pantry and offline specs pass (CI=1 TZ=UTC); pantry also passed with `--repeat-each=2`.

Review (gatekeeper), commits 5e98529b6..54e4e7625:
- fix: panel stayed open when a housemate removed the food; now closes, Save still closes once (d625a08f2).
- fix: unsynced offline rows from a recipe or the catalogue opened; gated on `isUnsyncedPantryItem` on web (d625a08f2) and iPhone (54e4e7625); offline E2E asserts it (f4bedd8cf).
- fix: exit-animation pattern copied four times → `useLastShown` (3f75f2263, null check 54e4e7625).
- fix: relative mock path → `@/` (d625a08f2); unused pantry mocks removed (e013f4adb).
- reject: pre-existing multi-line comments the diff only edited; docs (ticket 05); IngredientPanel dropping pantry/groceries subscriptions is part of removing its Pantry section; E2E resetting the Pantry is test isolation; the dropped "Running out still works offline" unit check stays covered in offline.e2e.ts.
