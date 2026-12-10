# 01: Take out Section Order and the Arrange page

**What to build:** remove Section Order and Arrange page from both apps and the shared layer, and put the section switches and recipe page colour back in Preferences. See the spec, "Implementation Decisions", removal list. This is one forward change on `rc/0.29.0`, not a `git revert`: the modernised sections and the unrelated fixes stay.

**Blocked by:** none

**Status:** done

- [x] `sectionOrder` is gone from `DevicePreferencesSchema`. A stored value is ignored, with no migration.
- [x] `section-order`, `arrange-draft`, `use-arrange-draft`, `use-arranged-sections` and the draft provider are deleted. Their callers render a fixed order for now (today's defaults), which tickets 02 and 04 replace.
- [x] Web `arrange-panel.tsx`, `arrange-columns.tsx` and the ⋯ item are gone. Native `recipe-arrange-screen.tsx`, its route and its menu item are gone.
- [x] `HIDDEN_ITEMS` is back to 0.28's members. Preferences on web and native offers all of them, plus recipe page colour.
- [x] `recipes.arrange.*` is gone from every locale.
- [x] `e2e/ai/recipe-arrange.e2e.ts` and `maestro/recipe-arrange.yaml` are deleted. Tests that relied on sections being Hidden Items follow.
- [x] The Arrange section in `apps/docs/docs/recipes/creating-and-editing.md` and its screenshots are gone. The 0.29.0 release note no longer mentions Arrange. ADR-0023 says page colour is set in Preferences.
- [x] **Tests:** gates green, and the Preferences E2E hides Nutrition again.

## Comments

Decided: the fixed order is `recipeSections()` in `shared-react/reader/recipe-sections.ts`, which only drops Hidden Items (and rating/cookbooks on a Share Link), so a stored `steps`/`source` hides nothing. The rating card title is now `recipes.detail.rating`.
Kept: `InfoHint` in `components/shared`, and the Korean Provenance label `유래` in Preferences. The Preferences E2E now clears after itself: the Nutrition it hid broke `recipe-mobile-layout`.
Left for the docs writer: the last docs box. `creating-and-editing.md` still links the two deleted screenshots. Maestro flows were not run.

Review (range `eaa1057ab..a3534050a`, docs in `dd3d91e10`): Spec (Neon medium) clean. Standards (Neon low):
1. Docs page and release note still described Arrange: fixed in `dd3d91e10`.
2. `recipe-sections.ts` types `NOT_SHARED` and `hidden` as `string`: carried into tickets 02 and 04, which replace this interim order.
3. `recipeSections("phone")` returns nested columns, so every phone caller calls `.flat()`: carried into 02 and 04, same reason.
4. `recipeSections` is exported from the reader barrel for tests only: carried into 02 and 04.
Load: one `test:run` had seven 5 s timeouts in `shared-server/__tests__/ingredients` at load 110; they passed in later full runs (accepted for this run, Mike 2026-12-10).
