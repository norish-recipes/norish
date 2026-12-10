# 04: iPhone recipe page with tabs

**What to build:** the native recipe screen and its shared-link screen take the phone layout. See the spec, "Layout", and canvas board Full-iPhone.

**Blocked by:** 01

**Status:** done

- [x] After the header come Ingredients / Steps / Info, using `components/segmented.tsx`. The switch scrolls with the page, and switching while below it scrolls back to it.
- [x] Info holds Notes (when present), Nutrition, Provenance, Source and Cookbooks. Cards keep their titles.
- [x] Empty tabs aren't drawn. With one left there is no switch. Each recipe opens on Ingredients, and the tab survives cook mode and sheets within the visit.
- [x] The rating moves under the title, which removes the Rating card; the row's own look is ticket 05.
- [x] The origin flag sits before the title.
- [x] Shared links get the same layout, without rating and cookbooks.
- [x] **Tests:** component tests for empty tabs. A Maestro flow switches tabs, run on the simulator.

## Comments

Decided: the shared `RecipeTabs` component serves the page and share links; the rating row is `rating-row.tsx` in the header; the flag follows web (shown even with Provenance hidden). Scroll-back puts the switch just under the floating header.
Beyond the page: `segmented.tsx` ellipsized "Ingredients" at large text and put the thumb on the wrong segment in right-to-left; both fixed there (`b03ad005a`, `0adbc5f40`).
Maestro: only the new flow changed (the existing recipe flows open on the tab they need). iOS reports a radio's state as text, so the rating assert matches `.*checked.*`.
Not seen on the simulator: a one-tab recipe (the dev library has none; component test covers it). Share links carry no origin or author, so they show no flag and often no Source card.


Review (range `909f31c88..68405e997`; Standards Neon low, Spec Neon medium).
Fix:
1. Spec: no component test for a recipe that loses one tab of three (the switch stays, with two segments).
2. Spec: hidden tab panels stay mounted, so a running timer's chip in a hidden Steps panel measures itself every second, and step photos load before Steps is opened.
3. Spec: `segmented.tsx` reads `PixelRatio.getFontScale()` once instead of the reactive font scale, and its large-text and right-to-left fixes have no tests.
4. Standards: `shared-link-screen.test.tsx:130-139` comment contradicts its mock.
5. Standards: the "picked tab, else the first" rule is written in both apps' `recipe-tabs.tsx`; one shared helper.
Reject: `RecipeTabs` handing its switch view to the page for scroll-back (possible Feature Envy): the page owns the scroll view, and the reviewer calls it acceptable.
Fix round (`c5969a222..c2d83441f`, shared with ticket 03's round 2): 1 `2696a0275`, 2 `3438e8d78` (a tab's body mounts when first opened and stays) + `443e5ff35` (no chip measuring in a hidden tab), 3 `8870c4ec4` + `5895ee457`, 4 `8586102f3`, 5 `99bb2573a` + `c0cd1f16e` + `bd49594fd` + `c2d83441f` (`usePickedTab`). Gates exit 0. Not run on a device in this round: ticket 05 reruns the recipe flows on the simulator.
