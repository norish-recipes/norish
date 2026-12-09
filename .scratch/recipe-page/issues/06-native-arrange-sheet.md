# 06: Arrange page sheet on native

**What to build:** the Arrange page item in `use-recipe-menu` and its sheet, the phone version of ticket 05.

**Blocked by:** 01, 04

**Status:** done

- [x] The sheet lists the sections with drag and show/hide, dragging the way the recipe editor does, plus recipe page colour and Reset to default.
- [x] The Preferences screen loses the section Hidden Items and recipe page colour.
- [x] **Tests:** the Maestro flow from "Testing Decisions" 4, run on the simulator.

## Comments
- Built: `RecipeArrangeScreen` (`apps/mobile/src/features/recipe/screens/recipe-arrange-screen.tsx`, route `recipe/[id]/arrange`, a `SHEET_OPTIONS` form sheet in `RecipeLayout`) over `useArrangeDraft("phone")`: one `DragList` of `ArrangeRow`s (`DragGrip`, name, Rating's `HintButton`, `Switch`), page colour as `Segmented` in the list footer, Reset as the header's secondary icon, Save as the header confirm; closing the sheet drops the draft. "Arrange page" joins `use-recipe-menu` when the page has no Share Link. Reused the recipe editor's `DragList`/`DragGrip` (no new gesture) and web's `recipes.arrange.*` keys, so no new message keys.
- Draft sharing: the sheet is its own route, so `RecipeLayout` wraps each screen in `DevicePreferencesDraftProvider` under a new `DevicePreferencesDraftStores` (exported from `shared-react/reader`, same pattern as `RecipePageStores`); the page behind follows the draft.
- Removed: Preferences' section Hidden Items and page colour (it uses `offeredPreferenceItems`), `offeredHiddenItems`, `ARRANGE_ONLY`, `settings.user.preferences.recipePageColor` and the eight section `hidden.options.*` messages in all locales.
- Tests: sheet and menu and Preferences unit tests; `maestro/recipe-arrange.yaml` (moves Nutrition up, Notes off, Save, then Reset to default and Save). The seeder and `recipe.yaml` take `notes` and `calories`. Release build on iPhone 18 Pro: the flow passed 3 of 3 runs; recipe-controls, recipe-edit and cook-mode passed once.
- Not done: a large-Dynamic-Type check (the screen's `recipe-name` id was not found at accessibility-large, so the probe flow stopped; not looked into). Screenshots: `/private/tmp/claude-501/-Users-mike-Documents-norish/90770c91-d89b-48ed-bd82-f2987a3afc30/scratchpad/t06-shots/`.
- Review fix: only the `index` and `arrange` screens sit inside `DevicePreferencesDraftProvider` (cook mode reads the stored colour); the sheet drops its draft when it loses focus or unmounts and begins again on regaining focus. The sheet-edge band in the screenshot has no cause in the code: all rows share `ItemSlice`, the last only rounds its bottom.
- Review (Neon: Standards low, Spec medium), range b803395c5..17e7eed31. Standards: no findings. Fixed: a draft reaching cook mode and outliving the sheet under a pushed screen (f8ae5c702). Not changed: a faint band at the Provenance/Source join in the screenshots has no cause in the row code (all rows are the same `ItemSlice`); the ticket 08 simulator pass looks again and re-runs `recipe-arrange` against this fix. Known limit, as in the recipe editor: `DragList` has no VoiceOver reorder action. Not checked: large Dynamic Type. Rejected: none. Asked: none.
