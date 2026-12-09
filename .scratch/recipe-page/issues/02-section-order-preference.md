# 02: Section Order as a Device Preference

**What to build:** the stored Section Order and the one function both apps draw from. See the spec, "Implementation Decisions".

**Blocked by:** none

**Status:** done

- [x] `sectionOrder` is in `DevicePreferencesSchema`, with one list for phone and two columns for desktop, and the spec's defaults. Unknown names survive a write, and a broken value reads as the default.
- [x] `HIDDEN_ITEMS` gains `ingredients`, `steps` and `source`.
- [x] One pure function in `packages/shared-react/src/reader` turns the stored order, the defaults and the Hidden Items into the sections to draw. A never-placed section lands beside its default neighbours.
- [x] The server's first-frame seed reads the same function, so the first frame is already in order.
- [x] **Tests:** the unit cases from the spec's "Testing Decisions" 1.

## Comments
- `sectionOrder` is stored as `{ list: string[], left: string[], right: string[] }` (`list` for phone, `left`/`right` for desktop); defaults are `DEFAULT_SECTION_ORDER`, section names `RECIPE_SECTIONS`, both in `packages/shared/src/contracts/zod/device-preferences.ts`. Any name is kept; a broken value `.catch`es to the default.
- `arrangedSections(kind, sectionOrder, hiddenItems): RecipeSection[][]` in `packages/shared-react/src/reader/section-order.ts`: one array for phone, `[left, right]` for desktop; drops unknown and hidden names, slots never-placed ones beside their default neighbour (their column on desktop).
- Write side: `withArrangedSections(stored, kind, arranged)` beside it returns the full `sectionOrder` to store, a stored name the arrangement does not mention (unknown, or a hidden section left out) keeps its place, after its nearest earlier stored name still in the column, else at the start; the other Device Kind's lists are untouched; tickets 05/06 (Arrange panel/sheet) write through it.
- `offeredHiddenItems` filters out `ingredients`, `steps` and `source`, so both Preferences lists show what they do today; tickets 05/06 should drop the exported `ARRANGE_ONLY` in `hidden-items.ts`. `HIDDEN_ITEMS` is now `RECIPE_SECTIONS` plus the non-section items, so the Preferences order follows the sections; `partitionHiddenItems` takes `offered` explicitly.
- First-frame seed: preferences already carry `sectionOrder` through the schema; the recipe layout's cookbooks seed now asks `arrangedSections` instead of the Hidden Item flag. No deviations.
- Review (Standards on Haiku, Spec on Terra; Neon was unavailable), range 097dafbcd..7adf1f873. Fixed: unknown names erased by a write (a422c554b), unmentioned names losing their place on write (617c6255f), three-line comment, terse names and a cast (26af11fdc), section names listed four times and the `partitionHiddenItems` default (d328c6502). Rejected: "Arrange panel" as vocabulary drift (the spec uses the name, and `ARRANGE_ONLY` goes in 05/06); a helper for the layout's one-line `.flat().includes` (one caller). Asked: none. Second re-review: no findings. Exit gates green at 7adf1f873.
