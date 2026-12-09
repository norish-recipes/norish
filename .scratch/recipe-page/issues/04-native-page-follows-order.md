# 04: Native recipe screen follows the Section Order

**What to build:** `recipe-screen.tsx` renders its sections from ticket 02's function, with the phone default shared with web.

**Blocked by:** 02

**Status:** in-progress

- [x] The sections draw in the reader's phone order, and the hero, header and Glance Bar stay pinned.
- [x] A section with nothing to show isn't drawn.
- [x] The shared-link screen shows the default order.
- [ ] **Tests:** the native recipe-screen tests follow, run on the simulator.

## Comments
- The one mapping is `RecipeSection` in `apps/mobile/src/features/recipe/components/recipe-sections.tsx` (exhaustive switch over `RecipeSection`); `RecipePage` maps `useArrangedSections("phone")`, and the shared-link screen passes `shared`, which draws `sharedPageSections("phone")`. That rule moved to `packages/shared-react/src/reader/section-order.ts` and web imports it from there.
- An empty section is detected by the card returning null, as before. The cards' own Hidden Item checks are gone, since a hidden section is no longer mounted (and a link ignores Hidden Items). Rating and cookbooks check `useRights().canUse` in the mapping, as web does. The native skeleton stays one placeholder: no section shape is known before load.
- A shared link draws the default order with Provenance included, but the shared recipe carries no provenance (`sharedRecipeAsPage` leaves origin, region, note and cuisines empty), so it draws nothing, as on web; the screen sits in `DevicePreferencesForVisit`, so Hidden Items never apply to it (the web's `/share/[token]` layout does the same). The Ingredients section draws nothing without lines. Maestro flows touching the recipe screen: recipe-controls, recipe-scale, recipe-range, recipe-edit, cook-mode, delete-recipe, add-to-groceries, plan-from-card.
- A visit is isolated in `DevicePreferencesForVisit` itself: inside it `useDevicePreference` reads the defaults plus the visit's own changes, held in the provider's state, never the reader's cached `user.getDevicePreferences` or the server; web's `/share/[token]` layout no longer seeds the reader's preferences.
- Left undone: the simulator box (separate stage after review).
