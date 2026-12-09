# Recipe page

Status: ready-for-agent

Settled in a `/grill-with-docs` session on 2026-12-09. The vocabulary is CONTEXT.md's **Recipe Section**, **Section Order**, **Hidden Item**, **Device Preference** and **Device Kind**. Recipe Section and Section Order are new, and Hidden Item now covers any Recipe Section. Section Order follows the Device Preference pattern that already exists, so there is no ADR. Target Version: 0.29.0. The tickets are in `issues/`.

## Problem Statement

Every reader gets the same recipe page, but readers care about different sections. One cooks from the steps, another wants nutrition first, and a third never reads provenance. Today the only choice is to hide a section from a long Hidden Items list in Preferences. A reader can't move anything.

The three layouts don't even agree with each other:

| Layout       | Order today                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------------- |
| Web desktop  | Left: summary, ingredients, nutrition. Right: image, provenance, notes, steps (rating inside), cookbooks |
| Web phone    | Ingredients, steps, notes, cooking time, nutrition, provenance, source, cookbooks, rating           |
| Native phone | Notes, ingredients, steps, rating, cookbooks, nutrition, provenance, source                         |

The sections also look dated and different on each app. The nutrition card is the clearest example.

## Solution

**Section Order.** A reader decides where each Recipe Section goes, and the choice is kept per Device Kind:

- **Phone:** one list. Web phone and native share it.
- **Desktop:** two columns. The reader picks the column and the order inside it. A column may end up empty apart from its pinned piece.
- **The sections:** Ingredients, Steps, Notes, Rating, Cookbooks, Nutrition, Provenance and Source.
- **Pinned, never moved:** the title and summary, the primary image, the Glance Bar and the cook-mode button. On desktop the summary heads the left column and the image heads the right one.
- **Defaults:**
  - Phone: Ingredients, Steps, Notes, Rating, Cookbooks, Nutrition, Provenance, Source.
  - Desktop: left column Ingredients, Nutrition; right column Provenance, Notes, Steps, Rating, Cookbooks, Source. Source moves out of the summary into its own section.
- A section the reader has never placed takes its default position beside its default neighbours.
- Signed-out readers and shared links see the defaults.

**Arranging.** The recipe page's ⋯ menu gets **Arrange page**, on web and native, for signed-in readers only. It opens a panel on web and a sheet on native containing:

- Every Recipe Section, each with a drag handle and a show/hide switch. On desktop the sections are in two columns you can drag between.
- **Recipe page colour** (dish or theme), moved out of Preferences.
- **Reset to default**, which clears the Section Order and shows the hidden sections again.

The page behind the panel follows each change as you make it. A section's switch is its Hidden Item, so switching Rating off still takes away the Library chip and the rating filter. The row's hint says so. Preferences keeps only the Hidden Items that aren't sections: favourites, conversion, timers and Ingredient Icons.

**Rules that change on the page:**

- Rating is its own section everywhere. On desktop it leaves the steps card.
- Web phone loses its separate cooking-time card. The time stays in the summary and the Glance Bar.
- A section with nothing to show isn't drawn. Steps for a recipe with no steps is the example that came up, and the same goes for every section.
- The Skeleton draws the reader's Section Order, as Device Preferences already require.

**Modernisation.** Each section gets one design shared by web desktop, web phone and native, and so does the pinned top. Nutrition comes first. This changes the look only; no new data or features are added. The directions come from the canvas session in ticket 01. The canvas is not pixel perfect: sizes, spacing, type and colours follow the app's own components and tokens wherever they differ. Cook mode follows the page: its ingredient list uses the same rows, and each step lists its Step Ingredients the same way.

## User Stories

1. As a reader, I want to put the sections I use most at the top, so that I don't have to scroll past the ones I don't.
2. As a reader on desktop, I want to choose which column a section sits in.
3. As a reader, I want my phone and my desktop arranged separately, because a phone screen is cramped.
4. As a reader, I want to arrange the page from the recipe page and see the result as I drag.
5. As a reader, I want to hide and show sections in the same place where I arrange them.
6. As a reader, I want Reset to default, so that I can undo an arrangement I don't like.
7. As a reader, I want a section a new version adds to appear in a sensible spot, not at the very bottom.
8. As a reader, I want the page to look the same on the web and on my iPhone.
9. As a reader, I don't want an empty Steps card on a recipe with no steps.

## Implementation Decisions

- **Contract:** `sectionOrder` joins `DevicePreferencesSchema` (`packages/shared/src/contracts/zod/device-preferences.ts`). Phone holds one list and desktop two. Like `hiddenItems`, it keeps names it doesn't know (`partitionHiddenItems`), so a newer section survives a write from an older client. A broken stored value falls back to the default (`.catch`).
- **Order logic** sits beside `hidden-items.ts` in `packages/shared-react/src/reader`. One pure function turns the stored order, the defaults and the Hidden Items into the sections to draw, slotting in never-placed sections by their default neighbours. Both apps and the skeletons call it, and so does the server's first-frame seed.
- **Hidden Items:** `HIDDEN_ITEMS` gains `ingredients`, `steps` and `source`. The Preferences card on web and the Preferences screen on native offer only the items that aren't sections, and recipe page colour moves out of both.
- **Web:** `recipe-page-desktop.tsx` and `recipe-page-mobile.tsx` render from the order function instead of a fixed JSX order. The skeletons (`recipe-skeleton-desktop.tsx`, `recipe-skeleton-mobile.tsx`) follow it. The Arrange panel is a Norish `Panel` opened from `actions-menu.tsx`, and dragging reuses `@dnd-kit/sortable`, as `store-aisles-editor.tsx` does.
- **Native:** `recipe-screen.tsx` renders from the same function. Arrange page joins `use-recipe-menu`, and its sheet drags the way the recipe editor already does.
- **Writes:** every change goes through `useDevicePreference`, so it is versioned and realtime the way the other preferences are. No new mutation is added.

## Testing Decisions

A good test arranges the page the way a reader does and asserts the order they see.

1. **Unit:** the order function covers the defaults, a saved order, a never-placed section slotting in by its neighbours, an unknown stored name being kept, hidden sections, a broken stored value, and a desktop column left empty.
2. **Web E2E:** open Arrange page, drag Nutrition to the top, and the page and the reload both show it first. Do it on desktop, including a move between columns. Switch Notes off and it's gone. Reset to default and the default order is back. A signed-out shared link shows the defaults.
3. **Web component:** an empty section isn't drawn, and the skeleton follows a saved order.
4. **iPhone:** a Maestro flow reorders and hides a section from the sheet, and it is run on the simulator.

## Out of Scope

- Dragging cards on the page itself (rejected in favour of the panel).
- Arranging cook mode, the print layout or the pinned top.
- Resizing columns or changing their count.
- Arranging the other Device Kind from the one you're on.

## Further Notes

- Ticket 01 is a canvas session with Mike. Tickets 07 and 08 wait for its picked directions.
- Phone screenshots in the docs come from the real app on the simulator.
