# 03: Web recipe page follows the Section Order

**What to build:** the web desktop and phone recipe pages, and their skeletons, render from ticket 02's function. See the spec, "Rules that change on the page".

**Blocked by:** 02

**Status:** done

- [x] `recipe-page-desktop.tsx` draws the summary and the image pinned, then each column in the reader's order. `recipe-page-mobile.tsx` draws one list.
- [x] Rating is its own section, out of the steps card. Source is its own section on desktop. The web phone cooking-time card is gone.
- [x] A section with nothing to show isn't drawn.
- [x] Both skeletons follow the reader's Section Order.
- [x] Shared links (`app/share/[token]`) show the default order.
- [x] **Tests:** the web component cases from "Testing Decisions" 3, and the existing recipe-page tests follow.

## Comments
- The one mapping from Recipe Section name to component is `RecipeSection` in `apps/web/features/recipes/components/page/recipe-sections.tsx`, with a `layout` (`DeviceKind`: "phone" | "desktop") for the cards that differ and `shared` for a Share Link, which has no rating, cookbooks or provenance and reads the shared recipe. The ingredients, steps and notes cards are drawn once, in `read-only/section-cards.tsx`; page and share only bring their own controls and lists. The skeletons share one `SkeletonSection` in `recipe-skeleton-parts.tsx`. Tickets 05 and 07 touch these.
- Pages call `useArrangedSections(kind)` (new, `packages/shared-react/src/reader`; wraps `arrangedSections` over the seeded `sectionOrder` and `hiddenItems`). Both skeletons get the same arrays from `RecipeSkeleton` and draw ingredients, steps, nutrition and rating by name; the other sections have no known shape before load.
- An empty section is detected by the section itself returning null: no ingredient lines, no steps, no source or author, no cookbooks, the existing notes, provenance and nutrition rules. Wrappers sit inside the cards, so no gap is left in the flex columns.
- Deviations: shared links draw `sharedPageSections` (the default order with no Hidden Items, less rating, cookbooks and provenance), so the shared desktop gains Source and both shared pages lose the cooking-time card. The summary's link icon beside the title is gone with Source in its own section. `CookingTimeCard` and its test are deleted (web had no other user); only `recipes.cookingTime.prep` and `.cook` stay, for native. The phone header carries prep, cook and total through `RecipeTimes`, which the desktop summary uses too.
- Gates green; E2E run: recipe-mobile-layout (spec updated), cookbooks, recipe-provenance, 27 passed. Not added: web E2E for arranging (ticket 05).
