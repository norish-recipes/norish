# 02: Web recipe page layout with tabs and sticky ingredients

**What to build:** the web desktop, web phone and shared-link pages take the spec's layout. See the spec, "Layout", and canvas boards Full-Web, Full-Scroll and Full-PhoneWeb.

**Blocked by:** 01

**Status:** done

- [x] From 768 px there are two equal columns. The left holds the header, Cook and the Ingredients card. The right holds the photo, then Steps / Info (HeroUI `Tabs`).
- [x] The Ingredients card sticks below the fixed navbar. When it is taller than the window, its rows scroll inside it while the title and Add to groceries stay.
- [x] Below 768 px there are Ingredients / Steps / Info tabs. The switch scrolls with the page, and switching tabs while below it scrolls back to it.
- [x] Info holds, in order, Notes (when present), Nutrition, Provenance, Source and Cookbooks. Cards keep their titles.
- [x] A tab with nothing to show isn't drawn. With one left there is no switch. Each recipe opens on its first tab, and the tab survives cook mode within the visit.
- [x] The rating sits under the title, which moves it out of its card; the row's own look is ticket 03.
- [x] Shared links (`shared-recipe-page-desktop/mobile.tsx`) get the same layout, without rating and cookbooks.
- [x] Both skeletons draw this layout, with the default tab.
- [x] **Tests:** web E2E for tab switching, a recipe without steps (no Steps tab), the desktop ingredients staying in view while scrolling, and a shared link. Component tests for empty tabs and the skeletons.

## Comments

Decided: `recipeTabs()` in `shared-react/reader/recipe-tabs.ts` defines the tabs and drops empty ones; `usePageSectionContent` (shared-react/recipes) says what a page recipe has, so ticket 04 can use both. Panels stay mounted so ticked rows and done steps survive a switch. Skeletons no longer draw Nutrition (it sits in Info). Shared-link ingredients stick at `top-4`, as that page has no navbar.
Deviation: native draws the tabs' sections in one column until 04, with the rating card first under the header and the Info order of the spec.
E2E: specs that expected Info cards now open the tab; page-transitions scrolled on the skeleton, so it now waits for the recipe. base-path (separate build) and maestro not run.

Review (range `ea5851911..092f528d1`; Standards Neon low, Spec Neon medium). All seven findings: fix.
1. Spec, bug: a share link keeps the previous recipe's tab when moving between its recipes (`shared-link-screen.tsx` has no key by recipe id).
2. Standards: comments over two lines in `recipe-page-tabs.e2e.ts` and `recipe-mobile-layout.e2e.ts`.
3. Standards: two E2E selectors keyed to Tailwind classes.
4. Standards: the star row's alignment wrapper is duplicated between the page header and the skeleton.
5. Standards: `hiddenItems` + `recipeTabs` wiring repeated in four callers; one `useRecipeTabs` hook.
6. Standards: the "has content" map is built twice (shared link and `use-page-section-content`).
7. Standards: `stickyClassName` passed as a raw Tailwind string; a named union instead.
No rejects, no asks. Ticket 01's carried findings on `recipe-sections.ts` are closed: the file is gone, replaced by `recipe-tabs.ts`.
Fix round (`092f528d1..ece330e0d`): 1 `bc39b4298` + `c94d4d068` + `ece330e0d` (keyed by the route's `recipeId`; failing component test first), 2 `93d02a980`, 3 `b1bd43241`, 4 `0dda45755`, 5 `bafd677c9`, 6 `1a01b54c6`, 7 `4975811c9`. Gates exit 0 at the end; E2E under CI settings 17/17 (tabs, mobile layout, four share-link specs). Not re-reviewed: the one behaviour change is the key; the final pass covers it.
