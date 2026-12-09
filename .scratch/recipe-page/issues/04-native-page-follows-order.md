# 04: Native recipe screen follows the Section Order

**What to build:** `recipe-screen.tsx` renders its sections from ticket 02's function, with the phone default shared with web.

**Blocked by:** 02

**Status:** in-progress

- [x] The sections draw in the reader's phone order, and the hero, header and Glance Bar stay pinned.
- [x] A section with nothing to show isn't drawn.
- [x] The shared-link screen shows the default order.
- [ ] **Tests:** the native recipe-screen tests follow, run on the simulator.

## Comments
- The one mapping is `RecipeSection` in `apps/mobile/src/features/recipe/components/recipe-sections.tsx` (exhaustive switch over `RecipeSection`); `RecipePage` maps `useArrangedSections("phone")`, and the shared-link screen passes `shared`, which draws `sharedPageSections("phone", hiddenItems)`. That rule moved to `packages/shared-react/src/reader/section-order.ts` and web imports it from there.
- An empty section is detected by the card returning null, as before. The cards' own Hidden Item checks are gone, since a hidden section is no longer mounted, on a link too. Rating and cookbooks check `useRights().canUse` in the mapping, as web does. The native skeleton stays one placeholder: no section shape is known before load.
- A shared link draws the default order with Provenance included, but the shared recipe carries no provenance (`sharedRecipeAsPage` leaves origin, region, note and cuisines empty), so it draws nothing, as on web; the screen sits in `DevicePreferencesForVisit`, as the web's `/share/[token]` layout does: the Section Order is always the default, and a signed-in reader's Hidden Items and other Device Preferences apply (Nutrition hidden drops the section and the Glance Bar calories); a signed-out reader gets the defaults. The Ingredients section draws nothing without lines. Maestro flows touching the recipe screen: recipe-controls, recipe-scale, recipe-range, recipe-edit, cook-mode, delete-recipe, add-to-groceries, plan-from-card.
- A visit is isolated in `DevicePreferencesForVisit` itself: inside it `useDevicePreference` reads the reader's cached `user.getDevicePreferences` (seeded on web for a signed-in reader, loaded by the app on native), else the defaults, with the visit's own changes on top, held in the provider's state; a change never reaches that cache entry or the server. Corrected at the gatekeeper's ruling: a shared link no longer ignores Hidden Items (0a542ecbc, 74752b100, 3ef4cfb49, b13f63c4c, 1bd5aba36).
- Left undone: the simulator box (separate stage after review).
