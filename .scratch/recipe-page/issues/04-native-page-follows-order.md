# 04: Native recipe screen follows the Section Order

**What to build:** `recipe-screen.tsx` renders its sections from ticket 02's function, with the phone default shared with web.

**Blocked by:** 02

**Status:** done

- [x] The sections draw in the reader's phone order, and the hero, header and Glance Bar stay pinned.
- [x] A section with nothing to show isn't drawn.
- [x] The shared-link screen shows the default order.
- [x] **Tests:** the native recipe-screen tests follow, run on the simulator.

## Comments
- The one mapping is `RecipeSection` in `apps/mobile/src/features/recipe/components/recipe-sections.tsx` (exhaustive switch over `RecipeSection`); `RecipePage` maps `useArrangedSections("phone")`, and the shared-link screen passes `shared`, which draws `sharedPageSections("phone", hiddenItems)`. That rule moved to `packages/shared-react/src/reader/section-order.ts` and web imports it from there.
- An empty section is detected by the card returning null, as before. The cards' own Hidden Item checks are gone, since a hidden section is no longer mounted, on a link too. Rating and cookbooks check `useRights().canUse` in the mapping, as web does. The native skeleton stays one placeholder: no section shape is known before load.
- A shared link draws the default order with Provenance included, but the shared recipe carries no provenance (`sharedRecipeAsPage` leaves origin, region, note and cuisines empty), so it draws nothing, as on web; the screen sits in `DevicePreferencesForVisit`, as the web's `/share/[token]` layout does: the Section Order is always the default, and a signed-in reader's Hidden Items and other Device Preferences apply (Nutrition hidden drops the section and the Glance Bar calories); a signed-out reader gets the defaults. The Ingredients section draws nothing without lines. Maestro flows touching the recipe screen: recipe-controls, recipe-scale, recipe-range, recipe-edit, cook-mode, delete-recipe, add-to-groceries, plan-from-card.
- A visit is isolated in `DevicePreferencesForVisit` itself: inside it `useDevicePreference` reads the reader's cached `user.getDevicePreferences` (seeded on web for a signed-in reader, loaded by the app on native), else the defaults, with the visit's own changes on top, held in the provider's state; a change never reaches that cache entry or the server. Corrected at the gatekeeper's ruling: a shared link no longer ignores Hidden Items (0a542ecbc, 74752b100, 3ef4cfb49, b13f63c4c, 1bd5aba36).
- Left undone: the simulator box (separate stage after review).
- Review (Standards on Haiku, Spec on Terra; Neon was unavailable), range 1c6fa2143..96a032a6a. Fixed: empty Ingredients still drawn (8265feb36), mapping named Card and the `canUse` prop (283c4d700), a test asserting its own mock, visit changes written into the reader's cache entry (98abd9b6a, 0a542ecbc). Gatekeeper ruling reversed: "a shared link ignores Hidden Items" was wrong; a signed-in reader's Hidden Items apply on a shared link as before the ticket set, only the Section Order is the default there (74752b100, 3ef4cfb49, b13f63c4c). Rejected: merging the web and native switches (JSX differs, both exhaustive), `sections.flat()`, the single `shared` flag. Asked (open for Mike): the native loading placeholder stays one generic card and does not follow the order; on a native shared link a change of amount display now lasts for the visit, as on web, where it used to be saved.
- Simulator, iPhone 18 Pro, Release build of 96a032a6a: default order seen top to bottom, no card for missing steps, notes or ingredients, hiding Nutrition takes the section and the Glance Bar calories, shared link in default order without Rating or Cookbooks. Maestro recipe-controls, recipe-scale, recipe-range, recipe-edit, cook-mode, delete-recipe, add-to-groceries and plan-from-card passed first run; no flow needed a change. A shared link shows no Provenance because the public recipe view carries no origin fields, as before.
