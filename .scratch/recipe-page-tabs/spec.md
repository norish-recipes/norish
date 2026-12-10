# Recipe page tabs

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-10. It replaces the `recipe-page` spec, whose Section Order and Arrange page are taken out again. Target Version: 0.29.0. The design is the canvas page "Recipe page · web and iPhone" on https://claude.ai/artifact/YHrqpwG1kqngBgiCPGVe8y (boards Full-Web, Full-Scroll, Full-PhoneWeb, Full-iPhone). The designs are deliberate: build what the boards draw, apart from the vetoes listed below. They are not pixel perfect, so the app's own components and tokens win on sizes, spacing, type and colour. Glossary: CONTEXT.md **Hidden Item**, **Glance Bar**, **Device Preference**. **Recipe Section** and **Section Order** were removed. The tickets are in `issues/`.

## Problem Statement

A recipe page is one long column of cards, and finding the steps while cooking means scrolling past everything else. 0.29.0 so far answered that with Section Order: each reader arranges the cards on an Arrange page. Arranging is work every reader has to do, and the page stays as long as before. A fixed layout that puts each kind of content in its own place keeps the page short without any setup.

## Solution

**Layout.**

- **Desktop, from 768 px:** two equal columns.
  - Left column: the header (title, rating, description, Glance Bar, time bar, tags), Cook, then the Ingredients card. The Ingredients card stays on screen below the menu bar while the reader scrolls the steps. When it is taller than the window, its rows scroll inside it, and its title and Add to groceries stay put.
  - Right column: the photo, then a **Steps / Info** switch and that tab's content.
- **Phones, below 768 px (web phone and iPhone):** the header, then an **Ingredients / Steps / Info** switch.
  - The switch scrolls with the page and does not stick. Switching tabs while scrolled below the switch scrolls back up so the switch sits at the top.
  - Each recipe opens on the first tab. The tab is not stored, but it survives cook mode or a sheet within the visit.
- **Info** holds, in order: Notes (only when the recipe has notes), Nutrition, Provenance, Source, Cookbooks.
- Cards always keep their title.
- A tab with nothing to show isn't drawn. With one tab left there is no switch, and that card simply shows. On desktop an empty right side shows only the photo.

**Ingredients.**

- A row reads `<amount> <unit> <name>`. The amount and the unit each sit in a column as wide as the widest value in that recipe.
- The unit, whatever it is (g, tbsp, cloves, handful), is in the unit colour and follows the reader's Unit Style. Size words keep leading the name in the unit colour, as they do today.
- A note splits off the name, display only:
  - A trailing parenthetical splits off, as today.
  - Text after the first comma outside brackets now also splits off.
  - Guard: no split when the part before the comma is a single word and the part after is longer. "boneless, skinless chicken breasts" and "Broccoli, bloemkool" stay whole, and "garlic, minced" splits.
- Web gets a hairline above an ingredient group, as native has.
- The desktop card header (½, stepper, US) stays on one line.

**Steps.**

- Each step starts with its number on its own line: a large accent numeral and a muted "of N". There is no drop cap.
- A done step greys out and strikes through. The numeral stays, and there is no tick.
- Steps are set apart by space alone.
- The step ingredient line is closed by default. It shows as many whole names as fit, then "+N", in place of today's fixed three.

**Rating.** The rating sits under the title on every layout. Only the reader's own stars are filled, and the average is written beside them ("4.3 · 3 ratings"). Tapping a star rates. The rating card is gone. The Rating Hidden Item hides this row.

**Drawn details, taken as drawn:**

- An origin flag before the title on iPhone too.
- Prep labelled at the left end of the time bar and Cook at the right end.
- Nutrition's stepper reads "1 portion", and its labels sit under their segments.
- Manage in Cookbooks is a plain pill with no icon.

**Vetoed from the boards:** there is no external-link icon after the title (Source in Info stays), and no author chip on the desktop photo (the author shows once, in Source, as today).

