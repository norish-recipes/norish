# 04: The pantry panel on web

**What to build:** a small panel that pantry rows open instead of the full Ingredient panel, and the Ingredient panel without its Pantry section. See the spec and the canvas board "E · Web, food open".

**Blocked by:** 02

**Status:** ready-for-agent

- [ ] A new `Panel` beside `apps/web/features/groceries/pantry-screen.tsx`, titled with the food's name. It has no section headings: **In your pantry · Remove** / **Not in your pantry · Add**, then **In groceries · Remove** / **Not in groceries · Add**, and Save in `Panel.Footer` on the right.
- [ ] Remove is `ActionButton` `remove` and Add is `add` in its tertiary look; Remove, Add and Save are the same size. Save is disabled until something changes, applies the draft and closes the panel; closing throws it away.
- [ ] Pantry rows open this panel. They open offline too: the panel needs only the cached Pantry and groceries. `groceries.pantry.offlineDetails` and its note go. A row added offline that hasn't synced yet opens nothing.
- [ ] `IngredientPanel` (`apps/web/components/ingredients/ingredient-panel.tsx`) loses `PantryRow`, its `keeps` draft and the pantry part of `save`. It still opens from Settings and from a recipe's nutrition.
- [ ] **Tests:** `pantry.e2e.ts`: Remove + Save takes a food out; Remove on groceries + Save clears every unchecked line of it, including a typed one and a recipe one; Close after Remove changes nothing. `offline.e2e.ts` follows the offline open.
