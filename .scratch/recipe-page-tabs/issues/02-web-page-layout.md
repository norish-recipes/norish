# 02: Web recipe page layout with tabs and sticky ingredients

**What to build:** the web desktop, web phone and shared-link pages take the spec's layout. See the spec, "Layout", and canvas boards Full-Web, Full-Scroll and Full-PhoneWeb.

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] From 768 px there are two equal columns. The left holds the header, Cook and the Ingredients card. The right holds the photo, then Steps / Info (HeroUI `Tabs`).
- [ ] The Ingredients card sticks below the fixed navbar. When it is taller than the window, its rows scroll inside it while the title and Add to groceries stay.
- [ ] Below 768 px there are Ingredients / Steps / Info tabs. The switch scrolls with the page, and switching tabs while below it scrolls back to it.
- [ ] Info holds, in order, Notes (when present), Nutrition, Provenance, Source and Cookbooks. Cards keep their titles.
- [ ] A tab with nothing to show isn't drawn. With one left there is no switch. Each recipe opens on its first tab, and the tab survives cook mode within the visit.
- [ ] The rating sits under the title, which moves it out of its card; the row's own look is ticket 03.
- [ ] Shared links (`shared-recipe-page-desktop/mobile.tsx`) get the same layout, without rating and cookbooks.
- [ ] Both skeletons draw this layout, with the default tab.
- [ ] **Tests:** web E2E for tab switching, a recipe without steps (no Steps tab), the desktop ingredients staying in view while scrolling, and a shared link. Component tests for empty tabs and the skeletons.

## Comments
