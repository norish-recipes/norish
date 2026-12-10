# 04: iPhone recipe page with tabs

**What to build:** the native recipe screen and its shared-link screen take the phone layout. See the spec, "Layout", and canvas board Full-iPhone.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] After the header come Ingredients / Steps / Info, using `components/segmented.tsx`. The switch scrolls with the page, and switching while below it scrolls back to it.
- [ ] Info holds Notes (when present), Nutrition, Provenance, Source and Cookbooks. Cards keep their titles.
- [ ] Empty tabs aren't drawn. With one left there is no switch. Each recipe opens on Ingredients, and the tab survives cook mode and sheets within the visit.
- [ ] The rating moves under the title, which removes the Rating card; the row's own look is ticket 05.
- [ ] The origin flag sits before the title.
- [ ] Shared links get the same layout, without rating and cookbooks.
- [ ] **Tests:** component tests for empty tabs. A Maestro flow switches tabs, run on the simulator.

## Comments
