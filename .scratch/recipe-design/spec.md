# Recipe page redesign

Status: ready-for-agent

Settled on 2026-12-12. Target Version: 0.29.0. The design is the canvas page "Recipe page · clickable" on https://claude.ai/artifact/RJNyPvg7SfpBPbnUFavA4G#page-proto: five devices to try, and every tab at full length. `README.md` beside this file is the handoff it came from; where it calls something a proposal, this spec decides. This spec replaces what `.scratch/recipe-page-tabs/` says about the same parts of the page. The tickets are in `issues/`.

**Not pixel perfect.** The app's own components and tokens win on sizes, spacing, type and colour. The canvas is a prototype: its layout, grouping and order are decided, its motion and interactions are sketches. Build those to the standard of the rest of the app. Steak Bowls is sample data.

## Problem Statement

The recipe page got its tabs in this release, but how it reads was never settled. The step numerals float above their text, cards repeat the name of the tab they sit under, and Info is a pile of separate cards that each hold one or two facts. Switching tabs means reaching for a switch that has scrolled away.

## Solution

### Getting between tabs

- **Swiping left or right on a tab's content goes to the next or previous tab.** It works by touch on the iPhone, on the Duo closed (three tabs) and unfolded (Steps and Info, in the right column), and on the web on phones and tablets. A mouse doesn't swipe.
  - The content follows the finger with the neighbouring tab beside it. A flick or a long enough drag switches, anything less springs back, and there is a soft stop past the first and last tab.
  - A vertical scroll that has started is never taken over. A drag never also ticks, opens or presses what it started on.
  - The photo isn't part of the swipe area, as it has its own gallery.
  - Right to left mirrors it. With Reduce Motion a swipe switches without sliding.
- **The switch stays in view.** Once it reaches the top it sticks there, on the page colour: below the menu bar on desktop, below the floating buttons on the iPhone. Switching while it is stuck starts the new tab at its top. This reverses the 2026-12-10 decision not to stick.
- Tapping the switch stays immediate. The tab still isn't stored, and each recipe opens on its first tab.

### Header

- Order: photo, flag and title, description, Glance Bar, time bar, then the switch.
- Categories and tags leave the header for Info. The reader's matching allergies stay under the description as warning pills.
- **Phones and Duo closed:** edge-to-edge photo fading into the page colour, centred title.
- **Desktop:** title, facts, Cook and Ingredients on the left; photo, switch and tab on the right. Back, favourite and the menu sit on the photo, replacing the back link above the page and the menu beside the title. Without a photo they keep the same place.
- **Duo unfolded:** photo and Ingredients on the left; title, facts, switch and tab on the right. The two columns no longer share a first row, so each starts and grows on its own.

### Ingredients

- The card has no title, on any layout, because the tab or the column already says it.
- Controls on top. Phones, both Duo states and narrow cards: the servings stepper left, one options button right. Wide cards: ½ and the measurement system left, the stepper far right. The existing container rule decides which.
- A row is today's row: tick, icon, then amount, unit and name as one line of text. Amount and unit are both in the accent colour. The second line in the mockup is sample data: a recipe stores no separate note, and nothing guesses one.
- Group headings are in the accent colour. Hairlines sit between rows, none directly above a heading.
- Add to groceries is a quiet text button at the end of the card.

### Steps

- One card without a title, a hairline between steps.
- The number leads the sentence: "1." in the accent colour, then the text. No "of N", no separate numeral line.
- Tapping a step still greys it and strikes it through. Authored headings, links, photos and timer chips stay as they are.
- The step's ingredients are one line under the text: icons, the names that fit, "+N", and a chevron at the far end. Opening it turns the chevron and unfolds the list below; the line itself doesn't change. The list shows icons and scaled amounts and has no ticks. A step without linked ingredients has no line.

### Info

Top to bottom. An empty field, divider or card is left out, and a field without its neighbour takes the whole row. Side-by-side fields stack when the text is large or the card narrow.

1. **Notes**, titled, with the rating under a hairline: your stars left, average and number of ratings right. No Rating heading, but the stars have an accessible name. Tapping your current rating clears it. Without notes the rating is its own card.
2. **Nutrition**, titled: portion stepper, kcal large, the bar, then protein, carbs and fat in grams. Details opens what today's card holds, including the worked-out explanation.
3. **Categories | Cuisines**, then **Tags** across the full width. All tags always show.
4. **Country | Region**, the country with its flag, then the provenance note in full.
5. **Added by** with photo or initial and the date, **Cookbooks**, and **Source** with its hostname and an external-link icon, as three rows.

### Hidden Items and shared links

- Each Hidden Item keeps hiding its own content wherever it now sits. Cuisines follow Recipe Provenance, whose card they came from. The rating can be hidden while notes stay, and the other way round.
- A shared link takes the same page. It shows the recipe's notes, nutrition, categories, tags and source, and still no rating, cookbooks, provenance, author or date.