**Hidden Items** go back to 0.28's list: Provenance, Nutrition, notes, rating, cookbooks, favourites, conversion, timers and Ingredient Icons. All of them are switched in Preferences again, and recipe page colour moves back there too. Ingredients, steps and source can't be hidden.

**Shared links** take the same layout and still show no rating and no cookbooks. **Print** is unchanged. **Cook mode** changes only by what it shares with the page: the ingredient rows and the step ingredient line.

## User Stories

1. As a cook, I want the steps one tap away, so that I don't scroll past nutrition and provenance to find them.
2. As a cook on desktop, I want the ingredients beside the steps while I read, so that I don't scroll back up for an amount.
3. As a reader, I want amounts and units lined up, so that I can scan a long ingredient list.
4. As a reader, I want to see my own rating apart from the average.
5. As a reader, I want a step's ingredients named in full where there is room.
6. As a reader, I don't want an empty tab for a recipe with no steps.

## Implementation Decisions

- **Removal is a forward commit, not a revert.** `rc/0.29.0` is pushed. The modernised sections of the old tickets 07/08 and the unrelated fixes on the branch stay:
  - right-to-left mirroring;
  - shared links honouring the reader's Hidden Items;
  - a refused Device Preference write staying out of the cache;
  - "egg(s)" counting as a name;
  - one rule for whether a recipe stores nutrition.
- **Removal list:**
  - `sectionOrder` in `device-preferences.ts`.
  - In `packages/shared-react/src/reader`: `section-order`, `arrange-draft`, `use-arrange-draft` and `use-arranged-sections`.
  - The draft provider in `recipe-screen.tsx`.
  - The web `arrange-panel.tsx`, `arrange-columns.tsx` and its menu item.
  - The native `recipe-arrange-screen.tsx`, its route and its menu item.
  - The `recipes.arrange.*` messages.
  - `e2e/ai/recipe-arrange.e2e.ts` and `maestro/recipe-arrange.yaml`.
  - The first-frame seed of the order.
  - The docs section and release-note text.
  - ADR-0023's sentence about page colour in Arrange.
  - A stored `sectionOrder` is simply ignored: 0.29.0 is unreleased, so there is no migration.
- **Hidden Items:** `HIDDEN_ITEMS` goes back to 0.28's members, and Preferences on both apps offers all of them plus recipe page colour.
- **Tabs:** web uses HeroUI `Tabs`; native uses `apps/mobile/src/components/segmented.tsx`. Tab state is component state.
- **Sticky ingredients (web):** sticky below the fixed navbar, with a max height of the viewport less the navbar, and the rows as the scroll area.
- **Display rules:** the note split belongs to `nameAndNote` in `packages/shared-react/src/recipes/section-display.ts`, and both apps use it. Fitting step ingredient names to the width is each app's own measurement over the same ordered list, so `STEP_INGREDIENT_NAMES_SHOWN` goes.
- **Rating** reads `ratingCount` beside the average, which the average query already returns.

## Testing Decisions

A good test reads the page the way a reader does.

1. **Unit:**
   - `nameAndNote` on real lines from the dev library, including the guard cases above.
   - The fitted-names count.
   - Empty tabs.
2. **Web E2E:**
   - Phone: switch tabs. A recipe without steps has no Steps tab.
   - Desktop: the ingredients card stays in view while the steps scroll.
   - The rating under the title rates.
   - A shared link shows the tabs without a rating.
   - Preferences hides Nutrition again.
3. **Web component:** aligned amount and unit columns, a done step without a tick, and the skeletons following the layout.
4. **iPhone:** a Maestro flow switches tabs, rates from the header and marks a step done. It runs on the simulator.

## Out of Scope

- Arranging, reordering or resizing anything on the page.
- Storing the selected tab.
- Changing print.
- Cook mode beyond the shared rows and step line.
- The iPhone Duo layout (`.scratch/ios-duo/`).

## Further Notes

- The canvas's "For the spec" sticky predates two decisions. Counting words don't lead the name: the unit is the unit. Notes split at a comma as well as at a parenthetical.
- Phone screenshots in docs, README and landing come from the real iOS app on the simulator.
