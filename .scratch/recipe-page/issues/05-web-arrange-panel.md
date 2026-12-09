# 05: Arrange page panel on web

**What to build:** the Arrange page item in `actions-menu.tsx` and its panel. See the spec, "Arranging".

**Blocked by:** 01, 03

**Status:** ready-for-agent

- [x] Signed-in readers see **Arrange page**, and it opens a Norish `Panel`.
- [x] Every section has a drag handle (`@dnd-kit/sortable`) and a show/hide switch that writes its Hidden Item. On desktop the sections are in two columns you can drag between.
- [x] Recipe page colour and Reset to default are in the panel. Reset clears the order and the section Hidden Items.
- [x] The page behind the panel updates with each change.
- [x] The Preferences card loses the section Hidden Items and recipe page colour.
- [x] Every locale is translated, and the locale keys test passes.
- [x] **Tests:** the web E2E from "Testing Decisions" 2.

## Comments
- Built as decided: the panel holds a draft (order, column, each section's switch, page colour); the page draws it while the panel is open, Save writes it, closing or Cancel drops it. Reset to default is the header icon button (tooltip, name), sets the default order with every section shown, leaves other Hidden Items and the colour, and is saved by Save. Pinned Summary and Photo rows head the desktop columns; Rating's `?` hint says hiding it removes the Library chip and filter. The panel arranges the layout on screen (the phone page's one list, the desktop page's left and right) and stores it in the reader's own Device Kind block; the transparent backdrop keeps the page visible. No Arrange item for shared links (they have no `ActionsMenu`).
- Files: `ArrangePanel` (`arrange-panel.tsx`) and `ArrangeColumns` (`arrange-columns.tsx`, dnd-kit pointer, touch and keyboard sensors, one list per column, an empty column is a drop target) in `apps/web/features/recipes/components/page/`; `actions-menu.tsx` opens it. `store-aisles-editor.tsx` uses motion's Reorder, not dnd-kit, so the dnd-kit pattern is from `sortable-tag-chips.tsx`. `InfoHint` moved to `components/shared/`.
- How the page reads the draft: `DevicePreferencesDraftProvider pageKey={recipe.id}` (in `recipe-screen.tsx`, around the tint and both page trees) hands down a per-page zustand store (`createPageStoreContext`, module `use-device-preferences-draft.tsx`), so another recipe starts without the draft. `useDevicePreference(key)` subscribes to only its own key of the draft and returns it over the stored value (`useStoredDevicePreference` is the stored read and setter), so sections, tint, hidden flags and skeleton follow with no per-component change. `useArrangeDraft(pageKind)` (`pageKind` is the `DeviceKind` the page draws; `ActionsMenu` takes it as a prop from the page that mounts it) returns `columns`, `hiddenItems`, `recipePageColor`, `begin`, `cancel`, `save`, `moveTo`, `setShown`, `setColor`, `reset`. `save` writes only what changed since `begin` (`changesToSave` in `arrange-draft.ts`): nothing when nothing changed; section switches the reader flipped are applied on the stored Hidden Items now (non-section and unknown names kept), the order goes through `withArrangedSections` on the stored order now.
- For ticket 06 (native sheet): reuse `useArrangeDraft(pageKind)` (pass `"phone"`), `moveSection`, `draftColumns`, `withDraftColumns`, `withSectionShown`, `resetDraftSections` from `@norish/shared-react/reader`; wrap the recipe screen in `<DevicePreferencesDraftProvider pageKey={recipe.id}>`. Remove from native Preferences: the section items and recipe page colour. Web now uses `offeredPreferenceItems(timersEnabled)`; once native does, delete `offeredHiddenItems` and `ARRANGE_ONLY` in `hidden-items.ts`, and the native-only `settings.user.preferences.recipePageColor` and section `hidden.options.*` messages.
- Deviations: none from the spec. `device-preferences.e2e.ts` now uses Favorites, Ingredient conversion and Ingredient icons, because Preferences no longer offers sections. dnd-kit swallows clicks for 50 ms after a pointer drop, so the E2E presses Save until the panel closes. A hidden row dims its label and handle only, so its switch reads off.
- Tests: unit (`arrange-draft`, `use-arrange-draft`, `arrange-columns`, hidden-items, preferences-card) and `recipe-arrange.e2e.ts` (desktop and phone, `--repeat-each=3` 30/30). Gates green; recipe-mobile-layout and device-preferences E2E pass. Whole E2E suite not run (later). Screenshots: `/private/tmp/claude-501/-Users-mike-Documents-norish/90770c91-d89b-48ed-bd82-f2987a3afc30/scratchpad/t05-shots/`.