### Elsewhere

Cook mode changes only through the ingredient rows and the step ingredient line it shares with the page. Skeletons follow the new layout. Print is unchanged.

## User Stories

1. As a cook holding a phone, I want to swipe from the ingredients to the steps, so that I don't reach for the switch.
2. As a cook halfway down the steps, I want the switch still on screen, so that I can check the ingredients without scrolling back.
3. As a cook, I want each step to read as one piece of text.
4. As a cook, I want to see which ingredients a step uses and open the amounts right there.
5. As a reader, I want the title and the key facts without a wall of tags above the recipe.
6. As a reader with an allergy, I want the warning in the header, not behind a tab.
7. As a reader, I want all of a recipe's tags at once.
8. As a reader, I want where a recipe comes from, who added it and which cookbooks it is in grouped together.
9. As an iPhone Duo owner, I want the same page folded and unfolded, with the same recipe state.
10. As someone opening a shared link, I want the same page without anything private.

## Implementation Decisions

- **Tab and section model.** `packages/shared-react/src/recipes/recipe-tabs.ts` stays the one place that says what a tab holds, for both apps. Info's sections become the five groups above. Which fields of a group show (Hidden Items, shared link, empty) is decided there or in `use-page-section-content.ts`, never per app. A recipe with only tags or categories now has an Info tab.
- **Tags** keep the existing rule that a tag already shown as a category isn't repeated (`tagsBesideCategories`). An allergy tag shows both as a pill and in the list.
- **Swipe, iPhone:** `react-native-gesture-handler` and Reanimated, with the shape of `use-step-pager.ts` (activate and fail offsets, `settleTo`, reduce motion). No new dependency and no native patch.
- **Swipe against the system's back gesture.** Since iOS 26 a swipe to the right anywhere on a page goes back, and react-native-screens leaves that on by default. On the first tab that stays. On any other tab the page sets the stack's `fullScreenGestureEnabled: false`, so the swipe goes to the previous tab; swiping from the screen's edge always goes back.
- **Swipe, web:** pointer events limited to touch with `touch-action: pan-y`, through the installed `motion`. An element that scrolls sideways itself keeps its own drag. The browser's edge swipe stays the browser's.
- **Panels stay mounted**, so ticks, done steps and open step lines outlive a switch, as today.
- **Sticky switch:** CSS on the web, opaque (ADR-0020). On the iPhone the technique of `PinnedPane` fits, since the switch is nested too deep for `stickyHeaderIndices`.
- **Duo:** the columns and measures stay in `window-layout.ts`. The page stays one tree, so a fold keeps servings, ticks, open lines and the selected tab.
- **Author photo, iPhone:** the existing `user-avatar.tsx`.
- **Cookbooks row:** each name opens its cookbook, as today, and Manage stays at the end of the row. The mockup doesn't draw Manage, but the handoff keeps the existing actions.
- **Cookbooks row, long lists:** at most three cookbooks show, each name on one line and cut off with an ellipsis when it is too long. A recipe in more shows "+N more" under them, which opens the rest in place. The count of three is decided once in `packages/shared-react`, for both apps.
- **Source icon:** today's globe. The mockup's site icon would need Norish to fetch and store one per site.
- New strings go into all 19 locales.

## Testing Decisions

Test what a reader sees and does, not classes or component structure.

- **Unit (`shared-react`):** which groups and fields Info holds for a full recipe, a sparse one, each Hidden Item, a shared link, and tags only.
- **Web E2E:** extend `recipe-page-tabs.e2e.ts` with touch: a swipe switches both ways, a vertical scroll doesn't, a drag on a row doesn't tick it, and the switch is still in view after scrolling. `recipe-mobile-layout`, `shared-recipes` and `recipe-provenance` follow the new places.
- **Web and native component tests:** header, step rows, step ingredient line, Info groups.
- **Maestro:** `recipe-tabs.yaml` swipes to Steps and back, and back to the Library from the first tab. `duo-recipe.yaml` swipes in the right column.
- **By hand on the simulator:** the swipe against scrolling and the back gesture, Reduce Motion, large text, dark mode, right to left, Duo closed, unfolded and folding mid-page.

## Out of Scope

- Resume with step progress on the Cook button: a Cooking Session stores no step to resume at.
- Site icons for Source.
- A stored note per ingredient line.
- Cook mode's own layout, the place of the Cook button and the navigation, and print.
- Storing the selected tab.

## Further Notes

- The images of the recipe page on the landing page, in the docs and in the README are still from before `.scratch/recipe-page-tabs/`. They waited on how a step reads, which this settles. Ticket 07 retakes them.
- On the canvas a hard line shows above the Cook button. That is the prototype: content scrolls under it as it does today.
